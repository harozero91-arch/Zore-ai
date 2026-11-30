# ZORE AI — Antigravity workspace rules

These rules apply when Google Antigravity opens this repository.

## Architecture boundaries
- ZORE AI remains the product and source of truth for employees, tasks, task history, artifacts, and status.
- The organization has 12 virtual employees. Do not regress the roster to 9 or invent additional employees.
- Gemini remains the configured primary model/provider for ZORE's runtime AI work.
- Hermes Gateway remains the task orchestration/routing layer.
- Google Antigravity is an optional, human-operated development environment for repository work: code authoring, debugging, review, and tests. It is NOT a ZORE runtime provider, API endpoint, employee, background worker, or always-on service.
- Never add an Antigravity API key, paid provider, paid gateway, or new external AI dependency. Do not add Groq or another provider unless the project owner explicitly requests it and its activation is verified.
- Do not send ZORE task data, credentials, or user content to an external service unless the existing approved architecture already requires it.

## Change discipline
- Inspect the current implementation and its callers before changing behavior. Prefer the smallest compatible change; do not rebuild or redesign the app for an integration task.
- Preserve existing Gemini and Hermes routing. Do not bypass Hermes or replace Gemini with Antigravity.
- Do not create fake worker activity, fake integration status, placeholder results, or success states unsupported by runtime evidence.
- Never expose secrets. Do not commit .env files, tokens, service-role keys, OAuth credentials, or personal data.
- Do not change production Supabase schema, Edge Functions, secrets, or Vercel settings unless the task explicitly requires it and the change is safe and verified.
- Keep mobile usability in mind; the project owner commonly works from an Android phone.

## Deliverables and verification
- Deliver actual complete source files and changes, not only a report, excerpt, or claim that a file was created.
- For generated/modified files, provide the full source content in the repository and link the exact committed path.
- Run the relevant available checks (for example lint, typecheck, tests, and build). Report exactly which checks ran and their outcomes.
- If a check cannot run in the current environment, state that clearly; never imply it passed.
- Distinguish code committed, deployment completed, and runtime behavior verified. A Git commit is not proof of deployment or successful runtime execution.
- Do not mark a task complete merely because a summary/report exists; verify the actual source artifact and its contents.
