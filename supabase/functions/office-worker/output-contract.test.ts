import { assertEquals } from "jsr:@std/assert@1";
import { buildRequestSpec, requestSpecFor } from "./output-contract.ts";

Deno.test("explicit MP4 request becomes a source-code ZIP package", () => {
  const spec = buildRequestSpec({ title: "Video profil perusahaan", instructions: "Ekspor hasil akhir sebagai MP4." });
  assertEquals(spec.requested_format, "zip");
  assertEquals(spec.product_type, "paket source code");
  assertEquals(spec.primary_extension, "zip");
  assertEquals(spec.primary_content_type, "application/zip");
  assertEquals(spec.final_filename.endsWith(".zip"), true);
});

Deno.test("application request selects ZIP archive", () => {
  const spec = buildRequestSpec({ title: "Buat aplikasi inventaris", instructions: "Serahkan source code dalam ZIP." });
  assertEquals(spec.requested_format, "zip");
  assertEquals(spec.primary_content_type, "application/zip");
});

Deno.test("image request selects PNG", () => {
  const spec = buildRequestSpec({ title: "Buat ilustrasi PNG", instructions: "Hasil utama harus .png." });
  assertEquals(spec.requested_format, "png");
  assertEquals(spec.primary_content_type, "image/png");
});

Deno.test("document request selects PDF", () => {
  const spec = buildRequestSpec({ title: "Buat laporan", instructions: "Kirim dokumen dalam format PDF." });
  assertEquals(spec.requested_format, "pdf");
  assertEquals(spec.primary_content_type, "application/pdf");
});

Deno.test("audio request selects WAV when specified", () => {
  const spec = buildRequestSpec({ title: "Buat audio narasi", instructions: "Ekspor WAV." });
  assertEquals(spec.requested_format, "wav");
  assertEquals(spec.primary_content_type, "audio/wav");
});

Deno.test("video category without explicit extension also selects source ZIP", () => {
  const spec = buildRequestSpec({ title: "Pembuatan video animasi", instructions: "Buat animasi singkat." });
  assertEquals(spec.requested_format, "zip");
  assertEquals(spec.primary_content_type, "application/zip");
});

Deno.test("legacy stored MP4 handoff is normalized to source ZIP", () => {
  const spec = requestSpecFor({
    title: "Video iklan lama",
    instructions: "Hasilkan MP4",
    handoff_context: JSON.stringify({
      schema_version: 1,
      requested_format: "mp4",
      product_type: "video",
      primary_extension: "mp4",
      primary_content_type: "video/mp4",
      final_filename: "iklan-lama.mp4"
    })
  });
  assertEquals(spec.requested_format, "zip");
  assertEquals(spec.product_type, "paket source code");
  assertEquals(spec.primary_extension, "zip");
  assertEquals(spec.primary_content_type, "application/zip");
  assertEquals(spec.final_filename, "iklan-lama.zip");
});
