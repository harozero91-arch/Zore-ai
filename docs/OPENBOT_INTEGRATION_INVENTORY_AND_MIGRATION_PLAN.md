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


## 9. Read-only Supabase security audit — 30 November 2026

**Scope:** live project `qbeeohgmqoublysswagq`; catalog, grants, RLS policies, function ACL/definitions, triggers, Storage bucket/policies, Security Advisor and relevant Edge Function source. Queries were read-only. No production configuration, schema, rows, secrets or Storage objects were changed.

### 9.1 RLS policies and direct table grants

- All 28 public tables currently have RLS enabled.
- All existing public-table policies are scoped to `authenticated`; no public-table policy grants access to the `anon` role.
- `google_drive_connections`, `hermes_task_tokens`, and `office_task_chains` have no RLS policies. Catalog ACLs show they grant direct table access to `service_role` only, not `anon` or `authenticated`. This is consistent with their current server-only use. The Security Advisor's `rls_enabled_no_policy` notice is therefore an informational warning for these tables, not evidence that anonymous users can read them.
- **Least-privilege cleanup needed:** 14 other public tables still grant broad table privileges to `anon`: `ai_conversations`, `ai_employee_memories`, `ai_employees`, `ai_messages`, `company_settings`, `office_build_runs`, `office_employee_ai_profiles`, `office_employee_minds`, `office_innovation_comments`, `office_innovation_ideas`, `office_innovation_votes`, `office_task_artifacts`, `studio_character_states`, and `studio_projects`. Their RLS policies do not include `anon`, so RLS currently blocks row access; nevertheless, these unnecessary grants should be removed as defense-in-depth.
- `public.office_activity_id_seq` also grants `anon` sequence privileges. It should be included in the same least-privilege cleanup.
- Public-schema default privileges for objects created by both `postgres` and `supabase_admin` currently grant broad table privileges to `anon` and `authenticated`. Default function privileges also grant `EXECUTE` to `anon` and `authenticated`. This is the most important forward-looking hardening item: a future table/function could become exposed if a developer forgets to add RLS or an explicit function ACL.
- Current effective `anon` function execution is limited to `public.office_server_time()`, a stable SQL function returning only `now()`. It is not a sensitive SECURITY DEFINER routine. Keep or explicitly document this public clock endpoint; remove anonymous EXECUTE from future public functions by default.

**Recommended migration (not executed):** revoke `anon` privileges on all current public tables and sequences; change default privileges for both `postgres` and `supabase_admin` in schema `public` so future tables, sequences and functions do not automatically grant API access to `anon`; explicitly re-grant only the minimal public endpoints that are intentionally anonymous. Preserve current `authenticated` owner-scoped access and all `service_role` worker access. Test on a disposable project before production.

### 9.2 SECURITY DEFINER RPC review

The five functions flagged by Supabase Security Advisor are exposed to authenticated users intentionally as owner-facing application actions. Their current definitions were inspected:

| Function | Guard observed | Assessment |
|---|---|---|
| `office_assign_task` | Requires non-null `auth.uid()`; validates employee belongs to caller's roster; rejects employee index 0; bounds title/instructions/estimate and active queue | Owner-facing task assignment; retain authenticated execution |
| `office_mark_reports_read` | Updates only rows where `owner_id = auth.uid()` | Owner-scoped read marker; retain |
| `office_retry_failed_task` | Requires authenticated caller; task lookup and updates include caller's `owner_id`; only failed tasks | Owner-scoped retry; retain |
| `office_review_task` | Requires authenticated caller; selects task by both ID and `owner_id`; final approval requires verified Storage object and successful/not-required build, except plan stage | Owner approval gate; retain |
| `office_sync` | Rejects null `auth.uid()`; calls owner-scoped office initialization; reads/updates office state and aggregates tasks/reports/activity filtered to caller UID | Owner-scoped synchronization; retain |

These five should **not** be blindly revoked or changed to SECURITY INVOKER: the frontend uses the owner-facing RPC behavior and the functions perform guarded writes that the read-only table policies intentionally do not permit directly. Continue to test cross-owner denial and keep the fixed `search_path = public, pg_temp`. The Security Advisor warning remains valid as a review reminder because these are SECURITY DEFINER functions callable through PostgREST.

