# HERMES CENTRAL WORKFLOW
## Shared Context & Deliverable Management

Status: implementation plan and source integration review; not a claim of production rollout.

## Goals

Hermes is the single coordination boundary for employee inference and every employee-to-employee handoff. Employees remain task executors with their existing identities, roles, skills, and memories. Gemini remains the only inference provider.

## Existing ZORE data model (reuse; do not duplicate)

| Responsibility | Existing source |
| --- | --- |
| Employee identity and role | `office_employees`, `office_employee_minds`, `office_employee_ai_profiles` |
| Project/task graph | `office_tasks.chain_id`, `stage_order`, `depends_on_task_id`, `handoff_context` |
| Chain lifecycle | `office_task_chains` |
| Versioned deliverables | `office_task_results.version` |
| File metadata and integrity | `office_task_artifacts` (`storage_path`, `sha256`, `size_bytes`) |
| Technical reports and audit trail | `office_reports`, `office_activity` |
| Repair/recovery | `office_task_repair_runs`, `office_worker_heartbeats` |
| Background collaboration queue | `office_ai_agent_jobs` |
| Shared Gemini concurrency/quota | `office_provider_runtime` and `office_gemini_acquire/release` |

Do not create a second employee roster, task table, artifact registry, or memory table.

## Canonical handoff contract

Every completed employee stage must produce a versioned handoff record containing:

- `schema_version: "zore.employee-handoff.v1"`
- `project_id` (when present), `chain_id`, `task_id`, `depends_on_task_id`
- `producer: { employee_idx, name, role }`
- `consumer: { employee_idx, role }` or an explicit unresolved next step
- `result: { result_id, version, summary }`
- `artifacts[]: { relative_path, storage_path, content_type, size_bytes, sha256 }`
- `technical_report` with inputs, actions, tests, evidence, decisions, issues, and next_action
- `quality_gate: { verdict, blockers, reviewed_at, reviewer: "hermes" }`
- `created_at`

The stored file bytes remain authoritative. Summaries never replace source artifacts.

## Required execution sequence

1. Router selects an eligible task only after all declared dependencies have passed.
2. Employee receives the original brief, identity/role contract, relevant project context, previous handoffs, and source artifacts.
3. Employee executes and submits a result plus technical report and real file outputs.
4. Hermes reviews the result and evidence. A missing/unavailable review is a hold, not approval.
5. On approval, persist the result version, artifact metadata/checksums, technical report, and activity event.
6. Only then mark the stage delivered and make dependent tasks eligible.
7. Next employee receives the approved handoff, exact artifact versions, and unresolved warnings.
8. QA validates the integrated deliverable; failures route to the responsible employee with a new revision version.
9. Self-Repair uses the same handoff and evidence records. It may not overwrite the prior version or mark an unverified repair complete.

## Parallel execution

Independent tasks may run in parallel only when their dependency sets do not overlap and their output paths do not collide. A join/integration task waits until all declared parent tasks are approved. Hermes records each branch's result and combines the exact approved versions. A failed branch blocks only its dependents, not unrelated branches.

## Quality and idempotency rules

- One canonical `chain_id` per workflow and stable task IDs across retries.
- One new result version per accepted revision; never overwrite historical versions.
- Handoff writes must be idempotent by task/version/result identity.
- A stage is not delivered merely because model inference returned text.
- File checksums, size, MIME, and storage reads must be verified before handoff.
- Retry/backoff must preserve the original task and handoff context.
- HTTP 429 means wait according to the shared Gemini gate; never fan out to other providers.
- Logs must include task/chain/version/employee IDs, but never API keys or task bearer tokens.

## Acceptance tests

### Sequential
- Employee A submits v1.
- Hermes approves and persists v1 plus source artifacts.
- Employee B receives A's approved v1, report, and files.
- B's input references the same result ID/version/checksum.
- QA approves or routes a revision.
- The chain closes only after the final quality gate passes.

### Parallel
- Independent branches A and B execute concurrently.
- Each branch persists independently and is reviewed by Hermes.
- Integration task C remains blocked until both A and B are approved.
- C receives both exact approved result versions and artifact manifests.
- A failure in A does not cancel unrelated B; C remains blocked until A is repaired.

### Recovery
- Duplicate callback does not create duplicate result versions or handoffs.
- Worker crash/lease expiry preserves task context and resumes from the last persisted stage.
- Gemini quota exhaustion retains queued work and respects retry timing.
- Failed quality gate creates a revision request and never advances dependents.

## Current gaps found in the audit

- Production `office-worker` was version 187 and still contained direct Gemini API access when inspected. PR #118 removes this path but had not been merged at audit time.
- Existing database contains two failed task chains and several failed/blocked repair runs. These must be investigated individually; do not reset or delete them as part of rollout.
- Existing worker source already contains dependency-context loading, artifact reads, a Hermes quality gate, technical reports, and versioned result persistence. The rollout should harden and verify this existing pipeline rather than replace it.
- Existing Supabase table row counts are environment snapshots, not employee or task targets.

## Rollout gates

1. Merge source only after required CI checks pass.
2. Deploy Hermes Gateway and Office Worker as a coordinated pair.
3. Verify worker health and ensure no direct Gemini URL/key remains in the worker runtime.
4. Run a controlled synthetic sequential test and a separate parallel DAG test.
5. Confirm result rows, artifact checksums, Hermes quality reports, and dependency gating.
6. Only then enable the workflow for ordinary employee tasks.

No production schema changes are required for the first implementation pass. Revisit schema changes only if the existing records cannot express a proven requirement.
