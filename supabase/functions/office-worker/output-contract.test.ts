import { assertEquals } from "jsr:@std/assert@1";
import { buildRequestSpec, requestSpecFor } from "./output-contract.ts";

Deno.test("MP4 request produces source-code output, not an automatic ZIP", () => {
  const spec = buildRequestSpec({ title: "Video profil perusahaan", instructions: "Ekspor hasil akhir sebagai MP4." });
  assertEquals(spec.requested_format, "auto");
  assertEquals(spec.product_type, "kode sumber");
  assertEquals(spec.primary_extension, "md");
  assertEquals(spec.primary_content_type, "text/markdown");
});

Deno.test("GIF animation request produces source-code output, not an automatic ZIP", () => {
  const spec = buildRequestSpec({ title: "Animasi logo", instructions: "Simpan hasil sebagai animasi.gif." });
  assertEquals(spec.requested_format, "auto");
  assertEquals(spec.primary_extension, "md");
  assertEquals(spec.primary_content_type, "text/markdown");
});

Deno.test("video and animation requests without extension use source files", () => {
  for (const title of ["Pembuatan video animasi", "Buat film pendek", "Buat animasi 2D", "Buat model 3D bergerak"]) {
    const spec = buildRequestSpec({ title, instructions: "Serahkan kode sumber lengkap." });
    assertEquals(spec.requested_format, "auto");
    assertEquals(spec.product_type, "kode sumber");
    assertEquals(spec.primary_content_type, "text/markdown");
  }
});

Deno.test("application request does not require ZIP unless explicitly requested", () => {
  const spec = buildRequestSpec({ title: "Buat aplikasi inventaris", instructions: "Serahkan source code." });
  assertEquals(spec.requested_format, "auto");
  assertEquals(spec.primary_content_type, "text/markdown");
});

Deno.test("explicit ZIP request remains ZIP", () => {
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

Deno.test("legacy stored MP4 handoff is migrated to source files", () => {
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
  assertEquals(spec.requested_format, "auto");
  assertEquals(spec.product_type, "kode sumber");
  assertEquals(spec.primary_extension, "md");
  assertEquals(spec.primary_content_type, "text/markdown");
  assertEquals(spec.final_filename, "video-iklan-lama.md");
});

Deno.test("legacy inferred ZIP handoff for video is migrated, but explicit ZIP stays", () => {
  const spec = requestSpecFor({
    title: "Video iklan lama",
    instructions: "Hasilkan video",
    handoff_context: JSON.stringify({
      schema_version: 1,
      original_title: "Video iklan lama",
      original_instructions: "Hasilkan video",
      requested_format: "zip",
      product_type: "paket source code",
      primary_extension: "zip",
      primary_content_type: "application/zip",
      final_filename: "video-iklan-lama.zip"
    })
  });
  assertEquals(spec.requested_format, "auto");
  assertEquals(spec.primary_extension, "md");
});

Deno.test("explicit ZIP is preserved in a stored handoff", () => {
  const spec = requestSpecFor({
    title: "Aplikasi inventaris",
    instructions: "Buat ZIP",
    handoff_context: JSON.stringify({
      schema_version: 1,
      original_title: "Aplikasi inventaris",
      original_instructions: "Buat ZIP",
      requested_format: "zip",
      primary_extension: "zip",
      primary_content_type: "application/zip",
      final_filename: "aplikasi.zip"
    })
  });
  assertEquals(spec.requested_format, "zip");
  assertEquals(spec.primary_extension, "zip");
});
