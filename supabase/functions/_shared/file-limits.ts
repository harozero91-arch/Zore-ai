// Shared upload guards for the current ZORE Supabase Storage bucket.
// Keep every individual object below the live 20 MiB bucket ceiling.
export const MIB = 1024 * 1024;
// Keep a 2 MiB safety margin below the currently verified 20 MiB bucket limit.
// Raise this only after the bucket and project-wide Storage limits are confirmed at 50 MB.
export const STORAGE_OBJECT_MAX_BYTES = 18 * MIB;
export const TASK_ARTIFACT_BATCH_MAX_BYTES = 80 * MIB;
export const BUILD_MANIFEST_BATCH_MAX_BYTES = 13 * MIB;

// Do not impose arbitrary lower per-format caps that degrade employee deliverables.
// Every artifact may use the full verified per-object Storage allowance; the
// Storage ceiling remains a transport constraint, not a render-quality setting.
const LIMITS: Record<string, { max: number; label: string }> = {
  image: { max: STORAGE_OBJECT_MAX_BYTES, label: 'gambar' },
  document: { max: STORAGE_OBJECT_MAX_BYTES, label: 'dokumen' },
  audio: { max: STORAGE_OBJECT_MAX_BYTES, label: 'audio' },
  model: { max: STORAGE_OBJECT_MAX_BYTES, label: 'model 3D' },
  video: { max: STORAGE_OBJECT_MAX_BYTES, label: 'video' },
  archive: { max: STORAGE_OBJECT_MAX_BYTES, label: 'arsip proyek' },
  code: { max: STORAGE_OBJECT_MAX_BYTES, label: 'kode/sumber' },
  other: { max: STORAGE_OBJECT_MAX_BYTES, label: 'file' },
};

function category(fileName: string, contentType = '') {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const mime = contentType.split(';')[0].trim().toLowerCase();
  if (mime.startsWith('image/') || ['png','jpg','jpeg','webp','gif','svg'].includes(ext)) return 'image';
  if (mime.startsWith('audio/') || ['mp3','wav','ogg','m4a'].includes(ext)) return 'audio';
  if (mime.startsWith('video/') || ['mp4','mov','webm','mkv'].includes(ext)) return 'video';
  if (['glb','gltf','blend','obj','fbx','stl'].includes(ext) || mime.startsWith('model/')) return 'model';
  if (['zip','7z','rar','tar','gz'].includes(ext) || mime.includes('zip') || mime.includes('compressed')) return 'archive';
  if (['pdf','doc','docx','xls','xlsx','ppt','pptx','odt','ods'].includes(ext) || mime === 'application/pdf') return 'document';
  if (['html','htm','css','js','mjs','ts','tsx','jsx','py','json','xml','md','txt','csv'].includes(ext) || mime.startsWith('text/')) return 'code';
  return 'other';
}

export function artifactLimitBytes(fileName: string, contentType = '') {
  return LIMITS[category(fileName, contentType)].max;
}

export function assertArtifactSize(fileName: string, contentType: string, sizeBytes: number) {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) throw new Error('File kosong atau ukuran file tidak valid: ' + fileName);
  const group = LIMITS[category(fileName, contentType)];
  const max = Math.min(group.max, STORAGE_OBJECT_MAX_BYTES);
  if (sizeBytes > max) {
    throw new Error('File ' + fileName + ' berukuran ' + formatMiB(sizeBytes) +
      ' MiB, melebihi batas ' + group.label + ' ZORE AI (' + formatMiB(max) + ' MiB).');
  }
}

export function assertBuildManifestBatchSize(totalBytes: number) {
  if (!Number.isFinite(totalBytes) || totalBytes < 0 || totalBytes > BUILD_MANIFEST_BATCH_MAX_BYTES) {
    throw new Error('Total file untuk build manifest melebihi batas aman (' + formatMiB(BUILD_MANIFEST_BATCH_MAX_BYTES) + ' MiB) agar manifest Base64 tetap muat di Storage.');
  }
}

export function assertStorageObjectSize(fileName: string, sizeBytes: number) {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > STORAGE_OBJECT_MAX_BYTES) {
    throw new Error('Objek ' + fileName + ' melebihi batas bucket Supabase ZORE AI (' + formatMiB(STORAGE_OBJECT_MAX_BYTES) + ' MiB).');
  }
}

export function assertArtifactBatchSize(totalBytes: number) {
  if (!Number.isFinite(totalBytes) || totalBytes < 0 || totalBytes > TASK_ARTIFACT_BATCH_MAX_BYTES) {
    throw new Error('Total file hasil tugas melebihi batas aman ZORE AI (' +
      formatMiB(TASK_ARTIFACT_BATCH_MAX_BYTES) + ' MiB per kelompok unggahan).');
  }
}

export function estimateBase64Bytes(encoded: string) {
  const clean = encoded.replace(/^data:[^,]*;base64,/i, '').replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor(clean.length * 3 / 4) - padding);
}

export function formatMiB(bytes: number) {
  return (bytes / MIB).toFixed(2);
}
