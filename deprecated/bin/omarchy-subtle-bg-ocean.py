#!/usr/bin/env python3
"""Loop-periodic sampler for 22-varied-drift-deep-ocean.html.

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
rng = random.Random(20260722)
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
    "baseAngle": -0.82, "angleJitter": 0.31, "tint": (255, 228, 186),
}

DRIFT = {
    "baseUp": (0.006, 0.012, 0.021, 0.029),
    "maxAngleDev": (0.22, 0.35, 0.9, 1.65),
    "strongDriftChance": 0.25, "strongAngleMul": 1.7, "strongSpeedMul": 1.9,
    "wobbleAmp": (0.0004, 0.0007, 0.0013, 0.0021),
}

DEPTH = {
    "zNear": 0.20, "zFar": 1.00, "focal": 0.78,
    "approach": 0.00026, "approachMul": (0.38, 0.62, 1.00, 1.45),
    "zRange": ((0.70, 1.00), (0.52, 0.90), (0.36, 0.74), (0.24, 0.56)),
    "sizeNear": 2.55, "alphaFar": 0.48, "alphaNear": 1.42,
    "inboundAx": (0.42, 1.08), "inboundAy": 0.82,
    "fadeNear": 0.36, "fadeIn": 0.86, "edgeFade": 96.0 * render_scale,
    "swayAmp": (11.0 * render_scale, 7.0 * render_scale),
    "planeDrift": 0.00032,
}

DEEP_SPACE = {
    "bandElements": 68, "bandMasterAlpha": 0.016, "bandTilt": -0.36,
    "nebulaComplexes": 5, "nebulaMasterAlpha": 0.0125,
    "driftSpeed": (0.008, 0.016), "churnSpeed": (0.00010, 0.00024),
    "breatheAmp": 0.16, "alphaShimmer": 0.25,
}

CORE = {
    "glowRadiusFrac": 0.46, "glowAlpha": 0.055, "arms": 3, "blobsPerArm": 40,
    "armAlpha": 0.0115, "armStartRadiusFrac": 0.045, "armTurns": 1.9,
    "armMaxRadiusFrac": 0.44,
    "armColors": [(186, 148, 78), (168, 112, 62), (214, 186, 128)],
    "innerColor": (232, 198, 132), "innerRadiusFrac": 0.13,
}

LAYERS = [
    {"n": 700, "r": (0.10, 0.30), "base": (0.03, 0.17), "speed": (0.005, 0.013)},
    {"n": 500, "r": (0.18, 0.48), "base": (0.06, 0.31), "speed": (0.007, 0.018)},
    {"n": 280, "r": (0.26, 0.72), "base": (0.09, 0.46), "speed": (0.011, 0.027)},
    {"n": 120, "r": (0.38, 0.95), "base": (0.17, 0.59), "speed": (0.016, 0.034)},
]

EDGE_FIELD = {
    "n": 900, "r": (0.10, 0.40), "base": (0.03, 0.20), "speed": (0.005, 0.016),
    "sidePow": 0.38, "innerKeep": 0.07, "centerHole": 0.28,
    "layerWeights": (0.48, 0.32, 0.15, 0.05),
}

CURRENTS = {
    "count": 6, "membersMin": 24, "membersMax": 44,
    "lengthFrac": (0.30, 0.62), "thickness": (16, 40), "speedMul": (0.55, 0.95),
}

LAYER_TINTS = [
    {"cool": 0.18, "warm": 0.42},
    {"cool": 0.12, "warm": 0.50},
    {"cool": 0.08, "warm": 0.58},
    {"cool": 0.05, "warm": 0.68},
]
TINT_COOL = (214, 196, 162)
TINT_WARM = (255, 214, 148)
TINT_WHITE = (255, 255, 255)

CLUSTERS = {"count": 10, "membersMin": 16, "membersMax": 32, "radiusMin": 24, "radiusMax": 68}
HEROES = {
    "count": 16, "alphaMin": 0.30, "alphaMax": 0.52,
    "glintLen": (10, 22), "haloR": (7, 15),
    "twSpeed": (0.008, 0.020), "tw2Speed": (0.013, 0.027),
}

WARP = {
    "target": 72, "fold": 6, "spawnFrac": (0.018, 0.16),
    "speedStart": (0.10, 0.22), "accel": (1.0035, 1.0075), "maxSpeed": (0.85, 1.55),
    "alpha": (0.10, 0.24), "tailMul": (14, 24), "tailMax": 28.0, "tint": (255, 226, 176),
}

FILAMENTS = {
    "count": 9, "blobsMin": 26, "blobsMax": 42, "sizeMin": 26.0, "sizeMax": 62.0,
    "alpha": 0.014, "stepFrac": (0.020, 0.032), "curl": 0.24,
    "drift": (0.005, 0.012), "breatheAmp": 0.16, "shimmer": 0.30,
    "colors": [(176, 138, 72), (148, 96, 52), (198, 168, 108), (122, 78, 42)],
}
GALAXIES = {
    "count": 14, "sizeMin": 7.0, "sizeMax": 18.0, "alpha": (0.028, 0.058),
    "squish": (0.32, 0.68), "drift": 0.004,
    "tints": [(232, 206, 150), (210, 168, 112), (240, 220, 176), (186, 132, 82)],
}

FX = {
    "size": 1.22, "waves": 0.048, "caustic": 0.013, "layering": 0.46,
    "highlights": 0.27, "haze": 0.009, "timeScale": 0.33,
    "tint": (255, 204, 117),
}
VIGNETTE_ALPHA = 0.22
VIGNETTE_RGB = (14.0, 8.0, 3.0)

NEB_DOWN = max(2, int(round(4 * render_scale)))
neb_w = (width + NEB_DOWN - 1) // NEB_DOWN
neb_h = (height + NEB_DOWN - 1) // NEB_DOWN
FOCAL = min_dim * DEPTH["focal"]
Z_SPAN = DEPTH["zFar"] - DEPTH["zNear"]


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


def assign_plane(x, y, z):
    k = FOCAL / z
    return (x - core_cx) / k, (y - core_cy) / k


def project(ax, ay, z, sway_x, sway_y):
    k = FOCAL / z
    return core_cx + ax * k + sway_x, core_cy + ay * k + sway_y


def z_cycles(mul):
    dz_per_sec = DEPTH["approach"] * mul * 60.0
    return max(1, int(round(dz_per_sec * seconds / Z_SPAN)))


def star_z(star, loop_t):
    progress = (star["z_phase"] + star["z_cycles"] * loop_t) % 1.0
    return DEPTH["zFar"] - Z_SPAN * progress


def closeness(z):
    return (DEPTH["zFar"] - z) / Z_SPAN


def smooth01(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def star_vis(x, y, z):
    f = 1.0
    if z > DEPTH["fadeIn"]:
        f *= 1.0 - smooth01((z - DEPTH["fadeIn"]) / (DEPTH["zFar"] * 1.02 - DEPTH["fadeIn"]))
    if z < DEPTH["fadeNear"]:
        f *= smooth01((z - DEPTH["zNear"]) / (DEPTH["fadeNear"] - DEPTH["zNear"]))
    margin = min(x, y, width - x, height - y)
    if margin < DEPTH["edgeFade"]:
        f *= smooth01(margin / DEPTH["edgeFade"])
    return max(0.0, f)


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
    band_colors = [(198, 168, 118), (168, 128, 78), (186, 154, 108)]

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
    add_radial(img, width, height, core_cx, core_cy, gr * 0.28, (255, 214, 150), ga * 0.95)
    add_radial(img, width, height, core_cx, core_cy, gr * 0.62, (198, 142, 73), ga * 0.50)
    add_radial(img, width, height, core_cx, core_cy, gr, (128, 82, 36), ga * 0.24)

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
    nebula_colors = [(168, 118, 52), (138, 82, 36), (186, 148, 78), (112, 68, 32), (158, 108, 58)]
    complexes = []
    for n in range(DEEP_SPACE["nebulaComplexes"]):
        edge_bias = (0.10 + rng.random() * 0.18) if rng.random() < 0.5 else (0.72 + rng.random() * 0.18)
        base_x = width * (edge_bias if rng.random() < 0.5 else (0.25 + rng.random() * 0.5))
        base_y = height * (edge_bias if rng.random() < 0.55 else (0.28 + rng.random() * 0.44))
        base_size = (260 + rng.random() * 420) * render_scale
        color = nebula_colors[n % len(nebula_colors)]
        drift_amp = rand_range(DEEP_SPACE["driftSpeed"]) * 60.0 * seconds * render_scale * 0.55
        drift_dir = rng.random() * math.tau
        comp = {
            "x": base_x, "y": base_y,
            "amp_x": math.cos(drift_dir) * drift_amp,
            "amp_y": math.sin(drift_dir) * drift_amp * 0.6,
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
        edge = min(gx, gy, width - gx, height - gy)
        vis = smooth01(edge / DEPTH["edgeFade"]) if edge < DEPTH["edgeFade"] else 1.0
        if vis < 0.01:
            continue
        alpha = g["alpha"] * (0.85 + 0.15 * math.sin(phase_t * g["cycles"] + g["phase"])) * vis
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


def make_star_record(x, y, r, base, speed, layer, tint, z=None, z_cyc=None, dax=0.0, day=0.0):
    if z is None:
        lo, hi = DEPTH["zRange"][layer]
        z = lo + rng.random() * (hi - lo)
    ax, ay = assign_plane(x, y, z)
    if z_cyc is None:
        z_cyc = z_cycles(DEPTH["approachMul"][layer] * (0.82 + rng.random() * 0.36))
    z_phase = (DEPTH["zFar"] - z) / Z_SPAN
    tw_speed = speed
    if base > 0.40:
        tw_speed = max(tw_speed, 0.020)
    elif base > 0.28:
        tw_speed = max(tw_speed, 0.014)
    return {
        "ax": ax, "ay": ay, "dax": dax, "day": day,
        "z_phase": z_phase, "z_cycles": z_cyc,
        "r": r, "base": base, "tw": rng.random() * math.tau,
        "cycles": max(1, int(round(tw_speed * 60.0 * seconds / math.tau))),
        "wobble_phase": rng.random() * math.tau,
        "wobble_rate": 0.6 + rng.random() * 0.8,
        "layer": layer, "tint": tint,
    }


def make_stars():
    stars = []
    for li, layer in enumerate(LAYERS):
        for _ in range(layer["n"]):
            pos = edge_point() if rng.random() < 0.78 else (rng.random() * width, rng.random() * height)
            strong = rng.random() < DRIFT["strongDriftChance"]
            angle_dev = (rng.random() - 0.5) * 2 * DRIFT["maxAngleDev"][li]
            if strong:
                angle_dev *= DRIFT["strongAngleMul"]
            angle = -math.pi / 2 + angle_dev
            drift_speed = DRIFT["baseUp"][li] * (0.82 + rng.random() * 0.36)
            if strong:
                drift_speed *= DRIFT["strongSpeedMul"]
            drift = drift_speed * DEPTH["planeDrift"] * 60.0 * seconds
            stars.append(make_star_record(
                pos[0], pos[1], rand_range(layer["r"]) * render_scale,
                rand_range(layer["base"]), rand_range(layer["speed"]), li, pick_tint(li),
                dax=math.cos(angle) * drift, day=math.sin(angle) * drift,
            ))

    for _ in range(EDGE_FIELD["n"]):
        li = pick_weighted_layer()
        layer = LAYERS[li]
        x, y = edge_point()
        strong = rng.random() < DRIFT["strongDriftChance"]
        angle_dev = (rng.random() - 0.5) * 2 * DRIFT["maxAngleDev"][li]
        if strong:
            angle_dev *= DRIFT["strongAngleMul"]
        angle = -math.pi / 2 + angle_dev
        drift_speed = DRIFT["baseUp"][li] * (0.82 + rng.random() * 0.36)
        if strong:
            drift_speed *= DRIFT["strongSpeedMul"]
        drift = drift_speed * DEPTH["planeDrift"] * 60.0 * seconds
        tint = pick_tint(li) if rng.random() < 0.55 else (TINT_COOL if rng.random() < 0.5 else TINT_WHITE)
        stars.append(make_star_record(
            x, y, rand_range(EDGE_FIELD["r"]) * render_scale,
            rand_range(EDGE_FIELD["base"]), rand_range(EDGE_FIELD["speed"]), li, tint,
            dax=math.cos(angle) * drift, day=math.sin(angle) * drift,
        ))

    for _ in range(CLUSTERS["count"]):
        cx, cy = edge_point() if rng.random() < 0.84 else (
            width * (0.08 + rng.random() * 0.84), height * (0.08 + rng.random() * 0.84))
        radius = (CLUSTERS["radiusMin"] + rng.random() * (CLUSTERS["radiusMax"] - CLUSTERS["radiusMin"])) * render_scale
        members = CLUSTERS["membersMin"] + int(rng.random() * (CLUSTERS["membersMax"] - CLUSTERS["membersMin"] + 1))
        drift_angle = -math.pi / 2 + (rng.random() - 0.5) * 0.7
        drift = DRIFT["baseUp"][1] * (0.7 + rng.random() * 0.4) * DEPTH["planeDrift"] * 60.0 * seconds
        z = 0.46 + rng.random() * 0.40
        z_cyc = z_cycles(0.72)
        dax, day = math.cos(drift_angle) * drift, math.sin(drift_angle) * drift
        for _ in range(members):
            gx = (rng.random() + rng.random() + rng.random()) / 3 - 0.5
            gy = (rng.random() + rng.random() + rng.random()) / 3 - 0.5
            stars.append(make_star_record(
                cx + gx * radius * 2, cy + gy * radius * 2,
                (0.12 + rng.random() * 0.28) * render_scale,
                0.05 + rng.random() * 0.20, 0.006 + rng.random() * 0.014, 0,
                TINT_COOL if rng.random() < 0.4 else TINT_WHITE,
                z=z, z_cyc=z_cyc, dax=dax, day=day,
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
        drift = DRIFT["baseUp"][li] * rand_range(CURRENTS["speedMul"]) * DEPTH["planeDrift"] * 60.0 * seconds
        dax, day = math.cos(heading) * drift, math.sin(heading) * drift
        z = 0.40 + rng.random() * 0.46
        z_cyc = z_cycles(DEPTH["approachMul"][li] * 0.8)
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
                z=z, z_cyc=z_cyc, dax=dax, day=day,
            ))
    return stars


def make_heroes():
    heroes = []
    for _ in range(HEROES["count"]):
        tint_roll = rng.random()
        x, y = edge_point() if rng.random() < 0.8 else (
            width * (0.06 + rng.random() * 0.88), height * (0.06 + rng.random() * 0.88))
        z = 0.28 + rng.random() * 0.36
        ax, ay = assign_plane(x, y, z)
        heroes.append({
            "ax": ax, "ay": ay,
            "z_phase": (DEPTH["zFar"] - z) / Z_SPAN,
            "z_cycles": z_cycles(1.15 * (0.8 + rng.random() * 0.4)),
            "alpha": rand_range((HEROES["alphaMin"], HEROES["alphaMax"])),
            "glint": rand_range(HEROES["glintLen"]) * render_scale,
            "halo": rand_range(HEROES["haloR"]) * render_scale,
            "tw": rng.random() * math.tau, "tw2": rng.random() * math.tau,
            "cycles": max(2, int(round(rand_range(HEROES["twSpeed"]) * 60.0 * seconds / math.tau))),
            "cycles2": max(3, int(round(rand_range(HEROES["tw2Speed"]) * 60.0 * seconds / math.tau))),
            "tint": TINT_COOL if tint_roll < 0.3 else (TINT_WARM if tint_roll < 0.5 else TINT_WHITE),
            "layer": 3,
        })
    return heroes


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


def make_warp_stars():
    sets = []
    n_sets = max(WARP["target"] // WARP["fold"] * 3, 18)
    for i in range(n_sets):
        sets.append({
            "start": (i / n_sets) * seconds,
            "ang": rng.random() * math.tau,
            "r0": min_dim * rand_range(WARP["spawnFrac"]),
            "v0": rand_range(WARP["speedStart"]),
            "accel": rand_range(WARP["accel"]),
            "vmax": rand_range(WARP["maxSpeed"]),
            "tail": rand_range(WARP["tailMul"]),
            "alpha": rand_range(WARP["alpha"]),
        })
    return sets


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


def camera_sway(loop_t):
    phase = math.tau * loop_t
    return (math.sin(phase) * DEPTH["swayAmp"][0], math.cos(phase) * DEPTH["swayAmp"][1])


def draw_stars(buf, stars, loop_t, phase_t, sway_x, sway_y):
    for s in stars:
        z = star_z(s, loop_t)
        plane = math.sin(phase_t)
        ax = s["ax"] + s["dax"] * plane
        ay = s["ay"] + s["day"] * plane
        x, y = project(ax, ay, z, sway_x, sway_y)
        wobble = (0.28 + s["layer"] * 0.18) * render_scale
        x += math.sin(phase_t * s["wobble_rate"] + s["wobble_phase"]) * wobble
        y += math.cos(phase_t * s["wobble_rate"] * 0.7 + s["wobble_phase"] * 1.3) * wobble * 0.6
        vis = star_vis(x, y, z)
        if vis < 0.01:
            continue
        u = closeness(z)
        size = s["r"] * (1 + (DEPTH["sizeNear"] - 1) * u)
        alpha = s["base"] * (DEPTH["alphaFar"] + (DEPTH["alphaNear"] - DEPTH["alphaFar"]) * u)
        alpha *= (0.55 + 0.45 * math.sin(s["tw"] + phase_t * s["cycles"])) * vis
        if alpha < 0.01 or size < 0.05:
            continue
        blend_dot(buf, x, y, size, s["tint"], min(alpha, 0.95))


def draw_heroes(buf, heroes, loop_t, phase_t, sway_x, sway_y):
    for s in heroes:
        z = star_z(s, loop_t)
        x, y = project(s["ax"], s["ay"], z, sway_x, sway_y)
        vis = star_vis(x, y, z)
        if vis < 0.01:
            continue
        twk = 0.58 + 0.42 * (0.68 * math.sin(s["tw"] + phase_t * s["cycles"])
                             + 0.32 * math.sin(s["tw2"] + phase_t * s["cycles2"]))
        near = 0.65 + 0.55 * closeness(z)
        a = s["alpha"] * twk * (0.75 + 0.35 * closeness(z)) * vis
        halo = s["halo"] * near
        blend_radial(buf, x, y, halo, s["tint"], a * 0.40)
        length = s["glint"] * (0.76 + 0.24 * twk) * near
        glint_a = a * 0.30
        lw = 0.35 * render_scale
        draw_line(buf, x, y, x, y - length, (255, 255, 255), glint_a, lw)
        draw_line(buf, x, y, x, y + length, (255, 255, 255), glint_a, lw)
        hl = length * 0.62
        draw_line(buf, x, y, x - hl, y, (255, 255, 255), glint_a * 0.7, lw)
        draw_line(buf, x, y, x + hl, y, (255, 255, 255), glint_a * 0.7, lw)
        blend_dot(buf, x, y, 0.9 * render_scale * near, (255, 255, 255), a)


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
        lw = 1.15 * render_scale if meteor["type"] == "fast" else 1.15 * render_scale
        draw_line(buf, x, y, tx, ty, METEOR["tint"], alpha, lw)
        if meteor["type"] == "fast":
            blend_dot(buf, x, y, 2.0 * render_scale, METEOR["tint"], alpha * 0.15)
        blend_dot(buf, x, y, 0.86 * render_scale, (255, 255, 255), alpha)


def draw_warp_set(buf, ws, time_s):
    age = (time_s - ws["start"]) % seconds
    n = age * 60.0
    accel, v0, vmax = ws["accel"], ws["v0"], ws["vmax"]
    n_cap = math.log(vmax / v0) / math.log(accel)
    if n <= n_cap:
        v = v0 * accel ** n
        d = v0 * (accel ** n - 1) / (accel - 1)
    else:
        v = vmax
        d = v0 * (vmax / v0 - 1) / (accel - 1) + (n - n_cap) * vmax
    length = min(v * ws["tail"], WARP["tailMax"]) * render_scale
    rise = min(1.0, (v - WARP["speedStart"][0]) / 0.55)
    alpha = ws["alpha"] * rise
    if alpha < 0.008:
        return
    margin = 90.0 * render_scale
    any_vis = False
    for i in range(WARP["fold"]):
        ang = ws["ang"] + i * (math.tau / WARP["fold"])
        dx, dy = math.cos(ang), math.sin(ang)
        hx = core_cx + dx * (ws["r0"] + d * render_scale)
        hy = core_cy + dy * (ws["r0"] + d * render_scale)
        tx, ty = hx - dx * length, hy - dy * length
        if ((hx < -margin and tx < -margin) or (hx > width + margin and tx > width + margin)
                or (hy < -margin and ty < -margin) or (hy > height + margin and ty > height + margin)):
            continue
        any_vis = True
        lw = (0.55 + v * 0.18) * render_scale
        draw_line(buf, hx, hy, tx, ty, WARP["tint"], alpha, lw)
        blend_dot(buf, hx, hy, (0.55 + v * 0.12) * render_scale, (255, 255, 255), alpha)
    # If a set has already left the screen, skip remaining work next frames via age cap
    if not any_vis and age > 8.0:
        return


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
meteors = make_meteors()
warp_sets = make_warp_stars()

for frame in range(frames):
    loop_t = frame / frames
    phase_t = math.tau * loop_t
    time_s = loop_t * seconds
    sway_x, sway_y = camera_sway(loop_t)

    neb = render_nebula_layer(phase_t)
    fab = render_fabric_layer(phase_t)
    space_u8 = np.clip(neb + fab, 0, 255).astype(np.uint8)
    space_up = np.repeat(np.repeat(space_u8, NEB_DOWN, axis=0), NEB_DOWN, axis=1)[:height, :width]
    buf = np.clip(base16 + space_up, 0, 255).astype(np.uint8)

    draw_stars(buf, stars, loop_t, phase_t, sway_x, sway_y)
    draw_heroes(buf, heroes, loop_t, phase_t, sway_x, sway_y)
    for meteor in meteors:
        draw_meteor(buf, meteor, time_s)
    for ws in warp_sets:
        draw_warp_set(buf, ws, time_s)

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
