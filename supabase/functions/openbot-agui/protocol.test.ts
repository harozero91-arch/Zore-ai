import {
  aguiEventsToSse,
  bearerTokenMatches,
  constantTimeEqual,
  extractLatestUserText,
  makeIdempotencyKey,
} from "./protocol.ts";

Deno.test("extracts the latest user message and ignores later assistant messages", () => {
  const text = extractLatestUserText({
    messages: [
      { role: "user", content: "Brief pertama" },
      { role: "assistant", content: "Balasan" },
      { role: "user", content: [{ type: "text", text: "Baris satu" }, { type: "text", text: "Baris dua" }] },
    ],
  });
  if (text !== "Baris satu\nBaris dua") throw new Error("Latest user message was not extracted.");
});

Deno.test("rejects missing user content", () => {
  if (extractLatestUserText({ messages: [{ role: "assistant", content: "not a user message" }] }) !== "") {
    throw new Error("Assistant content must not become a task.");
  }
});

Deno.test("compares bearer tokens and rejects wrong schemes or values", () => {
  if (!bearerTokenMatches("Bearer secret-value", "secret-value")) throw new Error("Valid bearer token rejected.");
  if (bearerTokenMatches("Basic secret-value", "secret-value")) throw new Error("Basic auth must be rejected.");
  if (bearerTokenMatches("Bearer wrong", "secret-value")) throw new Error("Wrong token must be rejected.");
  if (constantTimeEqual("same", "different")) throw new Error("Different values compared equal.");
});

Deno.test("serializes AG-UI events as separate SSE data frames", () => {
  const output = aguiEventsToSse([{ type: "RUN_STARTED", runId: "r1" }, { type: "RUN_FINISHED", runId: "r1" }]);
  if (!output.startsWith('data: {"type":"RUN_STARTED"')) throw new Error("Missing first SSE frame.");
  if (!output.includes('\n\ndata: {"type":"RUN_FINISHED"')) throw new Error("Missing second SSE frame.");
});

Deno.test("idempotency key is deterministic and does not expose thread identifiers", async () => {
  const first = await makeIdempotencyKey("thread-private", "run-123");
  const second = await makeIdempotencyKey("thread-private", "run-123");
  const different = await makeIdempotencyKey("thread-private", "run-456");
  if (first !== second || first === different || !/^[0-9a-f]{64}$/.test(first)) {
    throw new Error("Idempotency key is not deterministic and opaque.");
  }
});
