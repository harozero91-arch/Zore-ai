import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ ok: false, error: 'Gunakan POST.' }, 405);
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return reply({ ok: false, error: 'Sesi login diperlukan.' }, 401);
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) return reply({ ok: false, error: 'Sesi login tidak valid.' }, 401);

    const ownerId = auth.user.id;
    const { data: rows, error } = await admin.schema('storage').from('objects')
      .select('name,created_at,metadata')
      .eq('bucket_id', 'zore-work-results')
      .like('name', ownerId + '/%')
      .order('created_at', { ascending: false })
      .limit(2000);
    if (error) throw error;

    const files = [];
    for (const row of rows || []) {
      const path = String(row.name || '');
      if (!path.startsWith(ownerId + '/')) continue;
      const parts = path.split('/');
      if (parts.length < 5 || parts[3] !== 'hasil') continue;
      const taskId = parts[1];
      const versionMatch = /^v([1-9][0-9]*)$/.exec(parts[2] || '');
      if (!versionMatch || !/^[0-9a-f-]{36}$/i.test(taskId)) continue;
      const fileName = parts.slice(4).join('/');
      if (!fileName || fileName.includes('..')) continue;
      const { data: signed, error: signedError } = await admin.storage.from('zore-work-results')
        .createSignedUrl(path, 900, { download: fileName.split('/').pop() || 'hasil' });
      if (signedError || !signed?.signedUrl) continue;
      files.push({
        task_id: taskId,
        version: Number(versionMatch[1]),
        path: fileName,
        file_name: fileName.split('/').pop() || 'hasil',
        content_type: row.metadata?.mimetype || 'application/octet-stream',
        size_bytes: Number(row.metadata?.size || row.metadata?.contentLength || 0),
        created_at: row.created_at,
        download_url: signed.signedUrl,
      });
    }

    files.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return reply({ ok: true, source: 'storage_archive', verified_task_links: false, count: files.length, files });
  } catch (error) {
    console.error('office-result-archive error', error);
    return reply({ ok: false, error: 'Arsip hasil belum dapat dibaca.' }, 500);
  }
});
