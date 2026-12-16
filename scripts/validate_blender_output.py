#!/usr/bin/env python3
"""Validate Blender runtime and the GLB produced by a ZORE task."""
import json
import os
import re
import struct
import sys
from pathlib import Path

def fail(message: str) -> None:
    raise SystemExit(message)

if len(sys.argv) != 3:
    fail("Usage: validate_blender_output.py TASK_ROOT preflight|postflight")

root = Path(sys.argv[1]).resolve()
phase = sys.argv[2]
if phase == "preflight":
    value = os.environ.get("BLENDER_VERSION", "")
    match = re.search(r"Blender\s+(\d+)\.(\d+)", value)
    if not match or tuple(map(int, match.groups())) < (3, 6):
        fail("Blender 3.6+ required; detected: " + value)
    config_path = root / "config" / "production-config.json"
    if not config_path.is_file():
        fail("Missing config/production-config.json")
    config = json.loads(config_path.read_text(encoding="utf-8"))
    output = Path(config["export_settings"]["glb_path"])
    if output.is_absolute() or ".." in output.parts:
        fail("Unsafe GLB output path in production config")
    print("Blender runtime accepted:", value)
elif phase == "postflight":
    value = os.environ.get("BLENDER_VERSION", "")
    config = json.loads((root / "config" / "production-config.json").read_text(encoding="utf-8"))
    output = Path(config["export_settings"]["glb_path"])
    glb = root / output
    if not glb.is_file() or glb.stat().st_size < 1024:
        fail("Blender did not produce a non-empty GLB: " + str(glb))
    data = glb.read_bytes()
    if len(data) < 20:
        fail("GLB is truncated")
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or length != len(data):
        fail("GLB header/version/length validation failed")
    chunk_length, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A or 20 + chunk_length > len(data):
        fail("GLB JSON chunk missing or malformed")
    document = json.loads(data[20:20 + chunk_length].decode("utf-8").rstrip(" \t\r\n\0"))
    meshes = len(document.get("meshes", []))
    nodes = len(document.get("nodes", []))
    materials = len(document.get("materials", []))
    if meshes < 1 or nodes < 1:
        fail("GLB contains no mesh/node objects")
    report = {
        "status": "passed",
        "runtime": value,
        "minimum_version": "3.6",
        "glb_path": str(output),
        "glb_size_bytes": len(data),
        "mesh_count": meshes,
        "node_count": nodes,
        "material_count": materials,
        "checks": [
            "Blender runtime exit code 0",
            "GLB magic/version/length valid",
            "GLB JSON chunk parseable",
            "at least one mesh and node"
        ]
    }
    (root / "BLENDER-TEST-REPORT.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
else:
    fail("Unknown validation phase: " + phase)
