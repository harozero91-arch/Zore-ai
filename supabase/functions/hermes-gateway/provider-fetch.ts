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