Worker-only SECURITY DEFINER functions such as `office_claim_tasks`, `office_complete_task`, `office_fail_task`, `office_start_task_chain`, `office_tick`, and `office_worker_authorized` have ACLs limited to `postgres` and/or `service_role`; they are not granted to `anon` or `authenticated` in the inspected catalog.

### 9.3 Triggers and Storage

- No triggers were returned for the `public` schema.
- Storage `objects` and `buckets` both have RLS enabled.
- The only application Storage bucket found is `zore-work-results`; it is private, has a 20 MiB file-size limit, and an allowlist of content types including image, audio, video, model, archive, code/text and PDF types.
- The application Storage policy currently grants authenticated users SELECT only when the bucket is `zore-work-results` and the first object path segment equals their `auth.uid()`. No authenticated INSERT/UPDATE/DELETE policy was found. Server-side workers use `service_role` for writes.
- `office-artifact` validates the bearer session with `auth.getUser()`, derives owner ID from the verified user (not request JSON), filters task/result/artifact records by owner, checks the object path begins with `ownerId/taskId/`, verifies stored bytes, then issues short-lived signed URLs.
- This design keeps direct browser writes disabled. Before enabling an external agent, retain the owner-prefixed path contract and ensure any adapter cannot request arbitrary Storage paths.

### 9.4 Edge Function authorization observations

| Function | Observed authorization | Audit note |
|---|---|---|
| `office-worker` | Server-only Supabase service-role client; task claiming/completion uses worker RPCs | Never expose worker endpoint secrets or service-role key to browser/agent |
| `hermes-gateway` | SHA-256 hashed task token lookup; expiry, revocation and request quota checks; compare-and-swap quota increment; result is tied to token's owner/task and token is revoked after result callback | Good task-scoped boundary; keep tokens out of reports/logs and test replay/concurrency |
| `office-artifact` | Verifies user JWT using `auth.getUser()`; owner filters on task/result; owner/task-prefixed path validation; signed URL TTL 900 seconds | Good owner boundary; preserve it |
| `office-build-status` | Verifies user JWT; queries task/result/build with authenticated owner ID | Good owner boundary; verify errors are handled consistently |
| `office-build-monitor` | Requires `x-worker-secret`; validates it through `office_worker_authorized`; RPC is service-role-only | Server-to-server endpoint; keep secret rotation and timing-safe comparison under review |

The repository does not contain `supabase/config.toml`; deployed Edge Function JWT-verification settings therefore could not be independently confirmed from source. For endpoints using their own task/worker secret or bearer-session validation, verify the deployed `verify_jwt` setting explicitly and ensure the function's own authentication check remains mandatory. This is a deployment-configuration check, not a reason to disable verification globally.

### 9.5 Security Advisor disposition

| Advisor finding | Disposition |
|---|---|
| 3 × `rls_enabled_no_policy` | No direct API grants on those three tables; keep default-deny and document server-only intent. Reassess after future role changes. |
| 5 × authenticated SECURITY DEFINER | Reviewed as intentional owner RPCs with explicit UID/owner checks; preserve and regression-test rather than blindly revoke. |
| Leaked-password protection disabled | Auth project setting; enable only after owner review and test of sign-in/signup UX. Not changed during this audit. |

References:
- [Supabase RLS/no-policy lint](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- [Supabase authenticated SECURITY DEFINER lint](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [Supabase leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

### 9.6 Gate decision

**Read-only audit completed; no production migration authorized or executed.**

Before an external-agent adapter can access ZORE data:
1. Review and approve a least-privilege migration for existing anonymous grants and public-schema default privileges.
2. Test that signup/login, owner RPCs, office dashboard reads, employee task assignment/review, artifact downloads and worker workflows continue to function.
3. Verify deployed Edge Function JWT settings and worker-secret rotation.
4. Add automated tests for anonymous denial, cross-owner denial, task-token expiry/replay, and Storage path traversal.
5. Only then design the adapter with no broader privileges than the existing ZORE worker.
