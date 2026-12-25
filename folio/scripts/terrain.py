"""Builds the large terrain: one big round island around the first one (terrain-base.png), with a canyon and a mountain.

    python3 folio/scripts/terrain.py          needs numpy, scipy and Pillow. Run track.py after it: it lays the railway

Writes world/terrain/terrain-large.png (R paving, G grass, B water depth),
world/terrain/heights.bin (two 321 x 321 uint16 grids, row = z: hill height in metres, then water depth 0..1, both x 1000)
the two map pictures in world/ui/map/ and the object layouts in sources/data/biomesLayout.json, plants.json and trail.json. The world spans x -120..360 and z -240..240.
"""
import json, os
from offroad import Shape
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter1d, distance_transform_edt, gaussian_filter, zoom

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
# NEXX Peak: a trail of two kilometres that winds around it six times
FOOT = [(128, -42), (115, -62), (110, -90), (109, -124), (112, -158), (126, -186), (152, -202), (186, -209), (222, -210), (256, -202), (285, -183), (306, -154), (313, -124), (307, -94), (289, -67), (270, -49), (248, -42), (214, -40), (170, -41)]
SUMMIT, TOP, LEAD = (212, -124), 62, (150, -44)
# The railway goes around it: points 341 to 433 of the track
AROUND = [(160, -221), (212, -227), (264, -215), (305, -187), (328, -148), (331, -112), (320, -83), (304, -63), (295.5, -49)]
CITY_LINKS = [[(88, 24), (100, 14), (112, -8), (126, -28), (146, -38), (162, -42)], [(172, 33), (169, 12), (168, -20), (166, -40)],
    # Around the island: north and south of the first part, and along the east coast
    [(130, -31), (107, -50), (98, -80), (96, -108), (82, -130), (40, -126), (4, -142), (-30, -136), (-54, -118)],
    [(118, 122), (94, 134), (56, 124), (16, 140), (-22, 130), (-52, 114)],
    [(166, -36), (200, -31), (236, -31), (268, -34), (286, -26), (292, -14), (286, 28), (263, 58)],
    [(169, -6), (177, -8), (188, -9)]]
AIRFIELD = (186, 258, -9)      # The runway: from x, to x, z
HANGAR = (206, 7)
LIGHTHOUSE = (120, 12)
ROUND = 212         # Radius of the island, around the middle of the world
LAKES = [(30, -176, 26, 13), (-14, -112, 14, 9), (88, -168, 15, 11), (30, 178, 28, 13), (76, 160, 13, 10), (-10, 108, 13, 8), (136, -4, 14, 11), (308, 62, 11, 22), (306, -64, 10, 20), (290, 120, 12, 14), (120, 186, 20, 10)]

def island(c, rx, rz, seed):
    a = np.arctan2(Z - c[1], X - c[0])
    d = np.hypot((X - c[0]) / rx, (Z - c[1]) / rz)
    return (1 - d) * min(rx, rz) + (noise(26, seed) - .5) * 26 + (noise(9, seed + 1) - .5) * 6
land = island(DESERT, 88, 84, 11) > 0
links = np.min([path(l) for l in LINKS], axis=0)
road = path(DESERT_ROAD, True)
city_links = np.min([path(l) for l in CITY_LINKS], axis=0)
street = lambda x0, z0, x1, z1: np.hypot(np.maximum(np.maximum(x0 - X, X - x1), 0), np.maximum(np.maximum(z0 - Z, Z - z1), 0))

def spline(points):
    """The trail, every half metre: x, z, height"""
    p = np.array(points, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for t in np.linspace(0, 1, 80, endpoint=False): out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.array(out + [p[-2]]); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(out[:, :2], axis=0).T))])
    m = np.arange(0, s[-1], .5); return np.column_stack([np.interp(m, s, out[:, k]) for k in range(3)])
