"""
Zanaris's moonrise: the art at the foot of /play's sidebar in the Zanaris
theme (`moonrise` in lib/play/themes.ts, `.sideMoon` in
components/play/Sidebar.module.css).

The welcome's night sky and moon (`.welcomeArt` and `.welcomeMoon` in
components/play/Play.module.css), in the same colours, over the shed in the
swamp that was once the way in. Twice as wide as the sidebar, so a short
sidebar crops only sky at the sides. Seeded, so the same picture every run.

    python3 scripts/moonrise.py public/play/img/moonrise.jpg

Needs numpy and Pillow.
"""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out = sys.argv[1]
W, H = 832, 760
MX, MY, R = 0.5, 0.52, 0.12
rng = np.random.default_rng(274)

def hexc(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64) / 255

yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)

# The sky: linear-gradient(#05061a, #14183a 70%, #232a4a).
t = yy / (H - 1)
top, mid, bot = hexc("#05061a"), hexc("#14183a"), hexc("#232a4a")
a = np.clip(t / 0.7, 0, 1)[..., None]
b = np.clip((t - 0.7) / 0.3, 0, 1)[..., None]
sky = np.where((t < 0.7)[..., None], top + (mid - top) * a, mid + (bot - mid) * b)

def value_noise(w, h, cell, seed):
    r = np.random.default_rng(seed)
    gw, gh = w // cell + 2, h // cell + 2
    g = r.random((gh, gw))
    img = Image.fromarray((g * 255).astype(np.uint8)).resize((gw * cell, gh * cell), Image.BICUBIC)
    return np.asarray(img, dtype=np.float64)[:h, :w] / 255

def fractal(w, h, cells, seed):
    acc = np.zeros((h, w))
    amp_total = 0
    for i, cell in enumerate(cells):
        amp = 0.55 ** i
        acc += value_noise(w, h, cell, seed + i) * amp
        amp_total += amp
    return acc / amp_total

