# ZORE AI Code-to-MP4 production

Video work is submitted as reproducible source code first. The worker then extracts and validates the source bundle, executes it in the video runner, renders frames with the selected engine (Blender for genuine 3D work), encodes MP4 with FFmpeg, and validates the final media with FFprobe plus a full decode.

## Bundle format

Submit a ZIP archive encoded as Base64 in the optional `production_bundle_base64` workflow input. The archive must contain a root-level `zore-video-bundle.json` manifest:

```json
{
  "schema_version": 1,
  "entrypoint": "src/production.py"
}
```

The entrypoint is Python code. Additional source modules, textures, models, fonts, and other small project assets may be included under safe relative paths. The script can locate the extracted bundle through `ZORE_BUNDLE_DIR` and the render destination through `ZORE_OUTPUT_DIR`. It must create the expected `frames/*.png`; Blender jobs must also create a `.blend` project. The pipeline then builds the MP4 and performs media QA.

## Safety and limits

- The bundle is limited to 60,000 Base64 characters, 100 files, and 100 MiB uncompressed.
- Absolute paths, parent traversal, duplicate paths, symlinks, and non-regular file entries are rejected.
- Python syntax is compiled before Blender/Python execution. This is not a complete sandbox: the generated script still runs in the isolated GitHub Actions runner. Never execute generated source inside the trusted Supabase Edge Function.
- The legacy single `production_script` input remains supported for compatibility. New video work should use the bundle format.
- Bundle extraction does not itself create an MP4. The MP4 is only considered complete after rendering, encoding, FFprobe validation, and full decode succeed.
- The source bundle is retained with project deliverables. Temporary frame directories are runner-local and are not uploaded as separate permanent artifacts.
- This changes no Supabase schema, production data, storage quota, paid service, or employee/task identity.

## Penyimpanan hasil

- MP4 master yang dihasilkan FFmpeg menjadi satu-satunya file video final yang wajib disimpan.
- Pembuatan MP4 terkompresi kedua oleh HandBrake dinonaktifkan secara default agar tidak menggandakan penggunaan ruang dan tidak mengubah kualitas master.
- Preview GIF, storyboard, source bundle, dan laporan QA tetap disimpan sebagai artefak pendukung.
