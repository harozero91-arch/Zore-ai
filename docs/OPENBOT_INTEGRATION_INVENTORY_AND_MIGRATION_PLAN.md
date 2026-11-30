# ZORE AI × OpenBot — Inventory and Safe Integration Plan

**Status:** Architecture/inventory baseline recorded; migration is NOT authorized or started.  
**Inventory date:** 30 November 2026  
**Repository branch:** `feat/openbot-inspired-agent-governance`  
**ZORE Supabase project:** `qbeeohgmqoublysswagq` (ZORE AI, ap-southeast-1)  
**Separate project:** `ulaopmwiarndbnqrpiji` (Zeroai) — not interchangeable with ZORE AI.

## 1. Non-negotiable decision

OpenBot is an architectural reference and a possible future integration source, not a replacement backend.

- Do not copy or deploy the full OpenBot backend into ZORE AI.
- Do not replace, rename, or bulk-migrate ZORE's existing tables, employee identities, task statuses, task chains, reports, artifacts, or owner IDs.
- Do not create duplicate task, event, employee, conversation, approval, or artifact tables just to mirror OpenBot.
- Do not run production DDL, data backfills, destructive migrations, or permission changes as part of this inventory.
- Do not make CopilotKit Intelligence, a paid provider, or a paid hosting tier a required dependency.
- Keep ZORE's Supabase project and task lifecycle as the source of truth. Any future external agent must connect through a narrow adapter with explicit authorization.
- Never expose Supabase service-role credentials, task tokens, or provider secrets to the browser or logs.

## 2. Current repository inventory

This is based on the PR branch file tree and source files inspected on 30 November 2026.

| Area | Existing ZORE component | Current responsibility |
|---|---|---|
| Browser application | `src/main.js`, `src/virtual-office.js`, `src/virtual-office-bootstrap.js` | Application startup and virtual-office experience |
| Employee visualization | `src/employee-character-system.js`, `src/virtual-office-org-chart.js` | Employee characters, roles and organization display |
| Supabase browser client | `src/supabase.js` | Authenticated browser client using Vite public URL/anon key; safe-read retry only |
| Employee control panel | `src/virtual-office-control.js` | Owner-scoped employee/task/report/build visibility |
| Task orchestration | `supabase/functions/office-worker/index.ts` | Existing ZORE task intake, employee routing, staged execution and production handoff |
| Hermes gateway | `supabase/functions/hermes-gateway/index.ts` | Task-scoped token gateway for Hermes; stores result in ZORE reports |
| Artifact handling | `supabase/functions/office-artifact/index.ts` | Artifact-related server workflow |
| Build monitoring | `supabase/functions/office-build-monitor/index.ts`, `office-build-status/index.ts` | Build status and monitoring |
| Database changes | `supabase/migrations/*.sql` | Existing ZORE schema and policy evolution |
| CI / production workers | `.github/workflows/` | Website checks, employee workers, Blender/video and media validation |
| Web build | Vite, `package.json` | Existing frontend build; dependencies include Three.js, Babylon.js, PlayCanvas, Supabase JS, Vite and media/UI libraries |

The inspected `package.json` does not declare an OpenBot or CopilotKit backend dependency. The branch contains OpenBot-inspired architecture documentation and ZORE-owned services; this is not evidence of a deployed OpenBot runtime.

### Existing edge functions

1. `office-worker`
2. `hermes-gateway`
3. `office-artifact`
4. `office-build-monitor`
5. `office-build-status`

Do not replace these services with OpenBot equivalents without a documented capability gap, adapter contract, test plan and rollback path.

### Existing workflows

The branch contains 16 GitHub Actions workflow files, including the ZORE office/build workflows, Blender/video production, GLB/avatar audits, Hermes, Krita, Whisper, media toolchain, output-contract and final-product checks. Keep these ZORE workflows as the existing execution plane; an OpenBot connection must not create a second uncontrolled task runner.

