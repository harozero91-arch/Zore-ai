import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { requireAiProfile } from "./employee-profile.ts";

Deno.test("accepts an explicitly enabled supported Gemini profile", () => {
  assertEquals(requireAiProfile({ enabled: true, provider: "gemini", model: "gemini-3.8-flash" }, "Nadia"), "gemini-3.8-flash");
});

Deno.test("rejects a missing profile", () => {
  assertThrows(() => requireAiProfile(undefined, "Nadia"), Error, "tidak aktif atau belum dikonfigurasi");
});

Deno.test("rejects a disabled profile", () => {
  assertThrows(() => requireAiProfile({ enabled: false, provider: "gemini", model: "gemini-3.8-flash" }, "Nadia"), Error);
});

Deno.test("rejects a missing provider instead of defaulting to Gemini", () => {
  assertThrows(() => requireAiProfile({ enabled: true, model: "gemini-3.8-flash" }, "Nadia"), Error, "Provider AI");
});

Deno.test("rejects unsupported providers", () => {
  assertThrows(() => requireAiProfile({ enabled: true, provider: "groq", model: "gemini-3.8-flash" }, "Nadia"), Error, "belum didukung");
});

Deno.test("rejects a missing model instead of using a global fallback", () => {
  assertThrows(() => requireAiProfile({ enabled: true, provider: "gemini" }, "Nadia"), Error, "Model AI");
});

Deno.test("rejects models outside the adapter allowlist", () => {
  assertThrows(() => requireAiProfile({ enabled: true, provider: "gemini", model: "gemini-pro" }, "Nadia"), Error, "belum diizinkan");
});
