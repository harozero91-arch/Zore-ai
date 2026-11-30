import { createClient } from "npm:@supabase/supabase-js@2";
import {
  aguiEventsToSse,
  bearerTokenMatches,
  extractLatestUserText,
  makeIdempotencyKey,
  type AgUiRunInput,
} from "./protocol.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ?? "";
const expectedToken = Deno.env.get("OPENBOT_AGENT_TOKEN")?.trim() ?? "";
const ownerId = Deno.env.get("ZORE_OPENBOT_OWNER_ID")?.trim() ?? "";
const db = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
  : null;

const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGE_CHARS = 4_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-request-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-cache, no-transform",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function streamEvents(threadId: string, runId: string, text: string): Response {
  const messageId = crypto.randomUUID();
  const events = [
    { type: "RUN_STARTED", threadId, runId },
    { type: "TEXT_MESSAGE_START", messageId, role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId, delta: text },
    { type: "TEXT_MESSAGE_END", messageId },
    { type: "RUN_FINISHED", threadId, runId },
  ];
  return new Response(aguiEventsToSse(events), {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  if (!expectedToken || expectedToken.length < 32 || !UUID_PATTERN.test(ownerId) || !db) {
    console.error("OpenBot bridge is missing required server configuration.");
    return json({ error: "openbot_bridge_not_configured" }, 503);
  }

  if (!bearerTokenMatches(request.headers.get("authorization"), expectedToken)) {
    return json({ error: "unauthorized" }, 401);
  }

  let bodyBytes: Uint8Array;
  try {
    const raw = await request.arrayBuffer();
    if (raw.byteLength > MAX_BODY_BYTES) return json({ error: "request_too_large" }, 413);
    bodyBytes = new Uint8Array(raw);
  } catch {
    return json({ error: "invalid_request_body" }, 400);
  }

  let input: AgUiRunInput;
  try {
    input = JSON.parse(new TextDecoder().decode(bodyBytes)) as AgUiRunInput;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const instructions = extractLatestUserText(input);
  if (!instructions) return json({ error: "latest_user_message_required" }, 400);
  if (instructions.length > MAX_MESSAGE_CHARS) return json({ error: "message_too_long", max_chars: MAX_MESSAGE_CHARS }, 413);

  const threadId = typeof input.threadId === "string" && input.threadId.length <= 160
    ? input.threadId
    : crypto.randomUUID();
  const runId = typeof input.runId === "string" && input.runId.length <= 160
    ? input.runId
    : crypto.randomUUID();
  const idempotencyKey = await makeIdempotencyKey(threadId, runId);

  // OpenBot is a trusted, server-to-server caller. The fixed owner mapping prevents
  // a caller from choosing another ZORE tenant by putting owner_id in the request.
  const { data: manager, error: managerError } = await db
    .from("office_employees")
    .select("idx,name")
    .eq("owner_id", ownerId)
    .eq("idx", 1)
    .maybeSingle();

  if (managerError || !manager) {
    console.error("OpenBot bridge could not resolve the configured ZORE manager.", managerError?.message);
    return json({ error: "zore_manager_unavailable" }, 503);
  }

  const { data: profile, error: profileError } = await db
    .from("office_employee_ai_profiles")
    .select("enabled,provider,model")
    .eq("owner_id", ownerId)
    .eq("employee_idx", 1)
    .maybeSingle();

  if (profileError || profile?.enabled !== true || profile?.provider !== "gemini" || !profile?.model) {
    console.error("OpenBot bridge manager AI profile is disabled or unsupported.", profileError?.message);
    return json({ error: "zore_manager_ai_profile_unavailable" }, 503);
  }

  const { data: existing, error: lookupError } = await db
    .from("office_tasks")
    .select("id,status")
    .eq("owner_id", ownerId)
    .ilike("handoff_context", "%" + idempotencyKey + "%")
    .limit(1)
    .maybeSingle();

  if (lookupError) {
    console.error("OpenBot bridge idempotency lookup failed.", lookupError.message);
    return json({ error: "task_lookup_failed" }, 503);
  }

  let taskId = existing?.id as string | undefined;
  let taskStatus = existing?.status as string | undefined;

  if (!taskId) {
    const firstLine = instructions.split(/\r?\n/, 1)[0].trim();
    const title = ("OpenBot: " + (firstLine || "Tugas baru")).slice(0, 200);
    const handoffContext = JSON.stringify({
      source: "openbot",
      protocol: "ag-ui",
      thread_id: threadId,
      run_id: runId,
      idempotency_key: idempotencyKey,
    });

    const { data: task, error: insertError } = await db
      .from("office_tasks")
      .insert({
        owner_id: ownerId,
        employee_idx: 1,
        title,
        instructions,
        est_minutes: 5,
        status: "queued",
        progress: 0,
        progress_kind: "ai_generated",
        stage_order: 0,
        handoff_context: handoffContext,
      })
      .select("id,status")
      .single();

    if (insertError || !task) {
      console.error("OpenBot bridge could not enqueue the ZORE task.", insertError?.message);
      return json({ error: "task_enqueue_failed" }, 503);
    }
    taskId = task.id;
    taskStatus = task.status;
  }

  const reply = [
    "Tugas berhasil diterima oleh ZORE AI melalui OpenBot.",
    "Creative Manager akan menyusun tahapan dan meneruskan pekerjaan kepada karyawan spesialis yang sesuai.",
    "Status awal: " + (taskStatus || "queued") + ".",
    "ID tugas ZORE: " + taskId + ".",
    "Lihat progres dan hasil lengkap pada dashboard ZORE AI.",
  ].join("\n");

  return streamEvents(threadId, runId, reply);
});
