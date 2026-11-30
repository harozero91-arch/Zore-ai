export type AgUiRunInput = {
  threadId?: string;
  runId?: string;
  messages?: Array<{
    id?: string;
    role?: string;
    content?: string | Array<{ type?: string; text?: string }>;
  }>;
};

export function extractLatestUserText(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const messages = (input as AgUiRunInput).messages;
  if (!Array.isArray(messages)) return "";

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== "user") continue;

    if (typeof message.content === "string") return message.content.trim();
    if (Array.isArray(message.content)) {
      return message.content
        .filter((part) => part && typeof part.text === "string")
        .map((part) => part.text ?? "")
        .join("\n")
        .trim();
    }
  }
  return "";
}

export function constantTimeEqual(actual: string, expected: string): boolean {
  const actualBytes = new TextEncoder().encode(actual);
  const expectedBytes = new TextEncoder().encode(expected);
  let difference = actualBytes.length ^ expectedBytes.length;
  const length = Math.max(actualBytes.length, expectedBytes.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (actualBytes[index] ?? 0) ^ (expectedBytes[index] ?? 0);
  }
  return difference === 0;
}

export function bearerTokenMatches(header: string | null, expected: string): boolean {
  if (!header || !expected) return false;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return Boolean(match && constantTimeEqual(match[1], expected));
}

export function aguiEventsToSse(events: Array<Record<string, unknown>>): string {
  return events.map((event) => "data: " + JSON.stringify(event) + "\n\n").join("");
}

export async function makeIdempotencyKey(threadId: string, runId: string): Promise<string> {
  const bytes = new TextEncoder().encode(threadId + "\n" + runId);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
