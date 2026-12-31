import { createClient } from "npm:@supabase/supabase-js@2";
import { fetchUpstream, parseGoogleRetryDelaySeconds, parseRetryAfterSeconds } from "./provider-fetch.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const geminiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extraHeaders } });

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "GET" && new URL(req.url).pathname.endsWith("/health")) {
    return json({ service: "zore-hermes-gemini-gateway", status: "ready", auth: "task-scoped-token", providers: { gemini: Boolean(geminiKey) } });
  }
  if (req.method !== "POST") return json({ error: { message: "Method not allowed" } }, 405);

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (token.length < 32 || token.length > 256) return json({ error: { message: "Unauthorized" } }, 401);

  const tokenHash = await sha256(token);
  const { data: grant, error: grantError } = await db.from("hermes_task_tokens")
    .select("id,owner_id,task_id,expires_at,max_requests,request_count,revoked_at")
    .eq("token_hash", tokenHash).maybeSingle();
  if (grantError || !grant || grant.revoked_at || new Date(grant.expires_at).getTime() <= Date.now() ||
      Number(grant.request_count) >= Number(grant.max_requests)) {
    return json({ error: { message: "Task token invalid, expired, revoked, or rate-limited" } }, 401);
  }
  // Atomic compare-and-swap with bounded retries. Parallel Hermes tool calls must not
  // be mistaken for a token-limit violation when another request increments first.
  let authorized = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const { data: current, error: readError } = await db.from("hermes_task_tokens")
      .select("request_count,max_requests,expires_at,revoked_at").eq("id", grant.id).maybeSingle();
    if (readError) return json({ error: { message: "Unable to verify task token quota" } }, 503, { "retry-after": "2" });
    if (!current || current.revoked_at || new Date(current.expires_at).getTime() <= Date.now())
      return json({ error: { message: "Task token expired or revoked" } }, 401);
    if (Number(current.request_count) >= Number(current.max_requests))
      return json({ error: { message: "Task token request limit reached; request a fresh task token" } }, 429, { "retry-after": "30" });
    const { data: incremented, error: incrementError } = await db.from("hermes_task_tokens")
      .update({ request_count: Number(current.request_count) + 1 })
      .eq("id", grant.id).eq("request_count", current.request_count).is("revoked_at", null)
      .select("request_count").maybeSingle();
    if (incrementError) return json({ error: { message: "Unable to authorize task request" } }, 503, { "retry-after": "2" });
    if (incremented) { authorized = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
  }
  if (!authorized) return json({ error: { message: "Task token authorization is busy; retry this request" } }, 503, { "retry-after": "2" });


  const requestPath = new URL(req.url).pathname;
  if (requestPath.endsWith("/result")) {
    let callback: any;
    try { callback = await req.json(); } catch { return json({ error: { message: "Invalid callback JSON" } }, 400); }
    let output = String(callback?.output ?? "").slice(0, 25000);
    // Keep quota diagnostics concise in employee-facing reports; never expose raw provider payloads.
    if (/HTTP\\s*429|quota exceeded|resource_exhausted|rate.?limit/i.test(output)) {
      output = "Gemini API sedang mencapai batas kuota (HTTP 429). ZORE menghentikan permintaan tambahan dan menunggu jendela kuota berikutnya. Tidak ada penyedia AI alternatif yang digunakan.";
    }
    const runStatus = callback?.status === "success" ? "success" : "failed";
    if (!output.trim()) return json({ error: { message: "Hermes output is empty" } }, 400);
    const { data: task } = await db.from("office_tasks").select("employee_idx,title")
      .eq("id", grant.task_id).eq("owner_id", grant.owner_id).maybeSingle();
    if (!task) return json({ error: { message: "Task not found for this scoped token" } }, 404);
    const body = "HERMES AGENT — " + runStatus.toUpperCase() + "\\n\\n" +
      "Tugas: " + task.title + "\\n" +
      "Hasil eksekusi Hermes (runner sementara):\\n\\n" + output;
    const { error: reportError } = await db.from("office_reports").insert({
      owner_id: grant.owner_id, task_id: grant.task_id, employee_idx: task.employee_idx,
      kind: "technical", body
    });
    if (reportError) return json({ error: { message: "Could not save Hermes result: " + reportError.message } }, 500);
    await db.from("hermes_task_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", grant.id);
    return json({ ok: true, task_id: grant.task_id, report: "saved", token_revoked: true });
  }
  let payload: any;
  try { payload = await req.json(); } catch { return json({ error: { message: "Invalid JSON body" } }, 400); }
  const messages = Array.isArray(payload?.messages) ? payload.messages : [];
  if (!messages.length || messages.length > 24) return json({ error: { message: "messages must contain 1-24 entries" } }, 400);
  const toText = (content: any) => typeof content === "string" ? content : Array.isArray(content)
    ? content.filter((part: any) => part?.type === "text").map((part: any) => String(part.text ?? "")).join("\n") : "";
  const system = messages.filter((m: any) => m.role === "system" || m.role === "developer").map((m: any) => toText(m.content)).join("\n\n").slice(0, 12000);
  const contents = messages.filter((m: any) => ["user", "assistant"].includes(m.role)).map((m: any) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: toText(m.content).slice(0, 24000) }]
  })).filter((m: any) => m.parts[0].text.trim());
  if (!contents.length) return json({ error: { message: "No supported user/assistant text messages" } }, 400);
  const promptSize = contents.reduce((n: number, m: any) => n + m.parts[0].text.length, 0);
  if (promptSize > 40000) return json({ error: { message: "Prompt exceeds 40,000 characters" } }, 413);

  const model = String(payload.model || "gemini-3.8-flash").replace(/^models\//, "");
  // Groq is intentionally disabled: ZORE uses Gemini only until a real Groq runtime is configured.
  if (payload.provider === "groq") {
    return json({ error: { message: "Provider Groq tidak tersedia di ZORE. Gunakan Gemini." }, provider: "gemini", type: "provider_unavailable" }, 400);
  }
  if (!/^[a-zA-Z0-9._-]{2,100}$/.test(model)) return json({ error: { message: "Invalid model name" } }, 400);
  const generationConfig = {
    temperature: Math.max(0, Math.min(2, Number(payload.temperature ?? 0.35))),
    maxOutputTokens: Math.max(256, Math.min(8000, Number(payload.max_tokens ?? 4000)))
  };
  const useGoogleSearch = payload.google_search === true;
  let data: any = null;
  let modelUsed = model;
  let lastUpstreamError = "";
  let lastUpstreamStatus = 0;
  let quotaRetryAfterSeconds = 30;
  // Prefer the current Flash model, then the employee-selected model, then the lite fallback.
  // Deduplicate so a selected fallback is never called twice in the same pass.
  const models = [...new Set(["gemini-3.8-flash", model, "gemini-3.5-flash-lite"])];
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // Share one database quota/concurrency gate with office-self-repair.
  const gate = await db.rpc("office_gemini_acquire", { p_worker: "hermes-gateway:" + grant.task_id });
  if (gate.error) {
    console.error("[hermes] gemini_quota_gate_error", gate.error.message);
    return json({ error: { message: "Gemini quota manager tidak dapat diperiksa; permintaan ditahan agar tidak membanjiri API.", type: "quota_gate_unavailable" } }, 503, { "retry-after": "5" });
  }
  if (!gate.data?.granted) {
    const retryAt = gate.data?.retry_at ? new Date(gate.data.retry_at).getTime() : Date.now() + 15000;
    const retrySeconds = Math.max(5, Math.min(86400, Math.ceil((retryAt - Date.now()) / 1000)));
    return json({ error: { message: "Antrean Gemini sedang dibatasi (" + String(gate.data?.reason || "busy") + "). Coba lagi setelah jeda yang disarankan.", type: "rate_limit", retry_after_seconds: retrySeconds } }, 429, { "retry-after": String(retrySeconds) });
  }

  try {
  for (const candidate of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetchUpstream(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": geminiKey },
        body: JSON.stringify({ systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents, generationConfig, ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}) }),
      }, 25000, (error: unknown) => {
        const errorName = error instanceof Error ? error.name : "Error";
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error("[hermes] gemini_fetch_failed", { model: candidate, attempt: attempt + 1, name: errorName, message: errorMessage.slice(0, 300) });
        lastUpstreamError = `Gemini ${candidate} network/timeout error: ${errorMessage.slice(0, 300)}`;
        lastUpstreamStatus = 0;
      });
      if (!response) {
        if (attempt === 0) { await wait(900); continue; }
        break;
      }
      if (response.ok) {
        data = await response.json();
        modelUsed = candidate;
        break;
      }
      lastUpstreamStatus = response.status;
      const upstreamText = await response.text();
      let upstreamBody: any = {};
      try { upstreamBody = JSON.parse(upstreamText); } catch {}
      lastUpstreamError = `Gemini ${candidate} HTTP ${response.status}: ${(upstreamBody?.error?.message || upstreamText).slice(0, 500)}`;
      if (response.status === 429) {
        // A project quota limit usually affects every model using the same API key.
        // Do not fan out into more Gemini calls; respect Google's suggested retry delay.
        const headerSeconds = parseRetryAfterSeconds(response.headers.get("retry-after"));
        const detail = (upstreamBody?.error?.details || []).find((item: any) => item?.retryDelay || item?.retry_delay);
        const parsedSeconds = parseGoogleRetryDelaySeconds(detail?.retryDelay || detail?.retry_delay);
        quotaRetryAfterSeconds = Math.max(5, Math.min(86400, headerSeconds ?? parsedSeconds ?? 30));
        break;
      }
      if (![404, 408, 500, 502, 503, 504].includes(response.status)) {
        return json({ error: { message: lastUpstreamError, type: "upstream_error" } }, response.status >= 500 ? 502 : response.status);
      }
      const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get("retry-after")) ?? 0;
      const retryAfter = Math.min(3000, Math.max(0, retryAfterSeconds * 1000));
      if (attempt === 0) await wait(Math.max(900, retryAfter));
    }
    if (data || lastUpstreamStatus === 429) break;
  }
  } finally {
    const release = await db.rpc("office_gemini_release", {
      p_status: lastUpstreamStatus || null,
      p_error: lastUpstreamStatus === 429 ? lastUpstreamError : null,
      p_retry_after_seconds: lastUpstreamStatus === 429 ? quotaRetryAfterSeconds : null,
    });
    if (release.error) console.error("[hermes] gemini_quota_gate_release_error", release.error.message);
  }
  if (!data) {
    const rateLimited = lastUpstreamStatus === 429;
    const unavailable = lastUpstreamStatus === 503;
    const status = rateLimited ? 429 : unavailable ? 503 : 502;
    return json({ error: { message: rateLimited ? "Kuota Gemini sedang membatasi permintaan (HTTP 429). ZORE menghentikan percobaan model tambahan dan akan menunggu jeda kuota sebelum mencoba lagi." : "All configured Gemini fallback models failed after bounded retries: " + lastUpstreamError, type: rateLimited ? "rate_limit" : unavailable ? "model_unavailable" : "upstream_error" } }, status, status === 502 ? {} : { "retry-after": rateLimited ? String(quotaRetryAfterSeconds) : "15" });
  }
  let text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
  if (useGoogleSearch) {
    const grounding = data?.candidates?.[0]?.groundingMetadata ?? data?.candidates?.[0]?.grounding_metadata ?? {};
    const queries = Array.isArray(grounding.webSearchQueries) ? grounding.webSearchQueries : [];
    const chunks = Array.isArray(grounding.groundingChunks) ? grounding.groundingChunks : [];
    const sources = [...new Map(chunks.map((chunk: any) => chunk?.web).filter((web: any) => web && typeof web.uri === "string").map((web: any) => [web.uri, { title: String(web.title || web.uri), uri: web.uri }])).values()];
    if (sources.length || queries.length) {
      text += "\\n\\n## CATATAN RISET GOOGLE SEARCH\\n" + (queries.length ? "Kueri: " + queries.join(" | ") + "\\n" : "") + (sources.length ? "Sumber Google: " + sources.map((s: any) => "[" + s.title + "](" + s.uri + ")").join("; ") : "Google tidak mengembalikan URL sumber.");
    }
  }
  if (!text) return json({ error: { message: "Gemini returned no text", type: "empty_response" } }, 502);
  const id = "chatcmpl-zore-" + crypto.randomUUID();
  const created = Math.floor(Date.now() / 1000);
  const result = {
    id, object: "chat.completion", created, model: modelUsed,
    choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }],
    usage: {
      prompt_tokens: Number(data?.usageMetadata?.promptTokenCount ?? 0),
      completion_tokens: Number(data?.usageMetadata?.candidatesTokenCount ?? 0),
      total_tokens: Number(data?.usageMetadata?.totalTokenCount ?? 0)
    }
  };
  if (payload.stream === true) {
    const chunks = [
      { id, object: "chat.completion.chunk", created, model: modelUsed, choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }] },
      { id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: { content: text }, finish_reason: null }] },
      { id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }
    ];
    const body = chunks.map((chunk) => "data: " + JSON.stringify(chunk) + "\n\n").join("") + "data: [DONE]\n\n";
    return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache", "connection": "keep-alive" } });
  }
  return json(result);
});
