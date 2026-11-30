export const SUPPORTED_GEMINI_MODELS = new Set([
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
]);

export type EmployeeAiProfile = {
  enabled?: boolean | null;
  provider?: string | null;
  model?: string | null;
} | null | undefined;

/** Fail closed: an absent or incomplete profile must never inherit a global model. */
export function requireAiProfile(profile: EmployeeAiProfile, employeeName: string): string {
  if (!profile || profile.enabled !== true) {
    throw new Error(`Profil AI untuk ${employeeName} tidak aktif atau belum dikonfigurasi; tugas dihentikan tanpa menjalankan model default.`);
  }
  const provider = typeof profile.provider === "string" ? profile.provider.trim() : "";
  if (provider !== "gemini") {
    throw new Error(`Provider AI untuk ${employeeName} kosong atau belum didukung; tugas dihentikan tanpa berpindah provider.`);
  }
  const model = typeof profile.model === "string" ? profile.model.trim() : "";
  if (!SUPPORTED_GEMINI_MODELS.has(model)) {
    throw new Error(`Model AI untuk ${employeeName} kosong atau belum diizinkan oleh adapter Gemini ZORE AI.`);
  }
  return model;
}
