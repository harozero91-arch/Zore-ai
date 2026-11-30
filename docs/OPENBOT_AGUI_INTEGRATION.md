# OpenBot ↔ ZORE AI integration

## Integration boundary

This integration uses **CopilotKit/OpenBot** as the optional coworker workspace and **ZORE AI as the source of truth** for employees, AI profiles, task chains, reports, artifacts, and execution.

- OpenBot sends an AG-UI run to the ZORE openbot-agui Edge Function.
- The bridge authenticates OpenBot with a dedicated bearer token and maps requests to one configured ZORE owner.
- The bridge creates one real office_tasks row assigned to employee index 1 (Creative Manager).
- The existing office-worker claims that task and starts the existing staged employee pipeline.
- Gemini remains the configured employee model; Hermes remains an independent reviewer through its existing workflow.
- Results, task state, reports, and artifacts remain in ZORE. The bridge does not create a second employee roster or task database.

The bridge does not copy OpenBot's backend, PostgreSQL schema, CopilotKit Intelligence data, or computer service into ZORE. It does not grant OpenBot direct database access.

## Required Edge Function secrets

Set these secrets in the **ZORE AI** Supabase project (qbeeohgmqoublysswagq), never in the separate Zeroai project:

| Secret | Purpose |
| --- | --- |
| OPENBOT_AGENT_TOKEN | Random secret of at least 32 characters. Use the same value as OpenBot's MANAGED_AGENT_TOKEN. |
| ZORE_OPENBOT_OWNER_ID | UUID of the ZORE owner whose employee roster should receive OpenBot tasks. This is server-side only. |
| SUPABASE_URL | Existing ZORE project URL. |
| SUPABASE_SERVICE_ROLE_KEY | Existing service-role key. Keep it only in Supabase Edge Function secrets. |

GEMINI_API_KEY is already used by office-worker; the bridge does not call Gemini itself.

Do not put any of these secrets in GitHub files, OpenBot's browser, or frontend JavaScript. Never use a service-role key as MANAGED_AGENT_TOKEN.

## Deploy the bridge

The Edge Function uses its own bearer-token check, so Supabase's built-in JWT verification must be disabled for this function only. Keep the bridge's token check enabled.

From a trusted terminal with the Supabase CLI linked to the ZORE AI project:

~~~sh
supabase functions deploy openbot-agui --project-ref qbeeohgmqoublysswagq --no-verify-jwt
~~~

Do not deploy the whole set of functions for this integration. Deploy only openbot-agui.

The endpoint is:

~~~text
https://qbeeohgmqoublysswagq.supabase.co/functions/v1/openbot-agui
~~~

## Configure OpenBot

In the OpenBot tenant package, register a remote AG-UI coworker (or set the managed agent endpoint) with:

- Endpoint: the ZORE URL above.
- Authorization: bearer token equal to OPENBOT_AGENT_TOKEN.
- Role description: "ZORE AI task intake. Submit the user's latest request to ZORE AI's Creative Manager. Do not claim the work is complete; report the ZORE task ID and direct the user to the ZORE dashboard for progress and deliverables."

The OpenBot server must be able to reach the public Supabase Edge Function URL. Do not use a browser-side API key or expose the token to the user interface.

## Request and task behavior

The bridge accepts AG-UI POST requests with a messages array and uses only the latest user message. It rejects missing messages, requests over 64 KiB, and user messages over 4,000 characters. It does not trust an owner_id supplied by the caller.

A SHA-256 key derived from threadId and runId is stored in handoff_context to avoid creating duplicate tasks when OpenBot retries the same run. The task is marked progress_kind=ai_generated; simulated progress is not used as evidence of completion.

The AG-UI response confirms **receipt and queueing only**. It is not a completion report. The user must follow the task in ZORE until the worker has produced and saved the actual deliverables.

## Cost and hosting boundary

The bridge itself adds no paid model provider and reuses the existing ZORE Supabase project, Gemini configuration, and worker. No OpenBot cloud service is provisioned by this change.

OpenBot is an MIT-licensed application, but a working OpenBot deployment still needs its own runtime/host and the dependencies required by the selected OpenBot edition (including its Intelligence configuration in the current team-server setup). Check the current OpenBot requirements and available free-tier limits before enabling it. Do not enable a paid plan, create a paid cloud resource, or add billing to ZORE for this integration. If a genuinely free OpenBot host and required Intelligence credentials are not available, keep the bridge deployed but leave the OpenBot endpoint disconnected until a free host is available.

## Verification and rollback

- Run deno test supabase/functions/openbot-agui/protocol.test.ts.
- Run deno check --node-modules-dir=auto supabase/functions/openbot-agui/index.ts.
- After deployment, test with a valid bearer token and a test user message; verify one office_tasks row is created for the configured owner, employee_idx=1, and progress_kind=ai_generated.
- Verify a repeated threadId + runId does not create a second task.
- Verify missing/wrong bearer tokens are rejected and no caller-supplied owner can redirect a task to another tenant.
- Confirm the existing office-worker processes the task and that the result is visible in ZORE before calling the integration operational.

Rollback: disconnect or remove the remote AG-UI coworker in OpenBot and unset OPENBOT_AGENT_TOKEN / ZORE_OPENBOT_OWNER_ID from the Edge Function. Existing ZORE tasks and data remain untouched.
