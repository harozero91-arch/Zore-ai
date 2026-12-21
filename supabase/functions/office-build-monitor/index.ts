import { createClient } from 'npm:@supabase/supabase-js@2';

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

async function closeStaleRepairRuns() {
  const cutoff=new Date(Date.now()-15*60*1000).toISOString();
  const {data:runs,error}=await admin.from('office_task_repair_runs')
    .select('id,owner_id,task_id,status,updated_at')
    .in('status',['analyzing','waiting_division','repairing','testing','auditing'])
    .lt('updated_at',cutoff).order('updated_at',{ascending:true}).limit(30);
  if(error) throw error;
  const closed=[];
  for(const run of runs||[]){
    const {data:task,error:taskError}=await admin.from('office_tasks')
      .select('status,locked_at').eq('id',run.task_id).eq('owner_id',run.owner_id).maybeSingle();
    if(taskError) throw taskError;
    const {data:builds,error:buildError}=await admin.from('office_build_runs')
      .select('id,status').eq('task_id',run.task_id).eq('owner_id',run.owner_id)
      .in('status',['queued','in_progress']).limit(1);
    if(buildError) throw buildError;
    const {data:heartbeats,error:heartbeatError}=await admin.from('office_worker_heartbeats')
      .select('worker_id,status,heartbeat_at,lease_until').eq('task_id',run.task_id)
      .eq('status','running').gt('lease_until',new Date().toISOString()).limit(1);
    if(heartbeatError) throw heartbeatError;
    const lockFresh=task?.status==='in_progress'&&task?.locked_at&&new Date(task.locked_at).getTime()>Date.now()-3*60*1000;
    if(lockFresh||(builds||[]).length||(heartbeats||[]).length) continue;
    const reason='Self-Repair dijeda otomatis karena lease worker dan heartbeat aktif tidak ditemukan selama lebih dari 15 menit. Checkpoint dan riwayat tugas dipertahankan; dapat dipulihkan tanpa persetujuan CEO.';
    const {data:updated,error:updateError}=await admin.from('office_task_repair_runs')
      .update({status:'blocked',blocked_reason:reason,updated_at:new Date().toISOString(),
        test_report:{timeout:true,timeout_minutes:15,detected_at:new Date().toISOString()}})
      .eq('id',run.id).eq('owner_id',run.owner_id)
      .in('status',['analyzing','waiting_division','repairing','testing','auditing'])
      .select('id').maybeSingle();
    if(updateError) throw updateError;
    if(updated){
      await admin.from('office_reports').insert({owner_id:run.owner_id,task_id:run.task_id,kind:'issue',body:reason});
      closed.push(run.id);
    }
  }
  return closed;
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
  let previewLookupComplete = !!build.details?.preview_lookup_complete;
  let artifactCommitSha: string | null = build.commit_sha || null;
  if (status === 'passed' && build.branch && !previewUrl && !previewLookupComplete) {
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
            previewUrl = new URL('/work-results/' + build.task_id + '/v' + build.version + '/build/index.html', ready.environment_url).toString();
            break;
          }
        }
      }
    } catch (previewError) {
      console.warn('Vercel preview lookup pending', previewError);
    }
    if (previewLookupAttempts >= 30) previewLookupComplete = true;
  }
  const activeStep = jobs.flatMap((job:any) => job.steps.map((step:any) => ({...step, job:job.name})))
    .find((step:any) => step.status === 'in_progress');
  const completedStepNames = jobs.flatMap((job:any) => job.steps.filter((step:any) => step.conclusion === 'success').map((step:any) => step.name));
  const stageText = status === 'passed' ? 'BERHASIL' : status === 'failed' ? 'GAGAL' :
    status === 'queued' ? 'MENUNGGU BUILD' :
    activeStep?.name || 'MENJALANKAN BUILD';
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
 },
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
  const { error: resultError } = await admin.from('office_task_results').update(resultUpdate)
    .eq('id', build.result_id).eq('owner_id', build.owner_id);
  if (resultError) throw resultError;

  // Close the matching Self-Repair run only after the real GitHub build result is known.
  if (['passed','failed','cancelled'].includes(status)) {
    const repairUpdate = status === 'passed'
      ? { status:'completed', completed_at:new Date().toISOString(), blocked_reason:null,
          test_report:{ build_status:'passed', github_run_id:Number(run.id), conclusion:run.conclusion, failed_steps:[], log_url:logUrl } }
      : { status:'failed_ceo', blocked_reason:(errorMessage || 'Build tidak berhasil').slice(0,1200),
          test_report:{ build_status:status, github_run_id:Number(run.id), conclusion:run.conclusion, failed_steps:failedSteps, log_url:logUrl } };
    const { error: repairError } = await admin.from('office_task_repair_runs').update({
      ...repairUpdate, updated_at:new Date().toISOString()
    }).eq('owner_id',build.owner_id).eq('task_id',build.task_id).eq('target_version',build.version)
      .in('status',['analyzing','repairing','waiting_division','testing','auditing']);
    if (repairError) console.error('Unable to close Self-Repair run after build:',repairError);
  }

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
  return { id: build.id, status, newly_passed: status === 'passed' && !oldTerminal, run_id: Number(run.id), progress_percent: progress, failed_steps: failedSteps };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  try {
    const secret = req.headers.get('x-worker-secret') ?? '';
    if (!secret) return reply({ error: 'unauthorized' }, 401);
    const { data: authorized, error: authError } = await admin.rpc('office_worker_authorized', { p_secret: secret });
    if (authError || authorized !== true) return reply({ error: 'unauthorized' }, 401);
    const staleRepairRunsClosed=await closeStaleRepairRuns();
    if (!githubToken) return reply({ error: 'GITHUB_ACTIONS_TOKEN belum dikonfigurasi',stale_repair_runs_closed:staleRepairRunsClosed.length }, 503);

    const { data: builds, error } = await admin.from('office_build_runs')
      .select('*').in('status', ['queued','in_progress','passed']).order('created_at', { ascending: true }).limit(50);
    if (error) throw error;
    const results = [];
    for (const build of (builds || []).filter((item:any) => item.details?.workflow_type !== 'video-production' && (item.status !== 'passed' || (!item.preview_url && !item.details?.preview_lookup_complete))).slice(0,20)) {
      try { results.push(await monitorOne(build)); }
      catch (err) { results.push({ id: build.id, status: build.status, error: err instanceof Error ? err.message : String(err) }); }
    }
    // Immediately wake the office worker when a GitHub build passes.
    // This releases the next dependent stage without waiting for the separate 5-minute worker cron.
    if (results.some((item:any) => item.newly_passed === true)) {
      const workerResponse = await fetch(url + '/functions/v1/office-worker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-worker-secret': secret },
        body: '{}',
        signal: AbortSignal.timeout(120000),
      });
      if (!workerResponse.ok) {
        console.warn('office-worker wake after passed build returned HTTP', workerResponse.status);
      }
    }
    return reply({ ok: true, checked: results.length, stale_repair_runs_closed:staleRepairRunsClosed.length, results });
  } catch (error) {
    console.error('office-build-monitor error', error);
    return reply({ error: 'Gagal memantau build GitHub Actions.' }, 500);
  }
});
