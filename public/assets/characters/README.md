# ZORE AI employee GLB assets

The runtime loader expects these exact files at `public/assets/characters/`:

- `arka-zore.glb`
- `nadia-pratama.glb`
- `raka-wibisono.glb`
- `sinta-maharani.glb`
- `bima-santoso.glb`
- `laras-ayu.glb`
- `dimas-kurniawan.glb`
- `putri-anindya.glb`
- `fajar-nugroho.glb`
- `maya-kusuma.glb`
- `rizky-aditya.glb`
- `naufal-pradana.glb`

The supplied ZIP was inspected and contains all 12 GLB files. The current GitHub branch contains the loader and this manifest, but the binary GLBs are **not yet committed** because the available repository file editor accepts UTF-8 text, not local binary files. Until the binaries are copied into this directory, the existing lightweight placeholder characters remain as a safe fallback.

## Supported clips found in the supplied GLBs

- `Idle_Natural`
- `Walk_Cycle`
- `Sit_Working`
- `Talk_Wave_React`

The current runtime normalizes each imported model to its manifest height, staggers loading to reduce Android decode spikes, and preserves fallback characters if a model fails to load. Do not claim the 52 ARKit blendshapes, Draco compression, KTX2 textures, or 65-bone limit unless those properties are independently verified in the actual GLB files.
