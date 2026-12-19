"""Convert green-screen layer art into aligned RGBA sprites and a 2.5D avatar rig."""

import argparse
import json
import math
import os
import sys
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets" / "models" / "winter_coat"
CANVAS = (2048, 3072)
MAX_SHIFT = 48
MIN_CONFIDENCE = 0.60
EXTENSIONS = (".png", ".webp", ".jpg", ".jpeg")


@dataclass(frozen=True)
class Layer:
    source: str
    stem: str
    z: int
    parent: str
    name: str

    @property
    def id(self):
        return self.stem.split("_", 1)[1]

    @property
    def space(self):
        return "full_body" if self.source in {"01_tail", "02_hair_back", "03_body", "03c_cardigan_front"} else "head_crop"

    @property
    def side(self):
        if self.source.endswith(("_L", "_R")):
            return None
        return self.id[-1] if self.id.endswith(("_L", "_R")) else None

    @property
    def aliases(self):
        if not self.side:
            return (self.source, self.stem) if self.source != self.stem else (self.source,)
        # Raw number + singular id, plural + side, or the final numbered filename.
        number = self.source.split("_", 1)[0]
        return (f"{number}_{self.id}", f"{self.source}_{self.side}", self.stem, self.source)


# Ordered so replacement expressions can reuse the alignment of the neutral pose.
LAYERS = (
    Layer("01_tail", "01_tail", 10, "body", "尾巴"),
    Layer("02_hair_back", "02_hair_back", 20, "head", "后发"),
    Layer("04_head_base", "04_head_base", 25, "head", "脸底"),
    Layer("03_body", "03_body", 30, "body", "身体"),
    Layer("05_eye_whites", "05_eye_white_L", 50, "eye_L", "左眼白"),
    Layer("05_eye_whites", "06_eye_white_R", 51, "eye_R", "右眼白"),
    Layer("06_irises", "07_iris_L", 60, "eye_L", "左虹膜"),
    Layer("06_irises", "08_iris_R", 61, "eye_R", "右虹膜"),
    Layer("07_eyelids", "09_eyelid_L", 70, "eye_L", "左眼睑"),
    Layer("07_eyelids", "10_eyelid_R", 71, "eye_R", "右眼睑"),
    Layer("07b_eyelids_closed", "09b_eyelid_closed_L", 72, "eye_L", "左闭眼"),
    Layer("07b_eyelids_closed", "10b_eyelid_closed_R", 73, "eye_R", "右闭眼"),
    Layer("08_brows", "11_brow_L", 80, "head", "左眉"),
    Layer("08_brows", "12_brow_R", 81, "head", "右眉"),
    Layer("09_mouth_closed", "13_mouth_closed", 90, "mouth", "闭口"),
    Layer("10_mouth_open_fang", "14_mouth_open_fang", 91, "mouth", "张口露牙"),
    Layer("11_ears", "15_ear_L", 100, "head", "左耳"),
    Layer("11_ears", "16_ear_R", 101, "head", "右耳"),
    Layer("12_hair_front", "17_hair_front", 110, "head", "前发"),
    Layer("13_hair_bow", "18_hair_bow", 120, "head", "发饰"),
)
# Optional expression and v2 split-layer upgrades (processed automatically when present, never flagged as missing).
OPTIONAL_LAYERS = (
    Layer("03c_cardigan_front", "03c_cardigan_front", 35, "body", "开衫前襟"),
    Layer("07c_eyelids_happy", "09c_eyelid_happy_L", 74, "eye_L", "左笑眼"),
    Layer("07c_eyelids_happy", "10c_eyelid_happy_R", 75, "eye_R", "右笑眼"),
    Layer("09b_mouth_smile", "13b_mouth_smile", 92, "mouth", "微笑闭口"),
    Layer("09c_mouth_tiny_u", "13c_mouth_tiny_u", 93, "mouth", "微张小圆口"),
    Layer("09d_mouth_pout", "13d_mouth_pout", 94, "mouth", "轻嘟闭口"),
    Layer("10b_mouth_small_o", "14b_mouth_small_o", 95, "mouth", "圆润小O口"),
    Layer("10c_mouth_half_e", "14c_mouth_half_e", 96, "mouth", "扁宽说话口"),
    Layer("10d_mouth_mid_a", "14d_mouth_mid_a", 97, "mouth", "自然中张口"),
    Layer("12a_hair_front_L", "17a_hair_front_L", 110, "head", "左前发与白挑染"),
    Layer("12b_hair_front_C", "17b_hair_front_C", 111, "head", "中间刘海"),
    Layer("12c_hair_front_R", "17c_hair_front_R", 112, "head", "右前发"),
)
SPLIT_FRONT_HAIR_IDS = ("hair_front_L", "hair_front_C", "hair_front_R")
ALL_LAYERS = LAYERS + OPTIONAL_LAYERS
INHERIT = {
    "eyelid_closed_L": "eyelid_L",
    "eyelid_closed_R": "eyelid_R",
    "eyelid_happy_L": "eyelid_L",
    "eyelid_happy_R": "eyelid_R",
    "mouth_open_fang": "mouth_closed",
    "mouth_smile": "mouth_closed",
    "mouth_tiny_u": "mouth_closed",
    "mouth_pout": "mouth_closed",
    "mouth_small_o": "mouth_closed",
    "mouth_half_e": "mouth_closed",
    "mouth_mid_a": "mouth_closed",
}
PIVOT_FRACTIONS = {
    "tail": (0.85, 0.15), "hair_back": (0.5, 0.12), "body": (0.5, 1.0),
    "cardigan_front": (0.5, 0.12),
    "head_base": (0.5, 0.92), "ear_L": (0.85, 0.85), "ear_R": (0.15, 0.85),
    "hair_front": (0.5, 0.1), "hair_front_L": (0.72, 0.08),
    "hair_front_C": (0.5, 0.08), "hair_front_R": (0.28, 0.08),
    "hair_bow": (0.5, 0.35),
}
PARALLAX = {
    "body": (0, 0), "tail": (0, 0), "cardigan_front": (2, 1),
    "hair_back": (-18, -8), "head_base": (8, 5),
    "hair_front": (14, 8), "hair_front_L": (15, 8),
    "hair_front_C": (14, 8), "hair_front_R": (15, 8),
    "hair_bow": (16, 9), "ear_L": (10, 6), "ear_R": (10, 6),
}


