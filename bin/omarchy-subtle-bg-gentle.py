#!/usr/bin/env python3
"""Loop-periodic sampler for 23-varied-drift-deep-gentle.html.

Writes raw RGB24 frames to stdout. Invoked by omarchy-subtle-bg.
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
render_scale = float(sys.argv[5])
frames = max(1, int(round(fps * seconds)))
rng = random.Random(20260723)
progress_started = time.monotonic()

min_dim = min(width, height)
core_cx = width * 0.5
core_cy = height * 0.5

METEOR = {
    "lifeMin": 70, "lifeMax": 140,
    "speedMin": 1.4, "speedMax": 2.6,
    "lengthMin": 38, "lengthMax": 92,
    "alphaMin": 0.28, "alphaMax": 0.52,
    "brightChance": 0.10, "fastChance": 0.08, "fastSpeedMul": 1.7, "fastLifeMul": 0.70,
    "rareChance": 0.05, "rareSpeedMul": 1.45, "rareLifeMul": 1.20, "rareExtraAlpha": 0.08,
    "baseAngle": -0.82, "angleJitter": 0.31, "tint": (232, 228, 216),
}

DRIFT = {
    "baseUp": (0.004, 0.007, 0.012, 0.017),
    "maxAngleDev": (0.28, 0.45, 1.05, 1.8),
    "strongDriftChance": 0.22, "strongAngleMul": 1.55, "strongSpeedMul": 1.55,
}

GLYPHS = {
    "count": 11, "alpha": 0.055, "size": (5.0, 8.5), "lineWidth": 0.55,
    "tint": (220, 210, 186), "speedMul": (0.55, 1.15),
    "tumble": {"yawAmp": 0.55, "pitchAmp": 0.34, "rollAmp": 0.14, "persp": 4.2, "faceDim": 0.22},
}

DEEP_SPACE = {
    "bandElements": 68, "bandMasterAlpha": 0.012, "bandTilt": -0.36,
    "nebulaComplexes": 5, "nebulaMasterAlpha": 0.0125,
    "driftSpeed": (0.008, 0.016), "churnSpeed": (0.00010, 0.00024),
    "breatheAmp": 0.16, "alphaShimmer": 0.25,
}

CORE = {
    "glowRadiusFrac": 0.46, "glowAlpha": 0.038, "arms": 3, "blobsPerArm": 40,
    "armAlpha": 0.0115, "armStartRadiusFrac": 0.045, "armTurns": 1.9,
    "armMaxRadiusFrac": 0.44,
    "armColors": [(138, 142, 158), (132, 122, 128), (158, 148, 132)],
    "innerColor": (198, 188, 168), "innerRadiusFrac": 0.13,
}

LAYERS = [
    {"n": 800, "r": (0.10, 0.30), "base": (0.03, 0.17), "speed": (0.005, 0.013)},
    {"n": 580, "r": (0.18, 0.48), "base": (0.06, 0.31), "speed": (0.007, 0.018)},
    {"n": 340, "r": (0.26, 0.72), "base": (0.09, 0.46), "speed": (0.011, 0.027)},
    {"n": 150, "r": (0.38, 0.95), "base": (0.17, 0.59), "speed": (0.016, 0.034)},
]

EDGE_FIELD = {
    "n": 1400, "r": (0.10, 0.40), "base": (0.03, 0.20), "speed": (0.005, 0.016),
    "sidePow": 0.38, "innerKeep": 0.07, "centerHole": 0.28,
    "layerWeights": (0.48, 0.32, 0.15, 0.05),
}

CURRENTS = {
    "count": 8, "membersMin": 24, "membersMax": 44,
    "lengthFrac": (0.30, 0.62), "thickness": (16, 40), "speedMul": (0.55, 0.95),
}

LAYER_TINTS = [
    {"cool": 0.34, "warm": 0.18},
    {"cool": 0.26, "warm": 0.22},
    {"cool": 0.18, "warm": 0.26},
    {"cool": 0.12, "warm": 0.30},
]
TINT_COOL = (202, 206, 216)
TINT_WARM = (240, 222, 186)
TINT_WHITE = (255, 255, 255)

CLUSTERS = {"count": 12, "membersMin": 16, "membersMax": 32, "radiusMin": 24, "radiusMax": 68}
HEROES = {
    "count": 16, "alphaMin": 0.30, "alphaMax": 0.52,
    "glintLen": (10, 22), "haloR": (7, 15),
    "twSpeed": (0.008, 0.020), "tw2Speed": (0.013, 0.027),
}

FILAMENTS = {
    "count": 9, "blobsMin": 26, "blobsMax": 42, "sizeMin": 26.0, "sizeMax": 62.0,
    "alpha": 0.010, "stepFrac": (0.020, 0.032), "curl": 0.24,
    "drift": (0.005, 0.012), "breatheAmp": 0.16, "shimmer": 0.30,
    "colors": [(122, 126, 138), (118, 110, 108), (132, 128, 118), (98, 92, 88)],
}
GALAXIES = {
    "count": 14, "sizeMin": 7.0, "sizeMax": 18.0, "alpha": (0.028, 0.058),
    "squish": (0.32, 0.68), "drift": 0.004,
    "tints": [(210, 212, 220), (214, 204, 190), (198, 206, 210), (196, 188, 178)],
}

FX = {
    "size": 1.18, "waves": 0.039, "caustic": 0.010, "layering": 0.41,
    "highlights": 0.15, "haze": 0.0035, "timeScale": 0.28,
    "tint": (224, 199, 148),
}
VIGNETTE_ALPHA = 0.18
VIGNETTE_RGB = (8.0, 7.0, 8.0)

NEB_DOWN = max(2, int(round(4 * render_scale)))
neb_w = (width + NEB_DOWN - 1) // NEB_DOWN
neb_h = (height + NEB_DOWN - 1) // NEB_DOWN


def rand_range(pair):
    return pair[0] + rng.random() * (pair[1] - pair[0])


def pick_tint(layer):
    t = LAYER_TINTS[layer]
    roll = rng.random()
    if roll < t["cool"]:
        return TINT_COOL
    if roll < t["cool"] + t["warm"]:
        return TINT_WARM
    return TINT_WHITE


def pick_weighted_layer():
    roll = rng.random()
    for i, weight in enumerate(EDGE_FIELD["layerWeights"]):
        roll -= weight
        if roll <= 0:
            return i
    return len(EDGE_FIELD["layerWeights"]) - 1


def edge_point():
    hole = EDGE_FIELD["centerHole"]
    for _ in range(22):
        x = rng.random() * width
        y = rng.random() * height
        nx = abs(x / width - 0.5) * 2
        if nx < hole and rng.random() > EDGE_FIELD["innerKeep"]:
            continue
        if rng.random() < nx ** EDGE_FIELD["sidePow"] or rng.random() < EDGE_FIELD["innerKeep"]:
            return x, y
    side = rng.random() < 0.5
    return ((rng.random() * width * 0.22) if side else width * (0.78 + rng.random() * 0.22),
            rng.random() * height)


def drift_amp(speed):
    return max(0.4, speed * 60.0 * seconds * render_scale * 0.45)


def add_radial(img, iw, ih, cx, cy, radius, color, alpha, stretch=1.0):
    if alpha <= 0 or radius <= 1:
        return
    rx = radius * max(1.0, stretch)
    min_x = max(0, int(math.floor(cx - rx)))
    max_x = min(iw - 1, int(math.ceil(cx + rx)))
    min_y = max(0, int(math.floor(cy - radius)))
    max_y = min(ih - 1, int(math.ceil(cy + radius)))
    if min_x > max_x or min_y > max_y:
        return
    ys = np.arange(min_y, max_y + 1, dtype=np.float32)[:, None]
    xs = np.arange(min_x, max_x + 1, dtype=np.float32)[None, :]
    dx = (xs - cx) / max(1.0, stretch)
    dy = ys - cy
    dist = np.sqrt(dx * dx + dy * dy)
    weight = np.clip(1.0 - dist / radius, 0.0, 1.0) ** 1.85
    if not np.any(weight):
        return
    patch = img[min_y:max_y + 1, min_x:max_x + 1]
    col = np.asarray(color, dtype=np.float32)
    a = (weight * alpha)[..., None]
    patch += a * (col - patch)


def make_base():
    img = np.zeros((height, width, 3), dtype=np.float32)
    band_angle = DEEP_SPACE["bandTilt"]
    band_length = max(width, height) * 1.45
    center_x = width * 0.48
    center_y = height * 0.52
    band_colors = [(168, 166, 158), (150, 158, 168), (158, 154, 150)]

    for i in range(DEEP_SPACE["bandElements"]):
        t = (i / DEEP_SPACE["bandElements"]) - 0.5
        along = t * band_length * (0.82 + rng.random() * 0.12)
        perp = (rng.random() - 0.5) * 52 * render_scale
        x = center_x + along * math.cos(band_angle) - perp * math.sin(band_angle)
        y = center_y + along * math.sin(band_angle) + perp * math.cos(band_angle)
        size = (38 + rng.random() * 95) * render_scale
        alpha = DEEP_SPACE["bandMasterAlpha"] * (0.5 + rng.random() * 1.1)
        color = band_colors[0] if rng.random() < 0.35 else (band_colors[1] if rng.random() < 0.5 else band_colors[2])
        stretch = (0.6 + rng.random() * 0.9) if rng.random() < 0.28 else 1.0
        add_radial(img, width, height, x, y, size, color, alpha, stretch)

    gr = min_dim * CORE["glowRadiusFrac"]
    ga = CORE["glowAlpha"]
    add_radial(img, width, height, core_cx, core_cy, gr * 0.28, (226, 208, 176), ga * 0.95)
    add_radial(img, width, height, core_cx, core_cy, gr * 0.62, (168, 162, 150), ga * 0.48)
    add_radial(img, width, height, core_cx, core_cy, gr, (118, 112, 118), ga * 0.20)

    r0 = min_dim * CORE["armStartRadiusFrac"]
    r_max = min_dim * CORE["armMaxRadiusFrac"]
    theta_max = CORE["armTurns"] * math.tau
    k = math.log(r_max / r0) / theta_max
    for arm in range(CORE["arms"]):
        arm_off = (arm / CORE["arms"]) * math.tau
        color = CORE["armColors"][arm % len(CORE["armColors"])]
        for i in range(CORE["blobsPerArm"]):
            t = (i / (CORE["blobsPerArm"] - 1)) ** 0.8
            theta = t * theta_max
            radius = min(r0 * math.exp(k * theta), r_max)
            scatter = (rng.random() - 0.5) * (8 * render_scale + radius * 0.22)
            ang = theta + arm_off + (rng.random() - 0.5) * 0.16
            rr = radius + scatter
            x = core_cx + math.cos(ang) * rr
            y = core_cy + math.sin(ang) * rr * 0.86
            size = 22 * render_scale + radius * 0.24 + rng.random() * 34 * render_scale
            is_inner = radius < min_dim * CORE["innerRadiusFrac"]
            alpha = CORE["armAlpha"] * (0.55 + rng.random() * 0.9) * (1.25 if is_inner else 1.0) * 0.7
            col = CORE["innerColor"] if (is_inner and rng.random() < 0.6) else color
            add_radial(img, width, height, x, y, size, col, alpha)

    ys = np.arange(height, dtype=np.float32)[:, None]
    xs = np.arange(width, dtype=np.float32)[None, :]
    dist = np.sqrt((xs - width / 2) ** 2 + (ys - height / 2) ** 2)
    v0 = min_dim * 0.42
    v1 = math.hypot(width, height) * 0.56
    v = (np.clip((dist - v0) / max(1.0, v1 - v0), 0.0, 1.0) * VIGNETTE_ALPHA)[..., None]
    img = img * (1.0 - v) + v * np.asarray(VIGNETTE_RGB, dtype=np.float32)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_nebulae():
    nebula_colors = [(78, 92, 118), (88, 78, 102), (72, 98, 102), (102, 86, 72), (78, 78, 98)]
    complexes = []
    for n in range(DEEP_SPACE["nebulaComplexes"]):
        edge_bias = (0.10 + rng.random() * 0.18) if rng.random() < 0.5 else (0.72 + rng.random() * 0.18)
        base_x = width * (edge_bias if rng.random() < 0.5 else (0.25 + rng.random() * 0.5))
        base_y = height * (edge_bias if rng.random() < 0.55 else (0.28 + rng.random() * 0.44))
        base_size = (260 + rng.random() * 420) * render_scale
        color = nebula_colors[n % len(nebula_colors)]
        drift_amp_ = rand_range(DEEP_SPACE["driftSpeed"]) * 60.0 * seconds * render_scale * 0.55
        drift_dir = rng.random() * math.tau
        comp = {
            "x": base_x, "y": base_y,
            "amp_x": math.cos(drift_dir) * drift_amp_,
            "amp_y": math.sin(drift_dir) * drift_amp_ * 0.6,
            "phase": rng.random() * math.tau, "blobs": [],
        }
        comp["blobs"].append({
            "ang": 0.0, "dist": 0.0, "churn_amp": 0.0, "churn_phase": 0.0,
            "size": base_size * 1.15,
            "alpha": DEEP_SPACE["nebulaMasterAlpha"] * (0.7 + rng.random() * 0.6) * 0.55,
            "color": color, "b_phase": rng.random() * math.tau,
        })
        for _ in range(11 + int(rng.random() * 6)):
            churn = rand_range(DEEP_SPACE["churnSpeed"]) * 60.0 * seconds * 0.5
            comp["blobs"].append({
                "ang": rng.random() * math.tau,
                "dist": (rng.random() * 0.42) * base_size,
                "churn_amp": churn * (1 if rng.random() < 0.5 else -1),
                "churn_phase": rng.random() * math.tau,
                "size": base_size * (0.12 + rng.random() * 0.38),
                "alpha": DEEP_SPACE["nebulaMasterAlpha"] * (0.6 + rng.random() * 0.9) * 0.75,
                "color": color, "b_phase": rng.random() * math.tau,
            })
        complexes.append(comp)
    return complexes


def make_filaments():
    filaments = []
    max_dim = max(width, height)
    for fi in range(FILAMENTS["count"]):
        gx = ((fi % 3) + rng.random()) / 3.0
        gy = (((fi // 3) % 3) + rng.random()) / 3.0
        blobs = []
        n_blobs = FILAMENTS["blobsMin"] + int(rng.random() * (FILAMENTS["blobsMax"] - FILAMENTS["blobsMin"] + 1))
        step = max_dim * rand_range(FILAMENTS["stepFrac"])
        px = py = 0.0
        heading = rng.random() * math.tau
        for bi in range(n_blobs):
            heading += (rng.random() - 0.5) * FILAMENTS["curl"]
            px += math.cos(heading) * step
            py += math.sin(heading) * step * 0.8
            blobs.append({
                "ox": px + (rng.random() - 0.5) * step * 0.6,
                "oy": py + (rng.random() - 0.5) * step * 0.6,
                "size": rand_range((FILAMENTS["sizeMin"], FILAMENTS["sizeMax"])) * render_scale,
                "alpha": FILAMENTS["alpha"] * (0.55 + rng.random() * 0.9),
                "phase": bi * 0.35 + rng.random() * 0.4,
                "cycles": 1 + int(rng.random() * 2),
            })
        sp = rand_range(FILAMENTS["drift"]) * 60.0 * seconds * render_scale * 0.45
        direction = rng.random() * math.tau
        filaments.append({
            "x": width * gx, "y": height * gy,
            "amp_x": math.cos(direction) * sp, "amp_y": math.sin(direction) * sp * 0.6,
            "phase": rng.random() * math.tau,
            "color": FILAMENTS["colors"][fi % len(FILAMENTS["colors"])],
            "blobs": blobs,
        })
    return filaments


def make_galaxies():
    galaxies = []
    for gi in range(GALAXIES["count"]):
        direction = rng.random() * math.tau
        drift = GALAXIES["drift"] * 60.0 * seconds * render_scale * 0.45
        galaxies.append({
            "x": width * (0.03 + rng.random() * 0.94),
            "y": height * (0.03 + rng.random() * 0.94),
            "amp_x": math.cos(direction) * drift,
            "amp_y": math.sin(direction) * drift * 0.6,
            "phase": rng.random() * math.tau,
            "size": rand_range((GALAXIES["sizeMin"], GALAXIES["sizeMax"])) * render_scale,
            "squish": rand_range(GALAXIES["squish"]),
            "angle": rng.random() * math.pi,
            "alpha": rand_range(GALAXIES["alpha"]),
            "tint": GALAXIES["tints"][gi % len(GALAXIES["tints"])],
            "cycles": 1 + int(rng.random() * 2),
        })
    return galaxies


def render_fabric_layer(phase_t):
    fab = np.zeros((neb_h, neb_w, 3), dtype=np.float32)
    for fl in filaments:
        sway = math.sin(phase_t + fl["phase"])
        fx = fl["x"] + fl["amp_x"] * sway
        fy = fl["y"] + fl["amp_y"] * sway
        for b in fl["blobs"]:
            breath = 1 + FILAMENTS["breatheAmp"] * math.sin(phase_t * b["cycles"] + b["phase"])
            alpha = b["alpha"] * (1 + FILAMENTS["shimmer"] * math.sin(phase_t * b["cycles"] * 0.8 + b["phase"] * 1.6))
            add_radial(fab, neb_w, neb_h, (fx + b["ox"]) / NEB_DOWN, (fy + b["oy"]) / NEB_DOWN,
                       b["size"] * breath / NEB_DOWN, fl["color"], alpha)
    for g in galaxies:
        sway = math.sin(phase_t + g["phase"])
        gx = g["x"] + g["amp_x"] * sway
        gy = g["y"] + g["amp_y"] * sway
        alpha = g["alpha"] * (0.85 + 0.15 * math.sin(phase_t * g["cycles"] + g["phase"]))
        ca, sa = math.cos(g["angle"]), math.sin(g["angle"])
        for k, mul in ((-1.0, 0.22), (-0.5, 0.38), (0.0, 0.72), (0.5, 0.38), (1.0, 0.22)):
            off = k * g["size"] * 0.58
            col = (255, 255, 255) if k == 0 else g["tint"]
            add_radial(fab, neb_w, neb_h, (gx + ca * off) / NEB_DOWN, (gy + sa * off) / NEB_DOWN,
                       (g["size"] * (0.42 + 0.18 * (1 - abs(k)))) / NEB_DOWN, col, alpha * mul)
    return fab


def render_nebula_layer(phase_t):
    neb = np.zeros((neb_h, neb_w, 3), dtype=np.float32)
    for comp in nebula_complexes:
        sway = math.sin(phase_t + comp["phase"])
        ccx = comp["x"] + comp["amp_x"] * sway
        ccy = comp["y"] + comp["amp_y"] * sway
        for b in comp["blobs"]:
            ang = b["ang"] + b["churn_amp"] * math.sin(phase_t + b["churn_phase"])
            x = ccx + math.cos(ang) * b["dist"]
            y = ccy + math.sin(ang) * b["dist"] * 0.85
            breath = 1 + DEEP_SPACE["breatheAmp"] * math.sin(phase_t + b["b_phase"])
            alpha = b["alpha"] * (1 + DEEP_SPACE["alphaShimmer"] * math.sin(phase_t + b["b_phase"] + 2.1))
            add_radial(neb, neb_w, neb_h, x / NEB_DOWN, y / NEB_DOWN,
                       b["size"] * breath / NEB_DOWN, b["color"], alpha)
    return neb


def make_star_drift(li):
    strong = rng.random() < DRIFT["strongDriftChance"]
    angle_dev = (rng.random() - 0.5) * 2 * DRIFT["maxAngleDev"][li]
    if strong:
        angle_dev *= DRIFT["strongAngleMul"]
    angle = -math.pi / 2 + angle_dev
    speed = DRIFT["baseUp"][li] * (0.82 + rng.random() * 0.36)
    if strong:
        speed *= DRIFT["strongSpeedMul"]
    return angle, drift_amp(speed)


def make_star_record(x, y, r, base, speed, layer, tint, angle, amp, phase=None):
    tw_speed = speed
    if base > 0.40:
        tw_speed = max(tw_speed, 0.020)
    elif base > 0.28:
        tw_speed = max(tw_speed, 0.014)
    return {
        "x": x, "y": y, "r": r, "base": base,
        "tw": rng.random() * math.tau,
        "cycles": max(1, int(round(tw_speed * 60.0 * seconds / math.tau))),
        "angle": angle, "amp": amp,
        "phase": rng.random() * math.tau if phase is None else phase,
        "wobble_phase": rng.random() * math.tau,
        "wobble_rate": 0.6 + rng.random() * 0.8,
        "layer": layer, "tint": tint,
    }


def make_stars():
    stars = []
    for li, layer in enumerate(LAYERS):
        for _ in range(layer["n"]):
            pos = edge_point() if rng.random() < 0.78 else (rng.random() * width, rng.random() * height)
            angle, amp = make_star_drift(li)
            stars.append(make_star_record(
                pos[0], pos[1], rand_range(layer["r"]) * render_scale,
                rand_range(layer["base"]), rand_range(layer["speed"]), li, pick_tint(li),
                angle, amp,
            ))

    for _ in range(EDGE_FIELD["n"]):
        li = pick_weighted_layer()
        x, y = edge_point()
        angle, amp = make_star_drift(li)
        tint = pick_tint(li) if rng.random() < 0.55 else (TINT_COOL if rng.random() < 0.5 else TINT_WHITE)
        stars.append(make_star_record(
            x, y, rand_range(EDGE_FIELD["r"]) * render_scale,
            rand_range(EDGE_FIELD["base"]), rand_range(EDGE_FIELD["speed"]), li, tint,
            angle, amp,
        ))

    for _ in range(CLUSTERS["count"]):
        cx, cy = edge_point() if rng.random() < 0.84 else (
            width * (0.08 + rng.random() * 0.84), height * (0.08 + rng.random() * 0.84))
        radius = (CLUSTERS["radiusMin"] + rng.random() * (CLUSTERS["radiusMax"] - CLUSTERS["radiusMin"])) * render_scale
        members = CLUSTERS["membersMin"] + int(rng.random() * (CLUSTERS["membersMax"] - CLUSTERS["membersMin"] + 1))
        angle = -math.pi / 2 + (rng.random() - 0.5) * 0.7
        amp = drift_amp(DRIFT["baseUp"][1] * (0.7 + rng.random() * 0.4))
        phase = rng.random() * math.tau
        for _ in range(members):
            gx = (rng.random() + rng.random() + rng.random()) / 3 - 0.5
            gy = (rng.random() + rng.random() + rng.random()) / 3 - 0.5
            stars.append(make_star_record(
                cx + gx * radius * 2, cy + gy * radius * 2,
                (0.12 + rng.random() * 0.28) * render_scale,
                0.05 + rng.random() * 0.20, 0.006 + rng.random() * 0.014, 0,
                TINT_COOL if rng.random() < 0.4 else TINT_WHITE,
                angle, amp, phase,
            ))

    for _ in range(CURRENTS["count"]):
        sx, sy = edge_point() if rng.random() < 0.86 else (
            width * (0.06 + rng.random() * 0.88), height * (0.06 + rng.random() * 0.88))
        heading = -math.pi / 2 + (rng.random() - 0.5) * 1.4
        length = min_dim * rand_range(CURRENTS["lengthFrac"])
        thickness = rand_range(CURRENTS["thickness"]) * render_scale
        members = CURRENTS["membersMin"] + int(rng.random() * (CURRENTS["membersMax"] - CURRENTS["membersMin"] + 1))
        li = 0 if rng.random() < 0.7 else 1
        layer = LAYERS[li]
        amp = drift_amp(DRIFT["baseUp"][li] * rand_range(CURRENTS["speedMul"]))
        phase = rng.random() * math.tau
        for m in range(members):
            t = m / max(members - 1, 1)
            along = (t - 0.5) * length
            curl = math.sin(t * math.pi * (1.4 + rng.random() * 0.8)) * thickness * 0.55
            px, py = -math.sin(heading), math.cos(heading)
            jitter = (rng.random() - 0.5) * thickness
            stars.append(make_star_record(
                sx + math.cos(heading) * along + px * (curl + jitter),
                sy + math.sin(heading) * along + py * (curl + jitter),
                (layer["r"][0] + rng.random() * (layer["r"][1] - layer["r"][0]) * 0.85) * render_scale,
                layer["base"][0] + rng.random() * (layer["base"][1] - layer["base"][0]) * 0.85,
                rand_range(layer["speed"]), li,
                TINT_COOL if rng.random() < 0.45 else pick_tint(li),
                heading, amp, phase,
            ))
    return stars


def make_heroes():
    heroes = []
    for _ in range(HEROES["count"]):
        tint_roll = rng.random()
        x, y = edge_point() if rng.random() < 0.8 else (
            width * (0.06 + rng.random() * 0.88), height * (0.06 + rng.random() * 0.88))
        angle, amp = make_star_drift(2)
        heroes.append({
            "x": x, "y": y,
            "alpha": rand_range((HEROES["alphaMin"], HEROES["alphaMax"])),
            "glint": rand_range(HEROES["glintLen"]) * render_scale,
            "halo": rand_range(HEROES["haloR"]) * render_scale,
            "tw": rng.random() * math.tau, "tw2": rng.random() * math.tau,
            "cycles": max(2, int(round(rand_range(HEROES["twSpeed"]) * 60.0 * seconds / math.tau))),
            "cycles2": max(3, int(round(rand_range(HEROES["tw2Speed"]) * 60.0 * seconds / math.tau))),
            "tint": TINT_COOL if tint_roll < 0.3 else (TINT_WARM if tint_roll < 0.5 else TINT_WHITE),
            "angle": angle, "amp": amp * 0.55,
            "phase": rng.random() * math.tau,
        })
    return heroes


def make_glyphs():
    glyphs = []
    sw = GLYPHS["tumble"]
    for _ in range(GLYPHS["count"]):
        strokes = [(0.0, -1.0, 0.0, 1.0)]
        for _b in range(1 + int(rng.random() * 3)):
            y0 = -0.9 + rng.random() * 1.4
            side = -1 if rng.random() < 0.5 else 1
            dy = (-1 if rng.random() < 0.5 else 1) * (0.45 + rng.random() * 0.45)
            strokes.append((0.0, y0, side * (0.55 + rng.random() * 0.4), max(-1.0, min(1.0, y0 + dy))))
        x, y = edge_point() if rng.random() < 0.75 else (rng.random() * width, rng.random() * height)
        li = 1 if rng.random() < 0.6 else 2
        angle, amp = make_star_drift(li)
        amp *= rand_range(GLYPHS["speedMul"])
        glyphs.append({
            "strokes": strokes, "x": x, "y": y,
            "size": rand_range(GLYPHS["size"]) * render_scale,
            "angle": angle, "amp": amp, "phase": rng.random() * math.tau,
            "yaw_cyc": 1 + int(rng.random() * 2),
            "pitch_cyc": 1 + int(rng.random() * 2),
            "roll_cyc": 1 + int(rng.random() * 2),
            "ph1": rng.random() * math.tau,
            "ph2": rng.random() * math.tau,
            "ph3": rng.random() * math.tau,
            "tw": rng.random() * math.tau,
            "cycles": max(1, int(round((0.006 + rng.random() * 0.010) * 60.0 * seconds / math.tau))),
            "yawAmp": sw["yawAmp"], "pitchAmp": sw["pitchAmp"], "rollAmp": sw["rollAmp"],
            "persp": sw["persp"], "faceDim": sw["faceDim"],
        })
    return glyphs


def make_meteors():
    if seconds < 10:
        event_times = [seconds * 0.45]
    else:
        event_times = []
        t = 3.0 + rng.random() * 2.0
        while t < seconds - 3.5:
            event_times.append(t)
            t += 8.0 + rng.random() * 6.0
    meteors = []
    for start in event_times:
        roll = rng.random()
        kind = "normal"
        if roll < METEOR["rareChance"]:
            kind = "rare"
        elif roll < METEOR["rareChance"] + METEOR["fastChance"]:
            kind = "fast"
        life = METEOR["lifeMin"] + rng.random() * (METEOR["lifeMax"] - METEOR["lifeMin"])
        speed = (METEOR["speedMin"] + rng.random() * (METEOR["speedMax"] - METEOR["speedMin"])) * render_scale
        length = (METEOR["lengthMin"] + rng.random() * (METEOR["lengthMax"] - METEOR["lengthMin"])) * render_scale
        if kind == "fast":
            speed *= METEOR["fastSpeedMul"]
            life *= METEOR["fastLifeMul"]
            length *= 1.18
        elif kind == "rare":
            speed *= METEOR["rareSpeedMul"]
            life *= METEOR["rareLifeMul"]
            length *= 1.3
        angle = METEOR["baseAngle"] + (rng.random() - 0.5) * METEOR["angleJitter"]
        if rng.random() < 0.55:
            sx = width * (0.22 + rng.random() * 0.56)
            sy = -11 * render_scale - rng.random() * 42 * render_scale
        else:
            sx = width + 11 * render_scale + rng.random() * 38 * render_scale
            sy = height * (0.015 + rng.random() * 0.47)
        if kind == "rare":
            alpha = 0.47 + rng.random() * 0.21 + METEOR["rareExtraAlpha"]
        elif kind == "fast":
            alpha = 0.40 + rng.random() * 0.24
        else:
            bright = rng.random() < METEOR["brightChance"]
            alpha = METEOR["alphaMax"] if bright else METEOR["alphaMin"] + rng.random() * (METEOR["alphaMax"] - METEOR["alphaMin"]) * 0.72
        meteors.append({
            "start": start, "life_s": life / 60.0, "type": kind,
            "sx": sx, "sy": sy, "vx": math.cos(angle) * speed, "vy": math.sin(angle) * speed,
            "len": length, "alpha": alpha,
        })
    return meteors


def blend_dot(buf, x, y, radius, color, alpha):
    rad = radius + 0.85
    min_x = max(0, int(math.floor(x - rad)))
    max_x = min(width - 1, int(math.ceil(x + rad)))
    min_y = max(0, int(math.floor(y - rad)))
    max_y = min(height - 1, int(math.ceil(y + rad)))
    if min_x > max_x or min_y > max_y or alpha <= 0:
        return
    aa = 0.62 * render_scale
    cr, cg, cb = color
    for py in range(min_y, max_y + 1):
        dy = (py + 0.5) - y
        for px in range(min_x, max_x + 1):
            dx = (px + 0.5) - x
            dist = math.hypot(dx, dy)
            coverage = max(0.0, min(1.0, (radius + aa - dist) / aa))
            if coverage <= 0.0:
                continue
            a = alpha * coverage
            cur = buf[py, px]
            r0, g0, b0 = int(cur[0]), int(cur[1]), int(cur[2])
            cur[0] = min(255, max(0, int(r0 + (cr - r0) * a)))
            cur[1] = min(255, max(0, int(g0 + (cg - g0) * a)))
            cur[2] = min(255, max(0, int(b0 + (cb - b0) * a)))


def blend_radial(buf, x, y, radius, color, alpha, power=2.0):
    if alpha <= 0 or radius <= 1:
        return
    min_x = max(0, int(math.floor(x - radius)))
    max_x = min(width - 1, int(math.ceil(x + radius)))
    min_y = max(0, int(math.floor(y - radius)))
    max_y = min(height - 1, int(math.ceil(y + radius)))
    if min_x > max_x or min_y > max_y:
        return
    ys = np.arange(min_y, max_y + 1, dtype=np.float32)[:, None]
    xs = np.arange(min_x, max_x + 1, dtype=np.float32)[None, :]
    dist = np.sqrt((xs - x) ** 2 + (ys - y) ** 2)
    wt = np.clip(1.0 - dist / radius, 0.0, 1.0) ** power * alpha
    if not np.any(wt):
        return
    patch = buf[min_y:max_y + 1, min_x:max_x + 1].astype(np.float32)
    col = np.asarray(color, dtype=np.float32)
    patch += wt[..., None] * (col - patch)
    buf[min_y:max_y + 1, min_x:max_x + 1] = np.clip(patch, 0, 255).astype(np.uint8)


def draw_line(buf, x1, y1, x2, y2, color, alpha, line_width):
    length = math.hypot(x2 - x1, y2 - y1)
    if length <= 0:
        return
    steps = max(2, int(length * 0.85))
    for i in range(steps + 1):
        t = i / steps
        blend_dot(buf, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, line_width, color, alpha * (1.0 - t) ** 1.55)


def draw_uniform_line(buf, x1, y1, x2, y2, color, alpha, line_width):
    length = math.hypot(x2 - x1, y2 - y1)
    if length <= 0:
        return
    steps = max(2, int(length * 0.85))
    for i in range(steps + 1):
        t = i / steps
        blend_dot(buf, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, line_width, color, alpha)


def drifted_xy(obj, phase_t):
    p = phase_t + obj["phase"]
    x = obj["x"] + math.cos(obj["angle"]) * obj["amp"] * math.sin(p)
    y = obj["y"] + math.sin(obj["angle"]) * obj["amp"] * math.sin(p)
    return x % width, y % height


def draw_stars(buf, stars, phase_t):
    for s in stars:
        x, y = drifted_xy(s, phase_t)
        wobble = (0.12 + s["layer"] * 0.08) * render_scale
        x += math.sin(phase_t * s["wobble_rate"] + s["wobble_phase"]) * wobble
        y += math.cos(phase_t * s["wobble_rate"] * 0.7 + s["wobble_phase"] * 1.3) * wobble * 0.6
        alpha = s["base"] * (0.55 + 0.45 * math.sin(s["tw"] + phase_t * s["cycles"]))
        if alpha < 0.01:
            continue
        blend_dot(buf, x, y, s["r"], s["tint"], alpha)


def draw_heroes(buf, heroes, phase_t):
    for s in heroes:
        x, y = drifted_xy(s, phase_t)
        twk = 0.58 + 0.42 * (0.68 * math.sin(s["tw"] + phase_t * s["cycles"])
                             + 0.32 * math.sin(s["tw2"] + phase_t * s["cycles2"]))
        a = s["alpha"] * twk
        blend_radial(buf, x, y, s["halo"], s["tint"], a * 0.40)
        length = s["glint"] * (0.76 + 0.24 * twk)
        glint_a = a * 0.30
        lw = 0.35 * render_scale
        draw_line(buf, x, y, x, y - length, (255, 255, 255), glint_a, lw)
        draw_line(buf, x, y, x, y + length, (255, 255, 255), glint_a, lw)
        hl = length * 0.62
        draw_line(buf, x, y, x - hl, y, (255, 255, 255), glint_a * 0.7, lw)
        draw_line(buf, x, y, x + hl, y, (255, 255, 255), glint_a * 0.7, lw)
        blend_dot(buf, x, y, 0.9 * render_scale, (255, 255, 255), a)


def draw_glyphs(buf, glyphs, phase_t):
    tint = GLYPHS["tint"]
    lw = GLYPHS["lineWidth"] * render_scale
    for g in glyphs:
        x, y = drifted_xy(g, phase_t)
        yaw = g["yawAmp"] * math.sin(phase_t * g["yaw_cyc"] + g["ph1"])
        pitch = g["pitchAmp"] * math.sin(phase_t * g["pitch_cyc"] + g["ph2"])
        roll = g["rollAmp"] * math.sin(phase_t * g["roll_cyc"] + g["ph3"])
        cr, sr = math.cos(roll), math.sin(roll)
        cyw, syw = math.cos(yaw), math.sin(yaw)
        cp, sp = math.cos(pitch), math.sin(pitch)
        facing = 1 - g["faceDim"] * (1 - cyw * cp)
        a = GLYPHS["alpha"] * facing * (0.72 + 0.28 * math.sin(g["tw"] + phase_t * g["cycles"]))
        if a < 0.008:
            continue
        s = g["size"]

        def proj(px, py):
            rx = px * cr - py * sr
            ry = px * sr + py * cr
            x3 = rx * cyw
            z3 = rx * syw
            y3 = ry * cp - z3 * sp
            z3 = ry * sp + z3 * cp
            persp = g["persp"] / (g["persp"] - z3)
            return x + x3 * persp * s, y + y3 * persp * s

        for x1, y1, x2, y2 in g["strokes"]:
            ax, ay = proj(x1, y1)
            bx, by = proj(x2, y2)
            draw_uniform_line(buf, ax, ay, bx, by, tint, a, lw)


def draw_meteor(buf, meteor, time_s):
    age = time_s - meteor["start"]
    if age < 0 or age > meteor["life_s"]:
        return
    fade = math.sin((age / meteor["life_s"]) * math.pi)
    alpha = meteor["alpha"] * fade
    frame_age = age * 60.0
    x = meteor["sx"] + meteor["vx"] * frame_age
    y = meteor["sy"] + meteor["vy"] * frame_age
    speed = math.hypot(meteor["vx"], meteor["vy"]) or 1.0
    tx = x - meteor["vx"] * (meteor["len"] / speed)
    ty = y - meteor["vy"] * (meteor["len"] / speed)
    if meteor["type"] == "rare":
        draw_line(buf, x, y, tx - meteor["vx"] * 0.55, ty - meteor["vy"] * 0.55, (255, 255, 255), alpha * 0.08, 2.9 * render_scale)
        draw_line(buf, x, y, tx, ty, (255, 250, 232), alpha * 1.05, 1.68 * render_scale)
        blend_dot(buf, x, y, 2.6 * render_scale, METEOR["tint"], alpha * 0.21)
        blend_dot(buf, x, y, 1.18 * render_scale, (255, 255, 255), alpha * 1.07)
    else:
        draw_line(buf, x, y, tx, ty, METEOR["tint"], alpha, 1.15 * render_scale)
        if meteor["type"] == "fast":
            blend_dot(buf, x, y, 2.0 * render_scale, METEOR["tint"], alpha * 0.15)
        blend_dot(buf, x, y, 0.86 * render_scale, (255, 255, 255), alpha)


FX_DOWN = max(6, int(round(10 * render_scale)))
fx_w = max(2, width // FX_DOWN)
fx_h = max(2, height // FX_DOWN)
_fx_denom = 0.01 + 0.09 * FX["size"]
_fx_px = (((np.arange(fx_w, dtype=np.float32) + 0.5) / fx_w - 0.5) * (width / height)) / _fx_denom
_fx_py = (((np.arange(fx_h, dtype=np.float32) + 0.5) / fx_h - 0.5)) / _fx_denom
FX_PX = np.tile(_fx_px[None, :], (fx_h, 1))
FX_PY = np.tile(_fx_py[:, None], (1, fx_w))
FX_MAP_X0 = np.tile(np.arange(width, dtype=np.float32)[None, :], (height, 1))
FX_MAP_Y0 = np.tile(np.arange(height, dtype=np.float32)[:, None], (1, width))


def _fx_caustic(px, py, t, scale):
    c05, s05 = math.cos(0.5), math.sin(0.5)
    ux, uy = px, py
    nx = np.full_like(px, 0.1)
    ny = np.full_like(px, 0.1)
    acc = np.full_like(px, 0.2)
    for j in range(6):
        ux, uy = ux * c05 + uy * s05, -ux * s05 + uy * c05
        nx, ny = nx * c05 + ny * s05, -nx * s05 + ny * c05
        coef = (0.5 + 0.5 * j) * ((j % 2) - 1.0)
        qx = ux * scale + j + nx + coef * t
        qy = uy * scale + j + ny + coef * t
        nx = nx + np.sin(qx)
        ny = ny + np.sin(qy)
        acc = acc + (np.cos(qx) + np.cos(qy)) / scale
        scale *= 1.1
    return acc + 1.0


def _fx_field(t):
    a = (0.3 + 0.1 * math.sin(t)) * 0.1
    x = a * FX_PX
    y = a * FX_PY + 0.4 * t
    wn = (0.55 * np.sin(x * 1.7 + y * 2.3)
          + 0.30 * np.sin(x * 3.1 - y * 1.2 + 1.7)
          + 0.35 * np.sin(-x * 2.3 + y * 3.7 + 4.1)) * 0.8
    off = FX["waves"] * wn
    c = _fx_caustic(FX_PX + off, FX_PY - off, 2.0 * t, 1.5)
    c = c + FX["layering"] * _fx_caustic(FX_PX + 2 * off, FX_PY - 2 * off, 1.5 * t, 2.0)
    return c * c, wn


def apply_fx(buf, loop_t, time_s):
    t = time_s * FX["timeScale"]
    span = seconds * FX["timeScale"]
    c0, w0 = _fx_field(t)
    c1, w1 = _fx_field(t - span)
    u = loop_t
    c = ((1 - u) * c0 + u * c1).astype(np.float32)
    wn = ((1 - u) * w0 + u * w1).astype(np.float32)
    wd = 0.1 * FX["waves"] * wn
    cd = FX["caustic"] * 0.02 * c
    dx = (wd + cd) * width
    dy = (-wd + cd) * height
    map_x = FX_MAP_X0 + cv2.resize(dx, (width, height), interpolation=cv2.INTER_LINEAR)
    map_y = FX_MAP_Y0 + cv2.resize(dy, (width, height), interpolation=cv2.INTER_LINEAR)
    warped = cv2.remap(buf, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cc = np.maximum(np.float32(-0.18), c)
    shim = ((FX["highlights"] * 0.05) * cc * (0.5 + 0.5 * wn)).astype(np.float32)
    haze = (FX["haze"] * (0.40 + 0.35 * wn) * (0.16 + 0.50 * np.maximum(cc, 0.0))).astype(np.float32)
    shim_full = cv2.resize(shim, (width, height), interpolation=cv2.INTER_LINEAR)
    haze_full = cv2.resize(haze, (width, height), interpolation=cv2.INTER_LINEAR)
    wf = warped.astype(np.float32)
    lum = (wf @ np.asarray((0.30, 0.45, 0.25), dtype=np.float32)) / 255.0
    tint = np.asarray(FX["tint"], dtype=np.float32)
    wf += (shim_full * (0.18 + 2.15 * lum))[..., None] * tint
    wf += haze_full[..., None] * tint
    return np.clip(wf, 0, 255).astype(np.uint8)


base = make_base()
base16 = base.astype(np.uint16)
nebula_complexes = make_nebulae()
filaments = make_filaments()
galaxies = make_galaxies()
stars = make_stars()
heroes = make_heroes()
glyphs = make_glyphs()
meteors = make_meteors()

for frame in range(frames):
    loop_t = frame / frames
    phase_t = math.tau * loop_t
    time_s = loop_t * seconds

    neb = render_nebula_layer(phase_t)
    fab = render_fabric_layer(phase_t)
    space_u8 = np.clip(neb + fab, 0, 255).astype(np.uint8)
    space_up = np.repeat(np.repeat(space_u8, NEB_DOWN, axis=0), NEB_DOWN, axis=1)[:height, :width]
    buf = np.clip(base16 + space_up, 0, 255).astype(np.uint8)

    draw_stars(buf, stars, phase_t)
    draw_heroes(buf, heroes, phase_t)
    draw_glyphs(buf, glyphs, phase_t)
    for meteor in meteors:
        draw_meteor(buf, meteor, time_s)

    buf = apply_fx(buf, loop_t, time_s)
    sys.stdout.buffer.write(buf.tobytes())

    completed = frame + 1
    if completed == 1 or completed % max(1, fps * 2) == 0 or completed == frames:
        elapsed = time.monotonic() - progress_started
        rate = completed / max(elapsed, 1e-6)
        eta = (frames - completed) / max(rate, 1e-6)
        print(
            f"omarchy-subtle-bg: rendered {completed}/{frames} frames "
            f"({completed / frames:.0%}), ETA {eta / 60:.1f} min",
            file=sys.stderr,
            flush=True,
        )
