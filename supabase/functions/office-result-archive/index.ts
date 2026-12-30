import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

const corsHeaders = (req: Request) => ({
  'Access-Control-Allow-Origin': req.headers.get('origin') || '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': [
    'authorization', 'x-client-info', 'apikey', 'content-type',
    'x-supabase-api-version', 'x-supabase-client-platform',
    'x-supabase-client-platform-version', 'x-supabase-client-runtime',
    'x-supabase-client-runtime-version', 'x-requested-with',
  ].join(', '),
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Max-Age': '86400',
  'Access-Control-Expose-Headers': 'content-length, content-range',
  'Vary': 'Origin',
  'Content-Type': 'application/json',
});
const reply = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(req) });

type StoredFile = {
  task_id: string; version: number; path: string; file_name: string;
  content_type: string; size_bytes: number; created_at: string | null; download_url: string;
};

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(req, { ok: false, error: 'Gunakan POST.' }, 405);
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return reply(req, { ok: false, error: 'Sesi login diperlukan.' }, 401);
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false }, global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) return reply(req, { ok: false, error: 'Sesi login tidak valid.' }, 401);

    const ownerId = auth.user.id;
    const bucket = admin.storage.from('zore-work-results');
    const files: StoredFile[] = [];
    const visited = new Set<string>();
    const walk = async (prefix: string, depth: number): Promise<void> => {
      if (depth > 7 || visited.has(prefix)) return;
      visited.add(prefix);
      const { data: entries, error } = await bucket.list(prefix, {
        limit: 1000, sortBy: { column: 'created_at', order: 'desc' },
      });
      if (error) throw error;
      for (const entry of entries || []) {
        const path = prefix ? prefix + '/' + entry.name : entry.name;
        const parts = path.split('/');
        if (entry.id == null && !entry.metadata) { await walk(path, depth + 1); continue; }
        if (parts.length < 5 || parts[0] !== ownerId || parts[3] !== 'hasil') continue;
        const taskId = parts[1];
        const versionMatch = /^v([1-9][0-9]*)$/.exec(parts[2] || '');
        if (!versionMatch || !/^[0-9a-f-]{36}$/i.test(taskId)) continue;
        const fileName = parts.slice(4).join('/');
        if (!fileName || fileName.includes('..')) continue;
        const { data: signed, error: signedError } = await bucket.createSignedUrl(path, 900, {
          download: fileName.split('/').pop() || 'hasil',
        });
        if (signedError || !signed?.signedUrl) continue;
        files.push({
          task_id: taskId, version: Number(versionMatch[1]), path: fileName,
          file_name: fileName.split('/').pop() || 'hasil',
          content_type: entry.metadata?.mimetype || 'application/octet-stream',
          size_bytes: Number(entry.metadata?.size || entry.metadata?.contentLength || 0),
          created_at: entry.created_at || entry.updated_at || null, download_url: signed.signedUrl,
        });
      }
    };
    await walk(ownerId, 0);
    files.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    return reply(req, { ok: true, source: 'storage_archive', verified_task_links: false, count: files.length, files });
  } catch (error) {
    console.error('office-result-archive error', error);
    return reply(req, { ok: false, error: 'Arsip hasil belum dapat dibaca.' }, 500);
  }
});
