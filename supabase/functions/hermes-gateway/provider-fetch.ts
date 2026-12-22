export type FetchFailureHandler = (error: unknown) => void;

/** Fetch an upstream provider with a bounded timeout; return null for network/timeout failures. */
export async function fetchUpstream(
  input: string | URL | Request,
  init: RequestInit,
  timeoutMs: number,
  onFailure: FetchFailureHandler,
  fetchImpl: typeof fetch = fetch,
): Promise<Response | null> {
  try {
    return await fetchImpl(input, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    onFailure(error);
    return null;
  }
}


/** Parse Google's Retry-After header (delta seconds or HTTP date). */
export function parseRetryAfterSeconds(value: string | null, nowMs = Date.now()): number | null {
  if (!value) return null;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  const dateMs = Date.parse(value);
  if (Number.isFinite(dateMs)) return Math.max(1, Math.ceil((dateMs - nowMs) / 1000));
  return null;
}

/** Parse RetryInfo.retryDelay values such as "12s" or "1.5s". */
export function parseGoogleRetryDelaySeconds(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\\d+(?:\\.\\d+)?)s$/i);
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}
