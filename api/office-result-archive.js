const SUPABASE_FUNCTION_URL = "https://qbeeohgmqoublysswagq.supabase.co/functions/v1/office-result-archive";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Vary", "Authorization");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }

  const authorization = req.headers.authorization;
  const apiKey = req.headers.apikey;
  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ") || typeof apiKey !== "string") {
    return res.status(401).json({ ok: false, error: "Sesi login diperlukan." });
  }

  try {
    const upstream = await fetch(SUPABASE_FUNCTION_URL, {
      method: "POST",
      headers: {
        "Authorization": authorization,
        "apikey": apiKey,
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify(req.body ?? {}),
      cache: "no-store"
    });

    const responseText = await upstream.text();
    let payload;
    try { payload = JSON.parse(responseText); }
    catch { payload = { ok: false, error: "Layanan arsip mengirim respons yang tidak valid." }; }

    res.status(upstream.status).json(payload);
  } catch (error) {
    console.error("office-result-archive proxy failed:", error);
    res.status(502).json({ ok: false, error: "Server ZORE tidak dapat menghubungi layanan arsip." });
  }
}
