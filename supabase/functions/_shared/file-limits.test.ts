import { assertArtifactBatchSize, assertArtifactSize, assertBuildManifestBatchSize, artifactLimitBytes, estimateBase64Bytes, MIB, assertStorageObjectSize } from './file-limits.ts';

Deno.test('semua jenis artefak mendapat seluruh kuota objek Storage yang tersedia', () => {
  for (const [name, mime] of [
    ['storyboard.png', 'image/png'], ['laporan.pdf', 'application/pdf'],
    ['narasi.wav', 'audio/wav'], ['scene.glb', 'model/gltf-binary'],
    ['hasil.mp4', 'video/mp4'], ['project.zip', 'application/zip'],
    ['source.py', 'text/x-python'],
  ]) {
    assertArtifactSize(name, mime, 18 * MIB);
    if (artifactLimitBytes(name, mime) !== 18 * MIB) throw new Error('Batas kategori tidak memakai seluruh kuota: ' + name);
  }
  let rejected = false;
  try { assertArtifactSize('hasil.mp4', 'video/mp4', 18 * MIB + 1); } catch { rejected = true; }
  if (!rejected) throw new Error('Objek di atas batas bucket harus ditolak sebelum upload.');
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
