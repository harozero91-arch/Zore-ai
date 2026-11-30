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
