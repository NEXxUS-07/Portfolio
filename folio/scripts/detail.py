"""Ground from close by, for the off-road maps: red = grass and leaves, green = earth with stones, blue = rock. Tiles in both directions."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/terrain/detail.webp'
N = 1024; r = np.random.default_rng(5)
def fine(a, lo=2, hi=98): p, q = np.percentile(a, (lo, hi)); return np.clip((a - p) / (q - p), 0, 1)
def cloud(size, seed): return fine(gaussian_filter(np.random.default_rng(seed).normal(size=(N, N)), size, mode='wrap'))
def fractal(size, seed): return fine(sum(cloud(size / 2 ** i, seed + i) / 1.7 ** i for i in range(5)))
# Strokes are drawn on nine squares, so they go on at the other side
def strokes(count, make, back=60):
    im = Image.new('L', (N, N), back); d = ImageDraw.Draw(im)
    for _ in range(count):
        points, tone, width = make()
        for a in (-N, 0, N):
            for b in (-N, 0, N):
                q = [(x + a, y + b) for x, y in points]
                if max(p[0] for p in q) < 0 or min(p[0] for p in q) > N or max(p[1] for p in q) < 0 or min(p[1] for p in q) > N: continue
                d.polygon(q, fill=tone) if width == 0 else d.line(q, fill=tone, width=width)
    return np.array(im, float) / 255
def blade():
    x, y = r.uniform(0, N, 2); a = r.uniform(0, 6.28); n = r.uniform(14, 46); b = a + r.uniform(-.7, .7)
    return [(x, y), (x + np.cos(a) * n * .5, y + np.sin(a) * n * .5), (x + np.cos(a) * n * .5 + np.cos(b) * n * .5, y + np.sin(a) * n * .5 + np.sin(b) * n * .5)], int(r.uniform(50, 235)), int(r.integers(2, 5))
def leaf():
    x, y = r.uniform(0, N, 2); a = r.uniform(0, 6.28); n = r.uniform(9, 22); w = n * .32; c, s = np.cos(a), np.sin(a)
    return [(x - c * n, y - s * n), (x - s * w, y + c * w), (x + c * n, y + s * n), (x + s * w, y - c * w)], int(r.uniform(70, 230)), 0
grass = strokes(9000, blade, 40) * .7 + strokes(1500, leaf, 110) * .3
grass = fine(gaussian_filter(grass, .7, mode='wrap') * (.65 + .35 * fractal(60, 1)))
# Stones of every size, in earth
def cells(count, seed):
    p = np.random.default_rng(seed).uniform(0, N, (count, 2)); p = np.vstack([p + (a, b) for a in (-N, 0, N) for b in (-N, 0, N)]); y, x = np.mgrid[0:N, 0:N]
    d, i = cKDTree(p).query(np.column_stack([x.ravel(), y.ravel()]), k=2); return d.reshape(N, N, 2), (i[:, 0] % count).reshape(N, N)
earth = fractal(40, 11) * .5 + cloud(1.2, 17) * .16 + .1
for count, seed, share, top in ((220, 21, .3, .5), (1500, 22, .3, .34), (6000, 23, .25, .22)):
    d, i = cells(count, seed); g = np.random.default_rng(seed + 9); on = (g.uniform(size=count) < share)[i]; size = N / np.sqrt(count) * .34
    stone = np.clip(1 - (d[..., 0] / (size * (.7 + g.uniform(size=count)[i] * .5))) ** 2, 0, 1) ** .5 * np.clip((d[..., 1] - d[..., 0]) / 4, 0, 1)
    shade = np.where(on & (stone > .15), .45 + stone * top + (g.uniform(size=count)[i] - .5) * .22, 0); earth = np.maximum(earth * np.where(on & (d[..., 0] < size * 1.35), .72, 1), shade)
earth = fine(earth, .5, 99.5)
# Rock: layers, blocks and cracks
d, i = cells(90, 31); d2, i2 = cells(520, 32); y, x = np.mgrid[0:N, 0:N]; bend = fractal(90, 40)
crack = np.clip((d[..., 1] - d[..., 0]) / 9, 0, 1) * .6 + np.clip((d2[..., 1] - d2[..., 0]) / 5, 0, 1) * .4
layers = .5 + .5 * np.sin((y / N * 9 + bend * 1.6) * 2 * np.pi)
rock = fine(crack * .5 + np.random.default_rng(3).uniform(size=90)[i] * .16 + np.random.default_rng(4).uniform(size=520)[i2] * .1 + layers * .16 + fractal(18, 50) * .3, .5, 99.5)
Image.fromarray((np.dstack([grass, earth, rock]) * 255).astype('u1')).save(OUT, quality=82, method=6); print(os.path.getsize(OUT) // 1024, 'KB', [round(a.mean(), 2) for a in (grass, earth, rock)])