foot_line = spline([(*q, 0) for q in FOOT + FOOT[:2]])
fa, fr = np.arctan2(foot_line[:, 1] - SUMMIT[1], foot_line[:, 0] - SUMMIT[0]), np.hypot(foot_line[:, 0] - SUMMIT[0], foot_line[:, 1] - SUMMIT[1])
order = np.argsort(fa); wide = lambda a: np.interp((a + np.pi) % (2 * np.pi) - np.pi, fa[order], fr[order], period=2 * np.pi)
TURNS = 6.62; t_ = np.linspace(0, 1, 9000); turn = np.arctan2(-47 - SUMMIT[1], 166 - SUMMIT[0]) - t_ * TURNS * 2 * np.pi
share = .915 - t_ * .87; far = wide(turn) * share + share * (2.6 * np.sin(4 * turn + 1) + 1.6 * np.sin(7 * turn))
way = np.column_stack([SUMMIT[0] + np.cos(turn) * far, SUMMIT[1] + np.sin(turn) * far, (1 - share - .085) / .87 * TOP])
lead = spline([LEAD + (0,), (157, -45, 0), tuple(way[60]), tuple(way[140])])
way = np.vstack([lead[:-30], way[150:]]); s_ = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(way[:, :2], axis=0).T))]); m_ = np.arange(0, s_[-1], .5)
trail_line = np.column_stack([np.interp(m_, s_, way[:, k]) for k in range(3)])
for k in range(3): trail_line[:, k] = gaussian_filter1d(trail_line[:, k], 8, mode='nearest')
LONG = len(trail_line) / 2          # Metres
# What waits on the way: [name, from, to] in parts of the whole
PARTS = [['Gravel', 0, .03], ['Creek', .042, .054], ['Logs', .075, .1], ['Steep climb', .11, .122], ['Mud', .134, .157],
    ['Rock garden', .185, .213], ['Steep climb', .236, .248], ['Plank bridge', .285, .293], ['Mud hole', .312, .334], ['Side slope', .345, .367],
    ['Ruts', .392, .412], ['Rock steps', .425, .451], ['Side slope', .466, .492], ['Steep climb', .513, .525], ['Mud hole', .566, .588], ['Rock garden', .601, .627], ['Plank bridge', .64, .648], ['Steep climb', .672, .684], ['Rock steps', .692, .712],
    ['Snow', .742, .782], ['Steep climb', .794, .807], ['Rock garden', .82, .843], ['Ice', .853, .87], ['Steep climb', .9, .913], ['Snow', .925, .957]]
