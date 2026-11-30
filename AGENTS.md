# ZORE AI — Antigravity Workspace Rules

These rules apply when Google Antigravity opens this repository as a workspace.
Antigravity is an optional development assistant, not a production ZORE employee or backend runtime.

## Architecture boundaries
- Keep Gemini as ZORE's primary model provider and Hermes Gateway as the existing task orchestration path.
- Do not replace, bypass, or duplicate the existing Gemini/Hermes workflow.
- Antigravity is a human-operated coding, debugging, code-review, and test assistant inside this repository.
- Do not claim Antigravity is connected to the live ZORE task queue, Supabase worker, or 12 virtual employees unless a separately verified integration is implemented.
- Do not add an Antigravity API key, paid model provider, paid gateway, or external paid service.
- Do not create a background polling service, cron job, or server-side Antigravity worker. Antigravity does not become an always-on employee simply by opening this repository.

## Working procedure
1. Inspect the existing implementation and related files before editing. Trace the call path and current data model.
2. Preserve the existing architecture and user data. Prefer the smallest targeted change; do not rebuild the application or replace working systems.
3. For Supabase changes, inspect the current schema, migrations, RLS policies, and Edge Functions before proposing or applying changes.
4. For Gemini/Hermes changes, preserve task-scoped authorization, bounded retries/timeouts, and explicit failure states. Never expose service-role keys, worker secrets, Gemini keys, or task tokens.
5. Do not mark work complete based only on a report. Verify the actual source files, tests, build output, and relevant runtime evidence.
6. Run the narrowest relevant tests first, then the project build when practical. Clearly label tests that were not run.
7. Never fabricate logs, test results, deployed versions, generated artifacts, or successful execution.
8. Avoid unnecessary dependencies, storage growth, and paid services.

## Source deliverable contract
- When asked to create or modify a file, provide its complete source content, not an excerpt or a claim that it was created.
- Keep paths and filenames stable unless a change is required.
- Do not replace source deliverables with summaries, screenshots, or reports.
- If a file cannot be completed or verified, state exactly what is missing and leave the task partial or blocked.

## Collaboration with the 12 ZORE employees
- Treat employee roles and task assignments as defined by the existing ZORE data and code; do not hard-code a second roster in a new subsystem.
- Antigravity may assist a human owner with implementation and review. It must not impersonate an employee, alter employee status, or write task completion records unless an explicit, authenticated integration is later designed and tested.
- Keep the current mobile-responsive web application and existing production workflow intact.

## Security
- Never commit secrets or local credential files.
- Do not add `.env`, `.env.local`, OAuth client secrets, personal access tokens, or Supabase service-role credentials to Git.
- Prefer local authenticated tools already supported by the user's Antigravity installation. Any new MCP server must be reviewed for permissions and data access before enabling it.
- Keep MCP tool permissions in Ask/approval mode unless the owner explicitly chooses otherwise.

## Expected behavior
When working in this repository, explain the intended change, inspect relevant code, implement narrowly, run available checks, and report:
- files changed;
- exact behavior changed;
- tests/build actually run and their results;
- remaining risks or manual setup required.
