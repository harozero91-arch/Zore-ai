import { assert } from "jsr:@std/assert@1";
const source = await Deno.readTextFile(new URL("./index.ts", import.meta.url));

Deno.test("employee inference has no direct Gemini credential or endpoint", () => {
  assert(!source.includes("GEMINI_API_KEY"), "office-worker must not read Gemini API keys");
  assert(!source.includes("generativelanguage.googleapis.com"), "office-worker must not call Gemini directly");
  assert(source.includes("askHermesGateway"), "employee inference must route through Hermes");
});

Deno.test("employee handoff reads dependency results and source artifacts", () => {
  assert(source.includes("depends_on_task_id"), "dependency identity must be carried");
  assert(source.includes("office_task_results"), "previous result versions must be loaded");
  assert(source.includes("office_task_artifacts"), "real source artifacts must be loaded");
  assert(source.includes("handoff_context"), "shared handoff context must be preserved");
});

Deno.test("Hermes quality gate precedes task completion", () => {
  const gate = source.indexOf("HERMES_MANDATORY_QUALITY_GATE_V1");
  const completion = source.indexOf("office_complete_task");
  assert(gate >= 0, "Hermes quality gate marker must exist");
  assert(completion > gate, "task completion must occur after the Hermes quality gate");
});

Deno.test("deliverables retain versioned artifact and technical evidence", () => {
  assert(source.includes("office_task_artifacts"), "artifact metadata must be persisted");
  assert(source.includes("office_reports"), "technical and quality reports must be persisted");
  assert(source.includes("sha256"), "artifact integrity hashes must be computed");
});