## 3. Live database inventory — read-only snapshot

The live ZORE AI Supabase project `qbeeohgmqoublysswagq` reported 28 public tables. RLS was enabled on all 28 at inventory time. Row counts below are database-tool estimates at the time of inspection, not guarantees or data exports.

### 3.1 ZORE virtual-office/workflow domain (17 tables)

| Table | Estimated rows | Existing use / integration note |
|---|---:|---|
| `office_clock` | 0 | Office time and schedule state |
| `office_state` | 1 | Owner-level office state |
| `office_employees` | 12 | Stable employee roster; indices 0–11 must not be renumbered |
| `office_tasks` | 6 | Primary task lifecycle and employee assignment |
| `office_task_chains` | 1 | Sequential task/dependency grouping |
| `office_activity` | 852 | Existing task/employee activity timeline |
| `office_task_results` | 24 | Versioned task results |
| `office_task_artifacts` | 28 | Artifact metadata and Storage references |
| `office_reports` | 81 | Employee, technical and task reports |
| `office_build_runs` | 17 | GitHub build/deployment evidence |
| `office_employee_minds` | 12 | Employee context/personality state |
| `office_employee_ai_profiles` | 12 | Per-employee provider/model/instructions/limits/enabled profile |
| `google_drive_connections` | 0 | Google Drive connection metadata; encrypted refresh-token field |
| `hermes_task_tokens` | 140 | Hashed, task-scoped Hermes authorization records |
| `office_innovation_ideas` | 3 | Employee/owner innovation proposals |
| `office_innovation_votes` | 0 | Votes associated with ideas |
| `office_innovation_comments` | 0 | Comments associated with ideas |

### 3.2 Existing studio/agent domain in the same project (11 tables)

These tables are already in the same ZORE AI project and must not be silently dropped or treated as an external OpenBot schema.

| Table | Estimated rows | Existing use / integration note |
|---|---:|---|
| `company_settings` | 0 | Owner/company settings |
| `ai_employees` | 0 | Separate UUID-based AI employee roster |
| `studio_projects` | 0 | Studio project records |
| `studio_tasks` | 0 | Studio task records; distinct from `office_tasks` |
| `ai_conversations` | 28 | AI conversation headers |
| `ai_messages` | 55 | Conversation messages |
| `ai_employee_memories` | 0 | UUID employee memory records |
| `studio_activity_logs` | 0 | Studio activity history |
| `studio_character_states` | 1 | Studio character state |
| `task_results` | 0 | Studio task result records; distinct from `office_task_results` |
| `employee_reports` | 0 | Studio employee reports; distinct from `office_reports` |

**Important:** `ai_employees` / `studio_tasks` and `office_employees` / `office_tasks` are separate existing domains with different identifiers and relationships. No automatic cross-copy or implicit identity mapping is allowed. The separate Supabase project named Zeroai (`ulaopmwiarndbnqrpiji`) is also a different project and must not be merged into this inventory.

### 3.3 Existing employee and task contracts

- ZORE has 12 stable roster entries, indexed 0–11. Employee index 0 is the owner/CEO and is not a normal task assignee. Do not renumber existing employees.
- `office_employee_ai_profiles` stores the configured provider, model, instructions, temperature, output-token limit and enabled flag. The current worker has a fail-closed Gemini profile validator; other providers require a real adapter before they can be enabled.
- `office_tasks` is the primary task lifecycle. Its current statuses are `queued`, `in_progress`, `submitted`, `revision`, `approved`, and `failed`. Do not import a second status vocabulary without a compatibility plan.
- `office_tasks.progress_kind` distinguishes simulated from AI-generated progress. A simulated animation or claim is not evidence of real agent execution.
- Task-chain, report, result, artifact and build records already exist. Prefer mapping to these records over creating OpenBot-shaped duplicates.
- `office_activity` is the first candidate for task-stage events, subject to write-path, policy and event-schema review.
- Artifacts must be stored and verified before a task is marked delivered/completed.

