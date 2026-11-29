import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function parseSse(text: string) {
  const events: Array<{ event: string; data: string }> = [];
  let event = "message";
  let data: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trim());
    else if (!line.trim() && data.length) {
      events.push({ event, data: data.join("\n") });
      event = "message";
      data = [];
    }
  }
  if (data.length) events.push({ event, data: data.join("\n") });
  return events;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);
  try {
    const payload = await req.json().catch(() => ({}));
    const spaceUrl = Deno.env.get("HF_SPACE_URL")?.replace(/\/$/, "");
    if (payload.action === "health") {
      return json({ ok: true, configured: Boolean(spaceUrl), provider: "huggingface-zero-gpu" });
    }
    if (payload.action !== "generate") return json({ ok: false, error: "Action tidak dikenal." }, 400);
    if (!spaceUrl) return json({ ok: false, error: "Hugging Face belum dikonfigurasi. Tambahkan HF_SPACE_URL pada Supabase Edge Function Secrets setelah Space dibuat." }, 503);

    const prompt = String(payload.prompt || "").trim();
    if (!prompt || prompt.length > 1200) return json({ ok: false, error: "Prompt wajib diisi dan maksimal 1.200 karakter." }, 400);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = Deno.env.get("HF_TOKEN");
    if (token) headers.Authorization = "Bearer " + token;

    const start = await fetch(spaceUrl + "/gradio_api/call/generate", {
      method: "POST", headers, body: JSON.stringify({ data: [prompt, -1] }),
      signal: AbortSignal.timeout(25000),
    });
    const startData = await start.json().catch(() => ({}));
    if (!start.ok || !startData.event_id) {
      return json({ ok: false, error: "Hugging Face Space tidak menerima pekerjaan (" + start.status + "). Periksa URL Space, status build, dan aksesnya." }, 502);
    }

    const resultResponse = await fetch(spaceUrl + "/gradio_api/call/generate/" + encodeURIComponent(startData.event_id), {
      headers: token ? { Authorization: "Bearer " + token } : {},
      signal: AbortSignal.timeout(115000),
    });
    if (!resultResponse.ok) return json({ ok: false, error: "Gagal mengambil hasil dari Hugging Face (" + resultResponse.status + ")." }, 502);
    const sseText = await resultResponse.text();
    const events = parseSse(sseText);
    const failed = events.find((item) => item.event === "error");
    if (failed) return json({ ok: false, error: failed.data || "Proses FLUX gagal di Hugging Face." }, 502);
    const complete = events.find((item) => item.event === "complete");
    if (!complete) return json({ ok: false, error: "Hasil belum diterima. Space mungkin masih antre atau melewati batas waktu." }, 504);

    let resultData: any;
    try { resultData = JSON.parse(complete.data); } catch { return json({ ok: false, error: "Format hasil Hugging Face tidak valid." }, 502); }
    const imageItem = Array.isArray(resultData) ? resultData[0] : resultData;
    let imageUrl = typeof imageItem === "string" ? imageItem : imageItem?.url;
    if (!imageUrl && imageItem?.path) imageUrl = spaceUrl + "/gradio_api/file=" + encodeURIComponent(imageItem.path);
    if (!imageUrl) return json({ ok: false, error: "Space selesai tetapi tidak mengembalikan file gambar." }, 502);
    if (imageUrl.startsWith("/")) imageUrl = spaceUrl + imageUrl;
    const imageResponse = await fetch(imageUrl, {
      headers: token ? { Authorization: "Bearer " + token } : {},
      signal: AbortSignal.timeout(20000),
    });
    if (!imageResponse.ok) return json({ ok: false, error: "Tidak dapat mengunduh gambar hasil dari Space (" + imageResponse.status + ")." }, 502);
    const bytes = new Uint8Array(await imageResponse.arrayBuffer());
    if (bytes.length > 12 * 1024 * 1024) return json({ ok: false, error: "Ukuran gambar melebihi batas pengiriman 12 MB." }, 413);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return json({ ok: true, state: "completed", image_base64: btoa(binary), mime_type: imageResponse.headers.get("content-type") || "image/png", provider: "Hugging Face ZeroGPU" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Kesalahan server visual.";
    return json({ ok: false, error: message.includes("timed out") ? "Hugging Face melewati batas waktu. Coba lagi saat antrean GPU lebih sepi." : message }, 500);
  }
});
