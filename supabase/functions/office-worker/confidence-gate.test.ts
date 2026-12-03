import { applyEvidenceBasedConfidenceGate } from "./confidence-gate.ts";

Deno.test("low confidence becomes medium only after evidence-backed source audit", () => {
  const result = applyEvidenceBasedConfidenceGate({
    requiresSourceDeliverable: true,
    sourceFilesValid: true,
    auditReportReceived: true,
    reportStatus: "completed",
    confidence: "low",
    unresolvedIssues: 0,
    steps: [{ result: "Source reviewed and criteria satisfied", evidence: ["src/main.py"] }],
    sourcePaths: ["src/main.py"]
  });
  if (!result.promoted || result.confidence !== "medium") {
    throw new Error("Expected evidence-backed promotion to medium");
  }
});

Deno.test("low confidence remains blocked when audit has no source evidence", () => {
  const result = applyEvidenceBasedConfidenceGate({
    requiresSourceDeliverable: true,
    sourceFilesValid: true,
    auditReportReceived: true,
    reportStatus: "completed",
    confidence: "low",
    unresolvedIssues: 0,
    steps: [{ result: "Reviewed", evidence: ["general review"] }],
    sourcePaths: ["src/main.py"]
  });
  if (result.promoted || result.confidence !== "low") {
    throw new Error("Must not promote without evidence tied to a submitted file");
  }
});

Deno.test("low confidence remains blocked when unresolved issues exist", () => {
  const result = applyEvidenceBasedConfidenceGate({
    requiresSourceDeliverable: true,
    sourceFilesValid: true,
    auditReportReceived: true,
    reportStatus: "completed",
    confidence: "low",
    unresolvedIssues: 1,
    steps: [{ result: "Reviewed", evidence: ["src/main.py"] }],
    sourcePaths: ["src/main.py"]
  });
  if (result.promoted) throw new Error("Must not promote with unresolved issues");
});

Deno.test("low confidence remains blocked when audit did not return a report", () => {
  const result = applyEvidenceBasedConfidenceGate({
    requiresSourceDeliverable: true,
    sourceFilesValid: true,
    auditReportReceived: false,
    reportStatus: "completed",
    confidence: "low",
    unresolvedIssues: 0,
    steps: [{ result: "Reviewed", evidence: ["src/main.py"] }],
    sourcePaths: ["src/main.py"]
  });
  if (result.promoted) throw new Error("Must not promote without an audit report");
});

Deno.test("high confidence is never assigned by the normalizer", () => {
  const result = applyEvidenceBasedConfidenceGate({
    requiresSourceDeliverable: true,
    sourceFilesValid: true,
    auditReportReceived: true,
    reportStatus: "completed",
    confidence: "low",
    unresolvedIssues: 0,
    steps: [{ result: "Reviewed", evidence: ["src/main.py"] }],
    sourcePaths: ["src/main.py"]
  });
  if (result.confidence === "high") throw new Error("Normalizer must never assign high confidence");
});