CAMPS = [.38, .725]
# Fuel, repair, and the only places to come back to
CHECK = [.17, .38, .55, .725, .885]
STAGES = [['Valley', 0, .17], ['Forest', .17, .38], ['Cliffs', .38, .725], ['Snow line', .725, 1]]
CLIMBS = [.33, .37, .42, .46, .4, .43]       # How steep the walls are
shape = Shape(PARTS, CAMPS, LONG, len(trail_line), CLIMBS); part, within, metres = shape.part, shape.within, shape.metres
level, canyon_cut = shape.lift(trail_line[:, 2]); bridges, camp = shape.bridges, shape.camp
creek = np.mean(part('Creek')[0]); level *= 1 - np.exp(-((metres - creek) / 14) ** 4)
# As high as the summit when it gets there
arrive = metres[np.argmax(np.hypot(trail_line[:, 0] - SUMMIT[0], trail_line[:, 1] - SUMMIT[1]) < 13)]
level += np.maximum(0, TOP - .3 - np.interp(arrive, metres, level)) * smooth(arrive - 260, arrive, metres)
index_grid = np.zeros((N, N), bool); ti, tj = ((trail_line[:, 0] - WEST) * PX).astype(int), ((trail_line[:, 1] - NORTH) * PX).astype(int)
index_grid[tj, ti] = True
trail_index = np.zeros((N, N), int); trail_index[tj, ti] = np.arange(len(trail_line))
trail, (nj, ni) = distance_transform_edt(~index_grid, return_indices=True); trail = trail / PX; nearest = trail_index[nj, ni]
tangent = np.gradient(trail_line[:, :2], axis=0); tangent /= np.hypot(*tangent.T)[:, None]
trail_side = (X - trail_line[nearest, 0]) * -tangent[nearest, 1] + (Z - trail_line[nearest, 1]) * tangent[nearest, 0]
im = Image.new('L', (N, N)); ImageDraw.Draw(im).polygon([((a - WEST) * PX, (b - NORTH) * PX) for a, b, _ in foot_line], fill=255)
inside_foot = np.array(im) > 0
foot = np.where(inside_foot, distance_transform_edt(inside_foot), 0) / PX
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import map_coordinates
known = np.vstack([np.column_stack([trail_line[8::8, :2], level[8::8]]), foot_line[::10], [[*SUMMIT, TOP]]])
cells = np.meshgrid(np.arange(102, 324, 2.), np.arange(-218, -32, 2.))
body = RBFInterpolator(known[:, :2], known[:, 2], kernel='linear', neighbors=40)(np.column_stack([c.ravel() for c in cells])).reshape(cells[0].shape)
mountain = map_coordinates(body, [(Z + 218) / 2, (X - 102) / 2], order=1, mode='nearest')
crags = ((1 - np.abs(noise(9, 91) * 2 - 1)) * 3 + noise(4, 92) * 1.4 - 1.7) * smooth(4.2, 6.4, trail) * smooth(2, 10, foot)
mountain = np.maximum(gaussian_filter(np.where(inside_foot, mountain, 0) + crags, 1.6), 0)
# Gorges below the plank bridges, and room for the camps
mountain -= 4.4 * canyon_cut[nearest] * (1 - smooth(5, 8, trail))
broad = 3.1 + 3.6 * camp[nearest]; on_trail = 1 - smooth(broad, broad + 2.3, trail)
out_x, out_z = trail_line[:, 0] - SUMMIT[0], trail_line[:, 1] - SUMMIT[1]; valley = np.sign(out_x * -tangent[:, 1] + out_z * tangent[:, 0])
# Leans towards the valley, without a wall
tilt = -within('Side slope', 8)[nearest] * trail_side * valley[nearest] * .33
mountain = mountain * (1 - on_trail) + (level[nearest] - 4.4 * canyon_cut[nearest] + tilt) * on_trail
# The earth that wheels push aside: a low wall on the side of the valley
calm = (1 - within('Side slope', 6)) * (1 - camp) * (1 - np.minimum(1, canyon_cut * 1.5)) * smooth(20, 40, metres) * (1 - smooth(LONG - 40, LONG - 25, metres)) * (1 - np.exp(-((metres - creek) / 14) ** 4))
mountain += .62 * np.exp(-((trail - 4.1) / 1.1) ** 2) * (trail_side * valley[nearest] > 0) * calm[nearest]
summit_flat = 1 - smooth(8, 12, np.hypot(X - SUMMIT[0], Z - SUMMIT[1])); mountain = mountain * (1 - summit_flat) + TOP * summit_flat
mountain = np.clip(mountain * smooth(0, 6, foot), 0, 65)
TRACK = f'{HERE}/../sources/data/track.json'
rails = json.load(open(TRACK)); around = spline([(*q, 0) for q in [rails[340][:2], *AROUND, rails[434][:2]]])
ends = [np.argmin(np.hypot(*(around[:, :2] - rails[k][:2]).T)) for k in (340, 434)]; around = around[ends[0]:ends[1] + 1]
for k in range(341, 434): rails[k][:2] = [round(float(v), 2) for v in around[int((k - 340) / 94 * (len(around) - 1)), :2]]
soft = gaussian_filter1d(np.array([q[:2] for q in rails[330:446]]), 2.5, axis=0, mode='nearest')
for k in range(8, 108): rails[330 + k][:2] = [round(float(v), 2) for v in soft[k]]
json.dump(rails, open(TRACK, 'w'), separators=(',', ':'))
rail = np.min([street(*rails[k][:2], *rails[k + 1][:2]) for k in range(338, 436)], axis=0)
land |= links < 8 + (noise(8, 5) - .5) * 5
land |= road < 9
corner = np.where(inside_foot, 0, distance_transform_edt(~inside_foot) / PX)         # Metres to the foot of the mountain
strip = np.maximum(street(AIRFIELD[0], AIRFIELD[2], AIRFIELD[1], AIRFIELD[2]) - 5, 0)
land |= corner < 9
land |= rail < 11 + (noise(9, 85) - .5) * 9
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
roads = np.minimum(np.minimum(desert_roads, city_links), strip)
edge = (noise(3, 41) - .5) * 1.6
paving = 1 - smooth(3.2, 5.0, roads + edge)
r = np.maximum(old[..., 0], paving * (b < .1))
desert = smooth(-8, 8, Z)
g = np.zeros((N, N))
ring = smooth(9, 12, pond) * (1 - smooth(15, 21, pond))
g = np.maximum(g, ring)
# Meadows everywhere, as on the first island
# Green islands with round edges, sand along the water and the roads
rim = (noise(7, 53) - .5) * 5
meadow = smooth(.32, .37, noise(17, 51) * .8 + noise(6, 52) * .2) * smooth(3.6, 5, inside + rim) * smooth(5.2, 6.4, roads + rim * .5) * np.where(to_home > 0, 1, was_sea)
g = np.maximum(g, meadow * smooth(1, 4, corner))
# Meadows on the mountain, where it isn't steep. Trail and creek are bare
gz_, gx__ = np.gradient(gaussian_filter(mountain, 2) * PX); steep = np.hypot(gx__, gz_)
g = np.maximum(g, inside_foot * smooth(.3, .42, noise(12, 95) * .7 + noise(5, 96) * .3) * (1 - smooth(.55, .9, steep)) * smooth(3.2, 4.6, trail + edge) * (1 - smooth(34, 46, mountain)))
stream = np.exp(-((metres - creek) / 5.5) ** 4)[nearest] * (1 - smooth(5, 8, trail))
b = np.maximum(b, stream * .42); mountain *= 1 - stream; g *= 1 - stream
ruts = np.exp(-((np.abs(trail_side + (noise(6, 97) - .5) * .7) - .72) / .3) ** 2) * (trail < 2.2) * (1 - canyon_cut[nearest])
r = np.where(inside_foot, np.maximum(r * smooth(0, 4, trail), .34 * (1 - smooth(1.6, 4.2, trail + edge)) + ruts * .3), r)
g = np.maximum(g * (1 - paving), old[..., 1] * smooth(2.8, 4.6, np.minimum(links, city_links) + edge))
g *= b < .1

