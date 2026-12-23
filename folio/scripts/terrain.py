"""Builds the large terrain: Bruno Simon's island (terrain-base.png), a desert and a snow island.

    python3 folio/scripts/terrain.py          needs numpy, scipy and Pillow

Writes world/terrain/terrain-large.png (R paving, G grass, B water depth),
world/terrain/heights.bin (two 257 x 257 uint16 grids, row = z: hill height in metres, then water depth 0..1, both x 10000)
the two map pictures in world/ui/map/ and the object layout in sources/data/biomesLayout.json. The world spans x -96..288 and z -192..192.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom

HERE = os.path.dirname(os.path.abspath(__file__))
WORLD = os.path.join(HERE, '../../world')
N, SIZE, CX = 1024, 384, 96
PX = N / SIZE
rng = np.random.default_rng(7)
x = (np.arange(N) + .5) / PX - SIZE / 2 + CX
z = (np.arange(N) + .5) / PX - SIZE / 2
X, Z = np.meshgrid(x, z)

def noise(cell, seed):
    r = np.random.default_rng(seed)
    n = int(SIZE / cell) + 4
    g = zoom(r.random((n, n)), N / (n - 3), order=3)[:N, :N]
    return np.clip(g, 0, 1)
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def path(points, closed=False):
    """Distance in metres to a smooth curve through the points."""
    p = np.array(points, float)
    if closed: p = np.vstack([p[-1], p, p[0], p[1]])
    else: p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, 40, endpoint=False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    im = Image.new('L', (N, N), 0)
    ImageDraw.Draw(im).line([((a - CX + SIZE / 2) * PX, (b + SIZE / 2) * PX) for a, b in out], fill=255, width=2)
    return distance_transform_edt(np.array(im) == 0) / PX

# Kept in step with folio/sources/data/biomes.js
DESERT, WINTER = (196, 94), (196, -94)
DESERT_ROAD = [(124, 46), (166, 34), (222, 38), (258, 74), (254, 126), (212, 160), (160, 152), (128, 104)]
WINTER_ROAD = [(124, -46), (166, -34), (222, -40), (258, -78), (250, -134), (204, -160), (150, -146), (128, -98)]
LINKS = [[(70, 12), (84, 22), (104, 36), (124, 46)], [(72, -10), (86, -18), (104, -34), (124, -46)], [(206, 36), (202, 12), (202, -12), (206, -37)]]
OASIS, LAKE = (212, 100), (196, -98)

def island(c, rx, rz, seed):
    a = np.arctan2(Z - c[1], X - c[0])
    d = np.hypot((X - c[0]) / rx, (Z - c[1]) / rz)
    return (1 - d) * min(rx, rz) + (noise(26, seed) - .5) * 26 + (noise(9, seed + 1) - .5) * 6
land = np.maximum(island(DESERT, 84, 86, 11), island(WINTER, 84, 86, 21)) > 0
links = np.min([path(l) for l in LINKS], axis=0)
road = np.minimum(path(DESERT_ROAD, True), path(WINTER_ROAD, True))
land |= links < 8 + (noise(8, 5) - .5) * 5
land |= road < 9
land[:, :6] = land[:, -30:] = land[:30] = land[-30:] = False
inside = distance_transform_edt(land) / PX

base = np.array(Image.open(os.path.join(HERE, 'terrain-base.png')).convert('RGB')) / 255
old = np.zeros((N, N, 3)); old[..., 2] = 1
old[256:768, :512] = base

b = smooth(0, 13, distance_transform_edt(~land) / PX)
pond = np.hypot(X - OASIS[0], (Z - OASIS[1]) * 1.25) + (noise(7, 31) - .5) * 5
lake = np.hypot((X - LAKE[0]) / 1.35, Z - LAKE[1]) + (noise(12, 32) - .5) * 8
b = np.maximum(b, .85 * (1 - smooth(5, 12, pond)))
b = np.maximum(b, .9 * (1 - smooth(20, 29, lake)))
b = np.minimum(b, old[..., 2])

roads = np.minimum(road, links)
edge = (noise(3, 41) - .5) * 1.6
paving = 1 - smooth(3.2, 5.0, roads + edge)
r = np.maximum(old[..., 0], paving * (b < .1))
desert = smooth(-8, 8, Z)
g = np.zeros((N, N))
ring = smooth(9, 12, pond) * (1 - smooth(15, 21, pond))
g = np.maximum(g, ring)
tufts = smooth(.66, .8, noise(9, 51)) * smooth(.45, .6, noise(3, 52)) * desert * smooth(5, 9, inside) * (X > 104)
g = np.maximum(g, tufts * .8)
g = np.maximum(g * (1 - paving), old[..., 1] * smooth(2.8, 4.6, links + edge))
g *= b < .1

# Hills: flat on roads, shores and the first island
flat = smooth(5, 17, roads) * smooth(4, 20, inside) * smooth(108, 122, X)
dunes = (1 - np.abs(noise(24, 61) * 2 - 1)) ** 1.5 * 4.6 + noise(11, 62) * 1.2
hills = noise(30, 63) ** 1.4 * 5 + noise(12, 64) * 1.3
h = gaussian_filter(np.where(Z > 0, dunes * smooth(17, 30, pond), hills * smooth(30, 44, lake)) * flat, 3)

Image.fromarray((np.dstack([r, g, b]) * 255 + .5).astype(np.uint8)).save(f'{WORLD}/terrain/terrain-large.png', optimize=True)
def sample(a, wx, wz):
    i = np.clip((wx - CX + SIZE / 2) * PX - .5, 0, N - 1); j = np.clip((wz + SIZE / 2) * PX - .5, 0, N - 1)
    i0, j0 = np.floor(i).astype(int), np.floor(j).astype(int); i1, j1 = np.minimum(i0 + 1, N - 1), np.minimum(j0 + 1, N - 1)
    u, v = i - i0, j - j0
    return (a[j0, i0] * (1 - u) + a[j0, i1] * u) * (1 - v) + (a[j1, i0] * (1 - u) + a[j1, i1] * u) * v
gx, gz = np.meshgrid(np.linspace(-96, 288, 257), np.linspace(-192, 192, 257))
hills_grid, water_grid = sample(h, gx, gz), sample(b, gx, gz)
np.concatenate([hills_grid.ravel(), water_grid.ravel()]).__mul__(10000).round().astype('<u2').tofile(f'{WORLD}/terrain/heights.bin')

# Objects: [type, x, z, rotation, scale]
items, taken = [], []
at = lambda a, wx, wz: float(sample(a, np.array(wx, float), np.array(wz, float)))
def put(kind, wx, wz, rot=0, scale=1, radius=1.5):
    items.append([kind, round(float(wx), 2), round(float(wz), 2), round(float(rot), 3), round(float(scale), 2)]); taken.append((wx, wz, radius))
def curve(points):
    p = np.array(points, float); p = np.vstack([p[-1], p, p[0], p[1]]); out = []
    for i in range(1, len(p) - 2):
        a, b_, c, d = p[i - 1:i + 3]
        for t in np.linspace(0, 1, 60, endpoint=False):
            out.append(.5 * (2 * b_ + (c - a) * t + (2 * a - 5 * b_ + 4 * c - d) * t * t + (3 * b_ - a - 3 * c + d) * t ** 3))
    return np.array(out)
class Road:
    def __init__(self, points):
        self.p = curve(points); step = np.hypot(*(np.roll(self.p, -1, 0) - self.p).T); self.s = np.concatenate([[0], np.cumsum(step)]); self.length = self.s[-1]
    def at(self, metres, side=0):
        m = metres % self.length; i = min(int(np.searchsorted(self.s, m, 'right')) - 1, len(self.p) - 1); q, n = self.p[i], self.p[(i + 1) % len(self.p)]
        d = (n - q) / max(np.hypot(*(n - q)), 1e-6); c = q + d * (m - self.s[i]); return c[0] - d[1] * side, c[1] + d[0] * side, float(np.arctan2(-d[1], d[0]))
for name, points in (('desert', DESERT_ROAD), ('winter', WINTER_ROAD)):
    R = Road(points); L = R.length; hot = name == 'desert'
    def on(kind, m, side=0, turn=0, scale=1, radius=2.5): X_, Z_, a = R.at(m, side); put(kind, X_, Z_, a + turn, scale, radius)
    for k, f in enumerate((.17, .47, .79)):          # boost, jump, coins in the air
        on('boost', L * f - 13); on('ramp', L * f, scale=1.15, radius=5)
        for j in range(4): on('coin', L * f + 7 + j * 3.2)
    for j in range(8): on('note%d' % j, L * .33 + j * 2.3, radius=1.5)
    for j in range(8): on('note%d' % (7 - j), L * .93 + j * 2.3, radius=1.5)
    for wall in (.62,):                              # wall of blocks
        for row in range(3):
            for j in range(5 - row): on('block%d%s' % ((row + j) % 4, '@%d' % row), L * wall, (j - (4 - row) / 2) * 1.25, radius=1)
    for j in range(6): on('coin', L * .4 + j * 3)
    for j in range(6): on('coin', L * .7 + j * 3, side=np.sin(j) * 2)
    for f in np.arange(.03, 1, .11): on('torch' if hot else 'lamp', L * f, 6.3 if int(f * 100) % 2 else -6.3, radius=1)
    on('arch' if hot else 'iceArch', L * .02, radius=5); on('arch' if hot else 'iceArch', L * .55, radius=5)
sign = np.pi / 4
if True:
    ox, oz = OASIS
    for j in range(9): a = j / 9 * 6.283; put('palm', ox + np.cos(a) * (15 + j % 3), oz + np.sin(a) * (13 + j % 2 * 2), a * 3, .9 + j % 3 * .15, 2)
    put('tent', 233, 88, .9, 1.2, 5); put('tent', 236, 99, .3, 1, 5); put('campfire', 229.5, 95, 0, 1, 2)
    put('pyramid', 172, 122, .5, 1.25, 16); put('pyramid', 150, 128, .2, .6, 9); put('bones', 180, 84, .7, 1.3, 5); put('bones', 232, 146, 2.2, 1, 4)
    for j in range(12): put('domino', 176 + j * 1.5, 60 + np.sin(j / 3) * 2.5, -np.cos(j / 3) * .45, 1, 1)
    for wx, wz in ((196, 74), (188, 108), (236, 118), (210, 136)): put('bounce', wx, wz, 0, 1, 3); [put('coin@%d' % (k + 2), wx, wz, 0, 1, 1) for k in range(3)]
    for wx, wz in ((190, 70), (240, 92), (206, 78)): put('ball', wx, wz, 0, 1, 2)
    for wx, wz in ((138, 58), (140, 60.5), (137, 61), (244, 58), (242, 60)): put('barrel', wx, wz, 0, 1, 1)
    lx, lz = LAKE
    k = 0
    for row in range(4):
        for j in range(row + 1): put('penguin', lx + 6 + row * 1.7, lz + (j - row / 2) * 1.9, np.pi, 1, 1)
    put('snowball', lx - 12, lz, 0, 1, 3); put('snowball', lx - 14, lz + 7, 0, .7, 3)
    for j in range(8): a = j / 8 * 6.283; put('coin', lx + np.cos(a) * 17, lz + np.sin(a) * 13)
    for j in range(5): a = .5 + j * .5; put('igloo', lx + np.cos(a) * 50 , lz + np.sin(a) * 41, -a + np.pi, 1 + j % 2 * .25, 5)
    for j, (wx, wz) in enumerate(((168, -52), (212, -52), (238, -70), (150, -76), (238, -118), (166, -134), (216, -146), (172, -46))): put('snowman', wx, wz, sign, .9 + j % 3 * .15, 2)
    for wx, wz in ((180, -58), (226, -62), (156, -112), (226, -138)): put('bounce', wx, wz, 0, 1, 3); [put('coin@%d' % (k + 2), wx, wz, 0, 1, 1) for k in range(3)]
def scatter(kind, count, area, gap, clear, lo=.8, hi=1.3):
    done = tries = 0
    while done < count and tries < count * 60:
        tries += 1; wx = rng.uniform(104, 276); wz = rng.uniform(6, 180) * (1 if area == 'desert' else -1)
        if at(roads, wx, wz) < clear or at(b, wx, wz) > .02 or any(np.hypot(wx - q[0], wz - q[1]) < q[2] + gap for q in taken): continue
        put(kind, wx, wz, rng.uniform(0, 6.28), rng.uniform(lo, hi), gap); done += 1
scatter('mesa', 12, 'desert', 6, 15, .8, 1.5); scatter('cactus', 46, 'desert', 2, 6.5); scatter('cactusSmall', 40, 'desert', 1, 5.5); scatter('rock', 34, 'desert', 1.5, 6.5, .5, 1.5); scatter('skull', 8, 'desert', 1.5, 6)
scatter('pine', 110, 'winter', 2, 7, .8, 1.5); scatter('iceRock', 34, 'winter', 1.5, 6.5, .5, 1.5); scatter('crystal', 26, 'winter', 1.5, 6.5, .7, 1.4); scatter('present', 16, 'winter', 1, 5.5, .8, 1.2)
json.dump(items, open(f'{HERE}/../sources/data/biomesLayout.json', 'w'), separators=(',', ':'))
LOOK = {'mesa': (4, '#b5563a'), 'cactus': (.9, '#4f8a3c'), 'rock': (1, '#b8794e'), 'palm': (2, '#4c9a45'), 'pyramid': (9, '#d99a4a'), 'tent': (2.4, '#d8432f'), 'pine': (1.7, '#2f6d58'), 'iceRock': (1, '#8fb4d4'), 'crystal': (1, '#63c7f2'), 'igloo': (2.6, '#ffffff'), 'snowman': (1.1, '#ffffff'), 'present': (.7, '#d8432f'), 'bounce': (1.3, '#ff4f9a'), 'ramp': (1.7, '#e8542f')}
MAP_ITEMS = [(i[1], i[2], LOOK[i[0]][0] * i[4], LOOK[i[0]][1]) for i in items if i[0] in LOOK]

# Map pictures
def ramp(v, stops):
    p = [s[0] for s in stops]; c = np.array([s[1] for s in stops], float)
    return np.dstack([np.interp(v, p, c[:, k]) for k in range(3)])
def picture(name):
    m = np.array(Image.open(f'{HERE}/map-{name}-base.webp').convert('RGB').resize((512, 512), Image.LANCZOS)).astype(float)
    night = name == 'night'
    sea = m[4, 4]
    d = np.clip(b, 0, 1)
    shore = np.array([94, 190, 180.]) * (.45 if night else 1)
    sand = ramp(d, [(0, (240, 146, 92)), (.12, (240, 146, 92)), (.4, shore), (.95, sea)])
    snow = ramp(d, [(0, (232, 241, 250)), (.12, (222, 236, 248)), (.4, (150, 200, 226)), (.95, sea)])
    if night:
        for c in (sand, snow): c[d < .3] *= [.42, .36, .62]
    out = np.where((Z > 0)[..., None], sand, snow)
    gy, gx_ = np.gradient(h * PX * .8)
    out *= np.clip(1 - (gx_ + gy) * .18, .7, 1.18)[..., None]
    out = out * (1 - (paving * (b < .1) * .55)[..., None]) + np.array([176, 128, 100.]) * (.5 if night else 1) * (paving * (b < .1) * .55)[..., None]
    out = out * (1 - (g * .8)[..., None]) + np.array([132, 134, 40.]) * (.5 if night else 1) * (g * .8)[..., None]
    ice = (1 - smooth(20, 29, lake)) * .6
    out = out * (1 - ice[..., None]) + np.array([188, 224, 244.]) * (.5 if night else 1) * ice[..., None]
    full = np.zeros((N, N, 3)); full[:] = sea
    full[256:768, :512] = m
    w = smooth(1.5, 12, X - 82)
    w = np.maximum(w, (1 - smooth(4, 6, links)) * (X > 70))
    w[(X < 96) & (np.abs(Z) > 96)] = 1
    w = np.maximum(w, smooth(.8, .99, old[..., 2]))
    full = full * (1 - w[..., None]) + out * w[..., None]
    im = Image.fromarray(np.clip(full, 0, 255).astype(np.uint8)).resize((1536, 1536), Image.LANCZOS)
    draw = ImageDraw.Draw(im); s = 1536 / SIZE
    for px, pz, radius, col in MAP_ITEMS:
        c = tuple(int(int(col[i:i + 2], 16) * (.5 if night else 1)) for i in (1, 3, 5)); a, e, q = (px + 96) * s, (pz + 192) * s, radius * s
        draw.ellipse((a - q + 2, e - q + 3, a + q + 2, e + q + 3), fill=tuple(int(v * .55) for v in c)); draw.ellipse((a - q, e - q, a + q, e + q), fill=c)
    im.save(f'{WORLD}/ui/map/map-{name}.webp', quality=84)
for name in ('day', 'night'): picture(name)
