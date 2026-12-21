#!/usr/bin/env python3
"""Streaming painterly post-process for 25-varied-drift-deep-painterly-subtle.html.

Reads RGB24 frames from stdin and writes RGB24 frames to stdout. The source is
usually the cached v23 gentle-drift GIF decoded by ffmpeg. All procedural fields
are deterministic and static, so a loop-periodic source remains loop-periodic.
"""
from __future__ import annotations

import math
import random
import sys
import time

import cv2
import numpy as np

width = int(sys.argv[1])
height = int(sys.argv[2])
fps = int(float(sys.argv[3]))
seconds = float(sys.argv[4])
expected_frames = max(1, int(round(fps * seconds)))
frame_bytes = width * height * 3
started = time.monotonic()

# Matches the deliberately quieter tuning in the v25 HTML reference.
FX = {
    "smear": 0.76,
    "pigment": 0.54,
    "grain": 0.13,
    "tonal_steps": 6.0,
    "palette": 0.40,
    "color": 0.56,
    "wash": 0.82,
    "marks": 0.78,
    "lift": 0.58,
    "exposure": 1.07,
}

# Work on a compact paint surface: broad marks do not need full-resolution
# processing, and the original full-size stars are restored at the end.
down = max(1, int(round(width / 720.0)))
paint_w = max(2, width // down)
paint_h = max(2, height // down)
aspect = width / height
rng = np.random.default_rng(20260725)


def smoothstep(edge0, edge1, value):
    x = np.clip((value - edge0) / max(edge1 - edge0, 1e-6), 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def smooth_field(cell_px, seed):
    local = np.random.default_rng(seed)
    gh = max(3, int(math.ceil(paint_h / cell_px)) + 2)
    gw = max(3, int(math.ceil(paint_w / cell_px)) + 2)
    coarse = local.random((gh, gw), dtype=np.float32)
    field = cv2.resize(coarse, (paint_w, paint_h), interpolation=cv2.INTER_CUBIC)
    sigma = max(1.0, cell_px * 0.20)
    field = cv2.GaussianBlur(field, (0, 0), sigmaX=sigma, sigmaY=sigma)
    lo, hi = float(field.min()), float(field.max())
    return ((field - lo) / max(hi - lo, 1e-6)).astype(np.float32)


def make_brush_layer(scale, seed, weight):
    local = random.Random(seed)
    mask = np.zeros((paint_h, paint_w), dtype=np.float32)
    cells_x = max(1, int(math.ceil(aspect * scale)))
    cells_y = max(1, int(math.ceil(scale)))
    cell_w = paint_w / cells_x
    cell_h = paint_h / cells_y

    for gy in range(cells_y):
        for gx in range(cells_x):
            if local.random() < 0.18:
                continue
            cx = (gx + 0.20 + local.random() * 0.60) * cell_w
            cy = (gy + 0.20 + local.random() * 0.60) * cell_h
            angle = (local.random() - 0.5) * 2.35
            length = cell_w * (0.52 + local.random() * 0.42)
            thickness = max(1.0, cell_h * (0.13 + local.random() * 0.18))
            dx = math.cos(angle) * length * 0.5
            dy = math.sin(angle) * length * 0.5
            cv2.line(
                mask,
                (int(round(cx - dx)), int(round(cy - dy))),
                (int(round(cx + dx)), int(round(cy + dy))),
                float(weight * (0.72 + local.random() * 0.28)),
                max(1, int(round(thickness))),
                lineType=cv2.LINE_AA,
            )

    ragged = smooth_field(max(2.0, cell_h * 0.08), seed + 1000)
    mask *= 0.52 + 0.48 * ragged
    return np.clip(mask, 0.0, 1.0)


# Stable local brush flow and bristle variation.
flow_noise = smooth_field(max(80.0, paint_h * 0.19), 2026072501)
flow_angle = (flow_noise - 0.5) * math.tau
flow_x = np.cos(flow_angle).astype(np.float32)
flow_y = np.sin(flow_angle).astype(np.float32)
bristle = smooth_field(max(4.0, paint_h * 0.012), 2026072502)

ys, xs = np.mgrid[0:paint_h, 0:paint_w].astype(np.float32)
brush_reach = max(4.0, 22.0 * (width / 1600.0) / down)
flow_maps = []
for distance in (0.45, -0.45, 1.15, -1.15):
    flow_maps.append((
        xs + flow_x * brush_reach * distance,
        ys + flow_y * brush_reach * distance,
    ))

# Broad pigment regions plus literal ragged daubs at four scales.
warm_field = smoothstep(0.34, 0.76, smooth_field(max(120.0, paint_h * 0.32), 2026072503))
cool_field = smoothstep(0.28, 0.74, smooth_field(max(95.0, paint_h * 0.25), 2026072504))
mark_mask = (
    make_brush_layer(3.2, 2026072511, 0.58)
    + make_brush_layer(4.6, 2026072512, 0.48)
    + make_brush_layer(8.5, 2026072513, 0.52)
    + make_brush_layer(12.0, 2026072514, 0.40)
)
mark_mask = np.clip(mark_mask, 0.0, 1.0)
accent = (smooth_field(max(12.0, paint_h * 0.035), 2026072515) > 0.52).astype(np.float32)

px = (xs + 0.5) / paint_w - 0.5
py = (ys + 0.5) / paint_h - 0.5
oval_x = px * aspect * 0.78
oval_y = py * 1.18
center_mass = np.exp(-(oval_x * oval_x + oval_y * oval_y) * 5.8).astype(np.float32)
dominance = warm_field + center_mass * 0.16 - cool_field
warm_dominance = smoothstep(-0.10, 0.10, dominance)[..., None]

navy = np.asarray((0.025, 0.045, 0.115), dtype=np.float32)
teal = np.asarray((0.025, 0.245, 0.235), dtype=np.float32)
rust = np.asarray((0.780, 0.175, 0.035), dtype=np.float32)
ochre = np.asarray((0.760, 0.485, 0.135), dtype=np.float32)
cream = np.asarray((0.960, 0.800, 0.485), dtype=np.float32)

cool_paint = np.where((cool_field >= 0.50)[..., None], teal, navy).astype(np.float32)
fine_grain = smooth_field(max(2.0, paint_h * 0.006), 2026072521) * 2.0 - 1.0
dragged = smooth_field(max(10.0, paint_h * 0.028), 2026072522) * 2.0 - 1.0
# Stretch the coarse field into long horizontal-ish dragged pigment fibers.
dragged = cv2.GaussianBlur(dragged, (0, 0), sigmaX=max(5.0, paint_w * 0.012), sigmaY=0.7)
dragged /= max(float(np.max(np.abs(dragged))), 1e-6)


def desaturate_pigment(color):
    value = color @ np.asarray((0.299, 0.587, 0.114), dtype=np.float32)
    neutral = value[..., None] * np.asarray((1.03, 1.00, 0.94), dtype=np.float32)
    return neutral * (1.0 - FX["color"]) + color * FX["color"]


def read_frame(stream):
    chunks = []
    remaining = frame_bytes
    while remaining:
        chunk = stream.read(remaining)
        if not chunk:
            break
        chunks.append(chunk)
        remaining -= len(chunk)
    if remaining:
        if chunks:
            raise RuntimeError("truncated RGB24 frame on stdin")
        return None
    return b"".join(chunks)


def process_frame(raw):
    original = np.frombuffer(raw, dtype=np.uint8).reshape(height, width, 3)
    base = cv2.resize(original, (paint_w, paint_h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0

    brushed = base * 0.24
    for (map_x, map_y), weight in zip(flow_maps, (0.17, 0.17, 0.10, 0.10)):
        brushed += cv2.remap(
            base,
            map_x,
            map_y,
            interpolation=cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_REPLICATE,
        ) * weight
    brushed += cv2.GaussianBlur(base, (3, 3), 0.7) * 0.22

    base_peak = np.max(base, axis=2)
    smear_amount = FX["smear"] * (0.78 + 0.22 * bristle)
    smear_amount *= 1.0 - 0.42 * smoothstep(0.18, 0.82, base_peak)
    col = base * (1.0 - smear_amount[..., None]) + brushed * smear_amount[..., None]

    raw_lum = np.maximum(col @ np.asarray((0.299, 0.587, 0.114), dtype=np.float32), 0.0)
    lifted_lum = raw_lum * (1.0 - FX["lift"]) + np.power(raw_lum, 0.58) * 0.32 * FX["lift"]
    col *= (lifted_lum / (raw_lum + 0.0005))[..., None]

    source_presence = np.power(np.clip(raw_lum * 9.0, 0.0, 1.0), 0.42)
    warm_paint = np.where(
        (center_mass + source_presence * 0.22 >= 0.42)[..., None],
        ochre,
        rust,
    ).astype(np.float32)
    wash_color = cool_paint * (1.0 - warm_dominance) + warm_paint * warm_dominance
    cream_field = smoothstep(0.34, 0.82, source_presence * 0.72 + center_mass * 0.44)
    cream_mix = (smoothstep(0.28, 0.68, cream_field) * 0.94)[..., None]
    wash_color = desaturate_pigment(wash_color * (1.0 - cream_mix) + cream * cream_mix)

    wash_energy = FX["wash"] * (0.014 + 0.115 * source_presence + 0.045 * center_mass)
    col += wash_color * (wash_energy * (0.58 + 0.42 * mark_mask))[..., None]

    mark_color = cool_paint * (1.0 - warm_dominance) + warm_paint * warm_dominance
    accent_mix = (accent * cream_field * 0.72)[..., None]
    mark_color = desaturate_pigment(mark_color * (1.0 - accent_mix) + cream * accent_mix)
    mark_energy = FX["marks"] * (0.010 + 0.175 * source_presence + 0.032 * center_mass)
    col += mark_color * (mark_energy * mark_mask)[..., None]

    painted_lum = np.maximum(col @ np.asarray((0.299, 0.587, 0.114), dtype=np.float32), 0.0001)
    value_space = np.sqrt(painted_lum)
    stepped_lum = np.square(np.floor(value_space * FX["tonal_steps"] + 0.5) / FX["tonal_steps"])
    tonal_mask = smoothstep(0.012, 0.14, painted_lum) * (1.0 - smoothstep(0.78, 1.0, painted_lum))
    tonal_mix = FX["pigment"] * 0.68 * tonal_mask
    col *= (1.0 - tonal_mix + tonal_mix * stepped_lum / painted_lum)[..., None]

    detail = np.linalg.norm(base - brushed, axis=2)
    pooling = smoothstep(0.008, 0.16, detail) * (0.72 + 0.28 * warm_field)
    col *= (1.0 - FX["pigment"] * 0.22 * pooling)[..., None]

    paint_mask = 0.28 + 0.72 * smoothstep(0.006, 0.28, painted_lum)
    texture = 0.58 * fine_grain + 0.78 * dragged
    col *= (1.0 + FX["grain"] * texture * paint_mask)[..., None]

    shadow = 1.0 - smoothstep(0.025, 0.26, painted_lum)
    light = smoothstep(0.10, 0.72, painted_lum)
    cool_grade = np.asarray((0.78, 0.93, 1.22), dtype=np.float32)
    warm_grade = np.asarray((1.20, 1.03, 0.76), dtype=np.float32)
    col *= 1.0 + (cool_grade - 1.0) * (FX["palette"] * shadow)[..., None]
    col *= 1.0 + (warm_grade - 1.0) * (FX["palette"] * light)[..., None]
    col *= FX["exposure"]

    preserve = 0.78 + 0.20 * smoothstep(0.12, 0.78, base_peak)
    col = np.maximum(col, base * preserve[..., None])
    painted = cv2.resize(np.clip(col * 255.0, 0, 255).astype(np.uint8), (width, height), interpolation=cv2.INTER_CUBIC)

    original_f = original.astype(np.float32)
    original_peak = np.max(original_f, axis=2) / 255.0
    original_preserve = 0.72 + 0.27 * smoothstep(0.10, 0.72, original_peak)
    painted_f = np.maximum(painted.astype(np.float32), original_f * original_preserve[..., None])
    return np.clip(painted_f, 0, 255).astype(np.uint8)


completed = 0
while True:
    raw = read_frame(sys.stdin.buffer)
    if raw is None:
        break
    sys.stdout.buffer.write(process_frame(raw).tobytes())
    completed += 1
    if completed == 1 or completed % max(1, fps * 2) == 0 or completed == expected_frames:
        elapsed = time.monotonic() - started
        rate = completed / max(elapsed, 1e-6)
        eta = max(0, expected_frames - completed) / max(rate, 1e-6)
        print(
            f"omarchy-subtle-bg: painted {completed}/{expected_frames} frames "
            f"({completed / expected_frames:.0%}), ETA {eta / 60:.1f} min",
            file=sys.stderr,
            flush=True,
        )

if completed == 0:
    raise SystemExit("omarchy-subtle-bg: painter received no frames")
