# ZORE AI Premium Campus — Function Gate & Technical Floorplan

Status: design baseline only; no production code, database, employee records, or deployment changed.
Base: `main`
Scope: upgrade the existing integrated Babylon.js HQ in `src/babylon-preview.js`; do not rebuild the office or replace its runtime.

## 1. Decisions and invariants

- One continuous, enclosed, integrated building on the existing HQ foundation (78 × 60 Babylon world units).
- Preserve the current Babylon.js engine, Supabase integration, Gemini/Hermes routing, existing employee roster and employee state model.
- Preserve the current 12 employee identities and workstation anchors. Do not seed, duplicate, or recreate employees.
- Keep the current browser entry page and navigation. No new paid asset, hosted renderer, or external 3D service.
- Do not merge existing architecture PRs or change production until the branch is rebased, conflicts are resolved, and preview/runtime tests pass.
- Existing work in PR #103 is not safe to merge yet: GitHub reports it as non-mergeable. PR #109 and #106 are separately reported mergeable, but their current branch/merge state must be rechecked before integration.

## 2. Existing geometry baseline (from main)

- Foundation: 78 × 60, centered at (0, 0), top near y=-0.345.
- Main floor plate: 74 × 56, centered at (0, 0).
- Four department wings, each 24 × 20:
  - Creative 2D: center (-23, -15), extent x [-35,-11], z [-25,-5].
  - Production 3D: center (23, -15), extent x [11,35], z [-25,-5].
  - Engineering: center (23, 15), extent x [11,35], z [5,25].
  - Research & QA: center (-23, 15), extent x [-35,-11], z [5,25].
- Central hub and circulation occupy the middle strip between the wings.
- Cafe tables and service counter are in the north-central strip; two focus pods are on the west side.
- The existing perimeter is approximately x=±37.6 and z=±27.6.
- Existing campus is already procedurally generated; upgrades must extend/reconcile these meshes, not create a second campus.

## 3. Target floorplan

### North / public arrival
- Main entrance and reception on the south-facing public approach to the north-central lobby; keep a clearly visible path to the central hub.
- Cafe stays in the north-central strip, away from department workstation footprints.
- Provide clear sightline from reception to the central atrium.

### Central hub
- Keep executive/CEO coordination in the central zone.
- Atrium is the primary orientation landmark.
- Keep a continuous walkable loop around the hub; avoid decorative meshes across navigation corridors.
- Stair and landings must have consistent rise/run, aligned handrails, and collision-safe access. Validate both directions.

### Department wings
- Maintain the four existing 24 × 20 wings and their anchors.
- Each wing retains a shared open studio floor, low opaque dividers, transparent upper partitions, door/walk openings, and the existing workstations.
- Do not close the front circulation edge or block the connector openings.
- Keep department identity markers visible but do not let them obstruct character navigation or camera sightlines.

### Collaboration / focus
- Preserve the two focus pods and cafe as shared amenities.
- Add no extra detached buildings. All rooms must remain inside the one continuous envelope.
- Any new furniture must have collision dimensions and, if sit-capable, a seat anchor registered with the existing chair/seat system.

## 4. Human-scale and clearance rules

These are design constraints to validate against the current employee dimensions and navigation code before changing geometry:
- Main circulation target width: at least 2.4 world units.
- Secondary paths target width: at least 1.6 units.
- Door / partition openings: target clear width at least 1.6 units; avoid a door leaf or mullion in the clear opening.
- Keep at least 0.8 units behind occupied chairs where the layout permits.
- Workstation access: a character must approach the chair from a clear path and align to the seat anchor before seated animation.
- No seat anchor may overlap another seat reservation; no character may enter seated state without a reserved seat.
- Keep stair tread depth and rise uniform; verify the stair's actual navigation path rather than visual appearance alone.

## 5. Function Gate checklist

### Building connectivity
- [ ] One continuous floor and exterior envelope; no disconnected room islands.
- [ ] All four department wings connect to the central hub through unobstructed openings.
- [ ] Reception, cafe, focus pods, executive hub, and each wing are reachable.
- [ ] No wall, glass panel, mullion, planter, stair stringer, or furniture blocks a doorway.
- [ ] Camera cutaway / wall visibility remains usable on mobile.

### Employee behavior
- [ ] Existing 12 employee IDs and workstation anchors remain unchanged.
- [ ] Employee position/state persistence uses the existing data model; no new roster or schema.
- [ ] Employees can route between all zones without clipping through walls or furniture.
- [ ] Every registered seat has a valid approach point and orientation.
- [ ] Sitting occurs only after reaching and reserving a valid chair; walking/talking remains standing.
- [ ] No employee is placed in an inaccessible room or reset to a hard-coded initial position on refresh.

### Runtime / device
- [ ] Babylon scene initializes without console errors or missing imports.
- [ ] WebGL context restore and resize remain functional.
- [ ] Android portrait viewport remains navigable; controls do not cover the main campus view.
- [ ] Mobile shadow quality and transparency remain within frame-time and memory limits.
- [ ] No visible z-fighting, excessive transparent overdraw, or missing glass/partition surfaces.

### Data and integration
- [ ] No Supabase migration or employee-table write is part of this design-only phase.
- [ ] No changes to Gemini/Hermes task execution, routing, credentials, or quotas.
- [ ] No changes to production environment variables or secrets.
- [ ] Verify current RLS policies for `office_provider_runtime` and `office_worker_heartbeats` before any database remediation; do not enable RLS without matching policies and a tested access path.

## 6. Form Gate — implementation acceptance

Form Gate is considered passed only when:
1. The measured floorplan and door openings are reconciled with the current movement/navigation code.
2. Seat anchors and workstation coordinates are checked against all existing employee spawn/state data.
3. The existing PR #103 conflict is resolved by rebasing or recreating the architecture changes on current `main`; no force-push or merge of a non-mergeable PR.
4. The final diff is limited to the office scene and explicitly approved supporting assets; no roster, database schema, task, or AI provider changes.
5. A preview build and Android runtime test are available before any production promotion.

## 7. Safe next implementation sequence

1. Compare current `main` with PR #103, #109, and #106; identify duplicate/conflicting hunks.
2. Reconcile only the architecture/rendering/seat changes that are still needed.
3. Add or adjust room geometry and door openings in a dedicated feature branch.
4. Validate geometry and navigation using the existing employee path/seat system.
5. Run repository build checks and a Vercel preview; inspect browser console and Android viewport.
6. Request review. Do not merge or deploy to production until all checks pass.

## 8. Explicitly out of scope

- Replacing Babylon.js or the current website architecture.
- Rebuilding Supabase tables or employee records.
- Adding employees or changing the current roster.
- Changing Gemini-only provider policy or Hermes orchestration.
- Paid Meshy assets, paid render services, or external asset dependencies.
- Merging to `main` or promoting production from this design-only change.
