# ZORE AI — OpenBot-Inspired Agent Architecture

## Decision

Use CopilotKit OpenBot as an architectural reference, not as a drop-in replacement for ZORE AI.

- Keep the existing ZORE AI application, virtual office, employee-character system, Supabase integration, and Vercel deployment.
- Do not copy OpenBot's full backend or replace ZORE's data model before an inventory and migration plan exist.
- Do not make CopilotKit Intelligence a required dependency. The OpenBot application template is MIT-licensed, but CopilotKit Intelligence is separately licensed; production use may introduce licensing or hosting costs.
- Keep provider/model selection configurable. A provider is not assumed to be free; only use a paid API when the owner explicitly configures and approves it.

## Target architecture

```text
Owner / ZORE dashboard
        |
        v
Task intake + approval gate
        |
        v
Task Orchestrator
  |       |        |
  v       v        v
Research Creative Engineering / QA
Agent    Agent     Agent
  |       |        |
  +-------+--------+
          |
          v
Shared task state + artifact store (Supabase)
          |
          v
QA review -> Owner approval -> Delivery
```

The virtual office is the visualization of this workflow. It must not be the source of truth for task status.

## OpenBot patterns to adopt

1. **Agent adapter boundary (AG-UI-inspired):** each specialist exposes a consistent task interface. ZORE can later connect external agents through an adapter without tying employee identity to a specific model vendor.
2. **Tool boundary (MCP-inspired):** tools are registered by capability and granted to roles. Agents must not gain every tool by default.
3. **Governed actions:** classify operations as read, draft, or write. Reading and drafting may run within granted scope; external publishing, spending, deleting, sending messages, changing production data, or deploying require owner approval.
4. **Audit trail:** record who/which agent requested an action, task ID, tool, decision, timestamp, and outcome. Never put API keys, passwords, or secret values in logs.
5. **Human handoff:** an agent must pause and ask for help when credentials, 2FA, ambiguous instructions, or an approval boundary is reached.
6. **Isolated workspaces:** browser/file execution should eventually be isolated per agent or task. Do not expose a shared browser profile or private files to every employee.
7. **Live progress:** stream task-stage events to the dashboard; do not invent progress or mark a task complete before its output is stored and checked.

## ZORE employee workflow

Every task follows these stages:

1. **Intake:** save the original request and acceptance criteria.
2. **Triage:** coordinator classifies the task, risk, deliverables, and required skills.
3. **Assignment:** choose the employee by verified skill and role, not by personality alone.
4. **Plan:** assigned employee creates steps, dependencies, and expected artifacts.
5. **Execution:** work is performed in small stages; each stage emits a status and artifact reference.
6. **Peer review:** QA checks completeness, correctness, format, and technical validity.
7. **Rework:** failed checks return to the responsible specialist with specific defects.
8. **Owner approval:** required for high-impact actions and final external publication.
9. **Delivery:** store final artifact, report, and audit summary; only then set status to completed.

Recommended task states: `queued`, `triaged`, `assigned`, `planned`, `in_progress`, `waiting_approval`, `in_review`, `rework`, `completed`, `blocked`, `cancelled`.

## Minimum event and audit contract

Each event should include:

- `event_id` (unique), `task_id`, `employee_id`, `event_type`
- `stage`, `status`, `created_at`
- `summary` (safe, human-readable)
- `artifact_id` or artifact path when an output exists
- `approval_id` and decision when approval applies

Keep detailed tool arguments and secrets out of user-facing reports. Store only the minimum safe metadata required for debugging and accountability.

## Suggested Supabase data model (migration proposal; not applied)

- `zore_tasks`: request, acceptance criteria, priority, risk, status, owner, timestamps.
- `zore_task_assignments`: task, employee, role, skill match, assignment status.
- `zore_task_events`: append-only progress and audit events.
- `zore_artifacts`: task, type, storage path, mime type, size, checksum, QA status.
- `zore_tool_grants`: employee/role, tool, allowed operation, scope, enabled.
- `zore_approvals`: task, requested action, risk, requester, decision, reviewer, timestamps.

Before creating these tables, inspect the live Supabase schema and current task-writing code. Apply Row Level Security so employees can access only the rows and artifacts needed for their role. The browser must never receive service-role credentials.

## Delivery plan

### Phase 1 — Architecture and inventory
- Map existing employee IDs, task tables, task creation/update paths, artifact storage, and authentication.
- Map existing 12 employee roles and their skills to the task workflow.
- Confirm the current deployment/build path.

### Phase 2 — Governed task foundation
- Add task-stage events and append-only audit records.
- Add role/tool permission checks at the server or database boundary, not only in browser UI.
- Add owner approval records and pause/resume behavior.

### Phase 3 — Specialist adapters
- Give each employee a stable role prompt, capability list, allowed tools, input/output contract, and QA criteria.
- Add AG-UI-compatible adapters only where an external agent actually exists and can be securely hosted.
- Preserve a provider-neutral interface.

### Phase 4 — Dashboard and virtual office
- Show the real task stage, assigned specialist, current activity, waiting approvals, blockers, and artifacts.
- Drive character activity from actual task events. Idle employees must not appear to perform work.
- Keep a readable report for employees and an optional machine-readable JSON report for integrations.

### Phase 5 — Verification
- Test permission denial, approval pause/resume, failed QA/rework, duplicate events, missing artifacts, and task recovery.
- Verify the Vercel preview and production only after successful builds and owner approval.

## Explicit non-goals for this first change

- No OpenBot service deployment.
- No new paid model, CopilotKit Intelligence subscription, or third-party account.
- No automatic external publishing, purchases, deletion, or production deployment.
- No claim that ZORE employees are autonomous until their tools, credentials, server-side permissions, and end-to-end tests are actually connected.

## Acceptance criteria

- One task can be traced from intake to delivery through persisted events.
- Every assignment has a role/skill rationale.
- Unauthorized write actions are denied server-side.
- Approval-required actions pause until the owner decides.
- QA failure creates a rework stage and preserves the failed report.
- Completion requires a stored artifact and a passing QA result.
- The dashboard and 3D office show the same persisted status.