# Hills: flat on roads, shores and the first island
flat = smooth(5, 17, roads) * smooth(4, 20, inside) * smooth(4, 24, to_home) * smooth(3, 20, corner) * smooth(6, 20, np.hypot(X - LIGHTHOUSE[0], Z - LIGHTHOUSE[1])) * smooth(8, 20, np.hypot(X - HANGAR[0], Z - HANGAR[1]))
dunes = (1 - np.abs(noise(24, 61) * 2 - 1)) ** 1.5 * 4.6 + noise(11, 62) * 1.2
h = gaussian_filter(dunes * smooth(17, 30, pond) * smooth(14, 26, np.hypot(X - VOLCANO[0], Z - VOLCANO[1])) * flat, 3)
h = np.maximum(h, mountain)

Image.fromarray((np.dstack([r, g, b]) * 255 + .5).astype(np.uint8)).save(f'{WORLD}/terrain/terrain-large.png', optimize=True)
# The mountain from close by (x 99.75 to 339.75, z -240 to 0): metres to the middle of the trail / 8, how wet, how much bare rock
SOILS = {'Mud': (.9, 0), 'Mud hole': (1, 0), 'Ruts': (.75, 0), 'Creek': (.8, .2), 'Rock garden': (.1, .8), 'Rock steps': (.05, 1), 'Steep climb': (.1, .35), 'Gravel': (.1, .1), 'Logs': (.4, 0)}
soil = np.zeros((len(metres), 2)); soil[:, 0] = .15
for name, (wet, hard) in SOILS.items(): k = within(name, 5)[:, None]; soil = soil * (1 - k) + np.array([wet, hard]) * k
def close(a): return np.array(Image.fromarray(a.astype('f4')[:640, 586:1226]).resize((1024, 1024), Image.BICUBIC))
wild = np.dstack([np.clip(close(gaussian_filter(trail, .8)) / 8, 0, 1)] + [np.clip(close(gaussian_filter(soil[nearest, k], 1.5)), 0, 1) for k in (0, 1)])
Image.fromarray((wild * 255).astype(np.uint8)).save(f'{WORLD}/terrain/peak.webp', quality=88, method=6)
def sample(a, wx, wz):
    i = np.clip((wx - CX + SIZE / 2) * PX - .5, 0, N - 1); j = np.clip((wz - NORTH) * PX - .5, 0, N - 1)
    i0, j0 = np.floor(i).astype(int), np.floor(j).astype(int); i1, j1 = np.minimum(i0 + 1, N - 1), np.minimum(j0 + 1, N - 1)
    u, v = i - i0, j - j0
    return (a[j0, i0] * (1 - u) + a[j0, i1] * u) * (1 - v) + (a[j1, i0] * (1 - u) + a[j1, i1] * u) * v
