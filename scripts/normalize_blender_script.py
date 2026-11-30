from __future__ import annotations

import re
import sys
from pathlib import Path


def normalize_blender_source(source: str) -> tuple[str, dict[str, int]]:
    """Normalize common AI-generated Blender API mistakes and syntax-check the result."""
    source, adaptive = re.subn(r"(\\.cycles)\\.adaptive_sampling\\b", r"\\1.use_adaptive_sampling", source)
    source, fps = re.subn(
        r"((?:scene|bpy\\.context\\.scene))\\.fps(\\s*=)",
        r"\\1.render.fps\\2",
        source,
    )
    source, cpu = re.subn(
        r"((?:scene|bpy\\.context\\.scene)\\.cycles\\.device\\s*=\\s*)['\"]GPU['\"]",
        r"\\1'CPU'",
        source,
        flags=re.I,
    )
    compile(source, "production.py", "exec")
    return source, {"adaptive_sampling_renamed": adaptive, "fps_properties_fixed": fps, "gpu_to_cpu_overrides": cpu}


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: normalize_blender_script.py PATH_TO_SCRIPT")
    path = Path(sys.argv[1])
    if not path.is_file():
        raise SystemExit(f"Blender script not found: {path}")
    normalized, counts = normalize_blender_source(path.read_text(encoding="utf-8"))
    path.write_text(normalized, encoding="utf-8")
    print("Blender compatibility:", "; ".join(f"{key}={value}" for key, value in counts.items()))


if __name__ == "__main__":
    main()
