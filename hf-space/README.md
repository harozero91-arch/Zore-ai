---
title: ZORE AI FLUX Studio
emoji: 🎨
colorFrom: blue
colorTo: purple
sdk: gradio
sdk_version: 5.23.1
app_file: app.py
pinned: false
---
# ZORE AI — FLUX Studio (ZeroGPU)

Free experimental image-generation Space for ZORE AI, using FLUX.1-schnell through Diffusers and Hugging Face ZeroGPU.

## Deploy
1. Create a new Hugging Face Space with the **Gradio** SDK and **ZeroGPU** hardware.
2. Upload the files in this folder to the Space repository root.
3. Wait for the Space to build, then test one short prompt.
4. Copy the Space URL into ZORE AI's secure server configuration only after the app works.

Free personal accounts may host up to two ZeroGPU Spaces if the account is in good standing, verified, and older than 30 days. ZeroGPU is Gradio-only and has a daily GPU quota; it is for experiments, not continuous production.

## Model
Uses `black-forest-labs/FLUX.1-schnell`. Review the model card/license and Hugging Face usage terms before commercial use.

## Notes
- No Hugging Face token is embedded in source code.
- Do not put access tokens in browser JavaScript or public repository files.
- The Space sleeps when idle and generation may queue.
- This Space is a standalone Gradio service; it does not turn the existing ComfyUI HTTP proxy into a compatible ComfyUI server. A separate authenticated adapter is needed before wiring it to Supabase.
