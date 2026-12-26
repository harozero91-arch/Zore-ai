# ZORE Virtual Office — Side-view Rebuild Audit

Date: 2026-12-26
Repository: harozero91-arch/Zore-ai
Base branch: main
Working branch: feat/zore-2d-sideview-office

## Confirmed repository facts
- The app is a Vite JavaScript project.
- Runtime dependencies currently include Three.js, Babylon.js, PlayCanvas, and Supabase JS. Phaser is not currently installed.
- `virtual-office.html` redirects to `/babylon-preview.html`; the current public entry is therefore the Babylon preview.
- Existing 3D implementation files include `src/babylon-preview.js`, `src/playcanvas-preview.js`, and `src/employee-character-system.js`.
- Existing game management logic is in `src/virtual-office-game.js` and currently describes the world as 3D.
- `src/employee-character-system.js` contains employee profile definitions; do not treat that static list as proof of the live database roster.
- Existing Supabase migrations and Edge Functions are present. No schema change is justified for the initial visual rebuild.
- An unrelated open PR #122 concerns the Grand Front Office entrance; this branch does not modify or close it.

## Safety decisions
- Do not edit production branch or redirect the live Virtual Office until the side-view replacement passes build and runtime checks.
- Do not delete or rewrite Babylon/Three/PlayCanvas modules yet; they may contain data and integration behavior still needed by the app.
- Do not seed fake employees, task statuses, Gemini conversations, or movement events.
- Do not migrate the database in the visual prototype phase.
- Preserve Gemini as the only model provider and Hermes as the orchestration gateway.

## Initial implementation strategy
1. Add an isolated side-view preview route and rendering module.
2. Render a single connected cutaway building with four visible floors and room partitions.
3. Add responsive fit, zoom, pan, room selection, and floor navigation.
4. Connect real Supabase employee/task data only after schema and existing query paths have been fully mapped.
5. Connect employee movement to verified Hermes activity events; do not simulate work as if it were real.
6. Replace the redirect only after end-to-end acceptance and user review.

## Known remaining audit work
- Trace all Supabase queries and realtime subscriptions in `babylon-preview.html` and `src/babylon-preview.js`.
- Inspect Edge Function routing for Hermes and Gemini.
- Map actual employee and task table schemas, including current active roster.
- Run the Vite build and browser smoke tests on the isolated branch.
- Validate mobile interaction and runtime data before production integration.

## Status
Audit is preliminary. This document records repository evidence already inspected; it is not a claim that the full application or live data integration has been verified.
