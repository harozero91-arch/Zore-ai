# ZORE AI — OpenBot-Inspired Agent Architecture

## Decision

> **Detailed inventory and migration gate:** See [OPENBOT_INTEGRATION_INVENTORY_AND_MIGRATION_PLAN.md](./OPENBOT_INTEGRATION_INVENTORY_AND_MIGRATION_PLAN.md) for the live 28-table inventory, repository components, security findings, adapter boundaries, and staged migration/rollback plan. This plan authorizes documentation only; it does not authorize production schema or data changes.

Use CopilotKit OpenBot as an architectural reference, not as a drop-in replacement for ZORE AI.

- Keep the existing ZORE AI application, virtual office, employee-character system, Supabase integration, and Vercel deployment.
- Do not copy OpenBot's full backend or replace ZORE's data model.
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
Existing task state + artifact store (Supabase)
          |
          v
QA review -> Owner approval -> Delivery
```

The virtual office is the visualization of this workflow. It must not be the source of truth for task status.

## Live Supabase inventory — checked 30 November 2026

Two projects are connected to the account; they must not be confused:

- **ZORE AI** project `qbeeohgmqoublysswagq`: the office/workflow project. It currently has 28 public tables, including `office_employees` (12 employee rows), `office_tasks`, `office_task_chains`, `office_activity`, `office_task_results`, `office_task_artifacts`, `office_reports`, `office_employee_minds`, and `office_employee_ai_profiles`. These tables reported RLS enabled in the inventory.
- **Zeroai** project `ulaopmwiarndbnqrpiji`: a separate company/agent project with `ai_employees`, `ai_tasks`, `ai_agent_runs`, `ai_approvals`, and related tables. Do not silently mix this schema into the ZORE AI office app.

The ZORE AI office project already has the main records needed for an initial governed workflow:

A code audit also identified and patched one worker-profile mismatch on this branch: the office worker loaded each employee's enabled flag and configured model but previously used a hard-coded Gemini model list for every request, and the manager/orchestrator path could run before the specialist-only disabled-profile check. The worker now stops when the assigned employee's AI profile is disabled, refuses non-Gemini providers until a real adapter exists, and uses only the explicitly supported Gemini model allowlist with the profile's selected model first. This avoids silently switching a configured provider/model. Current live profiles for all 12 employees are enabled and configured as provider `gemini`, model `gemini-3.8-flash`.

- `office_tasks`: employee assignment, task instructions, status, progress, attempt count, dependency, chain, and handoff context.
- `office_task_chains`: groups sequential work into a chain.
- `office_activity`: employee/task activity timeline.
- `office_task_results` and `office_task_artifacts`: versioned outputs and artifact metadata.
- `office_reports`: final, issue, revision, system, and technical reports.
- `office_build_runs`: build status, branch, commit, preview URL, and build logs metadata.
- `office_employee_ai_profiles`: model provider, model, instructions, temperature, token limit, enabled flag.
- `office_employees` and `office_employee_minds`: 12 employee identities and their internal/personality context.

Important observation: `office_tasks.progress_kind` allows both `simulated` and `ai_generated`. The UI must label these honestly. Simulated progress is not proof that an AI agent executed a real task. The workflow should use persisted AI-generated activity and actual artifact/build records before reporting work as completed.

All 28 tables in the ZORE AI project reported RLS enabled, but this inventory did not inspect every policy definition or prove that the policies are correct. Policy-level security review remains required before granting agents additional write access.

Security review of the live policy/function definitions found:
- Owner-facing SELECT policies on office tasks, employees, activity, reports, results, artifacts, minds, and AI profiles are scoped by `owner_id = auth.uid()`.
- Direct owner mutations are deliberately narrow in the inspected tables: tasks have owner-scoped insert/update/delete; AI profiles and employee minds have owner-scoped insert/update. Reports, activity, results, artifacts, and employee roster are read-only to authenticated users in the inspected policy set; service-role workers write these records.
- `office_review_task` is authenticated and checks `auth.uid()` against the task owner. `office_complete_task`, `office_claim_tasks`, `office_fail_task`, `office_start_task_chain`, and `office_worker_authorized` were granted only to service_role/postgres in the inspected function privileges.
- `office_claim_tasks` marks claimed work as `progress_kind='simulated'` while it is being processed; successful completion changes it to `ai_generated`. The dashboard should not interpret the initial 5% claim progress as completed AI work.
- Approval checks verify the current version's real Storage object and associated artifact metadata for production stages; stage 0 is treated as plan approval.

This was a read-only inspection of current policies and function definitions, not a full penetration test. Storage policies, all other RPCs, triggers, and application-level authorization still need review.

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

Map this workflow onto existing `office_tasks` states first. Its current allowed statuses are `queued`, `in_progress`, `submitted`, `revision`, `approved`, and `failed`. Do not add a competing status vocabulary without a migration and UI compatibility plan. The `progress_kind` field must distinguish simulated from AI-generated progress.

## Minimum event and audit contract

Use existing `office_activity` as the first event timeline after inspecting its write paths and policies. Each event should capture, where applicable:

- `task_id`, `employee_idx`, `kind`, `message`, `created_at`
- a clear stage/status and safe human-readable summary
- artifact reference when an output exists
- approval reference and decision when approval applies

If structured audit fields are required, add them through a reviewed migration rather than encoding security decisions only in free-form messages. Keep detailed tool arguments and secrets out of user-facing reports.

## Existing schema reuse — no duplicate tables

Do not create a second `zore_tasks`, `zore_task_events`, or `zore_artifacts` table. Reuse and extend the current ZORE AI office tables only after reviewing current frontend, edge-function, and database write paths:

- Task lifecycle: `office_tasks` + `office_task_chains`
- Event timeline: `office_activity`
- Results and artifact metadata: `office_task_results` + `office_task_artifacts`
- Employee-facing reports: `office_reports`
- Build/CI evidence: `office_build_runs`
- Role/model configuration: `office_employees` + `office_employee_ai_profiles`
- Personality/long-term context: `office_employee_minds`

Approval and tool grants need a focused gap analysis. The separate `Zeroai` project has an `ai_approvals` table, but that does not mean the ZORE AI office project has the same capability. Do not assume the projects share data or permissions.

Before any schema change, inspect all RLS policies, database functions/triggers, storage policies, and existing task-writing code. Apply authorization at the server/database boundary, not only in browser UI. The browser must never receive service-role credentials.

## Delivery plan

### Phase 1 — Architecture and inventory (partially complete)
- [x] Identify the correct ZORE AI Supabase project and distinguish it from the separate Zeroai project.
- [x] Inventory the current 12-employee, task, chain, activity, report, artifact, build, and AI-profile tables.
- [ ] Map every task create/update path, Edge Function, trigger, RLS policy, and storage policy.
- [ ] Map the 12 employee roles and their verified skills to the task workflow.

### Phase 2 — Governed task foundation
- Reuse `office_activity` for persisted task-stage events where its current design fits.
- Add structured audit/approval fields or tables only for verified gaps.
- Add role/tool permission checks at the server or database boundary.
- Add owner approval records and pause/resume behavior.

### Phase 3 — Specialist adapters
- Give each employee a stable role prompt, capability list, allowed tools, input/output contract, and QA criteria.
- Add AG-UI-compatible adapters only where an external agent actually exists and can be securely hosted.
- Preserve a provider-neutral interface.

### Phase 4 — Dashboard and virtual office
- Show the real task stage, assigned specialist, current activity, waiting approvals, blockers, and artifacts.
- Drive character activity from actual task events. Idle employees must not appear to perform work.
- Label simulated activity separately from AI-generated work.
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
