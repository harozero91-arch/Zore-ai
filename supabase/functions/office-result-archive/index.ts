import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const bucketName = 'zore-work-results';
const signedUrlTtlSeconds = 900;
const pageSize = 1000;
const signingBatchSize = 50;

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const corsHeaders = (req: Request) => ({
  'Access-Control-Allow-Origin': req.headers.get('origin') || '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin',
  'Content-Type': 'application/json',
});
const reply = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(req) });

type PendingFile = {
  task_id: string;
  version: number;
  storage_path: string;
  file_name: string;
  relative_path: string;
  content_type: string;
  size_bytes: number;
  created_at: string | null;
};
type StoredFile = PendingFile & {
  open_url: string | null;
  download_url: string | null;
  signing_error?: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return reply(req, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Gunakan POST.' }, 405);

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) {
      return reply(req, { ok: false, code: 'AUTH_REQUIRED', error: 'Sesi login diperlukan.' }, 401);
    }
    if (!supabaseUrl || !anonKey || !serviceKey) {
      console.error('office-result-archive configuration missing', {
        supabaseUrl: !!supabaseUrl, anonKey: !!anonKey, serviceKey: !!serviceKey,
      });
      return reply(req, { ok: false, code: 'SERVER_CONFIGURATION', error: 'Konfigurasi layanan arsip belum lengkap.' }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) {
      console.warn('office-result-archive auth rejected', authError?.message || 'missing user');
      return reply(req, { ok: false, code: 'INVALID_SESSION', error: 'Sesi login tidak valid atau sudah kedaluwarsa.' }, 401);
    }

    const ownerId = auth.user.id;
    const bucket = admin.storage.from(bucketName);
    const pending: PendingFile[] = [];
    const visited = new Set<string>();
    let foldersVisited = 0;

    // Storage uses <owner>/<task UUID>/<version>/hasil/<file> and
    // legacy <owner>/<task UUID>/<version>/files/hasil/<file> layouts.
    const walk = async (prefix: string, depth: number): Promise<void> => {
      if (depth > 8 || visited.has(prefix)) return;
      visited.add(prefix);
      foldersVisited += 1;

      for (let offset = 0; ; offset += pageSize) {
        const { data: entries, error } = await bucket.list(prefix, {
          limit: pageSize,
          offset,
          sortBy: { column: 'created_at', order: 'desc' },
        });
        if (error) {
          console.error('office-result-archive storage list failed', {
            ownerId, prefix, offset, message: error.message,
          });
          throw new Error('STORAGE_LIST_FAILED');
        }
        const page = entries || [];
        for (const entry of page) {
          const path = prefix ? prefix + '/' + entry.name : entry.name;
          const parts = path.split('/');
          if (entry.id == null && !entry.metadata) {
            await walk(path, depth + 1);
            continue;
          }

          if (parts[0] !== ownerId || parts.length < 5 || !uuidPattern.test(parts[1] || '')) continue;
          const versionMatch = /^v([1-9][0-9]*)$/.exec(parts[2] || '');
          if (!versionMatch) continue;
          const resultIndex = parts.indexOf('hasil', 3);
          if (resultIndex !== 3 && resultIndex !== 4) continue;
          const relativePath = parts.slice(resultIndex + 1).join('/');
          if (!relativePath || relativePath.split('/').some(part => part === '..' || part === '.')) continue;

          pending.push({
            task_id: parts[1],
            version: Number(versionMatch[1]),
            storage_path: path,
            file_name: relativePath.split('/').pop() || 'hasil',
            relative_path: relativePath,
            content_type: entry.metadata?.mimetype || 'application/octet-stream',
            size_bytes: Number(entry.metadata?.size || entry.metadata?.contentLength || 0),
            created_at: entry.created_at || entry.updated_at || null,
          });
        }
        if (page.length < pageSize) break;
      }
    };

    await walk(ownerId, 0);
    pending.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    const files: StoredFile[] = [];
    for (let start = 0; start < pending.length; start += signingBatchSize) {
      const batch = pending.slice(start, start + signingBatchSize);
      const { data: signedRows, error: signingError } = await bucket.createSignedUrls(
        batch.map(file => file.storage_path),
        signedUrlTtlSeconds,
      );
      if (signingError) {
        console.error('office-result-archive batch signing failed', {
          ownerId, batchStart: start, batchSize: batch.length, message: signingError.message,
        });
      }
      const signedByPath = new Map((signedRows || []).map((row: any) => [row.path, row]));
      for (const file of batch) {
        const signed: any = signedByPath.get(file.storage_path);
        if (!signed?.signedUrl) {
          files.push({
            ...file, open_url: null, download_url: null,
            signing_error: signed?.error || signingError?.message || 'Signed URL tidak berhasil dibuat.',
          });
          continue;
        }
        const openUrl = signed.signedUrl;
        const downloadUrl = new URL(openUrl);
        downloadUrl.searchParams.set('download', file.file_name);
        files.push({ ...file, open_url: openUrl, download_url: downloadUrl.toString() });
      }
    }

    // Recover task/employee relations only from exact database IDs owned by this user.
    const taskIds = [...new Set(files.map(file => file.task_id))];
    const taskById = new Map<string, any>();
    const employeeByIdx = new Map<number, any>();
    if (taskIds.length) {
      const { data: taskRows, error: taskError } = await admin
        .from('office_tasks')
        .select('id, owner_id, title, employee_idx, status, approved_at, completed_at')
        .eq('owner_id', ownerId)
        .in('id', taskIds);
      if (taskError) {
        console.warn('office-result-archive task link lookup unavailable', taskError.message);
      } else {
        for (const task of taskRows || []) taskById.set(task.id, task);
        const employeeIndexes = [...new Set((taskRows || []).map((task: any) => Number(task.employee_idx)).filter(Number.isInteger))];
        if (employeeIndexes.length) {
          const { data: employees, error: employeeError } = await admin
            .from('office_employees')
            .select('idx, name')
            .eq('owner_id', ownerId)
            .in('idx', employeeIndexes);
          if (employeeError) console.warn('office-result-archive employee link lookup unavailable', employeeError.message);
          else for (const employee of employees || []) employeeByIdx.set(Number(employee.idx), employee);
        }
      }
    }

    const enrichedFiles = files.map(file => {
      const task = taskById.get(file.task_id);
      const employee = task ? employeeByIdx.get(Number(task.employee_idx)) : null;
      return {
        ...file,
        task_link_verified: !!task,
        task_title: task?.title || null,
        task_status: task?.status || null,
        employee_name: employee?.name || null,
        approval_verified: task?.status === 'approved' && !!task?.approved_at,
      };
    });
    const verifiedTaskLinks = enrichedFiles.filter(file => file.task_link_verified).length;

    console.info('office-result-archive completed', {
      ownerId, foldersVisited, storageFilesFound: pending.length,
      signedFiles: enrichedFiles.filter(file => !!file.download_url).length,
      verifiedTaskLinks,
    });
    return reply(req, {
      ok: true,
      source: 'storage_archive',
      bucket: bucketName,
      count: enrichedFiles.length,
      signed_count: enrichedFiles.filter(file => !!file.download_url).length,
      verified_task_links: verifiedTaskLinks,
      signed_url_expires_in: signedUrlTtlSeconds,
      files: enrichedFiles,
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'UNKNOWN';
    console.error('office-result-archive failed', { code });
    if (code === 'STORAGE_LIST_FAILED') {
      return reply(req, { ok: false, code, error: 'Supabase Storage menolak atau gagal membaca daftar arsip. Periksa izin server dan log Storage.' }, 502);
    }
    return reply(req, { ok: false, code: 'ARCHIVE_INTERNAL_ERROR', error: 'Layanan arsip mengalami gangguan saat membaca penyimpanan.' }, 500);
  }
});
