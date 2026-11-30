"""Safe extraction for Code-to-MP4 production bundles."""
from __future__ import annotations

import base64
import io
import json
import shutil
import stat
import zipfile
from pathlib import Path, PurePosixPath

MAX_ENCODED_CHARS = 60_000
MAX_FILES = 100
MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
MANIFEST_NAME = "zore-video-bundle.json"


def extract_video_bundle(encoded: str, output_dir: Path) -> Path:
    """Extract a versioned ZIP bundle and return its Python entrypoint."""
    if not encoded or len(encoded) > MAX_ENCODED_CHARS:
        raise ValueError("Bundle kosong atau melebihi batas input workflow 60.000 karakter.")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except Exception as exc:
        raise ValueError("Bundle harus berupa ZIP yang dienkode Base64 valid.") from exc

    output_dir = output_dir.resolve()
    bundle_dir = output_dir / "video-source"
    if bundle_dir.exists():
        shutil.rmtree(bundle_dir)
    bundle_dir.mkdir(parents=True, exist_ok=True)

    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            infos = [i for i in archive.infolist() if not i.is_dir()]
            if not infos or len(infos) > MAX_FILES:
                raise ValueError("Jumlah file bundle harus 1–100.")
            if sum(i.file_size for i in infos) > MAX_UNCOMPRESSED_BYTES:
                raise ValueError("Ukuran hasil ekstraksi bundle melebihi 100 MiB.")
            names: set[str] = set()
            for info in infos:
                name = info.filename
                parts = name.split("/")
                mode = (info.external_attr >> 16) & 0xFFFF
                file_type = stat.S_IFMT(mode)
                if (not name or "\\" in name or name.startswith("/")
                        or any(part in ("", ".", "..") for part in parts)
                        or (file_type not in (0, stat.S_IFREG))
                        or stat.S_ISLNK(mode)):
                    raise ValueError(f"Path atau tipe file bundle tidak aman: {name}")
                normalized = PurePosixPath(name).as_posix()
                if normalized in names:
                    raise ValueError(f"Path file duplikat: {normalized}")
                names.add(normalized)
            if MANIFEST_NAME not in names:
                raise ValueError(f"Manifest {MANIFEST_NAME} wajib ada di root ZIP.")
            manifest = json.loads(archive.read(MANIFEST_NAME).decode("utf-8"))
            if manifest.get("schema_version") != 1:
                raise ValueError("schema_version bundle harus 1.")
            entrypoint = manifest.get("entrypoint")
            if not isinstance(entrypoint, str) or not entrypoint.endswith(".py"):
                raise ValueError("Manifest harus menunjuk entrypoint Python (.py).")
            entry_parts = entrypoint.split("/")
            if (entrypoint.startswith("/") or "\\" in entrypoint
                    or any(part in ("", ".", "..") for part in entry_parts)):
                raise ValueError("Path entrypoint tidak aman.")
            if PurePosixPath(entrypoint).as_posix() not in names:
                raise ValueError("File entrypoint tidak ditemukan di ZIP.")
            for info in infos:
                destination = (bundle_dir / PurePosixPath(info.filename)).resolve()
                if bundle_dir not in destination.parents:
                    raise ValueError("Ekstraksi keluar dari direktori bundle ditolak.")
                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(info) as source, destination.open("wb") as target:
                    shutil.copyfileobj(source, target)
    except (zipfile.BadZipFile, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("ZIP atau manifest bundle tidak valid.") from exc

    return bundle_dir / PurePosixPath(entrypoint)


def main() -> None:
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("bundle_base64")
    parser.add_argument("output_dir")
    args = parser.parse_args()
    print(extract_video_bundle(args.bundle_base64, Path(args.output_dir)))


if __name__ == "__main__":
    main()
