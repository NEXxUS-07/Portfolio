"""The road from the loop in the east of the island, over the railway, to the Amazon around it.

    python3 folio/scripts/coast.py          after terrain.py and track.py, before amazon.py. Can run again and again

Changes world/terrain/heights.bin and terrain-large.png, the two map pictures, and takes the plants off the road.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, zoom

HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'; DATA = f'{HERE}/../sources/data'
ROAD = [(290, -36), (303, -35), (318, -40), (332, -47), (344, -53), (354, -57)]           # amazon.py goes on from here
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def spline(p, dense=60):
    p = np.array(p, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]; t = np.linspace(0, 1, dense, endpoint=False)[:, None]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(out)
line = spline(ROAD); line = line[line[:, 0] < 353]
def away(n):
    """ Metres to the road and which point of it, for n x n places of the map """
    g = np.linspace(-120, 360, n) if n == 321 else (np.arange(n) + .5) / n * 480 - 120
    gx, gz = np.meshgrid(g, g - 120); best = np.full((n, n), 99.); which = np.zeros((n, n), int); near = (gx > 270) & (gz > -110) & (gz < 0)
    d = np.hypot(gx[near][:, None] - line[:, 0], gz[near][:, None] - line[:, 1]); best[near] = d.min(1); which[near] = d.argmin(1); return best, which
rough = lambda n, seed: np.clip(zoom(np.random.default_rng(seed).random((90, 90)), n / 87, order=3)[:n, :n], 0, 1)

raw = np.fromfile(f'{WORLD}/terrain/heights.bin', '<u2').reshape(2, 321, 321) / 1000.
best, which = away(321); rise = smooth(302, 346, line[:, 0]) * .5; rise = np.where(line[:, 0] < 300, 0, rise)        # Half a metre at the coast, as in amazon.py
k = 1 - smooth(4.2, 9.5, best); k[:, :-1] *= smooth(299, 305, np.linspace(-120, 360, 321))[None, :-1]
raw[0] = np.where(k > 0, raw[0] * (1 - k) + rise[which] * k, raw[0]); raw[1] *= 1 - (1 - smooth(4.6, 9, best))
(raw * 1000).round().astype('<u2').tofile(f'{WORLD}/terrain/heights.bin')

path = f'{WORLD}/terrain/terrain-large.png'; im = np.array(Image.open(path).convert('RGB')) / 255.; n = len(im); best, _ = away(n); best = best + (rough(n, 3) - .5) * 1.4
im[..., 2] *= smooth(4.6, 9, best); im[..., 1] *= smooth(3.6, 5, best); im[..., 0] = np.maximum(im[..., 0], (1 - smooth(2.6, 4, best)) * .8)
Image.fromarray((im * 255 + .5).astype(np.uint8)).save(path, optimize=True)

for name in ('day', 'night'):
    path = f'{WORLD}/ui/map/map-{name}.webp'; im = np.array(Image.open(path).convert('RGB')).astype(float); n = len(im); best, _ = away(n); best = best + (rough(n, 3) - .5) * 1.4
    sand, stone = np.array([232, 156, 88.]), np.array([190, 142, 110.])
    if name == 'night': sand, stone = np.array([96, 90, 92.]), np.array([74, 72, 104.])
    k = (1 - smooth(4.6, 7.5, best))[..., None]; bare = smooth(301, 306, (np.arange(n) + .5) / n * 480 - 120)[None, :, None]; im = im * (1 - k * bare) + sand * k * bare
    k = (1 - smooth(2.4, 3.6, best))[..., None] * smooth(296, 299, (np.arange(n) + .5) / n * 480 - 120)[None, :, None]; im = im * (1 - k * .9) + stone * k * .9
    Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(path, quality=88)

def free(x, z): return np.hypot(line[:, 0] - x, line[:, 1] - z).min() > 5.2
gone = 0
for name in ('plants', 'biomesLayout'):
    path = f'{DATA}/{name}.json'; data = json.load(open(path))
    def clean(node):
        global gone
        if isinstance(node, dict): return {k: clean(v) for k, v in node.items()}
        if isinstance(node, list):
            if node and all(isinstance(v, list) and len(v) >= 2 and all(isinstance(q, (int, float)) for q in v[:2]) for v in node): keep = [v for v in node if free(*v[:2])]; gone += len(node) - len(keep); return keep
            if node and all(isinstance(v, list) and len(v) > 2 and isinstance(v[0], str) for v in node): keep = [v for v in node if free(*v[1:3])]; gone += len(node) - len(keep); return keep
            if node and all(isinstance(v, dict) and 'x' in v and 'z' in v for v in node): keep = [v for v in node if free(v['x'], v['z'])]; gone += len(node) - len(keep); return keep
            return [clean(v) for v in node]
        return node
    json.dump(clean(data), open(path, 'w'), separators=(',', ':'))
print('off the road', gone)
