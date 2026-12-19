"""Check the files used by the renderer and the sheet compositor."""
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


class AssetTests(unittest.TestCase):
    def test_manifest(self):
        manifest = read(ROOT / "assets/avatar_manifest.json")
        ids = [model["id"] for model in manifest["skins"]]
        self.assertIn(manifest["defaultSkinId"], ids)
        self.assertEqual(len(ids), len(set(ids)))
        for model in manifest["skins"]:
            with self.subTest(model=model["id"]):
                layers = ROOT / model["layerBaseUrl"].lstrip("/")
                self.assertEqual(layers.parent.parent, ROOT / "assets/models")
                rig_path = ROOT / model["rigUrl"].lstrip("/")
                self.assertEqual(rig_path, layers / "rig_config.json")
                rig = read(rig_path)
                self.assertEqual(ROOT / rig["baseImage"], layers.parent / "base.png")
                for name in ("base.png", "head_crop.png", "head_crop_meta.json"):
                    path = layers.parent / name
                    self.assertTrue(path.is_file(), path)
                for layer in rig["layers"]:
                    path = layers / layer["file"]
                    self.assertTrue(path.is_file(), path)

    def test_sheets(self):
        manifest = read(ROOT / "assets/avatar_manifest.json")
        for sheet in manifest["character"].get("sheets", []):
            path = ROOT / sheet["file"].lstrip("/")
            self.assertTrue(path.is_file(), path)
            config = path.with_name("sheet.config.json")
            if config.exists():
                spec = read(config)
                self.assertEqual(ROOT / spec["output"], path)
                for source in spec["inputs"].values():
                    self.assertTrue((ROOT / source).is_file(), source)


if __name__ == "__main__":
    unittest.main()
