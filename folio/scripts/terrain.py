"""Builds the large terrain: one big round island around the first one (terrain-base.png), with a canyon and a night city.

    python3 folio/scripts/terrain.py          needs numpy, scipy and Pillow. Run track.py after it: it lays the railway

Writes world/terrain/terrain-large.png (R paving, G grass, B water depth),
world/terrain/heights.bin (two 321 x 321 uint16 grids, row = z: hill height in metres, then water depth 0..1, both x 10000)
the two map pictures in world/ui/map/ and the object layouts in sources/data/biomesLayout.json and cityLayout.json. The world spans x -120..360 and z -240..240.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom

HERE = os.path.dirname(os.path.abspath(__file__))
WORLD = os.path.join(HERE, '../../world')
N, SIZE, CX = 1280, 480, 120
WEST, NORTH = CX - SIZE / 2, -SIZE / 2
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
DESERT = (196, 94)
# A twisting canyon rally
DESERT_ROAD = [(122, 44), (160, 31), (200, 45), (240, 32), (263, 58), (243, 88), (260, 122), (236, 155), (198, 146), (174, 165), (138, 151), (118, 122), (140, 92), (118, 68)]
LINKS = [[(70, 12), (84, 22), (104, 36), (122, 44)]]
OASIS = (166, 116)
VOLCANO = (200, 92)
# Tokyo: a grid of streets on its own island, reached from the bridge and from the canyon
CITY = (196, -92)
CITY_LINKS = [[(88, 24), (100, 14), (112, -8), (126, -32), (140, -48)], [(172, 33), (169, 12), (168, -20), (168, -48)],
    # Around the island: north and south of the first part, and along the east coast
    [(140, -114), (116, -114), (84, -130), (40, -126), (4, -142), (-30, -136), (-54, -118)],
    [(118, 122), (94, 134), (56, 124), (16, 140), (-22, 130), (-52, 114)],
    [(252, -70), (276, -56), (292, -14), (286, 28), (263, 58)],
    [(169, -6), (177, -8), (188, -9)]]
AIRFIELD = (186, 258, -9)      # The runway: from x, to x, z
HANGAR = (206, 7)
LIGHTHOUSE = (120, 12)
ROUND = 212         # Radius of the island, around the middle of the world
LAKES = [(30, -176, 26, 13), (-14, -112, 14, 9), (88, -168, 15, 11), (30, 178, 28, 13), (76, 160, 13, 10), (-10, 108, 13, 8), (136, -4, 14, 11), (308, 62, 11, 22), (306, -64, 10, 20), (290, 120, 12, 14), (120, 186, 20, 10)]
STREETS_X, STREETS_Z = (140, 168, 196, 224, 252), (-136, -92, -48)

def island(c, rx, rz, seed):
    a = np.arctan2(Z - c[1], X - c[0])
    d = np.hypot((X - c[0]) / rx, (Z - c[1]) / rz)
    return (1 - d) * min(rx, rz) + (noise(26, seed) - .5) * 26 + (noise(9, seed + 1) - .5) * 6
land = island(DESERT, 88, 84, 11) > 0
links = np.min([path(l) for l in LINKS], axis=0)
road = path(DESERT_ROAD, True)
city_links = np.min([path(l) for l in CITY_LINKS], axis=0)
street = lambda x0, z0, x1, z1: np.hypot(np.maximum(np.maximum(x0 - X, X - x1), 0), np.maximum(np.maximum(z0 - Z, Z - z1), 0))
streets = np.min([street(a, -136, a, -48) for a in STREETS_X] + [street(140, a, 252, a) for a in STREETS_Z], axis=0)
land |= links < 8 + (noise(8, 5) - .5) * 5
land |= road < 9
corner = np.hypot(np.maximum(np.abs(X - CITY[0]) - 58, 0), np.maximum(np.abs(Z - CITY[1]) - 38, 0))
strip = np.maximum(street(AIRFIELD[0], AIRFIELD[2], AIRFIELD[1], AIRFIELD[2]) - 5, 0)
land |= corner < 21 + (noise(14, 71) - .5) * 9
land |= city_links < 8 + (noise(8, 5) - .5) * 5
whole = ROUND - np.hypot(X - CX, Z) + (noise(40, 81) - .5) * 22 + (noise(13, 82) - .5) * 9
land |= whole > 0
to_home = np.hypot(np.maximum(np.abs(X) - 96, 0), np.maximum(np.abs(Z) - 96, 0))
lakes = np.min([(np.hypot((X - c[0]) / c[2], (Z - c[1]) / c[3]) - 1) * min(c[2], c[3]) for c in LAKES], axis=0) + (noise(12, 83) - .5) * 9
lakes = np.maximum(lakes, 6.5 - np.minimum(np.minimum(np.minimum(road, links), city_links), strip))
land &= lakes > 0
land[:, :6] = land[:, -6:] = land[:6] = land[-6:] = False
inside = distance_transform_edt(land) / PX

base = np.array(Image.open(os.path.join(HERE, 'terrain-base.png')).convert('RGB')) / 255
old = np.zeros((N, N, 3)); old[..., 2] = 1
home = (slice(round((-96 - NORTH) * PX), round((96 - NORTH) * PX)), slice(round((-96 - WEST) * PX), round((96 - WEST) * PX)))
old[home] = base
# The sea around the first island is land now, its lakes and rivers stay
opened = smooth(74, 88, np.maximum(np.abs(X), np.abs(Z)) + (noise(16, 84) - .5) * 26) * smooth(11, 15, np.hypot(X - 75, Z + 28))        # Not the well of the altar

b = smooth(0, 13, distance_transform_edt(~land) / PX)
pond = np.hypot(X - OASIS[0], (Z - OASIS[1]) * 1.25) + (noise(7, 31) - .5) * 5
b = np.maximum(b, .85 * (1 - smooth(5, 12, pond)))
b = np.where(to_home > 0, b, old[..., 2] * (1 - opened) + np.minimum(b, old[..., 2]) * opened)
was_sea = smooth(1, 5, distance_transform_edt(old[..., 2] > .12) / PX) * opened

desert_roads = np.minimum(road, links)
roads = np.minimum(np.minimum(np.minimum(desert_roads, city_links), streets), strip)
edge = (noise(3, 41) - .5) * 1.6
paving = 1 - smooth(3.2, 5.0, roads + edge)
r = np.maximum(old[..., 0], paving * (b < .1))
desert = smooth(-8, 8, Z)
g = np.zeros((N, N))
ring = smooth(9, 12, pond) * (1 - smooth(15, 21, pond))
g = np.maximum(g, ring)
# Meadows everywhere, as on the first island
PARKS = [(196 + 14 + 4.9, -57), (252 - 14 + 4.9, -57), (154 - 4.9, -101), (210 - 4.9, -101)]
# Green islands with round edges, sand along the water and the roads
rim = (noise(7, 53) - .5) * 5
meadow = smooth(.32, .37, noise(17, 51) * .8 + noise(6, 52) * .2) * smooth(3.6, 5, inside + rim) * smooth(5.2, 6.4, roads + rim * .5) * np.where(to_home > 0, 1, was_sea)
beach = smooth(6, 9, streets)
g = np.maximum(g, meadow * beach)
for px_, pz_ in PARKS: g = np.maximum(g, 1 - smooth(3.6, 4.6, np.maximum(np.abs(X - px_), np.abs(Z - pz_))))
g = np.maximum(g * (1 - paving), old[..., 1] * smooth(2.8, 4.6, np.minimum(links, city_links) + edge))
g *= b < .1

# Hills: flat on roads, shores and the first island
flat = smooth(5, 17, roads) * smooth(4, 20, inside) * smooth(4, 24, to_home) * smooth(26, 44, corner) * smooth(6, 20, np.hypot(X - LIGHTHOUSE[0], Z - LIGHTHOUSE[1])) * smooth(8, 20, np.hypot(X - HANGAR[0], Z - HANGAR[1]))
dunes = (1 - np.abs(noise(24, 61) * 2 - 1)) ** 1.5 * 4.6 + noise(11, 62) * 1.2
h = gaussian_filter(dunes * smooth(17, 30, pond) * smooth(14, 26, np.hypot(X - VOLCANO[0], Z - VOLCANO[1])) * flat, 3)

Image.fromarray((np.dstack([r, g, b]) * 255 + .5).astype(np.uint8)).save(f'{WORLD}/terrain/terrain-large.png', optimize=True)
def sample(a, wx, wz):
    i = np.clip((wx - CX + SIZE / 2) * PX - .5, 0, N - 1); j = np.clip((wz - NORTH) * PX - .5, 0, N - 1)
    i0, j0 = np.floor(i).astype(int), np.floor(j).astype(int); i1, j1 = np.minimum(i0 + 1, N - 1), np.minimum(j0 + 1, N - 1)
    u, v = i - i0, j - j0
    return (a[j0, i0] * (1 - u) + a[j0, i1] * u) * (1 - v) + (a[j1, i0] * (1 - u) + a[j1, i1] * u) * v
gx, gz = np.meshgrid(np.linspace(WEST, WEST + SIZE, 321), np.linspace(NORTH, NORTH + SIZE, 321))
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
roads_out = {}
for name, points in (('desert', DESERT_ROAD),):
    R = Road(points); L = R.length
    roads_out[name] = [[round(float(v), 2) for v in R.at(m)[:2]] for m in np.arange(0, L, 3)]
    def on(kind, m, side=0, turn=0, scale=1, radius=2.5): X_, Z_, a = R.at(m, side); put(kind, X_, Z_, a + turn, scale, radius)
    def coins(m, count, sway=0):
        for j in range(count): on('coin', m + j * 3, np.sin(j * .9) * sway)
    if True:
        for f in (.10, .40, .70): on('boost', L * f - 13); on('ramp', L * f, scale=1.15, radius=5); coins(L * f + 7, 4)
        for f in (.17, .33, .57, .77, .93):              # red crates that blow each other up
            for j in range(3): on('tnt', L * f + j * 1.3, 3.4 * (1 if int(f * 100) % 2 else -1), j)
            on('tnt@1', L * f + .65, 3.4 * (1 if int(f * 100) % 2 else -1), .4)
        for f, side in ((.21, -1.7), (.235, 1.6), (.26, -.6), (.60, 1.5), (.625, -1.5), (.65, .4), (.865, -1.4), (.885, 1.4)): on('mine', L * f, side, radius=1)
        for f in (.29, .50, .81): on('spikes', L * f)
        for f in (.36, .74): on('roller', L * f, radius=5)
        for f, side in ((.14, 8), (.46, -8), (.68, 8), (.90, -8)): on('cannon', L * f, side, np.pi / 2 * (1 if side > 0 else -1), radius=3)
        for f, side in ((.06, 2.6), (.44, -2.6), (.84, 2.6)): on('rocketPad', L * f, side)
        for f in (.08, .31, .54, .79): on('bombBox', L * f, -2.2)
        for row in range(3):
            for j in range(5 - row): on('block%d%s' % ((row + j) % 2, '@%d' % row), L * .97, (j - (4 - row) / 2) * 1.25, radius=1)
        coins(L * .47, 6, 2); coins(L * .87, 6, 2)
        for f in np.arange(.03, 1, .09): on('torch', L * f, 6.3 if int(f * 100) % 2 else -6.3, radius=1)
        on('arch', L * .19, radius=5); on('arch', L * .52, radius=5)
        for f in np.arange(.0, 1, .034):                 # canyon walls, on the side away from the camera
            X2, Z2, _ = min((R.at(L * f, 12.5), R.at(L * f, -12.5)), key=lambda q: q[0] + q[1])
            if at(desert_roads, X2, Z2) > 11 and at(b, X2, Z2) < .02 and abs(f - .14) > .03 and abs(f - .46) > .03: put('mesa', X2, Z2, f * 40, .95 + (int(f * 100) % 3) * .22, 4)
    boards = roads_out[name + 'Boards'] = []            # where the three games start
    first = 9
    for k in range(3):
        m = first + k * 8
        X_, Z_, _ = min((R.at(m, 8.5), R.at(m, -8.5)), key=lambda q: q[1])
        boards.append([round(X_, 2), round(Z_, 2), round(m, 2)]); taken.append((X_, Z_, 4))
sign = np.pi / 4
if True:
    ox, oz = OASIS
    for j in range(9): a = j / 9 * 6.283; put('palm', ox + np.cos(a) * (15 + j % 3), oz + np.sin(a) * (13 + j % 2 * 2), a * 3, .9 + j % 3 * .15, 2)
    put('volcano', *VOLCANO, 0, 1, 15)
    put('pyramid', 230, 110, .5, .8, 11); put('pyramid', 238, 60, .2, .6, 9); put('bones', 176, 72, .7, 1.3, 5); put('bones', 206, 126, 2.2, 1, 4)
    put('tent', 186, 116, .9, 1.2, 5); put('tent', 184, 126, .3, 1, 5); put('campfire', 180, 121, 0, 1, 2)
    for j in range(12): put('domino', 150 + j * 1.5, 62 + np.sin(j / 3) * 2.5, -np.cos(j / 3) * .45, 1, 1)
    for wx, wz in ((178, 58), (214, 66)): put('ball', wx, wz, 0, 1, 2)
    for wx, wz in ((180, 90), (182, 91.3), (218, 84), (219.4, 85), (196, 118), (150, 78), (224, 100), (238, 108)): put('tnt', wx, wz, wx, 1, 1)
    for wx, wz in ((214, 74), (178, 100), (202, 114), (226, 74), (186, 76)): put('mine', wx, wz, 0, 1, 1)
taken += [(*LIGHTHOUSE, 8), (*HANGAR, 10), (179, -16, 3)]
def scatter(kind, count, area, gap, clear, lo=.8, hi=1.3, box_=(104, 6, 276, 180)):
    done = tries = 0
    while done < count and tries < count * 60:
        tries += 1; wx = rng.uniform(box_[0], box_[2]); wz = rng.uniform(box_[1], box_[3])
        if at(roads, wx, wz) < clear or at(corner, wx, wz) < 14 or at(to_home, wx, wz) < 3 or at(b, wx, wz) > .02 or any(np.hypot(wx - q[0], wz - q[1]) < q[2] + gap for q in taken): continue
        put(kind, wx, wz, rng.uniform(0, 6.28), rng.uniform(lo, hi), gap); done += 1
scatter('cactus', 50, 'desert', 2, 6.5); scatter('cactusSmall', 40, 'desert', 1, 5.5); scatter('rock', 34, 'desert', 1.5, 6.5, .5, 1.5); scatter('skull', 8, 'desert', 1.5, 6)
for box_, count in (((-80, -205, 120, -98), 20), ((-80, 98, 104, 205), 20), ((262, -150, 330, 150), 12), ((100, 180, 220, 210), 6)): scatter('rock', count, '', 3, 6.5, .6, 1.8, box_)
put('campfire', -58, -124, 0, 1, 2); put('tent', -63, -119, .6, 1, 4); put('campfire', -56, 119, 0, 1, 2); put('tent', -61, 113, -.4, 1, 4)
# Nothing on the way to the city
items = [i for i in items if at(city_links, i[1], i[2]) > 6.5 or i[0] in ('coin', 'boost', 'ramp', 'torch', 'arch') or i[0].startswith('mine')]

# The city: [x, z, width, depth, height]. The two rows of low roofs are made to jump from one to the next
city_rng = np.random.default_rng(29)
city = {'towers': [], 'roofs': [], 'ramps': []}
ROOF = 4.4
def tower(x_, z_, w, d, lo, hi): city['towers'].append([round(float(v), 2) for v in (x_, z_, w, d, city_rng.uniform(lo, hi))])
for k in range(4):
    mid = (STREETS_X[k] + STREETS_X[k + 1]) / 2
    for line, z_, start in ((0, -70, 0), (1, -114, 3)):
        # Ramps go up to the right on the south side, to the left on the north side
        city['ramps' if k == start else 'roofs'].append([mid, z_, 19, 14, ROOF] + ([1 if line == 0 else -1] if k == start else []))
    for side in (-1, 1):
        tower(mid + side * 4.9, -83, 9.2, 9, 9, 21)
        if (mid + side * 4.9, -57) not in PARKS: tower(mid + side * 4.9, -57, 9.2, 9, 2.8, 4)
        tower(mid + side * 4.9, -127, 9.2, 9, 12, 27)
        if (mid + side * 4.9, -101) not in PARKS: tower(mid + side * 4.9, -101, 9.2, 9, 4, 7.5)
for k in range(9): tower(140 + k * 14, -147, 11, 9, 9, 28)
for z_ in (-131, -96, -83): tower(127, z_, 10, 11, 8, 20)
json.dump(city, open(f'{HERE}/../sources/data/cityLayout.json', 'w'), separators=(',', ':'))
# The first island's trees, bushes, flowers and lamps, planted in both lands: kind: [x, z, rotation, scale]
wild = np.random.default_rng(41)
plants = {k: [] for k in ('birch', 'oak', 'cherry', 'bushes', 'flowers', 'poleLights', 'lanterns', 'benches')}
used = [(i[1], i[2], 2.2 + (LARGE := {'mesa': 4, 'volcano': 13, 'pyramid': 9, 'tent': 2, 'cannon': 2, 'arch': 4}).get(i[0], 0) * i[4]) for i in items]
used += [(*LIGHTHOUSE, 7), (*HANGAR, 9), (179, -16, 3)]
def plant(kind, wx, wz, rot=None, scale=1, radius=1.5):
    plants[kind].append([round(float(wx), 2), round(float(wz), 2), round(float(wild.uniform(0, 6.28) if rot is None else rot), 2), round(float(scale), 2)]); used.append((wx, wz, radius))
def grow(kind, count, box_, gap, clear, lo=1, hi=1, near=None):
    done = tries = 0
    while done < count and tries < count * 80:
        tries += 1
        if near and wild.random() < .75:
            c = plants[near][wild.integers(len(plants[near]))]; wx, wz = c[0] + wild.normal(0, 3), c[1] + wild.normal(0, 3)
        else: wx, wz = wild.uniform(box_[0], box_[2]), wild.uniform(box_[1], box_[3])
        if not (box_[0] < wx < box_[2] and box_[1] < wz < box_[3]): continue
        if at(roads, wx, wz) < clear or at(b, wx, wz) > .02 or at(g, wx, wz) < .7 or any(np.hypot(wx - q[0], wz - q[1]) < q[2] + gap for q in used): continue
        if -156 < wz < -28 and (118 < wx < 256 and wz < -52 or -80 < wz < -60 or -124 < wz < -104): continue
        plant(kind, wx, wz, None, wild.uniform(lo, hi), gap); done += 1
canyon, shore = (104, -8, 282, 184), (118, -156, 275, -30)
around = [(-85, -208, 118, -78), (-85, 78, 104, 208), (262, -160, 332, 160), (104, 170, 240, 212), (112, -212, 262, -152)]
grow('birch', 22, canyon, 2.2, 7); grow('oak', 16, canyon, 2.2, 7); grow('cherry', 16, canyon, 2.2, 7)
grow('birch', 7, shore, 2, 6.5); grow('oak', 6, shore, 2, 6.5); grow('cherry', 9, shore, 2, 6.5)
for j, (px_, pz_) in enumerate(PARKS):
    plant('cherry' if j % 2 else 'birch', px_ - 2, pz_ - 1.5); plant('oak' if j % 2 else 'cherry', px_ + 2.2, pz_ + 1.4)
    for dx, dz in ((3, -3), (-3.4, 2.8), (.4, -3.2)): plant('bushes', px_ + dx, pz_ + dz, None, wild.uniform(.75, 1.05))
    plant('flowers', px_ + 1, pz_ - 1); plant('benches', px_ - .4, pz_ + 3.4, 0)
for near in ('birch', 'oak', 'cherry'): grow('bushes', 26, canyon, .7, 6, .75, 1.09, near); grow('bushes', 9, shore, .7, 6, .75, 1.09, near)
grow('flowers', 34, canyon, 1, 6); grow('flowers', 14, shore, 1, 6)
for box_ in around:
    size = (box_[2] - box_[0]) * (box_[3] - box_[1]) / 1000
    for kind, share in (('birch', .75), ('oak', .7), ('cherry', .65)): grow(kind, int(size * share), box_, 2.4, 7)
    for near in ('birch', 'oak', 'cherry'): grow('bushes', int(size * .9), box_, .7, 6, .75, 1.09, near)
    grow('flowers', int(size * 1.2), box_, 1, 6)
plant('benches', -52, -124, .4); plant('benches', -50, 119, 2.6); plant('lanterns', -55, -128); plant('lanterns', -53, 124)
R = Road(DESERT_ROAD)
for j in range(16):
    x_, z_, a = R.at(R.length * (j + .5) / 16, 6.6 * (1 if j % 2 else -1))
    if at(city_links, x_, z_) > 5 and at(links, x_, z_) > 5 and not any(np.hypot(x_ - i[1], z_ - i[2]) < 2.2 for i in items): plant('poleLights', x_, z_, a)
for l in CITY_LINKS + LINKS:
    q = np.array(l, float)
    for j in range(len(q) - 1):
        m, d = (q[j] + q[j + 1]) / 2, q[j + 1] - q[j]; n = np.array([-d[1], d[0]]) / np.hypot(*d) * 6 * (1 if j % 2 else -1)
        if at(to_home, *m) > 0 and at(b, *(m + n)) < .1 and at(roads, *(m + n)) > 4: plant('poleLights', *(m + n), np.arctan2(-d[1], d[0]))
for a in STREETS_X[1:4]:
    for z_ in (-136, -92, -48):
        for sx, sz in ((-5.2, 5.2), (5.2, -5.2)):
            if not (z_ == -48 and sz > 0) or True: plant('poleLights', a + sx, z_ + sz, 0)
for x_ in (150, 182, 210, 238): plant('benches', x_, -41.5, 0); plant('lanterns', x_ + 2.2, -41.5, 0)
plant('benches', 262, -96, 1.57); plant('benches', 176, 130, .4); plant('benches', 158, 101, 2.4); plant('lanterns', 174, 128); plant('lanterns', 156, 103)
json.dump(plants, open(f'{HERE}/../sources/data/plants.json', 'w'), separators=(',', ':'))
json.dump(roads_out, open(f'{HERE}/../sources/data/biomesRoads.json', 'w'), separators=(',', ':'))
json.dump(items, open(f'{HERE}/../sources/data/biomesLayout.json', 'w'), separators=(',', ':'))
# Map pictures
def ramp(v, stops):
    p = [s[0] for s in stops]; c = np.array([s[1] for s in stops], float)
    return np.dstack([np.interp(v, p, c[:, k]) for k in range(3)])
MAP, OVER = 1920, 3
grain = np.random.default_rng(5)
big = lambda a: zoom(a, MAP / N, order=1)
speckle = gaussian_filter(grain.normal(0, 1, (MAP, MAP)), 1.1); speckle /= speckle.std()
patches = gaussian_filter(grain.normal(0, 1, (MAP, MAP)), 9); patches /= patches.std()

# Seen from above: round leaves, stones and roofs, lit from the top left like the first island
def sprites():
    k = MAP / SIZE * OVER; rng = np.random.default_rng(8)
    layer = Image.new('RGBA', (MAP * OVER, MAP * OVER)); shadow = Image.new('L', layer.size); d, ds = ImageDraw.Draw(layer), ImageDraw.Draw(shadow)
    tone = lambda c, v: tuple(int(np.clip(x * v, 0, 255)) for x in c) + (255,)
    at_ = lambda px, pz: ((px - WEST) * k, (pz - NORTH) * k)
    def ball(px, pz, rad, c):
        x, y = at_(px, pz); q = rad * k; ds.ellipse((x - q * .8, y - q * .7, x + q * 1.35, y + q * 1.4), fill=255)
        for f, o, v in ((1, 0, .62), (.86, .1, .85), (.62, .2, 1.05), (.34, .3, 1.25)): d.ellipse((x - q * f - q * o, y - q * f - q * o, x + q * f - q * o, y + q * f - q * o), fill=tone(c, v))
    def cluster(px, pz, rad, c, n):
        turn = rng.uniform(0, 6.28)
        for j in range(n):
            a = turn + j * 6.283 / max(1, n - 1); off = 0 if j == n - 1 else rad * rng.uniform(.5, .8)
            ball(px + np.cos(a) * off, pz + np.sin(a) * off, rad * rng.uniform(.42, .6), tone(c, rng.uniform(.88, 1.1))[:3])
    def stone(px, pz, rad, c, layers=((1, .7), (.72, 1), (.45, 1.2)), sides=8):
        x, y = at_(px, pz); turn = rng.uniform(0, 6.28); wob = rng.uniform(.88, 1.1, sides)
        pts = lambda f, o: [(x + np.cos(turn + j * 6.283 / sides) * rad * k * f * wob[j] + o, y + np.sin(turn + j * 6.283 / sides) * rad * k * f * wob[j] + o) for j in range(sides)]
        ds.polygon(pts(1.05, rad * k * .25), fill=255)
        for f, v in layers: d.polygon(pts(f, -(1 - f) * rad * k * .15), fill=tone(c, v))
    def square(px, pz, w, dd, c, outline=None, lift=3):
        (x0, y0), (x1, y1) = at_(px - w / 2, pz - dd / 2), at_(px + w / 2, pz + dd / 2); o = lift * OVER
        ds.rectangle((x0 + 2, y0 + 2, x1 + o, y1 + o), fill=255); d.rectangle((x0, y0, x1, y1), fill=tone(c, .8), outline=outline, width=2 * OVER)
        if min(x1 - x0, y1 - y0) > 7 * OVER: d.rectangle((x0 + 3 * OVER, y0 + 3 * OVER, x1 - 3 * OVER, y1 - 3 * OVER), fill=tone(c, 1))
    LAV = (150, 132, 178)
    for kind, px, pz, rot, sc in items:
        if kind == 'volcano': stone(px, pz, 12 * sc, (122, 100, 156), ((1, .7), (.8, .85), (.6, 1), (.42, 1.2)), 14); ball(px, pz, 3.6 * sc, (235, 96, 30))
        elif kind == 'mesa': stone(px, pz, 4 * sc, LAV, ((1, .72), (.78, .95), (.56, 1.15)))
        elif kind == 'rock': stone(px, pz, 1.1 * sc, LAV, sides=6)
        elif kind in ('cactus', 'cactusSmall'): cluster(px, pz, .8 * sc, (84, 130, 52), 3)
        elif kind == 'palm':
            x, y = at_(px, pz); ds.ellipse((x - 4 * OVER, y - 4 * OVER, x + 9 * OVER, y + 9 * OVER), fill=150)
            for j in range(7):
                a = rot + j * .9; e = 2.3 * k; w = 3 * OVER
                d.line((x, y, x + np.cos(a) * e, y + np.sin(a) * e), fill=tone((86, 142, 56), .8 + j % 2 * .35), width=w)
        elif kind == 'pyramid':
            for f in (1, .78, .56, .34): square(px, pz, 16 * f, 16 * f, tone((214, 158, 92), .8 + (1 - f) * .5)[:3], None, 2)
        elif kind == 'tent': stone(px, pz, 2.4, (205, 66, 48), sides=4)
        elif kind in ('tnt', 'barrel', 'ramp', 'bounce'): square(px, pz, 1.6, 1.6, (214, 78, 44))
        elif kind == 'cannon': ball(px, pz, 1.2, (62, 52, 84))
    for px, pz, rot, sc in plants['bushes']: cluster(px, pz, 1.35 * sc, (150, 158, 38), 4)
    for px, pz, rot, sc in plants['oak']: cluster(px, pz, 2.5, (150, 158, 38), 7)
    for px, pz, rot, sc in plants['birch']: cluster(px, pz, 2.5, (226, 92, 32), 7)
    for px, pz, rot, sc in plants['cherry']: cluster(px, pz, 2.5, (226, 104, 150), 7)
    for px, pz, *_ in plants['benches']: square(px, pz, 2, .7, (228, 214, 214))
    neon = ['#ff8641', '#ff2eb4', '#5aa8ff', '#b39ae0']
    for j, (px, pz, bw, bd, bh, *_) in enumerate(city['towers'] + city['roofs'] + city['ramps']):
        square(px, pz, bw, bd, (112, 92, 140) if bh > 5 else (158, 136, 176), neon[j % 4], 5 if bh > 5 else 3)
        if bh > 8: square(px, pz, bw * .6, bd * .6, (136, 114, 164), None, 2)
    x0, x1, sz_ = AIRFIELD
    square((x0 + x1) / 2, sz_, x1 - x0 + 4, 12, (84, 74, 92), None, 1)
    for j in range(9): square(x0 + 8 + j * 7, sz_, 3.4, .7, (250, 240, 226), None, 0)
    square(*HANGAR, 10, 9, (226, 84, 54))
    ball(*LIGHTHOUSE, 4, (240, 232, 222)); ball(*LIGHTHOUSE, 2, (226, 60, 44))
    small = lambda im: np.asarray(im.resize((MAP, MAP), Image.BOX)).astype(float)
    return small(layer), gaussian_filter(small(shadow), 2) / 255
SPRITES, SHADOW = sprites()
# Night is the day of the first island with other colours: the same change for the rest
def pair(name): return np.array(Image.open(f'{HERE}/map-{name}-base.webp').convert('RGB').resize((256, 256), Image.BOX)).astype(float).reshape(-1, 3)
curved = lambda c: np.concatenate([c, c ** 2 / 255, np.ones(c.shape[:-1] + (1,)) * 255], -1)
NIGHT = np.linalg.lstsq(curved(pair('day')), pair('night'), rcond=None)[0]
def picture(name):
    m = np.array(Image.open(f'{HERE}/map-{name}-base.webp').convert('RGB').resize((768, 768), Image.LANCZOS)).astype(float)
    night = name == 'night'
    sea = m[6, 6]
    tint = lambda c: np.array(c, float)
    if night: sea_day = np.array(Image.open(f'{HERE}/map-day-base.webp').convert('RGB').getpixel((8, 8)), float)
    d, lawn, pave = np.clip(big(b), 0, 1), big(g), big(paving * (b < .1))
    out = ramp(d, [(0, tint((232, 152, 86))), (.1, tint((236, 160, 88))), (.22, tint((216, 170, 112))), (.4, np.array([88, 178, 168.])), (.95, sea_day if night else sea)])
    out *= (1 + (patches * .025 + speckle * .012) * (d < .3))[..., None]
    # Paved like the paths of the first island: greyer in the middle, with worn spots
    stone_ = tint((192, 142, 112))[None, None] * (1 + patches * .045 + speckle * .035)[..., None]
    out = out * (1 - (pave * .85)[..., None]) + stone_ * (pave * .85)[..., None]
    # Lawn: dark, with blades and a lighter edge
    core = smooth(.45, 1, gaussian_filter(lawn, 3)); full_lawn = smooth(.3, .6, lawn)
    blades = (tint((138, 128, 52)) * (1 - core[..., None]) + tint((96, 104, 42)) * core[..., None]) * (1 + patches * .07 + speckle * .075)[..., None]
    out = out * (1 - full_lawn[..., None]) + blades * full_lawn[..., None]
    gy, gx_ = np.gradient(big(h) * PX * .8); out *= np.clip(1 - (gx_ + gy) * .3, .72, 1.16)[..., None]
    out *= (1 - SHADOW * .45)[..., None]
    alpha = SPRITES[..., 3:] / 255; out = out * (1 - alpha) + SPRITES[..., :3] * alpha
    if night: out = curved(np.clip(out, 0, 255)) @ NIGHT
    full = np.zeros((MAP, MAP, 3)); full[:] = sea
    full[576:1344, 96:864] = m
    w = np.maximum(opened * smooth(.02, .16, old[..., 2]), smooth(-5, 0, to_home - (96 - np.maximum(np.abs(X), np.abs(Z)).clip(0, 96))) * (old[..., 2] > .05))
    w = np.maximum(w, (1 - smooth(4, 6, np.minimum(links, city_links))) * (X > 70))
    w = big(gaussian_filter(np.where(to_home > 0, 1., w), 1.5))[..., None]
    Image.fromarray(np.clip(full * (1 - w) + out * w, 0, 255).astype(np.uint8)).save(f'{WORLD}/ui/map/map-{name}.webp', quality=86)
for name in ('day', 'night'): picture(name)