def physics(stiffness, damping, mass, angle, gravity):
    return dict(stiffness=stiffness, damping=damping, mass=mass, maxAngleDeg=angle, gravity=gravity)


PHYSICS = {
    "tail": physics(28, 4.5, 1.2, 18, 0.3),
    "cardigan_front": physics(38, 6.5, 1.1, 4, 0.2),
    "hair_back": physics(32, 5.5, 1.4, 8, 0.4),
    "hair_front": physics(45, 6.5, 0.8, 6, 0.25),
    "hair_front_L": physics(40, 5.8, 0.9, 8, 0.3),
    "hair_front_C": physics(54, 7.2, 0.65, 5, 0.2),
    "hair_front_R": physics(42, 6.0, 0.85, 7, 0.28),
    "hair_bow": physics(52, 6.0, 0.7, 12, 0.2),
    "ear_L": physics(68, 7.0, 0.5, 10, 0.1),
    "ear_R": physics(68, 7.0, 0.5, 10, 0.1),
}


def discover(folder, requested):
    """Resolve each output independently so a hand-drawn side always wins."""
    wanted = requested.lower() if requested else None
    aliases = {alias.lower() for layer in ALL_LAYERS for alias in layer.aliases}
    candidates = {}
    for path in folder.iterdir():
        ext = path.suffix.lower()
        if ext not in EXTENSIONS or not path.is_file():
            continue
        stem = path.stem.lower()
        # Use the longest prefix. A suffix like "_raw" is not a side marker.
        matches = (k for k in aliases if stem.startswith(k)
                   and not (k.endswith(("_l", "_r")) and stem[len(k):len(k) + 1].isalpha()))
        key = max(matches, key=len, default=None)
        if key:
            rank = (stem != wanted, stem != key, EXTENSIONS.index(ext), path.name.lower())
            if key not in candidates or rank < candidates[key][0]:
                candidates[key] = (rank, path)

    groups = {}
    for layer in ALL_LAYERS:
        for alias in layer.aliases:
            match = candidates.get(alias.lower())
            if match:
                path = match[1]
                if not wanted or wanted in (alias.lower(), path.stem.lower()):
                    split = bool(layer.side and alias == layer.source)
                    groups.setdefault((path, split), []).append(layer)
                break
    if requested and not groups:
        raise ValueError(f"未找到可处理的原始图层 {requested!r}，请检查 --input 和文件名")
    return groups


