# OpenBot + ZORE AI: Local Model Integration Plan

Status: architecture prepared; integration is not deployed or enabled.

## Non-negotiable ownership

- ZORE remains the system of record for owners, employees, tasks, task chains, reports, artifacts, approvals, and audit history.
- OpenBot is an optional user interface and interaction surface. It must not own or migrate ZORE's workforce database.
- Gemini remains the existing primary provider. Do not remove or silently replace it.
- Hermes remains an optional independent review workflow. Do not claim a review completed until its callback is stored.
- A local model is an optional provider, not a promise of Gemini-equivalent capability.

## Target architecture

```text
Owner's Android phone / browser
          |
          v
     OpenBot UI (optional)
          |
          v
 ZORE authenticated integration adapter
          |
          v
 ZORE Core (Supabase Auth + DB + office-worker)
          |
          +---- Gemini provider (existing primary)
          |
          +---- Optional local inference (not enabled)
          |          +-- Android on-device app for private/manual pilot
          |          +-- Later: secured local API bridge, only if supported
          |
          +---- Optional private VM model gateway (no paid model API key)
          |          +-- Ollama / llama.cpp (not provisioned)
          |
          +---- Hermes review workflow (optional, existing)
          |
          +---- deterministic validators (tests, lint, schema checks)
          |
          v
 ZORE reports, artifacts, approvals and audit trail
```

## Local inference mode

- No Oracle Cloud account or VM is required for the first experiment. Start with a small quantized model in a trusted Android on-device app (about 1B–3B parameters, subject to free RAM and chipset). See `docs/local-ai-android-no-cloud.md`.
- An Android model is initially a manual/private pilot only. Supabase Edge Functions cannot automatically reach a phone behind mobile/Wi-Fi NAT, and Android may stop background apps. Do not claim ZORE workers can use it until a documented, secured API bridge is implemented and tested.
- A private Ollama VM remains an optional later route, not a prerequisite.
- Run Ollama on a private VM network interface. Do not expose port 11434 directly to the public internet.
- Put a narrow authenticated gateway in front of the model endpoint. Require TLS, per-service credentials, request size limits, timeouts, rate limits, and logging without storing secrets or unnecessary prompt content.
- Store gateway credentials only as server-side secrets. Never put them in browser code, OpenBot client configuration, or Vite `VITE_*` variables.
- Use an OpenAI-compatible endpoint adapter only if the selected runtime actually supports that API shape; verify request/response compatibility with tests.
- Cloud free tiers are best-effort: capacity may be unavailable, instances can be reclaimed or throttled, and CPU-only inference may be slow. No 24/7 or GPU guarantee is made.

## Provider selection and fallback policy

1. Keep the current Gemini route as the default until the local endpoint passes health, auth, latency, output-contract, and task regression tests.
2. Allow local inference only when an explicit server-side setting enables it and the local gateway health check succeeds.
3. Do not automatically switch all tasks to a small local model. Route only eligible tasks and cap context/output sizes.
4. If local inference is unavailable, keep the task queued/retryable or use the existing Gemini route according to an explicit policy. Never mark a task complete with an empty/template-only answer.
5. Deterministic checks may run without any model: schema validation, formatting checks, lint, unit tests, artifact manifest validation, and source-code safety checks. Label these as static checks, not AI reasoning.
6. Preserve provider/model metadata in each task result so the owner can see which engine actually ran.

## OpenBot integration boundaries

- OpenBot must authenticate the user through the supported ZORE auth flow or a server-side, short-lived scoped session.
- The adapter must verify the user and owner scope on every request; it must not trust owner IDs supplied by the browser.
- OpenBot may create tasks only through the existing ZORE task-assignment path. It must not write directly to privileged tables.
- Task status, employee identity, reports, files, and approvals are read from ZORE APIs/database under the existing authorization model.
- Destructive actions, approvals, external actions, and secret changes remain in ZORE's existing owner-controlled flows.
- Do not copy OpenBot's backend or replace ZORE's data model.

## Rollout gates

### Phase 0 — inventory (this branch)
- Document existing components and boundaries.
- No production function, database schema, employee roster, or secret is changed.

### Phase 1 — isolated local model proof
- First try a small model in a trusted Android on-device app; no cloud account is needed.
- Verify RAM use, heat, battery drain, response speed, and app restart behavior.
- Treat it as manual/private use only unless the app documents a secure local API.
- An optional private VM with Ollama can be evaluated later if the owner chooses; do not connect either route to production tasks yet.

### Phase 2 — ZORE provider adapter
- Implement the local provider behind a server-side feature flag.
- Add timeout, bounded retry, response schema validation, task-scoped authorization, and clear provider attribution.
- Add automated tests for local success, timeout, invalid JSON, unavailable endpoint, and Gemini remaining the default.
- Open a reviewed PR; do not deploy automatically.

### Phase 3 — OpenBot UI bridge
- Connect OpenBot to the authenticated ZORE adapter.
- Verify owner isolation, duplicate-task prevention, report persistence, and mobile usability.
- Open a separate reviewed PR if OpenBot requires its own repository/configuration.

### Phase 4 — limited pilot
- Enable only for a small set of low-risk tasks after the owner approves the PR and deployment.
- Monitor latency, failure rate, resource usage, and cost (including any cloud charges outside the free allowance).
- Keep a one-step disable switch and revert path.

## Current verified baseline

- Repository: `harozero91-arch/Zore-ai`.
- Frontend uses Vite and Supabase JS.
- Existing production Edge Functions observed during audit: `office-worker`, `zore-ai-chat`, and `hermes-gateway` are ACTIVE.
- The current `office-worker` source calls Gemini directly using server-side `GEMINI_API_KEY`.
- The current `zore-ai-chat` function authenticates the Supabase user and scopes employee/task context to that user.
- The current Hermes gateway uses task-scoped tokens and optional Gemini/Groq provider credentials.
- The repository README describes 9 virtual characters, while the current frontend source contains a 12-person roster reference. Reconcile this documentation/data discrepancy before any workforce changes.
- Initial repository search did not find an existing Ollama or OpenBot integration. This is not proof that no related code exists in every branch or external service; perform a full branch/config inventory before Phase 2.

## Explicitly not done

- No OpenBot application has been installed, deployed, or enabled.
- No cloud VM has been provisioned.
- No local model has been downloaded or started on Android or a VM.
- No API keys, Supabase secrets, database rows, employee records, Edge Functions, or production deployments have been changed.
