import base64
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from scripts.video_bundle import extract_video_bundle


def make_bundle(files):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return base64.b64encode(stream.getvalue()).decode()


class VideoBundleTests(unittest.TestCase):
    def test_extracts_manifest_entrypoint_and_assets(self):
        encoded = make_bundle({
            "zore-video-bundle.json": json.dumps({"schema_version": 1, "entrypoint": "src/production.py"}),
            "src/production.py": "print('render')",
            "assets/logo.txt": "ZORE",
        })
        with tempfile.TemporaryDirectory() as temp:
            entry = extract_video_bundle(encoded, Path(temp))
            self.assertEqual(entry.read_text(), "print('render')")
            self.assertEqual((Path(temp) / "video-source/assets/logo.txt").read_text(), "ZORE")

    def test_rejects_path_traversal(self):
        encoded = make_bundle({
            "zore-video-bundle.json": json.dumps({"schema_version": 1, "entrypoint": "production.py"}),
            "../outside.py": "print('bad')",
            "production.py": "print('ok')",
        })
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(ValueError):
                extract_video_bundle(encoded, Path(temp))
            self.assertFalse((Path(temp).parent / "outside.py").exists())

    def test_rejects_missing_manifest(self):
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(ValueError):
                extract_video_bundle(make_bundle({"production.py": "print('x')"}), Path(temp))

    def test_rejects_non_python_entrypoint(self):
        encoded = make_bundle({
            "zore-video-bundle.json": json.dumps({"schema_version": 1, "entrypoint": "video.mp4"}),
            "video.mp4": "not a script",
        })
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(ValueError):
                extract_video_bundle(encoded, Path(temp))


if __name__ == "__main__":
    unittest.main()