## 4. Security baseline and known review items

The live Security Advisor snapshot reported:

1. **RLS enabled but no policies:** `google_drive_connections`, `hermes_task_tokens`, and `office_task_chains`. A table with RLS and no policies is default-deny for RLS-filtered roles, but grants must also be checked. A recent migration explicitly revokes direct `anon`/`authenticated` table privileges on `office_task_chains`; do not assume equivalent grant restrictions for the other two tables without verification.
2. **Five SECURITY DEFINER functions callable by authenticated users:** `office_assign_task`, `office_mark_reports_read`, `office_retry_failed_task`, `office_review_task`, and `office_sync`. Review each function body, owner checks, grants, search_path and caller need before any agent integration expands its access. Do not revoke or change them blindly; some are intended user-facing RPCs.
3. **Leaked-password protection is disabled** in Supabase Auth. This is an account security setting to review separately; it is not an OpenBot migration task.

All 28 public tables reported RLS enabled, but this is not a full authorization audit. Remaining checks include table grants, all policies and policy predicates, RPC/function privileges and bodies, triggers, Storage bucket/object policies, Edge Function authorization, token lifecycle, and owner isolation. Do not treat the RLS-enabled flag alone as proof of safety.

## 5. OpenBot capability mapping — proposed boundary, not copied code

| OpenBot-inspired capability | ZORE implementation to retain | Safe integration boundary | Not allowed |
|---|---|---|---|
| Agent/task orchestration | `office-worker`, `office_tasks`, `office_task_chains` | Adapter translates a ZORE task into an external-agent request and returns a validated result | Replacing the ZORE task queue or duplicating all tasks |
| Agent identity and roles | `office_employees`, `office_employee_minds` | Stable ZORE employee ID + role/capability mapping | Importing OpenBot employee IDs as ZORE primary identities |
| Provider/model selection | `office_employee_ai_profiles` | Provider adapter selected by validated profile | Silent provider/model fallback or paid provider by default |
| Tools / MCP | Existing ZORE Edge Functions and explicitly registered tools | Allowlisted tool registry with per-role and per-task grants | Giving every agent unrestricted tools or service-role access |
| Agent UI / AG-UI-like streaming | Existing ZORE dashboard and activity timeline | Optional event adapter translating external run events into safe ZORE activity events | Replacing the virtual office or allowing UI state to become source of truth |
| Results and files | `office_task_results`, `office_task_artifacts`, `office_reports` | Validate, store and link outputs in the current ZORE artifact contract | A second unlinked artifact store or marking a URL as a verified file |
| Approvals | Existing task review/owner approval flow; verify coverage | Approval adapter that pauses the task until an owner decision | Treating external-agent approval state as ZORE approval |
| Audit | `office_activity`, build runs and reports | Persist actor, task, tool, decision and outcome without secrets | Logging raw tokens, API keys or private credentials |

## 6. Safe integration and migration plan

No database migration is included or authorized by this document. Proceed only in the following gated order.

### Gate 0 — Freeze and baseline (current phase)

- [x] Identify the correct ZORE Supabase project and separate Zeroai project.
- [x] Inventory repository entry points, 5 Edge Functions, 16 workflows and package dependencies.
- [x] Inventory the 28 public tables and confirm RLS is enabled on all 28.
- [x] Record known Security Advisor findings.
- [ ] Complete full read/write map for every table, RPC, trigger, Edge Function and Storage policy.
- [ ] Export schema-only baseline and verify a restorable backup procedure before any future DDL.
- [ ] Confirm exact upstream OpenBot repository/version/license and list only the individual capabilities proposed for reuse.

**Exit condition:** owner reviews the inventory and approves a written scope. No production changes at this gate.

### Gate 1 — Interface design without schema changes

