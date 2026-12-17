import { cinematicPresetInstruction, isBlender3DProduction, ZORE_CINEMATIC_PRESET } from "./production-presets.ts";

Deno.test("Cinematic preset defines the requested production standard", () => {
  if (ZORE_CINEMATIC_PRESET.resolution.width !== 1920) throw new Error("width must be 1920");
  if (ZORE_CINEMATIC_PRESET.resolution.height !== 1080) throw new Error("height must be 1080");
  if (ZORE_CINEMATIC_PRESET.frameRate !== 24) throw new Error("frame rate must be 24");
  if (ZORE_CINEMATIC_PRESET.renderEngine !== "BLENDER_EEVEE_NEXT") throw new Error("Eevee must be default");
  if (ZORE_CINEMATIC_PRESET.quality !== "high") throw new Error("quality must be high");
});

Deno.test("Cinematic guidance is injected for Blender and 3D tasks", () => {
  for (const task of [{title:"Buat model 3D",instructions:"blender_required=true"},{title:"Animasi 3D kota",instructions:"blender_required=true; Buat scene dan kamera"},{title:"Blender scene",instructions:"blender_required=true"}]) {
    if (!isBlender3DProduction(task)) throw new Error("3D task was not detected");
    const prompt = cinematicPresetInstruction(task);
    if (!prompt.includes("1920") || !prompt.includes("24") || !prompt.includes("Eevee")) throw new Error("Cinematic settings missing from worker prompt");
  }
});

Deno.test("Cinematic guidance is not injected into unrelated non-3D tasks", () => {
  const task = {title:"Tulis artikel",instructions:"Buat ringkasan teks"};
  if (isBlender3DProduction(task)) throw new Error("Non-3D task incorrectly detected");
  if (cinematicPresetInstruction(task) !== "") throw new Error("Unexpected preset prompt");
});

Deno.test("Character acting standards are required in 3D animation guidance", () => {
  const prompt = cinematicPresetInstruction({title:"Animasi karakter 3D",instructions:"blender_required=true; Buat adegan dengan Blender"});
  for (const requirement of ["facial rig", "kedipan alami", "eye tracking", "lip-sync", "character acting", "Kamera sinematik", "Lighting per shot", "QA wajib"]) {
    if (!prompt.toLowerCase().includes(requirement.toLowerCase())) {
      throw new Error("Missing animation skill requirement: " + requirement);
    }
  }
});

Deno.test("Living environment and cinematic atmosphere standards are required for 3D tasks", () => {
  const prompt = cinematicPresetInstruction({title:"Animasi lingkungan kota 3D",instructions:"blender_required=true; Buat scene Blender saat sore hari"});
  for (const requirement of ["LIVING ENVIRONMENT", "foreground, midground, background", "Gerak halus", "aktivitas latar", "atmosfer", "establishing shot", "QA environment"]) {
    if (!prompt.toLowerCase().includes(requirement.toLowerCase())) {
      throw new Error("Missing environment requirement: " + requirement);
    }
  }
});

import { applyEvidenceBasedConfidenceGate } from "./confidence-gate.ts";

Deno.test("Low confidence is promoted only with a completed evidence audit tied to a real source file", () => {
  const result = applyEvidenceBasedConfidenceGate({
    requiresSourceDeliverable: true,
    sourceFilesValid: true,
    auditReportReceived: true,
    reportStatus: "completed",
    confidence: "low",
    unresolvedIssues: 0,
    steps: [{ result: "Source reviewed", evidence: ["src/main.py"] }],
    sourcePaths: ["src/main.py"]
  });
  if (!result.promoted || result.confidence !== "medium") throw new Error("Expected evidence-backed medium confidence");
});

Deno.test("Low confidence remains blocked without source evidence, audit, or when issues remain", () => {
  const cases = [
    { auditReportReceived: true, unresolvedIssues: 0, evidence: ["general review"] },
    { auditReportReceived: false, unresolvedIssues: 0, evidence: ["src/main.py"] },
    { auditReportReceived: true, unresolvedIssues: 1, evidence: ["src/main.py"] }
  ];
  for (const item of cases) {
    const result = applyEvidenceBasedConfidenceGate({
      requiresSourceDeliverable: true, sourceFilesValid: true,
      auditReportReceived: item.auditReportReceived, reportStatus: "completed",
      confidence: "low", unresolvedIssues: item.unresolvedIssues,
      steps: [{ result: "Reviewed", evidence: item.evidence }],
      sourcePaths: ["src/main.py"]
    });
    if (result.promoted || result.confidence !== "low") throw new Error("Invalid confidence promotion");
  }
});