gx, gz = np.meshgrid(np.linspace(WEST, WEST + SIZE, 321), np.linspace(NORTH, NORTH + SIZE, 321))
hills_grid, water_grid = sample(h, gx, gz), sample(b, gx, gz)
np.concatenate([hills_grid.ravel(), water_grid.ravel()]).__mul__(1000).round().astype('<u2').tofile(f'{WORLD}/terrain/heights.bin')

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
        if at(roads, wx, wz) < clear or at(corner, wx, wz) < 3 or at(to_home, wx, wz) < 3 or at(b, wx, wz) > .02 or any(np.hypot(wx - q[0], wz - q[1]) < q[2] + gap for q in taken): continue
        put(kind, wx, wz, rng.uniform(0, 6.28), rng.uniform(lo, hi), gap); done += 1
scatter('cactus', 50, 'desert', 2, 6.5); scatter('cactusSmall', 40, 'desert', 1, 5.5); scatter('rock', 34, 'desert', 1.5, 6.5, .5, 1.5); scatter('skull', 8, 'desert', 1.5, 6)
for box_, count in (((-80, -205, 120, -98), 20), ((-80, 98, 104, 205), 20), ((262, -150, 330, 150), 12), ((100, 180, 220, 210), 6)): scatter('rock', count, '', 3, 6.5, .6, 1.8, box_)
put('campfire', -58, -124, 0, 1, 2); put('tent', -63, -119, .6, 1, 4); put('campfire', -56, 119, 0, 1, 2); put('tent', -61, 113, -.4, 1, 4)
# Nothing on the way to the mountain
items = [i for i in items if at(city_links, i[1], i[2]) > 6.5 or i[0] in ('coin', 'boost', 'ramp', 'torch', 'arch') or i[0].startswith('mine')]

# The mountain: forest, and what lies on the trail
wood = np.random.default_rng(29)
def beside(m, side=0):
    k = int(np.clip(m * 2, 0, len(trail_line) - 1)); q, t = trail_line[k], tangent[k]
    return q[0] - t[1] * side, q[1] + t[0] * side, float(np.arctan2(-t[1], t[0]))