def screen_color(rgb):
    """Median of green samples in four corner patches, in RGB order."""
    n = max(1, min(32, min(rgb.shape[:2]) // 12))
    corners = np.concatenate([rgb[y, x].reshape(-1, 3)
                              for y in (slice(n), slice(-n, None))
                              for x in (slice(n), slice(-n, None))]).astype(np.float32)
    green = corners[:, 1] - np.maximum(corners[:, 0], corners[:, 2]) > 48
    if not green.any():
        return np.array([0, 255, 0], np.float32)
    return np.median(corners[green], axis=0)


def refine_edges(src, bg, excess, screen):
    """Fit mixed pixels to a line between the screen and nearby solid foreground."""
    edge = (screen > 0) & (screen < 1)
    if not edge.any():
        return
    # An excess-only matte underestimates the screen contribution next to blue hair.
    # Erode two pixels so color samples do not themselves contain the green fringe.
    solid = ((excess <= 0) & (src[:, :, 3] >= 224)).astype(np.uint8)
    solid = cv2.erode(solid, np.ones((5, 5), np.uint8))
    samples = src.copy()
    samples[:, :, 3] = solid
    samples[solid == 0] = 0
    sums = cv2.boxFilter(samples, cv2.CV_32F, (13, 13), normalize=False)
    edge &= sums[:, :, 3] >= 3
    near = sums[edge]
    direction = near[:, :3] / near[:, 3:] - bg
    observed = src[edge, :3] - bg
    norm = np.maximum((direction ** 2).sum(axis=1), 1)
    alpha = np.clip((direction * observed).sum(axis=1) / norm, 0, 1)
    # Trust the fit only where the two colors explain the pixel, e.g. not at a seam
    # between a navy outline and white fur. Fine isolated hairs keep the soft key.
    error = np.abs(observed - alpha[:, None] * direction).max(axis=1)
    weight = np.clip((12 - error) / 8, 0, 1)
    screen[edge] += weight * (1 - alpha - screen[edge])


def chroma_key(rgba, spill_strength=1.0, cyan_despill=False):
    """Estimate soft coverage and recover straight foreground RGB, in bounded strips."""
    bg = screen_color(rgba[:, :, :3])
    screen_excess = bg[1] - max(bg[0], bg[2])
    result = np.empty_like(rgba)
    for y in range(0, len(rgba), 256):
        # Overlap strips by the 2 px erosion and 6 px local color radius.
        start = max(0, y - 8)
        src = rgba[start:y + 256 + 8]
        hsv = cv2.cvtColor(src[:, :, :3], cv2.COLOR_RGB2HSV)
        color = src[:, :, :3].astype(np.float32)
        excess = color[:, :, 1] - np.maximum(color[:, :, 0], color[:, :, 2])
        # Hue wraps at 180 in OpenCV. Green is 60. Neutrals and blue/gold stay opaque.
        hue = np.clip((32 - np.abs(hsv[:, :, 0].astype(np.float32) - 60)) / 12, 0, 1)
        sat = np.clip(hsv[:, :, 1].astype(np.float32) / 28, 0, 1)
        screen = np.clip((excess - 2) / (screen_excess - 10), 0, 1) * hue * sat
        refine_edges(src, bg, excess, screen)
        near_screen = cv2.dilate((screen > 0.015).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
        rows = slice(y - start, y - start + 256)
        screen, color, near_screen = screen[rows], color[rows], near_screen[rows]
        coverage = 1 - screen
        out = result[y:y + 256]
        out[:, :, 3] = np.rint(src[rows, :, 3] * coverage).astype(np.uint8)

        if spill_strength:
            # Undo screen blending first. Just clamping G would turn white fur gray.
            clean = (color - screen[:, :, None] * bg) / np.maximum(coverage[:, :, None], 0.02)
            residual = np.maximum(clean[:, :, 1] - np.maximum(clean[:, :, 0], clean[:, :, 2]), 0)
            # Above 1, strengthen only the residual green clamp, not RGB unmixing.
            clean[:, :, 1] -= residual * (2 - 1 / max(1, spill_strength))
            clean += np.minimum(0.12 * residual, 8)[:, :, None]
            if cyan_despill:
                # Calibrated to base-2K true periwinkle hair (median t=0.227, p98=0.310):
                # JPEG 8x8 macroblock green bleed pushes G up toward B on wispy hair/fur edges.
                target_g = 0.72 * clean[:, :, 0] + 0.28 * clean[:, :, 2] + 2.0
                cool_mask = near_screen & (clean[:, :, 2] > clean[:, :, 0] + 6.0) & (clean[:, :, 1] > target_g)
                clean[:, :, 1] = np.where(cool_mask, target_g, clean[:, :, 1])
                # Also strip faint mint tint on near-white/neutral wispy tips (e.g. white hair streak)
                neutral_excess = np.maximum(clean[:, :, 1] - np.maximum(clean[:, :, 0], clean[:, :, 2]), 0)
                clean[:, :, 1] = np.where(near_screen, clean[:, :, 1] - neutral_excess, clean[:, :, 1])
            color += min(1, spill_strength) * (clean - color)
        out[:, :, :3] = np.clip(np.rint(color), 0, 255).astype(np.uint8)
        out[out[:, :, 3] == 0] = 0
    return result


def components(rgba, min_area, split):
    """Filter small islands and faint chroma-key corner haze. Each component belongs wholly to one side."""
    alpha = rgba[:, :, 3]
    rgba[alpha < 4] = 0
    alpha = rgba[:, :, 3]
    num_labels, labels, stats, centers = cv2.connectedComponentsWithStats((alpha > 0).astype(np.uint8))
    keep = stats[:, cv2.CC_STAT_AREA] >= min_area
    keep[0] = False
    for lbl in range(1, num_labels):
        if keep[lbl] and int(alpha[labels == lbl].max()) < 32:
            keep[lbl] = False
    rgba[~keep[labels]] = 0
    if split:
        return (centers[:, 0] < rgba.shape[1] / 2)[labels]
    return None


def align_layer(rgba, reference):
    """Masked zero-mean NCC in native pixels. Return the correction, score and warning."""
    core = cv2.erode((rgba[:, :, 3] >= 224).astype(np.uint8), np.ones((5, 5), np.uint8),
                     borderType=cv2.BORDER_CONSTANT, borderValue=0)
    x, y, w, h = cv2.boundingRect(core)
    if cv2.countNonZero(core) < 32:
        return 0, 0, 0.0, "前景核心不足，使用 (0, 0)"
    mask = core[y:y + h, x:x + w]
    template = cv2.cvtColor(rgba[y:y + h, x:x + w], cv2.COLOR_RGBA2GRAY)
    if cv2.meanStdDev(template, mask=mask)[1].item() < 3:
        return 0, 0, 0.0, "前景纹理不足，使用 (0, 0)"

    # One extra ring detects peaks still rising at the search boundary. Never apply it.
    radius = MAX_SHIFT + 1
    left, top = max(0, x - radius), max(0, y - radius)
    search = reference[top:y + h + radius, left:x + w + radius]
    scores = cv2.matchTemplate(search, template, cv2.TM_CCOEFF_NORMED, mask=mask)
    # Flat windows can produce infinities, NaNs or spurious scores in masked OpenCV NCC.
    scores[~np.isfinite(scores) | (scores > 1.001)] = -1
    _, peak, _, (px, py) = cv2.minMaxLoc(scores)
    dx, dy = left + px - x, top + py - y
    confidence = round(min(1.0, max(0.0, peak)), 6)
    if max(abs(dx), abs(dy)) > MAX_SHIFT:
        return 0, 0, confidence, f"偏移 ({dx}, {dy}) 超过 ±{MAX_SHIFT}px，使用 (0, 0)"
    if confidence < MIN_CONFIDENCE:
        return 0, 0, confidence, f"对齐置信度低 ({confidence:.3f})，使用 (0, 0)"
    scores[max(py - 3, 0):py + 4, max(px - 3, 0):px + 4] = -1
    if scores.max() >= peak - 0.01:
        return 0, 0, confidence, "存在多个近似匹配位置，使用 (0, 0)"
    return dx, dy, confidence, None


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
                    encoding="utf-8")


def load_references(base_path, meta_path):
    raw = read_json(meta_path)
    meta = {k: raw.get(k) for k in ("x", "y", "width", "height")}
    x, y, w, h = meta.values()
    if (not all(type(v) is int for v in meta.values()) or min(x, y) < 0 or min(w, h) <= 0
            or x + w > CANVAS[0] or y + h > CANVAS[1]):
        raise ValueError(f"裁剪坐标无效或超出画布 {meta}")
    with Image.open(base_path) as image:
        if image.size != CANVAS:
            raise ValueError(f"主图必须为 {CANVAS[0]}×{CANVAS[1]}，实际为 {image.size}")
        base = image.convert("RGB")
    crop_file = Path(raw.get("crop_file", "head_crop.png"))
    candidates = (meta_path.parent / crop_file, meta_path.parent / crop_file.name, ROOT / crop_file)
    crop_path = next((path for path in candidates if path.is_file()), None)
    if crop_path and (base_path.resolve() == (ASSETS / "base.png").resolve()
                      or meta_path.resolve() != (ASSETS / "head_crop_meta.json").resolve()):
        with Image.open(crop_path) as image:
            if image.size != (w, h):
                raise ValueError(f"头图尺寸与 {meta_path} 不符")
            head = image.convert("L")
    else:
        # A custom master with default metadata must not match against the original face.
        head = base.crop((x, y, x + w, y + h)).convert("L")
    return base, meta, {"full_body": np.asarray(base.convert("L")), "head_crop": np.asarray(head)}


def read_overrides(path):
    if not path.exists():
        return {}
    values = read_json(path)
    if isinstance(values, dict):
        for key in ("pivots", "layers", "overrides"):
            if key in values:
                values = values[key]
                break
    if isinstance(values, list):
        values = {item["id"]: item["pivot"] for item in values}
    if not isinstance(values, dict):
        raise ValueError(f"支点文件格式有误 {path}")
    result = {}
    for layer in ALL_LAYERS:
        if layer.id not in values:
            continue
        point = values[layer.id]
        if isinstance(point, dict):
            point = point.get("pivot", point)
        if not isinstance(point, dict) or not all(
            type(point.get(axis)) in (int, float) and math.isfinite(point[axis])
            for axis in ("x", "y")
        ):
            raise ValueError(f"{path} 中的 {layer.id} 支点需要有限数值 x、y")
        result[layer.id] = {"x": point["x"], "y": point["y"]}
    return result


def rig_layer(layer, bbox, alignment, overrides):
    fx, fy = PIVOT_FRACTIONS.get(layer.id, (0.5, 0.5))
    pivot = {"x": round(bbox["x"] + bbox["width"] * fx, 3),
             "y": round(bbox["y"] + bbox["height"] * fy, 3)}
    px, py = PARALLAX.get(layer.id, (15, 9))
    return {
        "id": layer.id, "name": layer.name, "file": layer.stem + ".png",
        "zIndex": layer.z, "parent": layer.parent, "visible": layer.id not in INHERIT,
        "maskBy": f"eye_white_{layer.side}" if layer.source == "06_irises" else None,
        "pivot": overrides.get(layer.id, pivot), "bbox": bbox,
        "parallax": {"x": px, "y": py}, "physics": PHYSICS.get(layer.id),
        "alignment": alignment,
    }


def size_info(size):
    return {"width": size[0], "height": size[1]}


def qa_composite(base, entries, output):
    composite = Image.new("RGB", CANVAS, "white")
    masks = {}
    for entry in entries:
        if not entry["visible"]:
            continue
        with Image.open(output / entry["file"]) as sprite:
            alpha = sprite.getchannel("A")
            if entry["id"].startswith("eye_white_"):
                masks[entry["id"]] = alpha
            if entry["maskBy"] in masks:
                alpha = ImageChops.multiply(alpha, masks[entry["maskBy"]])
            composite.paste(sprite, (0, 0), alpha)
    # Compute absolute error before downsampling so thin misaligned edges stay visible.
    diff = np.max(cv2.absdiff(np.asarray(base), np.asarray(composite)), axis=2)
    tile = (600, 900)
    heat = cv2.applyColorMap(cv2.resize(diff, tile, interpolation=cv2.INTER_AREA), cv2.COLORMAP_INFERNO)
    strip = Image.new("RGB", (3 * tile[0], tile[1]))
    strip.paste(base.resize(tile, Image.Resampling.LANCZOS))
    strip.paste(composite.resize(tile, Image.Resampling.LANCZOS), (tile[0], 0))
    strip.paste(Image.fromarray(cv2.cvtColor(heat, cv2.COLOR_BGR2RGB)), (2 * tile[0], 0))
    strip.save(output / "_qa_composite.png")


def load_previous(output, replacing, rig):
    """A targeted rerun keeps the other generated files and their diagnostics."""
    config_path = output / "rig_config.json"
    if not config_path.is_file():
        return {}, {}
    previous = read_json(config_path)
    for field in ("version", "canvas", "baseImage", "headCropMeta"):
        if previous.get(field) != rig[field]:
            raise ValueError(f"现有配置的 {field} 不匹配，请去掉 --layer 重新完整处理")
    # Preserve body-derived 3D collar back wall and jaw-split neck when present.
    valid = {layer.id: layer.stem + ".png" for layer in ALL_LAYERS if layer not in replacing}
    if "body" in valid:
        valid["collar_back"] = "03b_collar_back.png"
    if "head_base" in valid:
        valid["neck"] = "04a_neck.png"
    entries = {item["id"]: item for item in previous["layers"]
               if valid.get(item["id"]) == item["file"] and (output / item["file"]).is_file()}
    report_path = output / "_qa_report.json"
    old = read_json(report_path)["layers"] if report_path.is_file() else []
    return entries, {item["id"]: item for item in old if item["id"] in entries}


def extract_closed_mouth_from_head_rgb(head_rgb):
    """Losslessly extract the original cool-cute closed mouth from head_crop.png skin background."""
    h, w = head_rgb.shape[:2]
    x0, x1 = int(w * 0.47), int(w * 0.56)
    y0, y1 = int(h * 0.46), int(h * 0.52)
    roi = head_rgb[y0:y1, x0:x1].astype(np.float32)
    border = np.concatenate([roi[:5].reshape(-1, 3), roi[-5:].reshape(-1, 3)], axis=0)
    skin = np.median(border, axis=0)
    diff = np.linalg.norm(roi - skin, axis=2)
    # Soft alpha around the mouth stroke and lip shadow, zeroed outside an elliptical window.
    yy, xx = np.mgrid[y0:y1, x0:x1]
    cx, cy = w * 0.5127, h * 0.4844
    ell = ((xx - cx) / 36.0) ** 2 + ((yy - cy) / 14.0) ** 2
    window = np.clip((1.0 - ell) / 0.35, 0.0, 1.0)
    alpha = np.clip((diff - 5.0) / 36.0, 0.0, 1.0) * window
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    # Recover clean stroke RGB without skin halo
    fg = (roi - (1.0 - alpha[:, :, None]) * skin) / np.maximum(alpha[:, :, None], 0.08)
    rgba[y0:y1, x0:x1, :3] = np.clip(np.rint(fg), 0, 255).astype(np.uint8)
    rgba[y0:y1, x0:x1, 3] = np.rint(alpha * 255).astype(np.uint8)
    rgba[rgba[:, :, 3] < 4] = 0
    return rgba


def split_head_and_neck(head_canvas):
    """Split a real anime head_base PNG along its crisp jawline into neck (z=23) + clean jaw-cut head (z=32)."""
    hb = np.asarray(head_canvas).copy()
    alpha = hb[:, :, 3]
    bounds = head_canvas.getchannel("A").getbbox()
    if not bounds:
        return None
    bx0, by0, bx1, by1 = bounds
    bw, bh = bx1 - bx0, by1 - by0
    if bw < 120 or bh < 200:
        return None

    # Locate the narrowest neck waist in the lower portion (handles both turtleneck stems and low-neck collarbones)
    best_w = 10**9
    neck_waist_y = None
    nx0 = nx1 = 0
    for probe_y in range(by0 + int(bh * 0.68), by1 - max(8, int(bh * 0.08)) + 1):
        xs_row = np.where(alpha[probe_y, :] > 128)[0]
        if 30 <= len(xs_row) < best_w:
            best_w = len(xs_row)
            neck_waist_y = probe_y
            nx0, nx1 = int(xs_row.min()), int(xs_row.max())
    if neck_waist_y is None or best_w > bw * 0.52:
        return None

    # Search jawline above/around the neck waist
    y_search0 = by0 + int(bh * 0.58)
    y_search1 = min(CANVAS[1], max(by0 + int(bh * 0.76), neck_waist_y + 18))
    jaw_y = {}
    scores_peak = []
    for x in range(max(0, nx0 - 4), min(CANVAS[0], nx1 + 5)):
        col = hb[y_search0:y_search1, x]
        valid = col[:, 3] > 128
        if not valid.any():
            continue
        g = col[:, 1].astype(np.float32)
        g[~valid] = 255.0
        above = np.array([g[max(0, i - 8):max(1, i - 2)].mean() for i in range(len(g))])
        below = np.array([g[min(len(g) - 1, i + 2):min(len(g), i + 10)].mean() for i in range(len(g))])
        score = (255.0 - g) * 1.4 + np.maximum(0.0, above - below) * 0.9
        score[~valid] = -999.0
        best = int(np.argmax(score))
        scores_peak.append(float(score[best]))
        jaw_y[x] = y_search0 + best

    # Require genuine dark jawline contrast (skips flat synthetic boxes)
    if len(jaw_y) < 30 or float(np.median(scores_peak)) < 55.0:
        return None

    xs = sorted(jaw_y.keys())
    ys = np.array([jaw_y[x] for x in xs], dtype=np.float32)
    ys_smooth = cv2.medianBlur(ys.reshape(1, -1), 5).flatten()
    chin_y = int(ys_smooth.max())

    head_only = hb.copy()
    neck_only = np.zeros_like(hb)

    for idx, x in enumerate(xs):
        jy = float(ys_smooth[idx])
        # Head keeps everything up to jy + 1.0 (retaining crisp dark jawline stroke)
        for y in range(max(0, int(jy) - 1), min(CANVAS[1], by1 + 2)):
            if y > jy + 1.5:
                head_only[y, x, 3] = 0
            elif y > jy - 0.5:
                t = (y - (jy - 0.5)) / 2.0
                head_only[y, x, 3] = int(round(head_only[y, x, 3] * (1.0 - t)))

        # Neck keeps everything starting 2px below jawline (drops stray jaw-corner outline nubs)
        neck_start = min(CANVAS[1] - 1, int(jy) + 2)
        neck_only[neck_start:, x] = hb[neck_start:, x]

        # Extrapolate clean shaded neck skin 28px upward behind the jaw so pitch/yaw never exposes a gap
        if nx0 + 2 <= x <= nx1 - 2:
            src_y0 = min(CANVAS[1] - 1, int(jy) + 6)
            src_y1 = min(CANVAS[1], int(jy) + 14)
            sample = hb[src_y0:src_y1, x]
            opaque = sample[sample[:, 3] > 200]
            if len(opaque) > 0:
                fill_rgb = np.clip(np.median(opaque[:, :3], axis=0) * 0.96, 0, 255).astype(np.uint8)
                top_fill = max(0, int(jy) - 28)
                for y in range(top_fill, neck_start + 1):
                    fade = min(1.0, (y - top_fill) / 6.0)
                    neck_only[y, x, :3] = fill_rgb
                    neck_only[y, x, 3] = max(neck_only[y, x, 3], int(round(255 * fade)))

    # Preserve wider lower collarbone/trapezius skin outside [nx0-4..nx1+5] below chin_y for low-neck tops
    collar_y0 = min(CANVAS[1], chin_y + 2)
    x_left_end = min(xs)
    x_right_start = max(xs) + 1
    if x_left_end > bx0:
        neck_only[collar_y0:by1 + 1, bx0:x_left_end] = hb[collar_y0:by1 + 1, bx0:x_left_end]
    if x_right_start <= bx1:
        neck_only[collar_y0:by1 + 1, x_right_start:bx1 + 1] = hb[collar_y0:by1 + 1, x_right_start:bx1 + 1]

    # Clean any stray neck residue below chin tip on head_only
    head_only[min(CANVAS[1], chin_y + 4):, :, 3] = 0
    head_only[head_only[:, :, 3] == 0] = 0
    neck_only[neck_only[:, :, 3] == 0] = 0
    return Image.fromarray(head_only), Image.fromarray(neck_only)


def split_turtleneck_collar_back(base_rgb, body_canvas, head_canvas):
    """Split the turtleneck back inner wall behind head_base (z=22) so neck sits inside the 3D collar."""
    body_arr = np.asarray(body_canvas).copy()
    head_arr = np.asarray(head_canvas)
    # Locate neck columns near the upper body overlap zone
    overlap = (body_arr[:, :, 3] > 128) & (head_arr[:, :, 3] > 128)
    oy, ox = np.where(overlap)
    if len(oy) < 200:
        return None
    neck_y = int(np.percentile(oy, 35))
    neck_xs = np.where(head_arr[neck_y, :, 3] > 128)[0]
    if len(neck_xs) < 20:
        return None
    nx0, nx1 = int(neck_xs.min()), int(neck_xs.max())
    y_top = max(0, int(oy.min()) - 15)
    y_bot = min(CANVAS[1], int(oy.min()) + 55)

    xs_v, ys_v = [], []
    for x in range(nx0, nx1 + 1):
        col = base_rgb[y_top:y_bot, x].astype(np.int16)
        b_col = body_arr[y_top:y_bot, x, 3]
        mask = (b_col > 64) & (col[:, 0] > 195) & ((col[:, 0] - col[:, 1]) > 22)
        ys = np.where(mask)[0]
        if len(ys) >= 4:
            xs_v.append(x)
            ys_v.append(y_top + int(ys[-1]))
    if len(xs_v) < max(16, (nx1 - nx0) // 3):
        return None

    poly = np.poly1d(np.polyfit(np.array(xs_v, np.float32), np.array(ys_v, np.float32), 2))
    y0, y1 = max(0, y_top - 5), min(CANVAS[1], y_bot + 5)
    x0, x1 = max(0, nx0 - 16), min(CANVAS[0], nx1 + 16)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    rim_y = poly(xx)
    cx = (nx0 + nx1) * 0.5
    half_w = (nx1 - nx0) * 0.5 + 10.0
    x_win = np.clip((half_w - np.abs(xx - cx)) / 6.0, 0.0, 1.0)
    back_weight = x_win * np.clip((rim_y + 1.0 - yy) / 2.5, 0.0, 1.0)

    orig_a = body_arr[y0:y1, x0:x1, 3].astype(np.float32)
    back_a = np.rint(orig_a * back_weight).astype(np.uint8)
    front_a = np.rint(orig_a * (1.0 - back_weight)).astype(np.uint8)
    if np.count_nonzero(back_a) < 50:
        return None

    collar_back = np.zeros_like(body_arr)
    collar_back[y0:y1, x0:x1, :3] = body_arr[y0:y1, x0:x1, :3]
    collar_back[y0:y1, x0:x1, 3] = back_a
    collar_back[collar_back[:, :, 3] == 0] = 0

    body_arr[y0:y1, x0:x1, 3] = front_a
    body_arr[body_arr[:, :, 3] == 0] = 0
    return Image.fromarray(body_arr), Image.fromarray(collar_back)


def strip_eyelid_brow_ghosts(rgba):
    """Remove stray eyebrow ghost strokes separated by an empty horizontal band above the upper lashes."""
    row_counts = (rgba[:, :, 3] > 24).sum(axis=1)
    if row_counts.max() < 20:
        return
    peak_y = int(np.argmax(row_counts))
    # Walk upward from main lash band looking for >= 8 contiguous empty rows (immune to alpha<24 JPEG haze)
    empty_run = 0
    for y in range(peak_y, -1, -1):
        if row_counts[y] <= 2:
            empty_run += 1
            if empty_run >= 8:
                cut_y = y + empty_run // 2
                rgba[:cut_y, :, :] = 0
                return
        else:
            empty_run = 0


def prepare_source(path, target, layer, split, strength):
    with Image.open(path) as src:
        source_size = src.size
        rgba = np.asarray(src.convert("RGBA"))
    if source_size != target:
        rgba = cv2.resize(rgba, target, interpolation=cv2.INTER_LANCZOS4)
    cyan_despill = layer.source in {
        "01_tail", "02_hair_back", "08_brows", "11_ears",
        "12_hair_front", "12a_hair_front_L", "12b_hair_front_C", "12c_hair_front_R",
    }
    rgba = chroma_key(rgba, strength, cyan_despill=cyan_despill)
    if layer.source == "07_eyelids":
        strip_eyelid_brow_ghosts(rgba)
    small = layer.source in {
        "08_brows", "09_mouth_closed", "09b_mouth_smile", "09c_mouth_tiny_u",
        "09d_mouth_pout", "10b_mouth_small_o", "10c_mouth_half_e",
        "10d_mouth_mid_a", "10_mouth_open_fang",
    }
    left = components(rgba, 6 if small else 16, split)
    return rgba, left, source_size


def place_layer(rgba, offset, left, side):
    if left is not None:
        rgba = rgba.copy()
        rgba[~left if side == "L" else left] = 0
    canvas = Image.new("RGBA", CANVAS)
    # No mask here: pasting with the alpha channel as a mask would square the coverage.
    canvas.paste(Image.fromarray(rgba), offset)
    alpha = canvas.getchannel("A")
    bounds = alpha.getbbox()
    if not bounds:
        return None, None, 0
    x, y, x1, y1 = bounds
    bbox = {"x": x, "y": y, "width": x1 - x, "height": y1 - y}
    return canvas, bbox, sum(alpha.histogram()[1:])


def process(args):
    groups = discover(args.input, args.layer)
    output = args.output
    overrides = read_overrides(args.overrides or output / "pivot_overrides.json")
    base, meta, refs = load_references(args.base, args.head_meta)
    rig = {
        "version": "1.0.0", "canvas": size_info(CANVAS),
        "baseImage": Path(os.path.relpath(args.base, ROOT)).as_posix(), "headCropMeta": meta,
    }
    entries, details = {}, {}
    if args.layer:
        selected = {layer for layers in groups.values() for layer in layers}
        entries, details = load_previous(output, selected, rig)
        for key in entries.keys() & overrides.keys():
            entries[key]["pivot"] = overrides[key]

    output.mkdir(parents=True, exist_ok=True)
    warnings, processed = [], []
    for (path, split), layers in groups.items():
        space = layers[0].space
        reference = refs[space]
        origin = (meta["x"], meta["y"]) if space == "head_crop" else (0, 0)
        rgba, left, source_size = prepare_source(
            path, reference.shape[::-1], layers[0], split, args.spill_strength)
        if args.extract_closed_mouth and layers[0].id == "mouth_closed":
            head_rgb = np.asarray(base.crop((meta["x"], meta["y"], meta["x"] + meta["width"], meta["y"] + meta["height"])))
            rgba = extract_closed_mouth_from_head_rgb(head_rgb)
            left = None
            source_size = (meta["width"], meta["height"])
        if split and len(layers) == 1:
            # The other side has a manual replacement. Exclude it from matching too.
            rgba[~left if layers[0].side == "L" else left] = 0
            left = None
        correction = (0, 0, 0.0, None)
        if not args.no_align and layers[0].id not in INHERIT and not (args.extract_closed_mouth and layers[0].id == "mouth_closed"):
            correction = align_layer(rgba, reference)

        for layer in layers:
            dx, dy, score, warning = correction
            if not args.no_align and layer.id in INHERIT:
                neutral = INHERIT[layer.id]
                previous = entries.get(neutral, {}).get("alignment")
                if previous:
                    dx, dy, score = previous["dx"], previous["dy"], previous["confidence"]
                else:
                    warning = f"未生成 {neutral}，无法继承偏移，使用 (0, 0)"
            alignment = dict(sourceFile=path.name, sourceSpace=space, dx=dx, dy=dy,
                             scale=1.0, confidence=score)
            offset = (origin[0] + dx, origin[1] + dy)
            canvas, bbox, count = place_layer(rgba, offset, left, layer.side)
            if warning:
                warnings.append(f"{layer.id}: {warning}")
            if not count:
                warnings.append(f"{layer.id}: {path.name} 没有可见前景，跳过")
                continue
            item = rig_layer(layer, bbox, alignment, overrides)
            canvas.save(output / item["file"])
            entries[layer.id] = item
            processed.append(layer.id)
            details[layer.id] = {
                "id": layer.id, "file": item["file"], "sourceSize": size_info(source_size),
                "outputSize": size_info(CANVAS), "alignment": alignment,
                "nonTransparentPixels": count, "bbox": bbox,
                "warnings": [warning] if warning else [],
            }

    # Automatically split 3D turtleneck back inner wall behind neck (z=22) so neck sits INSIDE collar.
    if (not getattr(args, "no_neck_split", False) and not getattr(args, "no_collar_split", False)
            and "body" in entries and "head_base" in entries and ("body" in processed or "head_base" in processed)):
        with (Image.open(output / entries["body"]["file"]) as body_img,
              Image.open(output / entries["head_base"]["file"]) as head_img):
            split_res = split_turtleneck_collar_back(np.asarray(base), body_img.convert("RGBA"), head_img.convert("RGBA"))
        if split_res is not None:
            body_front_img, collar_back_img = split_res
            body_front_img.save(output / entries["body"]["file"])
            collar_back_img.save(output / "03b_collar_back.png")
            cb_alpha = collar_back_img.getchannel("A")
            cb_bounds = cb_alpha.getbbox()
            if cb_bounds:
                bx0, by0, bx1, by1 = cb_bounds
                cb_bbox = {"x": bx0, "y": by0, "width": bx1 - bx0, "height": by1 - by0}
                cb_count = sum(cb_alpha.histogram()[1:])
                entries["collar_back"] = {
                    "id": "collar_back", "name": "高领后缘", "file": "03b_collar_back.png",
                    "zIndex": 22, "parent": "body", "visible": True, "maskBy": None,
                    "pivot": overrides.get("collar_back", dict(entries["body"]["pivot"])),
                    "bbox": cb_bbox, "parallax": {"x": 0, "y": 0}, "physics": None,
                    "alignment": dict(entries["body"]["alignment"]),
                }
                details["collar_back"] = {
                    "id": "collar_back", "file": "03b_collar_back.png",
                    "sourceSize": dict(details["body"]["sourceSize"]),
                    "outputSize": size_info(CANVAS), "alignment": dict(entries["body"]["alignment"]),
                    "nonTransparentPixels": cb_count, "bbox": cb_bbox, "warnings": [],
                }
                if "collar_back" not in processed:
                    processed.append("collar_back")

    # Automatically split stationary vertical neck (z=23) from jaw-cut turning head_base (z=32).
    if not getattr(args, "no_neck_split", False) and "head_base" in entries and "head_base" in processed:
        with Image.open(output / entries["head_base"]["file"]) as head_img:
            jaw_split = split_head_and_neck(head_img.convert("RGBA"))
        if jaw_split is not None:
            head_only_img, neck_only_img = jaw_split
            head_only_img.save(output / entries["head_base"]["file"])
            neck_only_img.save(output / "04a_neck.png")

            h_alpha = head_only_img.getchannel("A")
            hb_bounds = h_alpha.getbbox()
            if hb_bounds:
                hx0, hy0, hx1, hy1 = hb_bounds
                h_bbox = {"x": hx0, "y": hy0, "width": hx1 - hx0, "height": hy1 - hy0}
                entries["head_base"]["bbox"] = h_bbox
                entries["head_base"]["zIndex"] = 32
                entries["head_base"]["pivot"] = overrides.get(
                    "head_base",
                    {"x": round(hx0 + h_bbox["width"] * 0.5, 3), "y": round(hy0 + h_bbox["height"] * 0.96, 3)},
                )
                details["head_base"]["bbox"] = h_bbox
                details["head_base"]["nonTransparentPixels"] = sum(h_alpha.histogram()[1:])

            n_alpha = neck_only_img.getchannel("A")
            nb_bounds = n_alpha.getbbox()
            if nb_bounds:
                nx0, ny0, nx1, ny1 = nb_bounds
                n_bbox = {"x": nx0, "y": ny0, "width": nx1 - nx0, "height": ny1 - ny0}
                n_count = sum(n_alpha.histogram()[1:])
                entries["neck"] = {
                    "id": "neck", "name": "颈部", "file": "04a_neck.png",
                    "zIndex": 23, "parent": "body", "visible": True, "maskBy": None,
                    "pivot": overrides.get("neck", {"x": round(nx0 + n_bbox["width"] * 0.5, 3), "y": float(ny1)}),
                    "bbox": n_bbox, "parallax": {"x": 0, "y": 0}, "physics": None,
                    "alignment": dict(entries["head_base"]["alignment"]),
                }
                details["neck"] = {
                    "id": "neck", "file": "04a_neck.png",
                    "sourceSize": dict(details["head_base"]["sourceSize"]),
                    "outputSize": size_info(CANVAS), "alignment": dict(entries["head_base"]["alignment"]),
                    "nonTransparentPixels": n_count, "bbox": n_bbox, "warnings": [],
                }
                if "neck" not in processed:
                    processed.append("neck")

    if getattr(args, "no_neck_split", False) and "head_base" in entries:
        # Chibi / big-head dolls rest their round chin cleanly in front of the collar (z=32 > body z=30)
        entries["head_base"]["zIndex"] = 32

    ordered_entries = sorted(entries.values(), key=lambda item: item["zIndex"])
    rig["layers"] = ordered_entries
    uses_split_front_hair = any(hid in entries for hid in SPLIT_FRONT_HAIR_IDS)
    missing = [
        layer.id for layer in LAYERS
        if layer.id not in entries and not (uses_split_front_hair and layer.id == "hair_front")
    ]
    if uses_split_front_hair:
        missing.extend(hid for hid in SPLIT_FRONT_HAIR_IDS if hid not in entries)
    report = {
        "processed": processed, "missing": missing, "warnings": warnings,
        "layers": [details[item["id"]] for item in ordered_entries if item["id"] in details],
    }
    qa_composite(base, rig["layers"], output)
    write_json(output / "rig_config.json", rig)
    write_json(output / "_qa_report.json", report)
    for message in warnings:
        print(f"[WARN] {message}", file=sys.stderr)
    print("已处理", ", ".join(processed) or "无")
    print("尚未生成", ", ".join(missing) or "无")
    print("输出目录", output)
    return report


def main():
    parser = argparse.ArgumentParser(description="批量绿幕抠图、自动对齐、生成 Rig 配置与质检图")
    parser.add_argument("--base", type=Path, default=ASSETS / "base.png", help="2048×3072 基准底图")
    parser.add_argument("--head-meta", type=Path, default=ASSETS / "head_crop_meta.json", help="头图裁剪元数据")
    parser.add_argument("--input", type=Path, default=ASSETS / "raw_layers", help="原始绿幕图目录")
    parser.add_argument("--output", type=Path, default=ASSETS / "layers", help="图层与质检输出目录")
    parser.add_argument("--layer", help="仅处理指定原始图层 stem，保留其他已输出图层")
    parser.add_argument("--no-align", action="store_true", help="跳过平移配准和偏移继承")
    parser.add_argument("--spill-strength", type=float, default=1.0, help="去绿边强度，默认 1，0 关闭")
    parser.add_argument("--overrides", type=Path, help="手动支点 JSON，默认读取输出目录的 pivot_overrides.json")
    parser.add_argument("--extract-closed-mouth", action="store_true", help="直接从无损 head_crop 原图提取闭口，避免绿幕闭口变形")
    parser.add_argument("--no-neck-split", action="store_true", help="跳过高领后缘与独立脖子切分（适用于 Q 版大头娃娃）")
    parser.add_argument("--no-collar-split", action="store_true", help="仅跳过高领后缘切分，保留独立脖子切分（适用于低圆领常服）")
    args = parser.parse_args()
    if not math.isfinite(args.spill_strength) or args.spill_strength < 0:
        parser.error("--spill-strength 应为非负有限数值")
    try:
        process(args)
    except (OSError, ValueError, KeyError, cv2.error) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
