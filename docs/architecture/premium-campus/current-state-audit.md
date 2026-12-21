# Current-state audit — ZORE Premium Campus

## Source inspected
- Repository: `harozero91-arch/Zore-ai`
- Base ref: `main`
- File: `src/babylon-preview.js`
- Blob SHA: `1631f157e9617d7e11f0b450a883c85cc3e617fa`

## Confirmed existing HQ
- Foundation mesh: 78 × 60 world units.
- Main floor: 74 × 56 world units.
- Four existing department wings, each 24 × 20 world units:
  - Studio 2D center (-23, -15), employees [0, 3, 6].
  - Studio 3D center (23, -15), employees [9, 10, 5].
  - Engineering center (23, 15), employees [11, 2].
  - Research & QA center (-23, 15), employees [8, 7].
  - Executive stations [0, 1] are declared in the current source layout; note that employee index mapping must be checked against runtime employee IDs before any seat changes.
- Current camera uses Babylon ArcRotateCamera; no new renderer is required.
- Existing oak flooring, glass partitions, workstation meshes, chair geometry, central stair and lighting already exist.

## Blocking observations
1. The four exterior wall meshes are uninterrupted full-length boxes, including the south facade. Existing threshold decorations do not create a traversable aperture. A primary entrance must be cut into the wall substrate before it can pass Function/Form.
2. A separate `ZORE PREMIUM CAMPUS EXPANSION` section creates residential, parking, garden and future zones outside the HQ footprint. This conflicts with the newly selected one-building campus presentation and needs an explicit visual-scope decision; do not delete it until its later references and UI dependencies are traced.
3. Four connector blocks are created at (±11, -3, ±8). Their center height is below the floor, so their evaluated bounds and collision behavior must be checked before treating them as blockers.
4. Department wing partitions include front low-divider segments with a broad central opening. The actual upper glazing and corridor navigation still need a runtime clearance check.
5. Existing employee movement stores positions in localStorage key `zore.employee-motion.v2`; no schema migration is needed for this design package. Do not replace the current persistence model.
6. Existing workstation anchors are generated in the same Babylon scene. Seat approach paths and the imported GLB root transform need validation before modifying chairs or navigation.

## Proposed design changes (not yet implemented)
- Keep the existing 78 × 60 HQ envelope and four department anchors.
- Add one centered south entrance aperture, 4.8 m wide × 3.2 m high, leading directly to reception/central atrium.
- Keep four broad 3.2 m department connections to the central hub.
- Keep cafe, executive hub, focus pods and all existing 12 workstation anchors in the same building.
- Remove or hide the detached campus expansion only after checking all references and user-facing navigation dependencies.
- Preserve Babylon.js, Supabase, employee IDs, Gemini-only provider policy and Hermes orchestration.

## Gate status
- Function: pending explicit approval of the exact plan and opening contact sheet.
- Form: blocked; no source geometry or Boolean opening edits performed.
- Runtime: blocked; no preview or Android validation performed.

## Scale caveat
The source uses Babylon world units but does not establish a documented metre conversion. The 78 × 60 values are therefore labeled world units in the audit. The room package carries a provisional 1 world unit = 1 metre assumption only for engineering-plan sizing; calibrate it against character height before final geometry changes.
