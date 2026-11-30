import { createClient } from "npm:@supabase/supabase-js@2";
import { fetchUpstream } from "./provider-fetch.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const geminiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
const groqKey = Deno.env.get("GROQ_API_KEY") ?? "";
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extraHeaders } });

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "GET" && new URL(req.url).pathname.endsWith("/health")) {
    return json({ service: "zore-hermes-multi-provider-gateway", status: "ready", auth: "task-scoped-token", providers: { gemini: Boolean(geminiKey), groq: Boolean(groqKey) } });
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
    const output = String(callback?.output ?? "").slice(0, 25000);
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
      kind: "hermes_result", body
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
  // Provider routing is explicit: mentioning Groq in task text must never change providers. Gemini is the default.
  const wantsGroq = payload.provider === "groq";
  if (wantsGroq) {
    if (!groqKey) return json({ error: { message: "Groq diminta oleh tugas, tetapi secret GROQ_API_KEY belum dipasang di Supabase Edge Function Secrets." }, provider: "groq" }, 503);
    const groqModel = "openai/gpt-oss-20b";
    const groqMessages = messages
      .filter((m: any) => ["system", "developer", "user", "assistant"].includes(m.role))
      .map((m: any) => ({ role: m.role === "developer" ? "system" : m.role, content: toText(m.content).slice(0, 24000) }))
      .filter((m: any) => m.content.trim());
    const groqInputChars = groqMessages.reduce((sum: number, message: any) => sum + message.content.length, 0);
    // Stay comfortably below the observed free-tier TPM ceiling; oversized work is rejected before reaching Groq.
    if (groqInputChars > 12000) {
      return json({ error: { message: "Konteks terlalu besar untuk jalur Groq gratis; gunakan provider Gemini.", type: "provider_input_limit" }, provider: "groq" }, 413);
    }
    const groqResponse = await fetchUpstream("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + groqKey },
      body: JSON.stringify({
        model: groqModel,
        messages: groqMessages,
        temperature: Math.max(0, Math.min(2, Number(payload.temperature ?? 0.35))),
        max_tokens: Math.max(256, Math.min(1000, Number(payload.max_tokens ?? 800)))
      }),
    }, 25000, (error) => {
      console.error("[hermes] groq_fetch_failed", { name: error?.name ?? "Error", message: String(error?.message ?? error).slice(0, 300) });
    });
    if (!groqResponse) return json({ error: { message: "Groq provider request failed or timed out", type: "upstream_unreachable" }, provider: "groq" }, 502);
    if (!groqResponse.ok) {
      const detail = (await groqResponse.text()).slice(0, 500);
      return json({ error: { message: "Groq HTTP " + groqResponse.status + ": " + detail, type: "upstream_error" }, provider: "groq" }, groqResponse.status === 429 ? 429 : 502, groqResponse.status === 429 ? { "retry-after": groqResponse.headers.get("retry-after") || "30" } : {});
    }
    const groqData: any = await groqResponse.json();
    const groqText = String(groqData?.choices?.[0]?.message?.content ?? "");
    if (!groqText.trim()) return json({ error: { message: "Groq returned no text", type: "empty_response" } }, 502);
    const id = "chatcmpl-zore-groq-" + crypto.randomUUID();
    const created = Math.floor(Date.now() / 1000);
    const result = {
      id, object: "chat.completion", created, model: groqModel,
      choices: [{ index: 0, message: { role: "assistant", content: groqText }, finish_reason: groqData?.choices?.[0]?.finish_reason ?? "stop" }],
      usage: {
        prompt_tokens: Number(groqData?.usage?.prompt_tokens ?? 0),
        completion_tokens: Number(groqData?.usage?.completion_tokens ?? 0),
        total_tokens: Number(groqData?.usage?.total_tokens ?? 0)
      }
    };
    if (payload.stream === true) {
      const chunks = [
        { id, object: "chat.completion.chunk", created, model: groqModel, choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }] },
        { id, object: "chat.completion.chunk", created, model: groqModel, choices: [{ index: 0, delta: { content: groqText }, finish_reason: null }] },
        { id, object: "chat.completion.chunk", created, model: groqModel, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }
      ];
      const body = chunks.map((chunk) => "data: " + JSON.stringify(chunk) + "\n\n").join("") + "data: [DONE]\n\n";
      return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache", "connection": "keep-alive" } });
    }
    return json(result);
  }
  if (!/^[a-zA-Z0-9._-]{2,100}$/.test(model)) return json({ error: { message: "Invalid model name" } }, 400);
  const generationConfig = {
    temperature: Math.max(0, Math.min(2, Number(payload.temperature ?? 0.35))),
    maxOutputTokens: Math.max(256, Math.min(8000, Number(payload.max_tokens ?? 4000)))
  };
  let data: any = null;
  let modelUsed = model;
  let lastUpstreamError = "";
  const models = [...new Set([model, "gemini-3.8-flash", "gemini-3.5-flash-lite"])];
  for (const candidate of models) {
    const response = await fetchUpstream(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({ systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents, generationConfig }),
    }, 20000, (error) => {
      console.error("[hermes] gemini_fetch_failed", { model: candidate, name: error?.name ?? "Error", message: String(error?.message ?? error).slice(0, 300) });
      lastUpstreamError = `Gemini ${candidate} network/timeout error: ${String(error?.message ?? error).slice(0, 300)}`;
    });
    if (!response) continue;
    if (response.ok) {
      data = await response.json();
      modelUsed = candidate;
      break;
    }
    lastUpstreamError = `Gemini ${candidate} HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`;
    if (![404, 408, 429, 500, 502, 503, 504].includes(response.status)) {
      return json({ error: { message: lastUpstreamError, type: "upstream_error" } }, response.status >= 500 ? 502 : response.status);
    }
  }
  if (!data) {
    const rateLimited = /HTTP 429/.test(lastUpstreamError);
    return json({ error: { message: "All configured Gemini fallback models failed: " + lastUpstreamError, type: rateLimited ? "rate_limit" : "upstream_error" } }, rateLimited ? 429 : 502, rateLimited ? { "retry-after": "30" } : {});
  }
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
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
