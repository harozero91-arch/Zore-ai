# ZORE Virtual Office — 2D Side-view Rebuild Audit

Date: 2026-12-26
Repository: harozero91-arch/Zore-ai
Base branch: main
Working branch: feat/zore-2d-sideview-office
Pull request: #124 (draft; isolated from production)

## Verified production data (read-only audit)

Supabase project: ZORE AI (active/healthy).

The authoritative office roster is `public.office_employees`, not the static JS profile array. This audit was run against the active healthy project `ZORE AI` (`qbeeohgmqoublysswagq`):
- Actual roster count: **12**.
- The requested product target is **22 employees**, but a fresh read-only audit of the active Supabase project currently finds only **12** rows in `office_employees` (one owner), **12** enabled AI profiles, and **5** employee mind records. `ai_employees` contains 0 rows. The new page therefore displays the actual 12, not a fabricated 22. The branch now supports a dynamic roster size and role-based placement for additional registered rows, but the ten missing employee records and their AI profiles are not created automatically; the roster source must be reconciled before claiming 22 live agents.
- Current identities: Arka Zore, Nadia Pratama, Raka Wibisono, Sinta Maharani, Bima Santoso, Laras Ayu, Dimas Kurniawan, Putri Anindya, Fajar Nugroho, Maya Kusuma, Rizky Aditya, Naufal Pradana.
- The new 2D page loads this roster for the authenticated owner. It does not seed, create, delete, or rename employees.
- The UI count is derived from returned rows; it displays the target comparison (current 12 / requested 22) without inventing employees.

Read-only operational snapshot during this audit:
- `office_tasks`: 1 task, status `failed` (not active work).
- `office_activity`: 262 activity records.
- `office_reports`: 497 reports.
- `office_ai_chat_conversations`: 168 conversations.
- `office_ai_chat_messages`: 5 employee messages.
- `office_ai_discussions`: 1 discussion; `office_ai_discussion_messages`: 3 messages.
- `office_employee_minds`: 5 records; most recent collaboration intentions were several days old at audit time.
- `office_employee_ai_profiles`: 12 profiles.
- `studio_character_states`: no saved state row existed at audit time.

## Existing architecture reused

- Supabase JS client is already in `src/supabase.js`.
- RLS is enabled for `office_employees`, `office_tasks`, `office_activity`, `office_ai_chat_messages`, `office_employee_minds`, and `studio_character_states`.
- `studio_character_states` has owner-scoped SELECT, INSERT, and UPDATE policies and a unique owner key; it is reused to persist the 2D character positions without a schema migration.
- `zore-ai-orchestrator` is active and supports `autonomous_mind_tick` and `social_encounter`. It routes employee inference through `hermes-gateway`.
- `hermes-gateway` is active, uses the Gemini API key, enforces a shared Gemini quota/concurrency gate, and rejects explicit Groq provider requests.
- The new 2D page invokes only `zore-ai-orchestrator`; it does not call the legacy `zore-ai-chat` function.

## Implemented on the isolated branch

1. Added `sideview-office.html` as a separate route and registered it in `vite.config.js` as a multi-page build input; production `virtual-office.html` remains unchanged.
2. Added a connected four-floor 2D cutaway scene, room selection, floor focus, pan, zoom, and return-to-main link.
3. Added a Canvas 2D simulation loop with animated employee figures, room/floor assignment, click-to-select, multi-select on touch, and room navigation through doors, corridors, stairs, and a room-grid route planner that steers around workstation/furniture obstacles.
4. Loads the authenticated owner's actual `office_employees`, `office_tasks`, `office_employee_minds`, recent `office_ai_chat_messages`, and `office_activity`.
5. Subscribes to the existing Supabase Realtime publication for owner-scoped changes to `office_employees`, `office_tasks`, `office_activity`, and `office_ai_chat_messages`; employee mind state is refreshed after an explicit orchestrator cycle because that table is not in the publication.
6. Shows chat bubbles only for employee messages within the recent display window; historical chat is shown as a timestamped feed, not presented as a live conversation.
7. Adds an explicit AI mind-cycle control calling `zore-ai-orchestrator` action `autonomous_mind_tick`; the Edge Function now validates against the live roster rather than hard-coding 12 and upserts missing mind records for existing employees without overwriting their saved identity/growth notes. Fresh Gemini-generated collaboration intent is acted on once (deduplicated by saved intent timestamp).
8. A fresh collaboration intent can initiate one `social_encounter` through the orchestrator. Participants move to the meeting room, recorded messages appear as speech bubbles, and a persisted return-to-work schedule sends them back to their assigned rooms. A separate two-employee interaction control is also available.
9. Persists positions/floors/room IDs to the existing `studio_character_states` row using owner-scoped RLS. No schema migration or seed data is added.
10. Adds mouse-wheel and two-finger pinch zoom, plus pan and floor focus.
11. Adds a persisted Build Mode: rename rooms, change room function, upgrade room level, add/select/move/delete furniture, drag-and-drop placement, and inspect approximate room capacity and current occupancy.
12. Aligns character spawn points with rendered workstation seats; employees only use the seated pose when their position is within a real chair/workstation anchor. Additional registered employees receive role-based room placement.
13. Adds a persisted return-to-work timer after recorded social encounters so a refresh does not silently discard the scheduled return; employees are routed back to their assigned workstation anchors.

## Known limitations / gates before production

- This is the first live-data simulation layer, not a finished game. Sprite-sheet character art, richer distinct work/talk/meeting animations, furniture collision validation and drag-placement constraints, character-to-character collision avoidance, and automated background behavior remain to be implemented. Basic room obstacle-aware route planning and a persisted return-to-work schedule are now present.
- AI calls are user-triggered in this phase to avoid unbounded Gemini quota consumption. No background AI polling is started by the preview.
- The current task snapshot is failed; the game must not show an employee as working on that task.
- The legacy `zore-ai-chat` Edge Function version 15 still contains a Groq fallback path. The new 2D page does not use it; remove or isolate that legacy fallback before any broader production cutover to maintain the Gemini-only policy.
- Vercel Preview for frontend commit `cc901f8b452eb9527d5f23e7f82f11db0f6a530f` is `READY`; build output includes `dist/sideview-office.html` and the side-view CSS asset. The newer return-to-work-seat change is being rebuilt. Authenticated browser QA on Android and desktop is still required.
- GitHub Actions `Employee Competency Tests` completed successfully for commit `cc901f8b452eb9527d5f23e7f82f11db0f6a530f` (job `employee-competency`).
- The new module passes a JavaScript syntax parse check. The branch's orchestrator source changes are not deployed to Supabase yet; the preview still calls the currently deployed Edge Function. Authenticated browser QA and real logged-in Gemini tests must therefore be performed only after the backend change is reviewed and safely deployed.
- Production entrypoint, existing 3D modules, employee responsibilities, Supabase schema, and live task statuses remain unchanged.

## Safety and acceptance

- Keep all work on this branch until build, browser runtime, auth/RLS, persistence-after-refresh, real Hermes/Gemini interaction, and Android/desktop checks pass.
- Do not replace the production Virtual Office redirect before acceptance.
- Do not treat a preview deployment as production release.
- Do not claim a live AI conversation unless actual employee messages are returned and persisted.
- Do not add fake employees, task states, reports, or activity records.
