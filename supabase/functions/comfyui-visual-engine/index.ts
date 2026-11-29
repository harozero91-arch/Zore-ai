import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);
  try {
    const baseUrl = Deno.env.get("COMFYUI_BASE_URL")?.replace(/\/$/, "");
    const workflowRaw = Deno.env.get("COMFYUI_WORKFLOW_JSON");
    const promptNodeId = Deno.env.get("COMFYUI_PROMPT_NODE_ID");
    const promptInput = Deno.env.get("COMFYUI_PROMPT_INPUT") || "text";
    if (!baseUrl || !workflowRaw || !promptNodeId) {
      return json({ ok: false, error: "ComfyUI belum dikonfigurasi. Pemilik perlu mengisi COMFYUI_BASE_URL, COMFYUI_WORKFLOW_JSON, dan COMFYUI_PROMPT_NODE_ID pada Supabase Edge Function Secrets." }, 503);
    }
    const payload = await req.json();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const apiKey = Deno.env.get("COMFYUI_API_KEY");
    if (apiKey) headers.Authorization = "Bearer " + apiKey;

    if (payload.action === "start") {
      const prompt = String(payload.prompt || "").trim();
      if (!prompt || prompt.length > 4000) return json({ ok: false, error: "Prompt wajib diisi dan maksimal 4.000 karakter." }, 400);
      const workflow = JSON.parse(workflowRaw);
      const node = workflow[String(promptNodeId)];
      if (!node?.inputs || !(promptInput in node.inputs)) {
        return json({ ok: false, error: "Node prompt tidak cocok dengan workflow ComfyUI. Periksa COMFYUI_PROMPT_NODE_ID dan COMFYUI_PROMPT_INPUT." }, 500);
      }
      node.inputs[promptInput] = prompt;
      const response = await fetch(baseUrl + "/prompt", { method: "POST", headers, body: JSON.stringify({ prompt: workflow, client_id: "zore-ai" }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.prompt_id) return json({ ok: false, error: data.error?.message || data.error || "ComfyUI menolak workflow (" + response.status + ")." }, 502);
      return json({ ok: true, prompt_id: data.prompt_id, employee: String(payload.employee || "Tim kreatif ZORE AI") });
    }

    if (payload.action === "status") {
      const promptId = String(payload.prompt_id || "");
      if (!/^[a-f0-9-]{8,}$/i.test(promptId)) return json({ ok: false, error: "ID pekerjaan tidak valid." }, 400);
      const response = await fetch(baseUrl + "/history/" + encodeURIComponent(promptId), { headers });
      if (!response.ok) return json({ ok: false, error: "Tidak dapat membaca status ComfyUI (" + response.status + ")." }, 502);
      const history = await response.json();
      const job = history[promptId];
      if (!job) return json({ ok: true, state: "pending" });
      const statusText = String(job.status?.status_str || "");
      if (job.status?.completed === false && statusText === "error") return json({ ok: true, state: "failed", error: "Workflow ComfyUI melaporkan kegagalan." });
      const outputs = job.outputs || {};
      for (const output of Object.values(outputs) as any[]) {
        for (const file of (output.images || [])) {
          const params = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || "", type: file.type || "output" });
          const imageResponse = await fetch(baseUrl + "/view?" + params.toString(), { headers });
          if (!imageResponse.ok) continue;
          const bytes = new Uint8Array(await imageResponse.arrayBuffer());
          let binary = "";
          for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          const mime = imageResponse.headers.get("content-type") || "image/png";
          return json({ ok: true, state: "completed", image_base64: btoa(binary), mime_type: mime, filename: file.filename });
        }
      }
      return json({ ok: true, state: "running" });
    }
    return json({ ok: false, error: "Action tidak dikenal." }, 400);
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Kesalahan server visual." }, 500);
  }
});
