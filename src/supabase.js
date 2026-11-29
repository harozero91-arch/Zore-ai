import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Prevent requests from hanging forever. Only retry safe read requests;
// mutations/RPC POSTs are never replayed to avoid duplicate tasks or votes.
const REQUEST_TIMEOUT_MS = 25000;
const MAX_READ_RETRIES = 2;

async function resilientFetch(input, init = {}) {
  const method = String(init.method || "GET").toUpperCase();
  const canRetry = method === "GET" || method === "HEAD";
  let lastError;

  for (let attempt = 0; attempt <= (canRetry ? MAX_READ_RETRIES : 0); attempt += 1) {
    const controller = new AbortController();
    const externalSignal = init.signal;
    let timedOut = false;
    const abortFromCaller = () => controller.abort(externalSignal.reason);
    if (externalSignal?.aborted) abortFromCaller();
    else externalSignal?.addEventListener("abort", abortFromCaller, { once: true });

    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException("Request timed out", "TimeoutError"));
    }, REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(input, { ...init, signal: controller.signal });
      const retryableStatus = [408, 500, 502, 503, 504].includes(response.status);
      if (canRetry && retryableStatus && attempt < MAX_READ_RETRIES) {
        try { await response.body?.cancel(); } catch {}
        await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      return response;
    } catch (error) {
      lastError = timedOut
        ? new Error("Layanan terlalu lama merespons (lebih dari 25 detik). Silakan coba lagi.")
        : error;
      if (externalSignal?.aborted) throw error;
      if (!canRetry || attempt >= MAX_READ_RETRIES) throw lastError;
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener("abort", abortFromCaller);
    }
  }

  throw lastError || new Error("Permintaan gagal. Silakan coba lagi.");
}

export const supabase = url && key
  ? createClient(url, key, {
      global: { fetch: resilientFetch },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;
