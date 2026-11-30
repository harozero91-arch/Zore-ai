import { assertArtifactBatchSize, assertArtifactSize, assertBuildManifestBatchSize, artifactLimitBytes, estimateBase64Bytes, MIB, assertStorageObjectSize } from './file-limits.ts';

Deno.test('gambar dibatasi 10 MiB', () => {
  assertArtifactSize('storyboard.png', 'image/png', 10 * MIB);
  let rejected = false;
  try { assertArtifactSize('storyboard.png', 'image/png', 10 * MIB + 1); } catch { rejected = true; }
  if (!rejected) throw new Error('Gambar di atas 10 MiB harus ditolak.');
});

Deno.test('video dibatasi sesuai bucket aktif (18 MiB) dan model 3D 18 MiB', () => {
  assertArtifactSize('hasil.mp4', 'video/mp4', 18 * MIB);
  assertArtifactSize('scene.glb', 'model/gltf-binary', 18 * MIB);
  if (artifactLimitBytes('hasil.mp4', 'video/mp4') !== 18 * MIB) throw new Error('Batas video salah.');
  let rejected = false;
  try { assertArtifactSize('hasil.mp4', 'video/mp4', 18 * MIB + 1); } catch { rejected = true; }
  if (!rejected) throw new Error('Video di atas 18 MiB harus ditolak.');
});

Deno.test('dokumen 10 MiB dan audio 15 MiB', () => {
  assertArtifactSize('laporan.pdf', 'application/pdf', 10 * MIB);
  assertArtifactSize('narasi.wav', 'audio/wav', 15 * MIB);
});

Deno.test('batas objek Storage global tidak dapat dilewati', () => {
  let rejected = false;
  try { assertArtifactSize('hasil.mp4', 'video/mp4', 45 * MIB + 1); } catch { rejected = true; }
  if (!rejected) throw new Error('Objek di atas batas bucket harus ditolak.');
  assertStorageObjectSize('build-manifest.json', 18 * MIB);
});

Deno.test('jumlah satu kelompok unggahan dibatasi 80 MiB', () => {
  assertArtifactBatchSize(80 * MIB);
  let rejected = false;
  try { assertArtifactBatchSize(80 * MIB + 1); } catch { rejected = true; }
  if (!rejected) throw new Error('Total batch di atas 80 MiB harus ditolak.');
});

Deno.test('build manifest membatasi payload sumber ke 13 MiB', () => {
  assertBuildManifestBatchSize(13 * MIB);
  let rejected = false;
  try { assertBuildManifestBatchSize(13 * MIB + 1); } catch { rejected = true; }
  if (!rejected) throw new Error('Payload build manifest di atas 13 MiB harus ditolak.');
});

Deno.test('estimasi Base64 menghitung padding, whitespace, dan data URI', () => {
  if (estimateBase64Bytes('AQID') !== 3) throw new Error('Estimasi Base64 salah.');
  if (estimateBase64Bytes('data:application/octet-stream;base64,AQID') !== 3) throw new Error('Estimasi data URI salah.');
  if (estimateBase64Bytes('AQ I D') !== 3) throw new Error('Estimasi Base64 whitespace salah.');
});
