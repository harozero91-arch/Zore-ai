export type ConfidenceGateInput = {
  requiresSourceDeliverable: boolean;
  sourceFilesValid: boolean;
  auditReportReceived: boolean;
  reportStatus: string;
  confidence: string;
  unresolvedIssues: number;
  steps: unknown[];
  sourcePaths: string[];
};

export type ConfidenceGateResult = {
  confidence: string;
  promoted: boolean;
  reason: string;
};

/**
 * A low-confidence source deliverable may be raised only to medium when an
 * evidence audit explicitly confirms completion, there are no unresolved
 * quality issues, source files pass structural validation, and at least one
 * audit step cites a real submitted source path. This never upgrades to high.
 */
export function applyEvidenceBasedConfidenceGate(input: ConfidenceGateInput): ConfidenceGateResult {
  if (input.confidence.toLowerCase() !== "low") {
    return { confidence: input.confidence, promoted: false, reason: "confidence is not low" };
  }
  if (!input.requiresSourceDeliverable) {
    return { confidence: input.confidence, promoted: false, reason: "task has no required source deliverable" };
  }
  if (!input.sourceFilesValid) {
    return { confidence: input.confidence, promoted: false, reason: "source files did not pass validation" };
  }
  if (!input.auditReportReceived) {
    return { confidence: input.confidence, promoted: false, reason: "evidence audit did not return a report" };
  }
  if (input.reportStatus.toLowerCase() !== "completed") {
    return { confidence: input.confidence, promoted: false, reason: "evidence audit did not confirm completed status" };
  }
  if (input.unresolvedIssues !== 0) {
    return { confidence: input.confidence, promoted: false, reason: "unresolved quality issues remain" };
  }

  const paths = input.sourcePaths.filter((path) => typeof path === "string" && path.trim());
  const hasPathEvidence = input.steps.some((step: any) => {
    if (!step || typeof step !== "object" || !String(step.result || "").trim()) return false;
    const evidence = Array.isArray(step.evidence) ? step.evidence.join(" ") : String(step.evidence || "");
    return paths.some((path) => evidence.includes(path));
  });
  if (!hasPathEvidence) {
    return { confidence: input.confidence, promoted: false, reason: "audit steps do not cite a submitted source file" };
  }

  return {
    confidence: "medium",
    promoted: true,
    reason: "source validation passed; evidence audit confirmed completion, cited a submitted file, and found no unresolved issues"
  };
}