def lay(kind, m, side=0, turn=0, scale=1, radius=1.5): X_, Z_, a = beside(m, side); put(kind, X_, Z_, a + turn, scale, radius)
for a, b_ in part('Logs'):
    for k, m in enumerate(np.linspace(a, b_, 8)): lay('log', m, wood.uniform(-.5, .5), wood.uniform(-.12, .12), (.75, .95, .8, 1.05)[k % 4])
for a, b_ in part('Rock garden'):
    for m in np.arange(a, b_, 2.6):
        side = wood.uniform(-2.8, 2.8); lay('stone', m, side, wood.uniform(0, 6), wood.uniform(.7, 1.15), .8)
        lay('stone', m + 1.2, -side * .8 + wood.uniform(-.7, .7), wood.uniform(0, 6), wood.uniform(.5, .9), .8)
for a, b_ in part('Rock steps'):
    for m in np.arange(a + 2, b_ - 5, 8.5):
        for side in (-2.6, -1, .7, 2.4): lay('stone', m + 1.4 + wood.uniform(-.5, .5), side + wood.uniform(-.4, .4), wood.uniform(0, 6), wood.uniform(.35, .65), .8)
for a, b_ in part('Mud') + part('Mud hole'):
    for m in np.arange(a + 2, b_, 4.2): lay('puddle', m, wood.uniform(-1, 1), wood.uniform(-.4, .4), wood.uniform(.9, 1.25), 1)
for a, b_ in part('Ice'):
    for m in np.arange(a + 2, b_, 4): lay('icePatch', m, wood.uniform(-.7, .7), wood.uniform(-.4, .4), wood.uniform(1, 1.3), 1)
for m in bridges: lay('bridge', m, 0, 0, 1, 6)
for c in CHECK:
    lay('trailGate', c * LONG, 0, 0, 1, 3)
    if c not in CAMPS: lay('fuelCache', c * LONG + 4, 0, 0, 1, 3)
for c in CAMPS: lay('fuelCache', c * LONG + 4, 0, 0, 1, 3)
outside = -1            # The valley is on the left on the way up
for m in np.arange(14, LONG - 14, 26):
    if min(abs(m - q) for q in bridges + [c * LONG for c in CHECK]) > 8: lay('marker', m, 3.7 * (1 if int(m / 26) % 2 else -1), 0, 1, .7)
for m in np.arange(LONG * .2, LONG - 20, 47):
    if min(abs(m - q) for q in bridges + [c * LONG for c in CHECK + CAMPS]) > 9: lay('cairn', m, 3.9, wood.uniform(0, 6), wood.uniform(.8, 1.2), .7)
# Base camp, two camps on the way, and the summit
for kind, x_, z_, a, k in (('tent', 134, -47, .6, 1.1), ('tent', 141, -53, 2, .9), ('campfire', 141, -46, 0, 1), ('flags', 152, -51, .3, 1.2), ('barrel', 137, -53, 0, 1)): put(kind, x_, z_, a, k, 2.5)
for c in CAMPS:
    inner = 1 if np.hypot(*(np.array(beside(c * LONG, 5)[:2]) - SUMMIT)) < np.hypot(*(np.array(beside(c * LONG, -5)[:2]) - SUMMIT)) else -1
    lay('cabin' if c < .5 else 'tent', c * LONG - 1, inner * 5.6, 0 if inner < 0 else np.pi, .8 if c > .5 else 1, 3); lay('campfire', c * LONG + 5, inner * 5, 0, .8, 1.5); lay('flags', c * LONG + 1, -inner * 5.2, 0, 1, 1)
