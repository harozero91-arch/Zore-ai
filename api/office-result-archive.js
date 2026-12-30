const DEFAULT_SUPABASE_URL = "https://qbeeohgmqoublysswagq.supabase.co";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Vary", "Authorization");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, code: "METHOD_NOT_ALLOWED", error: "Method not allowed." });
  }

  const authorization = req.headers.authorization;
  const requestApiKey = req.headers.apikey;
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({ ok: false, code: "AUTH_REQUIRED", error: "Sesi login diperlukan." });
  }
  if (!anonKey || typeof requestApiKey !== "string" || requestApiKey !== anonKey) {
    return res.status(401).json({ ok: false, code: "INVALID_API_KEY", error: "Kunci API publik tidak valid." });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const endpoint = supabaseUrl.replace(/\/$/, "") + "/functions/v1/office-result-archive";
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Authorization": authorization,
        "apikey": anonKey,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify(req.body ?? {}),
      cache: "no-store",
      signal: controller.signal,
    });
    const responseText = await upstream.text();
    let payload;
    try {
      payload = JSON.parse(responseText);
    } catch {
      console.error("office-result-archive upstream returned non-JSON", { status: upstream.status });
      return res.status(502).json({
        ok: false, code: "UPSTREAM_INVALID_RESPONSE",
        error: "Supabase mengirim respons yang tidak dapat dibaca.",
      });
    }
    return res.status(upstream.status).json(payload);
  } catch (error) {
    const timedOut = error?.name === "AbortError";
    console.error("office-result-archive proxy failed", { name: error?.name, timedOut });
    return res.status(timedOut ? 504 : 502).json({
      ok: false,
      code: timedOut ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNREACHABLE",
      error: timedOut
        ? "Supabase terlalu lama merespons. Coba perbarui arsip."
        : "Server ZORE tidak dapat menghubungi layanan arsip Supabase.",
    });
  } finally {
    clearTimeout(timeout);
  }
}