# A faint blue haze around the moon, and a thin drift of milky light across the sky.
cx, cy, r = MX * W, MY * H, R * H
d = np.hypot(xx - cx, (yy - cy) * 1.15)
haze = np.exp(-(d / (r * 3.6)) ** 2)[..., None] * hexc("#5a64aa") * 0.26
drift_n = fractal(W, H, [W // 3, W // 8, W // 20], 9)
band = np.exp(-(((yy - (0.95 * H - 0.55 * xx * H / W)) / (0.22 * H)) ** 2))
drift = (np.clip(drift_n - 0.45, 0, 1) * band)[..., None] * hexc("#7f88c8") * 0.16
img = sky + haze + drift

# Stars, as the welcome's: white and pale blue points, a few brighter.
n = int(W * H / 1500)
sx, sy = rng.random(n) * W, rng.random(n) ** 1.25 * H
mag = rng.random(n) ** 3
tints = np.array([hexc("#ffffff"), hexc("#dfe6ff"), hexc("#cfd8ff"), hexc("#e8ecff")])
tint = tints[rng.integers(0, 4, n)]
stars = np.zeros((H, W, 3))
for x, y, m, c in zip(sx, sy, mag, tint):
    if np.hypot(x - cx, y - cy) < r * 1.15:
        continue
    ix, iy = int(x), int(y)
    level = 0.25 + 0.75 * m
    stars[iy, ix] += c * level
    if m > 0.55:  # the brighter ones take a pixel's halo
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            jx, jy = ix + dx, iy + dy
            if 0 <= jx < W and 0 <= jy < H:
                stars[jy, jx] += c * level * 0.35
img = img + stars * (1 - 0.5 * (yy / H))[..., None]

# The glow: box-shadow 0 0 28px 8px rgba(255,246,210,.35), 0 0 80px 24px rgba(160,170,255,.15), scaled up.
dm = np.hypot(xx - cx, yy - cy)
out_d = np.clip(dm - r, 0, None)
glow = (np.exp(-out_d / (r * 0.10))[..., None] * hexc("#fff6d2") * 0.30
        + np.exp(-out_d / (r * 0.55))[..., None] * hexc("#a0aaff") * 0.13)
img = img + glow * (dm > r - 1)[..., None]

# The moon: radial-gradient(circle at 38% 36%, #fffbe8 0 18%, #eee5c2 40%, #c9bd93 70%, #9d916a 100%).
x0, y0 = cx - r, cy - r
lx, ly = x0 + 0.76 * r, y0 + 0.72 * r
far = np.hypot(cx + r - lx, cy + r - ly) * 0.9
s = np.clip(np.hypot(xx - lx, yy - ly) / far, 0, 1)
stops = [(0.0, "#fffbe8"), (0.18, "#fffbe8"), (0.40, "#eee5c2"), (0.70, "#c9bd93"), (1.0, "#9d916a")]
moon = np.zeros((H, W, 3))
for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
    k = np.clip((s - p0) / max(p1 - p0, 1e-6), 0, 1)[..., None]
    sel = ((s >= p0) & (s <= p1))[..., None]
    moon = np.where(sel, hexc(c0) + (hexc(c1) - hexc(c0)) * k, moon)

# Seas: the welcome's darker patches, rgba(120,110,80,.35), as soft blotches.
sea_col = hexc("#786e50")
seas = fractal(W, H, [int(r * 0.7), int(r * 0.3), int(r * 0.12)], 41)
sea = np.clip((seas - 0.56) * 4.0, 0, 1) * 0.30
for (fx, fy, fr, alpha) in ((0.66, 0.58, 0.17, 0.40), (0.44, 0.72, 0.11, 0.34), (0.60, 0.30, 0.10, 0.30), (0.34, 0.42, 0.13, 0.26), (0.50, 0.48, 0.08, 0.22)):
    px, py = x0 + fx * 2 * r, y0 + fy * 2 * r
    wob = 1 + 0.9 * (seas - 0.5)
    q = np.clip(1 - np.hypot(xx - px, (yy - py) * 1.2) / (fr * 2.6 * r * wob), 0, 1)
    sea = np.maximum(sea, alpha * q * q * (3 - 2 * q))
moon = moon * (1 - sea[..., None]) + sea_col * sea[..., None]

# Craters: a dark floor, a lit rim towards the light, a shadowed one away from it.
for _ in range(34):
    ang, rad = rng.random() * 2 * np.pi, np.sqrt(rng.random()) * 0.9 * r
    px, py = cx + np.cos(ang) * rad, cy + np.sin(ang) * rad
    cr = r * (0.012 + 0.06 * rng.random() ** 3)
    dd = np.hypot(xx - px, yy - py) / cr
    floor = np.clip(1 - dd, 0, 1) ** 0.8 * 0.10
    ux, uy = (lx - px), (ly - py)
    un = np.hypot(ux, uy) + 1e-6
    facing = ((xx - px) * ux + (yy - py) * uy) / (un * cr)
    rim = np.exp(-((dd - 1) / 0.18) ** 2)
    moon = moon * (1 - floor[..., None]) + sea_col * floor[..., None]
    moon = moon + (rim * np.clip(facing, 0, 1) * 0.06)[..., None]
    moon = moon - (rim * np.clip(-facing, 0, 1) * 0.05)[..., None]

# A touch of grain on the face, and the limb darkened as a sphere's is.
grain = (value_noise(W, H, 4, 77) - 0.5) * 0.03
moon = moon + grain[..., None]
limb = np.sqrt(np.clip(1 - (dm / r) ** 2, 0, 1))
moon = moon * (0.66 + 0.34 * limb ** 0.7)[..., None]

mask = np.clip(r - dm + 0.5, 0, 1)[..., None]  # anti-aliased edge
img = img * (1 - mask) + moon * mask

# The way in: the shed in the swamp, and its reeds, against the sky.
k = 4
sil = Image.new("L", (W * k, H * k), 0)
dr = ImageDraw.Draw(sil)
base = H * 0.90
pts = [(0, H)]
for i in range(0, 101):
    x = W * i / 100
    y = base - H * 0.018 * np.sin(i / 100 * 3.1 + 0.6) - H * 0.010 * np.sin(i / 100 * 11.0)
    pts.append((x, y))
pts.append((W, H))
dr.polygon([(x * k, y * k) for x, y in pts], fill=255)
# The shed: a plank box and a pitched roof with eaves.
fw = min(W, H * 416 / 760)  # the frame the sidebar shows at full size: the middle of a wider picture
fx0 = (W - fw) / 2
sx0, sw, sh = fx0 + fw * 0.20, fw * 0.30, H * 0.085
sy1 = base + H * 0.006
rh = H * 0.05
dr.rectangle([sx0 * k, (sy1 - sh) * k, (sx0 + sw) * k, sy1 * k], fill=255)
dr.polygon([((sx0 - fw * 0.03) * k, (sy1 - sh) * k), ((sx0 + sw / 2) * k, (sy1 - sh - rh) * k), ((sx0 + sw + fw * 0.03) * k, (sy1 - sh) * k)], fill=255)
# A crooked tree to its right, bare.
tx, ty = fx0 + fw * 0.80, base - H * 0.01
def branch(x, y, ang, length, width, depth):
    if depth == 0 or length < 2:
        return
    x2, y2 = x + np.cos(ang) * length, y - np.sin(ang) * length
    dr.line([(x * k, y * k), (x2 * k, y2 * k)], fill=255, width=max(1, int(width * k)))
    branch(x2, y2, ang + 0.45 + rng.random() * 0.2, length * 0.68, width * 0.62, depth - 1)
    branch(x2, y2, ang - 0.5 - rng.random() * 0.2, length * 0.62, width * 0.6, depth - 1)
branch(tx, ty, np.pi / 2 + 0.1, H * 0.052, fw * 0.018, 6)
# Reeds along the water's edge.
for _ in range(int(110 * W / fw)):
    rx = rng.random() * W
    if sx0 - fw * 0.02 < rx < sx0 + sw + fw * 0.02:
        continue
    ry = base + H * 0.004
    hgt = H * (0.010 + 0.028 * rng.random() ** 1.5)
    lean = (rng.random() - 0.5) * fw * 0.03
    dr.line([(rx * k, ry * k), ((rx + lean) * k, (ry - hgt) * k)], fill=255, width=max(1, int(fw * 0.004 * k)))
sil = np.asarray(sil.resize((W, H), Image.LANCZOS), dtype=np.float64)[..., None] / 255
img = img * (1 - sil) + hexc("#060818") * sil
# One window lit, low and warm: somebody is home.
wx0, wy0 = sx0 + sw * 0.62, sy1 - sh * 0.72
ww, wh = sw * 0.15, sh * 0.27
win = ((xx >= wx0) & (xx < wx0 + ww) & (yy >= wy0) & (yy < wy0 + wh)).astype(np.float64)
win = np.asarray(Image.fromarray((win * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)), dtype=np.float64)[..., None] / 255
halo = np.asarray(Image.fromarray((win[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(fw * 0.02)), dtype=np.float64)[..., None] / 255
img = img + halo * hexc("#ff981f") * 0.35
img = img * (1 - win) + hexc("#ffcf6a") * win

pic = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
pic.save(out, quality=86, optimize=True, progressive=True)
print(out, pic.size)