# On top: everything where the trail leaves the most room
end = trail_line[-200:, :2]; room = sorted((-(np.hypot(*(end - (SUMMIT[0] + np.cos(a) * 7.2, SUMMIT[1] + np.sin(a) * 7.2)).T)).min(), a) for a in np.arange(0, 6.28, .1))
# The station needs the most, and looks to the end of the trail
a = room[0][1]; x_, z_ = SUMMIT[0] + np.cos(a) * 5.6, SUMMIT[1] + np.sin(a) * 5.6; station = [round(x_, 1), round(z_, 1), round(np.pi / 2 - (a + np.pi), 2)]
top = [a, a + .42, a - .42]
for kind, scale in (('summit', 1), ('telescope', 1), ('campfire', .9)):
    a = next(a for d, a in room if all(abs((a - q + np.pi) % (2 * np.pi) - np.pi) > .55 for q in top)); top.append(a)
    x_, z_ = SUMMIT[0] + np.cos(a) * 7.2, SUMMIT[1] + np.sin(a) * 7.2
    put(kind, x_, z_, -a, scale, 1.6)
def forest(kind, count, gap, clear, lo, hi, low=0, top=40, most=2.2):
    done = tries = 0
    while done < count and tries < count * 60:
        tries += 1; wx, wz = wood.uniform(108, 317), wood.uniform(-212, -38)
        if at(foot, wx, wz) < 1.5 or at(trail, wx, wz) < clear or not low <= at(mountain, wx, wz) <= top or at(steep, wx, wz) > most or at(roads, wx, wz) < 6 or at(b, wx, wz) > .02 or at(camp_room, wx, wz) > .3 or any(np.hypot(wx - q[0], wz - q[1]) < q[2] + gap for q in taken): continue
        put(kind, wx, wz, wood.uniform(0, 6.28), wood.uniform(lo, hi), gap); done += 1
camp_room = camp[nearest] * (trail < 8) + (np.hypot(X - SUMMIT[0], Z - SUMMIT[1]) < 9)
forest('fir', 330, 1.3, 4.9, .8, 1.5); forest('gum', 70, 1.4, 4.9, .8, 1.25, 0, 26); forest('pine', 80, 1.4, 4.9, .7, 1.2, 40, 59); forest('crag', 90, 1.6, 5.6, .6, 1.4, 6, 61, 4)
forest('stone', 120, .7, 4.4, .5, 1.3, 0, 61, 4); forest('stump', 26, .8, 4.6, .7, 1.1, 0, 38); forest('fern', 150, .3, 4, .8, 1.4, 0, 34); forest('fallen', 22, 1.3, 5.2, .7, 1, 0, 34, 1)
# Rock walls on the inside, loose stones and roots along the edges, a tyre wall where it jumps
for m in np.arange(LONG * .1, LONG * .93, 17):
    if min(abs(m - q) for q in bridges + [creek] + [c * LONG for c in CHECK + CAMPS]) > 11: lay('crag', m + wood.uniform(-3, 3), -valley[int(m * 2)] * wood.uniform(6, 6.8), wood.uniform(0, 6), wood.uniform(.7, 1.25), 1.6)
for m in np.arange(30, LONG - 25, 6.5):
    if min(abs(m - q) for q in bridges + [c * LONG for c in CAMPS]) > 8: lay('pebbles', m, wood.choice([-1, 1]) * wood.uniform(2.5, 3.6), wood.uniform(0, 6), wood.uniform(.7, 1.3), .4)
for m in np.arange(LONG * .06, LONG * .7, 31):
    if min(abs(m - q) for q in bridges + [creek] + [c * LONG for c in CHECK + CAMPS]) > 7: lay('roots', m, valley[int(m * 2)] * wood.uniform(.4, 2.2), wood.uniform(-.5, .5), wood.uniform(.8, 1.2), .8)
for a, b_ in part('Jump'):
    for m in np.arange(a + 2, b_, 1.5): lay('tyre', m, valley[int(m * 2)] * 4.3, 0, 1, .5)
