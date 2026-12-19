"""Offline acceptance tests. All generated files live in TemporaryDirectory."""

import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np
from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
import process_layers as processor

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets" / "models" / "winter_coat"
SCHEMA = ROOT / "shared" / "rig_config.schema.json"
SCREEN = (8, 245, 16)
MASTER = (2048, 3072)
HEAD = (1024, 1024)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def shifted_patch(reference, boxes, dx, dy):
    raw = Image.new("RGB", reference.size, SCREEN)
    for box in boxes:
        raw.paste(reference.crop(box), (box[0] + dx, box[1] + dy))
    return raw


def assert_contract(test, value, schema, path="$"):
    """Check all validation keywords used by this repository's local schema."""
    types = {
        "object": (dict,), "array": (list,), "number": (float, int), "integer": (int,),
        "null": (type(None),), "string": (str,), "boolean": (bool,),
    }
    allowed = schema["type"]
    if isinstance(allowed, str):
        allowed = [allowed]
    test.assertTrue(any(type(value) in types[t] for t in allowed), f"{path} must be {allowed}")
    if "const" in schema:
        test.assertEqual(value, schema["const"], path)
    if "enum" in schema:
        test.assertIn(value, schema["enum"], path)
    if "minimum" in schema:
        test.assertGreaterEqual(value, schema["minimum"], path)
    if isinstance(value, float):
        test.assertTrue(math.isfinite(value), path)
    if isinstance(value, dict):
        for field in schema.get("required", []):
            test.assertIn(field, value, path)
        for field, subschema in schema.get("properties", {}).items():
            if field in value:
                assert_contract(test, value[field], subschema, f"{path}.{field}")
    if isinstance(value, list):
        for index, item in enumerate(value):
            assert_contract(test, item, schema["items"], f"{path}[{index}]")


class PixelTests(unittest.TestCase):
    def test_white_fur_mist_blue_and_despill(self):
        y, x = np.mgrid[:144, :256]
        # Pointed tufts on white fur and a mist-blue gradient on the same biased screen.
        top = 36 - (x % 12) * 1.7
        distance = np.minimum.reduce([y - top, 124 - y, x - 14, 242 - x])
        alpha = np.clip(distance / 3.5, 0, 1)
        gradient = np.clip((x - 100) / 110, 0, 1)[:, :, None]
        foreground = 255 - gradient * np.array([86, 48, 17])
        rgb = np.rint(foreground * alpha[:, :, None] + SCREEN * (1 - alpha[:, :, None]))
        raw = np.full((144, 256, 4), 255, np.uint8)
        raw[:, :, :3] = rgb
        palette = [(255, 255, 255), (255, 249, 231), (183, 210, 235),
                   (152, 222, 255), (246, 181, 68), (18, 28, 57)]
        raw[72, 30:36, :3] = palette

        result = processor.chroma_key(raw)
        np.testing.assert_array_equal(result[72, 30:36, :3], palette)
        self.assertTrue(np.all(result[alpha == 1, 3] == 255))
        self.assertTrue(np.all(result[alpha == 0, 3] == 0))
        edge = (alpha > 0) & (alpha < 1)
        soft = edge & (result[:, :, 3] > 0) & (result[:, :, 3] < 255)
        self.assertGreater(soft.sum(), 0.75 * edge.sum())
        self.assertGreater(np.unique(result[soft, 3]).size, 8)
        self.assertGreater(result[soft & (x < 100), :3].mean(), 240)
        # A green clamp alone can still turn mist blue into cyan at the fringe.
        mist = (x >= 210) & (alpha >= 0.2) & (alpha < 0.9)
        self.assertLess(np.abs(result[mist, :3] - foreground[mist]).mean(axis=0).max(), 6)
        self.assertLess(np.abs(result[mist, 3] - 255 * alpha[mist]).mean(), 6)
        r, g, b = result[result[:, :, 3] > 0, :3].astype(np.int16).T
        self.assertLessEqual((g - np.maximum(r, b)).max(), 8)
        disabled = processor.chroma_key(raw, 0)
        np.testing.assert_array_equal(result[:, :, 3], disabled[:, :, 3])
        np.testing.assert_array_equal(disabled[soft, :3], raw[soft, :3])

    def test_noise_thresholds_and_existing_alpha(self):
        rgba = np.zeros((32, 32, 4), np.uint8)
        rgba[2:4, 1:4] = (255, 255, 255, 127)   # 6 px
        rgba[8:11, 8:13] = (255, 255, 255, 255)  # 15 px
        rgba[20:24, 21:25] = (255, 255, 255, 255)  # 16 px
        rgba[28, :5] = (255, 255, 255, 255)
        for minimum, keep in [(16, 16), (6, 37)]:
            keyed = processor.chroma_key(rgba)
            processor.components(keyed, minimum, False)
            self.assertEqual(np.count_nonzero(keyed[:, :, 3]), keep)
            self.assertEqual(keyed[2, 1, 3], 127 if minimum == 6 else 0)

    def test_alignment_limits_and_low_confidence(self):
        rng = np.random.default_rng(303)
        reference = rng.integers(0, 256, (256, 256), dtype=np.uint8)
        sprite = np.zeros((256, 256, 4), np.uint8)
        sprite[92:152, 92:152, 3] = 255
        for shift in (-48, 48, 49):
            sprite[92:152, 92:152, :3] = reference[92:152, 92 + shift:152 + shift, None]
            dx, dy, _, warning = processor.align_layer(sprite, reference)
            self.assertEqual((dx, dy), (shift if abs(shift) <= 48 else 0, 0))
            self.assertEqual(bool(warning), abs(shift) > 48)
        dx, dy, score, warning = processor.align_layer(sprite, np.flipud(reference))
        self.assertEqual((dx, dy), (0, 0))
        self.assertLess(score, 0.60)
        self.assertTrue(warning)


class CliTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.raw = Path(temp.name) / "原始图层"
        self.out = Path(temp.name) / "输出图层"
        self.raw.mkdir()
        meta = read_json(ASSETS / "head_crop_meta.json")
        self.x, self.y = meta["x"], meta["y"]

    def run_cli(self, *args):
        cmd = [sys.executable, "-B", "-X", "utf8", "tools/process_layers.py",
               "--input", str(self.raw), "--output", str(self.out), *args]
        result = subprocess.run(cmd, cwd=ROOT, capture_output=True, encoding="utf-8")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.rig = read_json(self.out / "rig_config.json")
        self.layers = {item["id"]: item for item in self.rig["layers"]}
        self.report = read_json(self.out / "_qa_report.json")
        self.details = {item["id"]: item for item in self.report["layers"]}
        self.assertEqual(self.details.keys(), self.layers.keys())
        return result

    def test_translation_partial_input_and_rerun(self):
        with Image.open(ASSETS / "base.png") as base:
            raw = shifted_patch(base, [(850, 1000, 1025, 1150)], 7, -5)
            raw.save(self.raw / "01_tail.png")
        head = Image.new("RGB", (512, 512), (22, 229, 26))
        ImageDraw.Draw(head).rectangle((100, 90, 399, 415), fill="white")
        head.save(self.raw / "04_head_base_试用.webp", lossless=True)
        result = self.run_cli()
        self.assertIn("tail", result.stdout)
        self.assertIn("eye_white_L", result.stdout)
        self.assertEqual(self.report["processed"], ["tail", "head_base"])
        self.assertEqual(len(self.report["missing"]), 18)
        self.assertIn("eye_white_L", self.report["missing"])
        correction = self.layers["tail"]["alignment"]
        self.assertLessEqual(math.hypot(correction["dx"] + 7, correction["dy"] - 5), 1.5)
        self.assertGreater(correction["confidence"], 0.95)
        self.assertEqual(self.details["tail"]["nonTransparentPixels"], 175 * 150)
        self.assertEqual(self.layers["tail"]["pivot"], {"x": 998.75, "y": 1022.5})
        with Image.open(self.out / "01_tail.png") as image:
            self.assertEqual(image.getbbox(), (850, 1000, 1025, 1150))
        self.assertEqual(self.details["head_base"]["sourceSize"], {"width": 512, "height": 512})
        self.assertEqual(self.details["head_base"]["outputSize"], self.rig["canvas"])
        self.assertIn("[WARN] head_base", result.stderr)
        self.assertTrue(self.details["head_base"]["warnings"])
        self.assertTrue(self.report["warnings"])
        self.assertEqual(self.layers["head_base"]["alignment"]["dx"], 0)
        head_path = self.out / "04_head_base.png"
        with Image.open(head_path) as image:
            self.assertEqual(image.getpixel((self.x + 300, self.y + 300)), (255, 255, 255, 255))
            self.assertEqual(image.getpixel((self.x + 10, self.y + 10))[3], 0)

        unchanged = head_path.stat().st_mtime_ns
        point = {"x": 123.25, "y": 456}
        override = self.out / "pivot_overrides.json"
        override.write_text(json.dumps({"tail": point}), encoding="utf-8")
        self.run_cli("--layer", "01_tail", "--no-align", "--spill-strength", "0.5")
        self.assertEqual(head_path.stat().st_mtime_ns, unchanged)
        self.assertEqual(self.report["processed"], ["tail"])
        self.assertEqual(list(self.layers), ["tail", "head_base"])
        self.assertEqual(self.layers["tail"]["pivot"], point)
        self.assertEqual(self.layers["tail"]["bbox"]["x"], 857)
        self.assertEqual(read_json(override), {"tail": point})

    def test_eye_split_and_manual_priority(self):
        eyes = Image.new("RGB", HEAD, SCREEN)
        draw = ImageDraw.Draw(eyes)
        draw.rectangle((300, 400, 469, 459), fill="white")
        draw.line((469, 421, 523, 421), fill="white")  # Crosses x=512, still part of L.
        draw.rectangle((625, 400, 784, 459), fill="white")
        draw.rectangle((100, 100, 102, 103), fill="white")  # 12 px of isolated noise
        eyes.save(self.raw / "05_eye_whites_raw.png")
        irises = Image.new("RGB", HEAD, SCREEN)
        draw = ImageDraw.Draw(irises)
        draw.rectangle((320, 405, 349, 435), fill="black")
        draw.rectangle((640, 405, 669, 435), fill=(150, 204, 255))
        irises.save(self.raw / "06_irises.png")
        manual = Image.new("RGB", HEAD, SCREEN)
        ImageDraw.Draw(manual).rectangle((375, 405, 400, 435), fill=(246, 181, 68))
        manual.save(self.raw / "06_iris_L.png")

        self.run_cli("--no-align")
        x, y = self.x, self.y
        with (Image.open(self.out / "05_eye_white_L.png") as left,
              Image.open(self.out / "06_eye_white_R.png") as right):
            for image in (left, right):
                self.assertEqual((image.size, image.mode), (MASTER, "RGBA"))
            self.assertEqual(left.getbbox(), (x + 300, y + 400, x + 524, y + 460))
            self.assertEqual(right.getbbox(), (x + 625, y + 400, x + 785, y + 460))
            self.assertEqual(left.getpixel((x + 523, y + 421))[3], 255)
            self.assertEqual(right.getpixel((x + 523, y + 421))[3], 0)
            self.assertEqual(left.getpixel((x + 100, y + 100))[3], 0)
        self.assertEqual(self.layers["eye_white_R"]["pivot"], {"x": x + 705, "y": y + 430})
        self.assertEqual(self.layers["iris_L"]["alignment"]["sourceFile"], "06_iris_L.png")
        self.assertEqual(self.layers["iris_R"]["alignment"]["sourceFile"], "06_irises.png")
        with Image.open(self.out / "07_iris_L.png") as iris:
            self.assertEqual(iris.getpixel((x + 385, y + 415)), (246, 181, 68, 255))
            self.assertEqual(iris.getpixel((x + 330, y + 415))[3], 0)
        self.assertEqual(self.layers["iris_R"]["bbox"]["x"], x + 640)
        self.assertEqual(self.report["warnings"], [])

        # Reprocessing the combined file must not touch the manually supplied side.
        manual_path = self.out / "07_iris_L.png"
        unchanged = manual_path.stat().st_mtime_ns
        self.run_cli("--layer", "06_irises", "--no-align")
        self.assertEqual(self.report["processed"], ["iris_R"])
        self.assertEqual(manual_path.stat().st_mtime_ns, unchanged)
        self.assertEqual(self.layers["iris_L"]["alignment"]["sourceFile"], "06_iris_L.png")

    def test_schema_full_set_and_inherited_offsets(self):
        # Stand-ins for all 14 sources, including smaller full-body and JPEG input.
        body = Image.new("RGB", (1024, 1536), SCREEN)
        ImageDraw.Draw(body).rectangle((400, 800, 650, 1190), fill=(19, 27, 52))
        for stem in ("01_tail", "02_hair_back", "03_body"):
            body.save(self.raw / (stem + ".png"))
        single = Image.new("RGB", HEAD, SCREEN)
        ImageDraw.Draw(single).rectangle((180, 100, 850, 220), fill=(188, 207, 238))
        for stem in ("04_head_base", "12_hair_front", "13_hair_bow"):
            single.save(self.raw / (stem + ".png"))
        pair = Image.new("RGB", HEAD, SCREEN)
        draw = ImageDraw.Draw(pair)
        draw.ellipse((240, 325, 400, 380), fill="white")
        draw.ellipse((600, 325, 785, 380), fill="white")
        for stem in ("05_eye_whites", "06_irises", "07b_eyelids_closed", "11_ears"):
            pair.save(self.raw / (stem + ".png"))
        pair.save(self.raw / "08_brows.jpg", quality=97)
        with Image.open(ASSETS / "head_crop.png") as head:
            lids = shifted_patch(head, [(200, 450, 460, 540), (580, 450, 805, 540)], 5, -4)
            lids.save(self.raw / "07_eyelids.png")
            mouth = shifted_patch(head, [(440, 670, 550, 740)], -8, 6)
            mouth.save(self.raw / "09_mouth_closed.png")
        opened = Image.new("RGB", HEAD, SCREEN)
        ImageDraw.Draw(opened).rectangle((420, 760, 570, 840), fill=(120, 10, 30))
        opened.save(self.raw / "10_mouth_open_fang.png")

        self.run_cli()
        assert_contract(self, self.rig, read_json(SCHEMA))
        self.assertEqual(self.rig["baseImage"], "assets/models/winter_coat/base.png")
        self.assertEqual(self.rig["canvas"], {"width": 2048, "height": 3072})
        self.assertEqual(self.report["missing"], [])
        self.assertEqual(len(self.layers), 20)
        self.assertEqual([item["zIndex"] for item in self.rig["layers"]],
                         [10, 20, 25, 30, 50, 51, 60, 61, 70, 71, 72, 73, 80, 81, 90, 91, 100, 101, 110, 120])
        hidden = {key for key, item in self.layers.items() if not item["visible"]}
        self.assertEqual(hidden, {"eyelid_closed_L", "eyelid_closed_R", "mouth_open_fang"})
        self.assertEqual(self.layers["tail"]["physics"], {
            "stiffness": 28, "damping": 4.5, "mass": 1.2, "maxAngleDeg": 18, "gravity": 0.3})
        self.assertEqual(self.layers["hair_back"]["parallax"], {"x": -18, "y": -8})
        self.assertEqual(self.layers["hair_bow"]["physics"]["mass"], 0.7)
        for side in ("L", "R"):
            self.assertEqual(self.layers[f"iris_{side}"]["maskBy"], f"eye_white_{side}")
            self.assertEqual(self.layers[f"iris_{side}"]["parent"], f"eye_{side}")
            for prefix in ("eyelid", "eyelid_closed"):
                alignment = self.layers[f"{prefix}_{side}"]["alignment"]
                self.assertEqual((alignment["dx"], alignment["dy"]), (-5, 4))
        for key in ("mouth_closed", "mouth_open_fang"):
            alignment = self.layers[key]["alignment"]
            self.assertEqual((alignment["dx"], alignment["dy"]), (8, -6))
        for key, layer in self.layers.items():
            with self.subTest(layer=key), Image.open(self.out / layer["file"]) as png:
                self.assertEqual((png.size, png.mode), (MASTER, "RGBA"))
                x, y, w, h = (layer["bbox"][k] for k in ("x", "y", "width", "height"))
                self.assertEqual(png.getbbox(), (x, y, x + w, y + h))
                self.assertGreater(self.details[key]["nonTransparentPixels"], 0)
        with Image.open(self.out / "_qa_composite.png") as qa:
            self.assertEqual(qa.size, (1800, 900))
            # Open mouth is hidden. The dark body must be visible against white.
            mouth = (600 + round((self.x + 495) * 600 / 2048), round((self.y + 800) * 900 / 3072))
            self.assertEqual(qa.getpixel(mouth), (255, 255, 255))
            self.assertEqual(qa.getpixel((900, 550)), (19, 27, 52))


if __name__ == "__main__":
    unittest.main(verbosity=2)
