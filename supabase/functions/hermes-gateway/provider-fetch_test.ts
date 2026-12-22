import { assertEquals, assertInstanceOf } from "jsr:@std/assert@1";
import { fetchUpstream } from "./provider-fetch.ts";

Deno.test("fetchUpstream returns successful upstream response", async () => {
  const response = await fetchUpstream("https://provider.test", {}, 1000, () => {
    throw new Error("failure callback must not run");
  }, async () => new Response("ok", { status: 200 }));
  assertInstanceOf(response, Response);
  assertEquals(await response!.text(), "ok");
});

Deno.test("fetchUpstream converts network errors to null and reports them", async () => {
  let reported: unknown;
  const response = await fetchUpstream("https://provider.test", {}, 1000, (error) => {
    reported = error;
  }, async () => { throw new TypeError("network unavailable"); });
  assertEquals(response, null);
  assertInstanceOf(reported, TypeError);
});

Deno.test("fetchUpstream aborts a stalled provider request at its timeout", async () => {
  let reported: unknown;
  const response = await fetchUpstream("https://provider.test", {}, 10, (error) => {
    reported = error;
  }, async (_input, init) => await new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  }));
  assertEquals(response, null);
  assertInstanceOf(reported, DOMException);
  assertEquals((reported as DOMException).name, "TimeoutError");
});


import { parseGoogleRetryDelaySeconds, parseRetryAfterSeconds } from "./provider-fetch.ts";

Deno.test("parseRetryAfterSeconds accepts delta seconds", () => {
  assertEquals(parseRetryAfterSeconds("12"), 12);
});

Deno.test("parseRetryAfterSeconds accepts an HTTP date", () => {
  assertEquals(parseRetryAfterSeconds("Thu, 01 Jan 1970 00:01:40 GMT", 0), 100);
});

Deno.test("parseRetryAfterSeconds rejects invalid or expired values", () => {
  assertEquals(parseRetryAfterSeconds("not-a-date", 0), null);
  assertEquals(parseRetryAfterSeconds("Thu, 01 Jan 1970 00:00:01 GMT", 0), 1);
});

Deno.test("parseGoogleRetryDelaySeconds accepts decimal duration", () => {
  assertEquals(parseGoogleRetryDelaySeconds("1.5s"), 2);
  assertEquals(parseGoogleRetryDelaySeconds("30s"), 30);
});

Deno.test("parseGoogleRetryDelaySeconds rejects unsupported values", () => {
  assertEquals(parseGoogleRetryDelaySeconds("30"), null);
  assertEquals(parseGoogleRetryDelaySeconds(""), null);
});