rise = np.maximum(level, 0)
steps = trail_line[::6]
# What a winch can hold on to: [metres, x, z], trees and big rocks beside the trail
anchors = []
for kind, wx, wz, *_ in items:
    if kind in ('fir', 'gum', 'pine', 'crag') and 100 < wx < 320 and wz < -30 and 3.4 < at(trail, wx, wz) < (9.5 if kind != 'crag' else 7.5): anchors.append([round(float(at(nearest, wx, wz)) / 2, 1), round(float(wx), 1), round(float(wz), 1)])
anchors.sort()
json.dump({'points': [[round(float(v), 2) for v in q[:2]] + [round(float(l), 2)] for q, l in zip(steps, np.where(np.hypot(trail_line[:, 0] - SUMMIT[0], trail_line[:, 1] - SUMMIT[1]) < 15, [at(h, *q[:2]) for q in trail_line], rise)[::6])], 'length': round(LONG, 1), 'station': [float(v) for v in station], 'parts': [[n, round(a * LONG, 1), round(b_ * LONG, 1)] for n, a, b_ in PARTS], 'camps': [round(c * LONG, 1) for c in CAMPS], 'checks': [round(c * LONG, 1) for c in CHECK], 'stages': [[n, round(a * LONG, 1), round(b_ * LONG, 1)] for n, a, b_ in STAGES], 'anchors': anchors}, open(f'{HERE}/../sources/data/trail.json', 'w'), separators=(',', ':'))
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
        if at(corner, wx, wz) < 2: continue
        plant(kind, wx, wz, None, wild.uniform(lo, hi), gap); done += 1
canyon, shore = (104, -8, 282, 184), (118, -222, 338, -30)
around = [(-85, -208, 118, -78), (-85, 78, 104, 208), (262, -160, 332, 160), (104, 170, 240, 212), (112, -212, 262, -152)]
grow('birch', 22, canyon, 2.2, 7); grow('oak', 16, canyon, 2.2, 7); grow('cherry', 16, canyon, 2.2, 7)
grow('birch', 7, shore, 2, 6.5); grow('oak', 6, shore, 2, 6.5); grow('cherry', 9, shore, 2, 6.5)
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
plant('benches', 146, -41, 0); plant('lanterns', 148.5, -41); plant('benches', 176, 130, .4); plant('benches', 158, 101, 2.4); plant('lanterns', 174, 128); plant('lanterns', 156, 103)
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
        elif kind == 'fir':
            for f, v in ((1, .6), (.7, .85), (.38, 1.15)): stone(px, pz, 1.9 * sc * f, tuple(int(c * v) for c in (74, 128, 84)), ((1, 1),), 9)
        elif kind == 'gum': cluster(px, pz, 1.9 * sc, (104, 142, 62), 5)
        elif kind == 'crag': stone(px, pz, 1.8 * sc, LAV, sides=7)
        elif kind == 'stone': stone(px, pz, .8 * sc, LAV, sides=6)
        elif kind == 'pine':
            for f, v in ((1, (120, 160, 168)), (.6, (226, 234, 246))): stone(px, pz, 1.6 * sc * f, v, ((1, 1),), 9)
        elif kind in ('cabin',): square(px, pz, 5, 4, (214, 70, 48))
        elif kind == 'bridge': square(px, pz, 4, 4, (168, 112, 66))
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
    path = big((1 - smooth(1.7, 3.2, trail + edge * .5)) * inside_foot)[..., None]; out = out * (1 - path * .8) + tint((166, 104, 70)) * path * .8
    snow = big(smooth(43, 49, h) * smooth(3, 5, trail))[..., None]; bare = big(inside_foot * smooth(.7, 1.1, steep))[..., None]
    out = out * (1 - bare * .7) + tint((158, 138, 188)) * bare * .7; out = out * (1 - snow) + tint((236, 234, 246)) * snow
    gy, gx_ = np.gradient(big(h) * PX * .8); out *= np.clip(1 - (gx_ + gy) * .3, .55, 1.22)[..., None]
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
