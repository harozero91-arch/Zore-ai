import { createClient } from 'npm:@supabase/supabase-js@2';
import { assertArtifactSize, assertArtifactBatchSize } from '../_shared/file-limits.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const githubToken = Deno.env.get('GITHUB_ACTIONS_TOKEN') ?? '';
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
});
const ghHeaders = {
  Authorization: 'Bearer ' + githubToken,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
};

async function importVideoProductionArtifacts(build: any, run: any) {
  if (!build.branch) throw new Error('Branch hasil video tidak tersedia setelah workflow berhasil.');
  const base = 'https://raw.githubusercontent.com/harozero91-arch/Zore-ai/' +
    encodeURIComponent(build.branch) + '/public/work-results/' + build.task_id + '/v' + build.version + '/';
  const specs = [
    { path:'video.mp4', type:'video/mp4', main:true },
    { path:'preview.gif', type:'image/gif' },
    { path:'storyboard.png', type:'image/png' },
    { path:'project-assets.zip', type:'application/zip' },
    { path:'production.py', type:'text/plain' },
    { path:'animation.json', type:'application/json' },
    { path:'video-qa-report.json', type:'application/json' },
    { path:'audio.wav', type:'audio/wav', optional:true },
  ];
  const files: any[] = [];
  let totalBytes = 0;
  for (const spec of specs) {
    const response = await fetch(base + spec.path, {
      headers: { Authorization: 'Bearer ' + githubToken, Accept: 'application/vnd.github.raw' },
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok && spec.optional && response.status === 404) continue;
    if (!response.ok) throw new Error('File hasil ' + spec.path + ' tidak dapat diambil dari branch (' + response.status + ').');
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > 0) assertArtifactSize(spec.path, spec.type, declaredLength);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assertArtifactSize(spec.path, spec.type, bytes.length);
    totalBytes += bytes.length;
    assertArtifactBatchSize(totalBytes);
    files.push({ ...spec, bytes });
  }
  const video = files.find(x => x.path === 'video.mp4');
  const qa = files.find(x => x.path === 'video-qa-report.json');
  if (video.bytes.length < 1024 || String.fromCharCode(...video.bytes.slice(4,8)) !== 'ftyp') {
    throw new Error('File video tidak memiliki signature container MP4 yang valid.');
  }
  let metadata: any;
  try { metadata = JSON.parse(new TextDecoder().decode(qa.bytes)); }
  catch { throw new Error('Laporan QA video tidak valid atau bukan JSON.'); }
  if (metadata.valid !== true || metadata.decode_check !== true || metadata.playable !== true ||
      !String(metadata.container || '').includes('mp4') ||
      !['h264','hevc','av1','mpeg4'].includes(String(metadata.codec || '')) ||
      !(Number(metadata.duration_seconds) > 0) || !(Number(metadata.width) > 0) || !(Number(metadata.height) > 0) ||
      Number(metadata.size_bytes) !== video.bytes.length) {
    throw new Error('Validasi metadata MP4 gagal: container/codec/durasi/resolusi/decode/ukuran tidak cocok.');
  }
  const safeName = String(build.task_id).replace(/[^a-zA-Z0-9-]/g, '').slice(0,36);
  const root = build.owner_id + '/' + build.task_id + '/v' + build.version + '/';
  for (const file of files) {
    const storagePath = root + file.path;
    const blob = new Blob([file.bytes], { type:file.type });
    const { error: uploadError } = await admin.storage.from('zore-work-results').upload(storagePath, blob, {
      contentType:file.type, upsert:true
    });
    if (uploadError) throw new Error('Gagal menyimpan ' + file.path + ' ke Supabase Storage: ' + uploadError.message);
    const { data: stored, error: verifyError } = await admin.storage.from('zore-work-results').download(storagePath);
    if (verifyError || !stored || stored.size !== file.bytes.length) {
      throw new Error('Verifikasi penyimpanan gagal untuk ' + file.path + '.');
    }
    const digest = await crypto.subtle.digest('SHA-256', file.bytes);
    const sha = Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2,'0')).join('');
    const relative = 'video/' + file.path;
    const { error: rowError } = await admin.from('office_task_artifacts').upsert({
      owner_id:build.owner_id, task_id:build.task_id, result_id:build.result_id,
      version:build.version, relative_path:relative, file_name:file.path, content_type:file.type,
      storage_path:storagePath, size_bytes:file.bytes.length, sha256:sha,
    }, { onConflict:'result_id,relative_path' });
    if (rowError) throw new Error('Metadata artefak ' + file.path + ' gagal disimpan: ' + rowError.message);
    if (file.main) {
      const fileName = 'zore-video-' + safeName + '-v' + build.version + '.mp4';
      const { error: mainError } = await admin.from('office_task_results').update({
        storage_path:storagePath, file_name:fileName, content_type:'video/mp4',
        build_status:'passed', build_error:null, build_run_id:Number(run.id),
        build_workflow_url:run.html_url, build_branch:build.branch,
        build_commit_sha:run.head_sha, build_updated_at:new Date().toISOString(),
      }).eq('id',build.result_id).eq('task_id',build.task_id).eq('owner_id',build.owner_id).eq('version',build.version);
      if (mainError) throw new Error('Metadata MP4 utama gagal disimpan: ' + mainError.message);
    }
  }
  return { metadata, files:files.map(x=>({path:x.path,size_bytes:x.bytes.length,content_type:x.type})),
    storage_verified:true, mp4_storage_path:root+'video.mp4' };
}
async function monitorOne(build: any) {
  let runId = build.github_run_id as number | null;
  let run: any = null;
  if (!runId) {
    const listResponse = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/actions/runs?event=workflow_dispatch&branch=main&per_page=30', {
      headers: ghHeaders, signal: AbortSignal.timeout(12000),
    });
    if (listResponse.ok) {
      const list = await listResponse.json();
      run = (list.workflow_runs || []).find((item: any) => {
        const title = String(item.display_title || '');
        if (build.details?.workflow_type === 'chrome-devtools-qa') return title.includes('Chrome QA') && title.includes(build.task_id) && title.includes('v' + build.version);
        return title.includes(build.task_id) && (title.includes('ZORE_VERSION:' + build.version) || title.includes('v' + build.version));
      });
      if (run?.id) runId = Number(run.id);
    }
  }
  if (runId && !run) {
    const response = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/actions/runs/' + runId, {
      headers: ghHeaders, signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('GitHub run lookup HTTP ' + response.status);
    run = await response.json();
  }
  if (!run) return { id: build.id, status: 'queued', waiting: true };

  let status = 'queued';
  if (run.status === 'in_progress') status = 'in_progress';
  if (run.status === 'completed') status = run.conclusion === 'success' ? 'passed' : run.conclusion === 'cancelled' ? 'cancelled' : 'failed';

  const jobsResponse = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/actions/runs/' + run.id + '/jobs?per_page=30', {
    headers: ghHeaders, signal: AbortSignal.timeout(12000),
  });
  let jobs: any[] = [];
  if (jobsResponse.ok) {
    const jobsData = await jobsResponse.json();
    jobs = (jobsData.jobs || []).map((job: any) => ({
      name: job.name, status: job.status, conclusion: job.conclusion,
      steps: (job.steps || []).map((step: any) => ({ name: step.name, status: step.status, conclusion: step.conclusion })),
    }));
  }
  const failedSteps = jobs.flatMap((job: any) => job.steps.filter((step: any) => step.conclusion === 'failure').map((step: any) => job.name + ' / ' + step.name));
  let errorMessage = status === 'failed' || status === 'cancelled'
    ? 'GitHub Actions ' + (run.conclusion || 'gagal') + (failedSteps.length ? ': ' + failedSteps.join('; ') : '. Buka log workflow untuk rincian.')
    : null;
  let previewUrl: string | null = build.preview_url || null;
  let previewLookupAttempts = Number(build.details?.preview_lookup_attempts || 0);
  let previewLookupComplete = !!build.details?.preview_lookup_complete || build.details?.workflow_type === 'video-production';
  let artifactCommitSha: string | null = build.commit_sha || null;
  if (status === 'passed' && build.branch && !previewUrl && !previewLookupComplete && build.details?.workflow_type !== 'video-production') {
    previewLookupAttempts += 1;
    try {
      const refResponse = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/git/ref/heads/' + encodeURIComponent(build.branch), {
        headers: ghHeaders, signal: AbortSignal.timeout(8000),
      });
      if (refResponse.ok) {
        const refData = await refResponse.json();
        artifactCommitSha = refData.object?.sha || artifactCommitSha;
      }
      const deploymentsResponse = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/deployments?ref=' + encodeURIComponent(build.branch) + '&per_page=5', {
        headers: ghHeaders, signal: AbortSignal.timeout(8000),
      });
      if (deploymentsResponse.ok) {
        const deployments = await deploymentsResponse.json();
        for (const deployment of deployments || []) {
          const statusResponse = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/deployments/' + deployment.id + '/statuses?per_page=10', {
            headers: ghHeaders, signal: AbortSignal.timeout(8000),
          });
          if (!statusResponse.ok) continue;
          const statuses = await statusResponse.json();
          const ready = (statuses || []).find((item:any) => item.state === 'success' && item.environment_url);
          if (ready?.environment_url) {
            previewUrl = new URL('/work-results/' + build.task_id + '/v' + build.version + '/animation-preview.gif', ready.environment_url).toString();
            break;
          }
        }
      }
    } catch (previewError) {
      console.warn('Vercel preview lookup pending', previewError);
    }
    if (previewLookupAttempts >= 30) previewLookupComplete = true;
  }
  let videoImport: any = null;
  if (build.details?.workflow_type === 'video-production' && status === 'passed') {
    try {
      videoImport = await importVideoProductionArtifacts(build, run);
    } catch (videoError) {
      status = 'failed';
      errorMessage = 'Produksi MP4 gagal pada tahap penyimpanan/verifikasi: ' +
        (videoError instanceof Error ? videoError.message : String(videoError));
      console.error('Video production artifact import failed', videoError);
    }
  }
  const activeStep = jobs.flatMap((job:any) => job.steps.map((step:any) => ({...step, job:job.name})))
    .find((step:any) => step.status === 'in_progress');
  const completedStepNames = jobs.flatMap((job:any) => job.steps.filter((step:any) => step.conclusion === 'success').map((step:any) => step.name));
  const stageText = status === 'passed' ? 'BERHASIL' : status === 'failed' ? 'GAGAL' :
    status === 'queued' ? 'MENUNGGU PRODUKSI' :
    activeStep ? (/blender|adegan|frame|storyboard/i.test(activeStep.name) ? 'MEMBUAT ADEGAN' :
      /render/i.test(activeStep.name) ? 'MENJALANKAN RENDER' :
      /ffmpeg|ekspor|encode/i.test(activeStep.name) ? 'MENGEKSPOR MP4' :
      /ffprobe|memeriksa|validat|decode/i.test(activeStep.name) ? 'MEMERIKSA VIDEO' : activeStep.name) :
    completedStepNames.some((name:string)=>/ffmpeg|ekspor|encode/i.test(name)) ? 'MEMERIKSA VIDEO' : 'MENJALANKAN RENDER';
  const totalSteps = jobs.reduce((sum: number, job: any) => sum + job.steps.length, 0);
  const doneSteps = jobs.reduce((sum: number, job: any) => sum + job.steps.filter((step: any) => ['success','failure','cancelled','skipped'].includes(step.conclusion)).length, 0);
  const progress = totalSteps ? Math.round(doneSteps * 100 / totalSteps) : 0;
  const logUrl = run.html_url || build.log_url;
  const oldTerminal = ['passed','failed','cancelled'].includes(build.status);
  const update = {
    github_run_id: Number(run.id), status, branch: build.branch,
    commit_sha: artifactCommitSha || build.commit_sha || run.head_sha, preview_url:previewUrl,
    log_url: logUrl, error_message: errorMessage,
    started_at: run.run_started_at || build.started_at,
    finished_at: run.status === 'completed' ? run.updated_at : null,
    details: { ...(build.details || {}), jobs, progress_percent: progress, conclusion: run.conclusion, failed_steps: failedSteps, current_stage:stageText,
      preview_lookup_attempts:previewLookupAttempts, preview_lookup_complete:previewLookupComplete,
       ...(videoImport ? { video_metadata:videoImport.metadata, video_files:videoImport.files, media_verified:true, storage_verified:true } : {}),
       ...(build.details?.workflow_type === 'video-production' && status === 'failed' && errorMessage ? { media_verified:false, storage_verified:false, video_import_error:errorMessage } : {}) },
    updated_at: new Date().toISOString(),
  };
  const { data: claimedUpdate, error: runError } = await admin.from('office_build_runs')
    .update(update).eq('id', build.id).eq('status', build.status).eq('updated_at', build.updated_at)
    .select('id').maybeSingle();
  if (runError) throw runError;
  if (!claimedUpdate) return { id: build.id, status: 'already_updated_by_another_monitor' };
  const resultUpdate: Record<string, unknown> = {
    build_status: status, build_run_id: Number(run.id), build_workflow_url: logUrl,
    build_branch: build.branch, build_commit_sha: build.commit_sha || run.head_sha,
    build_error: errorMessage, build_updated_at: new Date().toISOString(),
  };
  if (build.details?.workflow_type === 'video-production' && !videoImport && status !== 'passed') {
    resultUpdate.build_error = errorMessage || 'Workflow video belum menghasilkan MP4 tervalidasi.';
  }
  const { error: resultError } = await admin.from('office_task_results').update(resultUpdate)
    .eq('id', build.result_id).eq('owner_id', build.owner_id);
  if (resultError) throw resultError;

  if (status === 'passed') {
    const { data: taskForChain } = await admin.from('office_tasks').select('chain_id').eq('id',build.task_id).eq('owner_id',build.owner_id).maybeSingle();
    if (taskForChain?.chain_id) {
      const { data: stages } = await admin.from('office_tasks').select('id,status,version').eq('chain_id',taskForChain.chain_id);
      const stageIds = (stages || []).map((stage:any)=>stage.id);
      const { data: stageResults } = stageIds.length
        ? await admin.from('office_task_results').select('task_id,version,build_status').in('task_id',stageIds)
        : { data: [] };
      const latest = new Map<string,any>();
      for (const item of stageResults || []) latest.set(item.task_id+':'+item.version,item);
      const allReady = (stages || []).every((stage:any) =>
        ['submitted','approved'].includes(stage.status) &&
        ['not_required','passed'].includes(latest.get(stage.id+':'+stage.version)?.build_status));
      if (allReady) await admin.from('office_task_chains').update({status:'completed',updated_at:new Date().toISOString()}).eq('id',taskForChain.chain_id);
    }
  }

  if (build.details?.workflow_type === 'chrome-devtools-qa' && ['passed','failed','cancelled'].includes(status) && !oldTerminal) {
    const target = String(build.details?.target_url || 'URL target tidak tercatat');
    const summary = status === 'passed'
      ? 'QA browser Chrome DevTools MCP BERHASIL untuk ' + target + '. Laporan lengkap dan screenshot tersedia pada artifact workflow GitHub Actions.'
      : 'QA browser Chrome DevTools MCP ' + status.toUpperCase() + ' untuk ' + target + '. ' + (errorMessage || 'Periksa laporan artifact dan log workflow.');
    await admin.from('office_reports').insert({ owner_id:build.owner_id, task_id:build.task_id, kind:status === 'passed' ? 'progress' : 'issue', body:summary + ' Laporan: ' + logUrl });
    await admin.from('office_activity').insert({ owner_id:build.owner_id, task_id:build.task_id, kind:'qa_'+status, message:summary });
  }

  if ((status === 'failed' || status === 'cancelled') && !oldTerminal) {
    const { data: task } = await admin.from('office_tasks').select('id,owner_id,employee_idx,title,attempts,chain_id,version')
      .eq('id', build.task_id).eq('owner_id', build.owner_id).maybeSingle();
    if (task) {
      const retry = Number(task.attempts || 0) < 3;
      await admin.from('office_tasks').update({
        status: retry ? 'revision' : 'failed',
        version: retry ? Number(task.version || build.version) + 1 : Number(task.version || build.version),
        revision_note: (errorMessage || 'Build gagal').slice(0,1000),
        last_error: (errorMessage || 'Build gagal').slice(0,500),
        progress: 0, progress_kind: 'ai_generated', updated_at: new Date().toISOString(),
      }).eq('id', task.id).eq('owner_id', task.owner_id);
      if (!retry && task.chain_id) {
        await admin.from('office_task_chains').update({ status:'failed', updated_at:new Date().toISOString() }).eq('id', task.chain_id);
      }
      await admin.from('office_reports').insert({
        owner_id: task.owner_id, task_id: task.id, employee_idx: task.employee_idx, kind:'issue',
        body:'Build otomatis gagal pada versi '+build.version+': '+(errorMessage || 'Tidak ada detail')+
          (retry?' Karyawan menerima tugas perbaikan otomatis; build akan diulang.':' Batas tiga percobaan tercapai; perlu pemeriksaan manajer.'),
      });
      await admin.from('office_activity').insert({
        owner_id: task.owner_id, employee_idx: task.employee_idx, task_id: task.id, kind:'build_failed',
        message:'Build gagal untuk '+task.title+'. '+(errorMessage || ''),
      });
    }
  }
  return { id: build.id, status, run_id: Number(run.id), progress_percent: progress, failed_steps: failedSteps };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  try {
    const secret = req.headers.get('x-worker-secret') ?? '';
    if (!secret) return reply({ error: 'unauthorized' }, 401);
    const { data: authorized, error: authError } = await admin.rpc('office_worker_authorized', { p_secret: secret });
    if (authError || authorized !== true) return reply({ error: 'unauthorized' }, 401);
    if (!githubToken) return reply({ error: 'GITHUB_ACTIONS_TOKEN belum dikonfigurasi' }, 503);

    const { data: builds, error } = await admin.from('office_build_runs')
      .select('*').in('status', ['queued','in_progress','passed']).order('created_at', { ascending: true }).limit(50);
    if (error) throw error;
    const results = [];
    for (const build of (builds || []).filter((item:any) => item.status !== 'passed' || (!item.preview_url && !item.details?.preview_lookup_complete)).slice(0,20)) {
      try { results.push(await monitorOne(build)); }
      catch (err) { results.push({ id: build.id, status: build.status, error: err instanceof Error ? err.message : String(err) }); }
    }
    return reply({ ok: true, checked: results.length, results });
  } catch (error) {
    console.error('office-build-monitor error', error);
    return reply({ error: 'Gagal memantau build GitHub Actions.' }, 500);
  }
});
