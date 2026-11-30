import { assertEquals } from "jsr:@std/assert@1";
import { buildRequestSpec, requestSpecFor } from "./output-contract.ts";

Deno.test("video request creates a source-code ZIP package", () => {
  const spec = buildRequestSpec({ title: "Video profil perusahaan", instructions: "Ekspor hasil akhir sebagai MP4." });
  assertEquals(spec.requested_format, "zip");
  assertEquals(spec.primary_extension, "zip");
  assertEquals(spec.primary_content_type, "application/zip");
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

Deno.test("format is inferred from product category when omitted", () => {
  const spec = buildRequestSpec({ title: "Pembuatan video animasi", instructions: "Buat animasi singkat." });
  assertEquals(spec.requested_format, "zip");
});

Deno.test("legacy MP4 handoff contract is normalized to source ZIP", () => {
  const legacy = {
    schema_version: 1,
    original_title: "Video lama",
    original_instructions: "MP4",
    requested_format: "mp4",
    primary_extension: "mp4",
    primary_content_type: "video/mp4",
    final_filename: "video-lama.mp4",
    product_type: "video/animasi"
  };
  const spec = requestSpecFor({
    title: "Tahap akhir",
    instructions: "Gabungkan hasil",
    handoff_context: JSON.stringify(legacy)
  });
  assertEquals(spec.requested_format, "zip");
  assertEquals(spec.primary_extension, "zip");
  assertEquals(spec.primary_content_type, "application/zip");
  assertEquals(spec.final_filename, "video-lama.zip");
  assertEquals(spec.product_type, "video/source code");
});