- Define a provider-neutral adapter contract: `submitTask`, `getRunStatus`, `cancelRun` (where supported), and `collectResult`.
- Every request carries a ZORE task ID, owner scope, employee role, allowed capabilities, expiry and idempotency key.
- External agents receive only task-scoped credentials and the minimum context needed.
- Map external run IDs to existing `office_build_runs` or existing task/result metadata only where semantics fit; do not overload unrelated columns.
- Define an event mapping into `office_activity` only after confirming its current schema and write path.
- Document timeouts, retries, duplicate callbacks, cancellation, failed-run handling and artifact verification.

**Exit condition:** interface contract, threat model and test fixtures are reviewed. No database changes.

### Gate 2 — Isolated adapter proof of concept

- Implement an adapter behind a feature flag in a non-production branch/environment.
- Use mock responses first; do not require OpenBot backend deployment or paid CopilotKit services.
- Test authentication, owner isolation, least privilege, timeouts, retries, idempotency, malformed outputs, oversized outputs and secret redaction.
- Keep ZORE as task orchestrator and source of truth. The external agent is a worker, not the owner of ZORE task state.
- Store test artifacts in an isolated test location and do not write to production records.

**Exit condition:** automated tests pass and security review confirms the adapter cannot access another owner's tasks or arbitrary tools.

### Gate 3 — Optional schema extension, only if a proven gap remains

A migration may be proposed only after Gates 0–2 and explicit owner approval.

- Prefer reusing current tables and columns.
- If a new field/table is unavoidable, provide a field-level mapping, justification, owner/RLS policy, grants, indexes, retention rules and rollback.
- Use an expand–migrate–contract sequence: additive nullable fields or isolated new objects first; dual-read/write only where necessary; validate counts and referential integrity; switch reads only after parity; remove legacy structures only after a separate approval.
- Keep primary keys, owner IDs, employee indices, foreign keys and existing status semantics stable.
- Do not drop or rename legacy/studio tables as cleanup.
- Do not run production backfills or DDL in the same change as adapter introduction.

**Exit condition:** reviewed migration SQL, dry-run evidence, backup/restore verification, security-advisor review, rollback procedure and written approval.

### Gate 4 — Controlled canary

- Enable the adapter for one explicitly selected test task and one employee role.
- Compare ZORE and external run status, event order, artifact hashes, final output and QA result.
- Confirm retry/callback idempotency and owner approval pauses.
- Roll back by disabling the feature flag; preserve ZORE task records and artifacts.
- Expand gradually only after a documented successful canary.

### Gate 5 — General availability

- Publish operational limits, supported tools, provider costs/quotas, data retention and incident procedures.
- Maintain a kill switch and adapter health monitoring.
- Keep ZORE's current workflow functional if the external agent is offline or removed.
- Any retirement of existing ZORE services requires a separate proposal and owner approval; it is not implied by OpenBot integration.

## 7. Required tests before enabling any external agent

- Cross-owner task and artifact access is denied.
- Missing/expired/revoked task token is denied.
- Agent cannot call tools outside its role/task allowlist.
- Owner approval blocks high-impact writes and resumes only after a recorded decision.
- Duplicate callback does not duplicate task completion or artifact records.
- Invalid provider/model fails closed; no silent fallback.
- Simulated progress is never reported as real AI execution.
- Failed QA keeps the task open or in revision and preserves the failure report.
- Missing or unverified artifact prevents final completion.
- External-agent outage leaves ZORE's own queue and dashboard usable.
- Secrets and raw credentials never appear in reports, activity, browser payloads or logs.

## 8. Change log and current outcome

- This inventory/plan is documentation-only.
- No OpenBot backend was copied or deployed.
- No ZORE table, row, employee identity, task state, RPC, RLS policy, Storage object or production secret was changed by this work.
- No database migration was created or executed.
- External-agent adapter implementation remains a later gated task, not a completed feature.
