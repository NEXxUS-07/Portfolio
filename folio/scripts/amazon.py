"""Builds the Amazon, the second map of the off-road game: 3.29 kilometres of trail across the jungle around the island.

    python3 folio/scripts/amazon.py          needs numpy, scipy and Pillow

Run it after terrain.py, track.py and coast.py. Writes world/amazon/heights.bin (561 x 561 uint16, row = z, height + 10 metres, x 500), the pictures of the whole map in world/ui/map,
and sources/data/amazon.json: the trail, the river, the plants and what a winch can hold on to. The middle of the map is 0, 0.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, label, gaussian_filter, gaussian_filter1d, map_coordinates, zoom
from scipy.interpolate import RBFInterpolator
from offroad import Shape, smooth, width

HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'
LONG, SIZE, R = 3290, 840, 561
N = 1680; PX = N / SIZE; HALF = SIZE / 2
line_ = (np.arange(N) + .5) / PX - HALF; X, Z = np.meshgrid(line_, line_)
def noise(cell, seed, n=N):
    r = np.random.default_rng(seed); k = int(SIZE / cell) + 4
    return np.clip(zoom(r.random((k, k)), n / (k - 3), order=3)[:n, :n], 0, 1)
def spline(p, dense=80):
    p = np.array(p, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]; t = np.linspace(0, 1, dense, endpoint=False)[:, None]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack([*out, p[-2:-1]])

# The jungle lies around the island like a ring: "u" is the angle from the start in the east, clockwise, "r" metres from the middle.
# The trail goes around on the inner side, turns, and comes back on the outer side. x and z are turned round in the game
FIRST = np.radians(-12) + np.pi; INNER, MIDDLE, OUTER = 288, 315, 342
def place(u, r): return np.column_stack([r * np.cos(u + FIRST), r * np.sin(u + FIRST)])
wave = lambda u, end: (8 * np.sin(u * 9) + 3 * np.sin(u * 23 + 1)) * smooth(0, .1, u) * smooth(end, end - .12, u)
def way(end):
    u = np.linspace(0, end, 900); t = np.linspace(0, np.pi, 60)[1:-1]
    turn = place(np.full(58, end) + np.sin(t) * 27 / MIDDLE, MIDDLE - np.cos(t) * 27); back = np.linspace(end, .06, 1000)
    q = np.vstack([place(u, INNER + wave(u, end)), turn, place(back, OUTER + wave(back + 2.1, end + 2.1) * smooth(.06, .16, back) * smooth(end, end - .12, back))])
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); return q, s
lo, hi = 3, 6
for _ in range(40):
    end = (lo + hi) / 2; q, s = way(end); lo, hi = (end, hi) if s[-1] < LONG else (lo, end)
m = np.arange(0, LONG, .5); flat = np.column_stack([gaussian_filter1d(np.interp(m / LONG * s[-1], s, q[:, k]), 5, mode='nearest') for k in range(2)]); M = len(m)
angle = lambda x, z: (np.arctan2(z, x) - FIRST) % (2 * np.pi)

# The river, from the hills at the far end back to the sea near the start, with one waterfall. It crosses the trail eight times
SEA = 3.0            # Of the island: 3.3 metres are taken off all heights in the game
bends = np.linspace(end - .3, .5, 8); lanes = [368, 315, 262, 315, 368, 315, 262, 315, 368]; FALL = float((bends[2] + bends[3]) / 2)
def river_r(u):
    r = np.full(np.shape(u), 368.)
    for k, b in enumerate(bends): r = r + (lanes[k + 1] - lanes[k]) * smooth(b + .075, b - .075, u)
    return r + 4 * np.sin(np.asarray(u) * 31) + 60 * smooth(.42, .3, u)
def water(u):
    w = np.maximum(SEA, SEA + 4.3 * (np.asarray(u) - .34)) + 9 * smooth(FALL - .005, FALL + .005, u)
    return np.where(u > end + .15, SEA + (w - SEA) * smooth(2 * np.pi - .2, end + .3, u), w)
ru = np.arange(end - .02, .3, -.0015); river_line = place(ru, river_r(ru))
tu = angle(*flat.T); tu = np.where(tu > 6, 0, tu); tr = np.hypot(*flat.T); side = tr - river_r(tu)
cross = [i for i in range(1, M) if side[i] * side[i - 1] < 0 and .3 < tu[i] < end - .02]
cross = [cross[0]] + [b for a, b in zip(cross, cross[1:]) if b - a > 60]
# What waits on the way, one after the other: more and more of it. The river comes when it comes
WANT = iter([('Leaf track', 46), ('Logs', 40), ('Mud', 44), ('Steep climb', 24), 'cache', ('Roots', 46), ('Mud hole', 38), ('Side slope', 44), ('Logs', 44), ('Swamp', 60), 'camp',
    ('Rock steps', 46), ('Leaf track', 50), ('Steep climb', 25), ('Mud hole', 42), ('Roots', 50), 'cache', ('Swamp', 66), ('Side slope', 48), ('Rock garden', 48), ('Steep climb', 26), ('Mud', 50), 'camp',
    ('Logs', 48), ('Mud hole', 44), ('Rock steps', 50), ('Leaf track', 54), ('Steep climb', 26), 'cache', ('Side slope', 50), ('Swamp', 70), ('Roots', 54), ('Rock garden', 54), 'camp',
    ('Steep climb', 27), ('Mud hole', 46), ('Logs', 50), ('Rock steps', 54), 'cache', ('Leaf track', 56), ('Mud hole', 46), ('Steep climb', 28)])
parts, caches, camps = [], [], []
KINDS = ['River', 'Plank bridge', 'River', 'River', 'Plank bridge', 'River', 'Plank bridge', 'River']
taken = []
for i, c in enumerate(cross):
    kind = KINDS[i % 8]; w = 8 if kind == 'Plank bridge' else 13; parts.append([kind, c / 2 - w, c / 2 + w]); taken.append((c / 2 - 34, c / 2 + 34))
items_ = list(WANT); total = sum(24 if isinstance(w, str) else w[1] for w in items_); free = LONG - 130 - sum(b - a for a, b in taken); gap = (free - total) / len(items_)
at_ = 62.
for w in items_:
    size = 24 if isinstance(w, str) else w[1]; at_ += gap
    for a, b in sorted(taken):
        if at_ < b and at_ + size > a: at_ = b
    if at_ + size > LONG - 45: break
    if isinstance(w, str): caches.append(at_ + 12); camps += [at_ + 12] if w == 'camp' else []
    else: parts.append([w[0], at_, at_ + size])
    at_ += size
parts.sort(key=lambda p: p[1])
print('crossings', [c // 2 for c in cross], 'gap', round(gap, 1), 'parts', len(parts), 'caches', [round(c) for c in caches], 'half', 'around', round(np.degrees(end)))

# Heights: along the river it stays with the water, between them hills
level = SEA + 1.4 + (water(tu) - 9 * smooth(FALL - .005, FALL + .005, tu) - SEA) + 9 * smooth(FALL - .14, FALL + .14, tu)
hills = 3.6 * np.sin(m / 71) + 2.2 * np.sin(m / 31 + 2); calm = np.ones(M)
for c in cross: calm *= 1 - np.exp(-((m - c / 2) / 42) ** 4)
calm *= smooth(0, 60, m) * (1 - smooth(LONG - 70, LONG - 30, m)); level += hills * calm
low = SEA + 1.3; level = np.where(level > low + 1, level, low + np.exp(np.minimum(0, level - low - 1)))        # Never below the sea
level += 10 * smooth(LONG - 112, LONG - 32, m)            # Up to the temple
shape = Shape([[n, a / LONG, b / LONG] for n, a, b in parts], [c / LONG for c in camps], LONG, M, [.29, .35, .4, .62, .56])
level, cut = shape.lift(level); within = shape.within
for a, b in shape.part('Swamp'): level -= 1.1 * smooth(a, a + 12, m) * (1 - smooth(b - 12, b, m))
level += within('Roots') * (np.sin(m * 1.7) * .1 + np.sin(m * .83 + 1) * .16)
for a, b in shape.part('River'):            # Not from high above
    c = (a + b) / 2; top = water(np.interp(c, m, tu)) + 1.6; level -= np.maximum(0, level[int(c * 2)] - top) * np.exp(-((m - c) / 26) ** 4)
for a, b in shape.part('River'):
    c = (a + b) / 2; k = np.exp(-((m - c) / 7.5) ** 4); level = level * (1 - k) + (water(np.interp(c, m, tu)) - .52) * k
level = gaussian_filter1d(level, 1.6, mode='nearest')

grid = np.zeros((N, N), bool); ti, tj = ((flat + HALF) * PX).astype(int).clip(0, N - 1).T; grid[tj, ti] = True
index = np.zeros((N, N), int); index[tj, ti] = np.arange(M)
trail, (nj, ni) = distance_transform_edt(~grid, return_indices=True); trail /= PX; near = index[nj, ni]
tangent = np.gradient(flat, axis=0); tangent /= np.hypot(*tangent.T)[:, None]
aside = (X - flat[near, 0]) * -tangent[near, 1] + (Z - flat[near, 1]) * tangent[near, 0]
grid[:] = False; ri, rj = ((river_line + HALF) * PX).astype(int).clip(0, N - 1).T; grid[rj, ri] = True
river = distance_transform_edt(~grid) / PX
U, FAR = angle(X, Z), np.hypot(X, Z); rim = np.arange(0, 2 * np.pi, .06); gap = np.linspace(end + .2, 2 * np.pi - .22, 9)
known = np.vstack([np.column_stack([flat[::14], level[::14]]), np.column_stack([river_line[::12], water(ru[::12]) + 1.2]), np.column_stack([place(gap, 312 + 14 * np.sin(gap * 9)), 9 + 5 * np.sin(gap * 13)])])
cells = np.meshgrid(np.arange(-HALF, HALF + 3, 4.), np.arange(-HALF, HALF + 3, 4.))
body = RBFInterpolator(known[:, :2], known[:, 2], kernel='linear', neighbors=30)(np.column_stack([c.ravel() for c in cells])).reshape(cells[0].shape)
h = map_coordinates(body, [(Z + HALF) / 4, (X + HALF) / 4], order=1, mode='nearest')
wild = smooth(6, 20, trail) * smooth(9, 20, river)
h += wild * (noise(26, 3) * 7 + noise(9, 4) * 2.4 - 2) + smooth(4, 7, trail) * smooth(8, 12, river) * noise(5, 5) * 1.1
h = gaussian_filter(h, 2)
# River bed, with the fall
surface = water(U); bed = surface - 1.25; k = 1 - smooth(4.2, 9.5, river); h = h * (1 - k) + np.minimum(h, bed + smooth(3, 9.5, river) * 2.6) * k
camp = shape.camp; broad = 3 + 4.4 * camp[near]; on = 1 - smooth(broad, broad + 2.6, trail)
tilt = -within('Side slope', 8)[near] * aside * .33; gorge = 3 * cut
under = level[near] + tilt - gorge[near]
h = h * (1 - on) + under * on
# A low wall of earth on the right, but not where it leans that way
wall = (1 - within('Side slope', 6)) * (1 - camp) * (1 - np.minimum(1, cut * 1.5)) * (1 - within('River', 8)) * smooth(20, 40, m) * (1 - smooth(LONG - 50, LONG - 30, m))
narrow = width(m, [caches[i] for i in (1, 3, 5)])[near]; h += .55 * np.exp(-((trail - 4.1 * narrow) / 1.1) ** 2) * wall[near]
END = flat[-1]; plaza = 1 - smooth(12, 17, np.hypot(X - END[0], Z - END[1])); top = level[-30]; h = h * (1 - plaza) + top * plaza
START = flat[14]; yard = 1 - smooth(9, 14, np.hypot(X - START[0], Z - START[1])); h = h * (1 - yard * .9) + level[14] * yard * .9
# The island, as scripts/terrain.py and coast.py left it. Only its open sea is filled: around it, up to its beaches
raw = np.fromfile(f'{WORLD}/terrain/heights.bin', '<u2').reshape(2, 321, 321) / 1000.; first = raw[0] - raw[1] * 1.5
island = map_coordinates(first, [(240 - Z) / 1.5, (240 - X) / 1.5], order=1, mode='constant', cval=-1.5) + 3.3
low = label(island < SEA + .1)[0]; open_ = low == low[4, 4]; shore_in = distance_transform_edt(open_) / PX; behind = distance_transform_edt(~open_) / PX
# The way from the island to the start
road_line = spline([(-224, 53), (-234, 57), (-252, 62), (-270, 63), tuple(START)]); K = len(road_line)
grid[:] = False; ai, aj = ((road_line + HALF) * PX).astype(int).clip(0, N - 1).T; grid[aj, ai] = True
road, (oj, oi) = distance_transform_edt(~grid, return_indices=True); road /= PX; index[aj, ai] = np.arange(K); nearest = index[oj, oi]
# Beaches where they meet, a few lagoons between them, and cliffs or sand to the sea outside
k = smooth(1, 24, shore_in); h = (SEA + .7 + noise(14, 41) * .5) * (1 - k) + np.maximum(h, SEA + 1) * k * (1 - (1 - smooth(6, 10, river))) + np.minimum(h, 99) * k * (1 - smooth(6, 10, river))
pool = smooth(.62, .74, noise(30, 42)) * smooth(26, 14, shore_in) * smooth(2, 6, shore_in) * smooth(12, 20, np.minimum(trail, road)); h = h * (1 - pool) + 1.9 * pool
shore = 397 + 9 * noise(40, 21) + 3 * noise(9, 22) - 24 * noise(60, 31) * smooth(24, 44, np.minimum(trail, road)); c = smooth(shore - 9, shore + 8, FAR); h = h * (1 - c) + 1.8 * c
way_up = gaussian_filter1d(h[aj, ai], 24, mode='nearest'); k = smooth(0, 120, np.arange(K)); way_up = (SEA + .8) * (1 - k) + np.maximum(way_up, SEA + .8) * k
k = (1 - smooth(3.2, 8.5 + 2 * noise(9, 23), road)) * smooth(5, 9, trail); h = h * (1 - k) + way_up[nearest] * k
# The railway stays free
rails = np.array([p[:3] for p in json.load(open(f'{HERE}/../sources/data/track.json'))]); grid[:] = False; ri, rj = ((np.column_stack([120 - rails[:, 0], -rails[:, 1]]) + HALF) * PX).astype(int).clip(0, N - 1).T; grid[rj, ri] = True
line, (oj, oi) = distance_transform_edt(~grid, return_indices=True); index[rj, ri] = np.arange(len(rails)); k = 1 - smooth(4, 11, line / PX); h = np.where(k > 0, np.minimum(h, (rails[index[oj, oi], 2] + 3.05) * k + 99 * (1 - k) ** 3 + h * 0), h)
# Below the ground of the island where that is land
h = np.where(open_, h, np.where(behind < 4, np.minimum(island - .35, SEA + .4), .3)); land = open_ & (h > SEA)
h = np.where(FAR > 416, 1.8, h); h = np.clip(h, .3, 110)
os.makedirs(f'{WORLD}/amazon', exist_ok=True)
cell = np.linspace(0, N - 1, R); gj, gi = np.meshgrid((np.arange(R) * 1.5) * PX - .5, (np.arange(R) * 1.5) * PX - .5, indexing='ij')
H = map_coordinates(h, [gj, gi], order=1, mode='nearest'); ((H + 10) * 500 + .5).astype('<u2').tofile(f'{WORLD}/amazon/heights.bin')
def at(a, x, z): return float(a[int(np.clip((z + HALF) * PX, 0, N - 1)), int(np.clip((x + HALF) * PX, 0, N - 1))])

# The jungle
wood = np.random.default_rng(77); taken = np.zeros((N, N), bool); plants = {}
gy, gx = np.gradient(gaussian_filter(h, 2) * PX); steep = np.hypot(gx, gy)
bridge_room = cut[near] * (trail < 7); camp_room = camp[near] * (trail < 9)
def put(kind, x, z, rot, scale): plants.setdefault(kind, []).append([round(float(x), 1), round(float(z), 1), round(float(rot) % 6.283, 2), round(float(scale), 2)])
def forest(kind, count, gap, clear, lo, hi, most=1.5, far=99, wet=8.6, belt=None):
    done = tries = 0; r = int(gap * PX)
    while done < count and tries < count * 200:
        tries += 1
        if belt and wood.random() < belt:
            k = int(wood.integers(20, M - 60)); side = wood.choice([-1, 1]) * wood.uniform(clear, clear + 9); x, z = flat[k, 0] - tangent[k, 1] * side, flat[k, 1] + tangent[k, 0] * side
        else: x, z = wood.uniform(-405, 405, 2)
        if not 236 < np.hypot(x, z) < 404 or at(shore_in, x, z) < 7: continue
        t = at(trail, x, z)
        if t < clear or t > far or at(road, x, z) < 5.5 or at(h, x, z) < SEA + .5 or at(river, x, z) < wet or at(steep, x, z) > most or at(camp_room, x, z) > .3 or at(bridge_room, x, z) > .2 or np.hypot(x - END[0], z - END[1]) < 17 or np.hypot(x - START[0], z - START[1]) < 11: continue
        i, j = int((x + HALF) * PX), int((z + HALF) * PX)
        if taken[max(0, j - r):j + r + 1, max(0, i - r):i + r + 1].any(): continue
        taken[j, i] = True; put(kind, x, z, wood.uniform(0, 6.28), wood.uniform(lo, hi)); done += 1
    return done
print([ (k, forest(k, *q)) for k, q in (('kapok', (190, 6, 6.4, .8, 1.25)), ('jungle', (1150, 2.4, 5, .75, 1.35, 2, 99, 8.6, .45)), ('acai', (540, 1.6, 4.7, .8, 1.3, 1.6, 99, 6.5, .4)), ('banana', (330, 1.3, 4.3, .8, 1.35, 1.4, 60, 5.6, .7)), ('bamboo', (90, 2, 5, .8, 1.3, 1.2, 40, 8, .7)),
    ('bush', (620, 1.2, 4.6, .8, 1.7, 2.5, 60, 6.5, .7)), ('fern', (900, .8, 3.8, .8, 1.6, 2.5, 40, 5.4, .8)), ('heliconia', (260, .8, 3.9, .8, 1.3, 2, 30, 5.4, .85)), ('boulder', (170, 1.6, 4.6, .6, 1.6, 4, 99, 4.6, .4)), ('mound', (40, 1.6, 4.6, .8, 1.3, 1, 30, 9, .8)), ('mushroom', (120, .7, 3.7, .8, 1.5, 1.5, 14, 6, .95)), ('trunk', (60, 2.4, 5.2, .8, 1.1, .8, 30, 9, .8)))])
def beside(q, side=0):
    k = int(np.clip(q * 2, 0, M - 1)); return flat[k, 0] - tangent[k, 1] * side, flat[k, 1] + tangent[k, 0] * side, float(np.arctan2(-tangent[k, 1], tangent[k, 0]))
def lay(kind, q, side=0, turn=0, scale=1): x, z, a = beside(q, side); put(kind, x, z, a + turn, scale)
u = wood.uniform
for a, b in shape.part('Logs'):
    for k, q in enumerate(np.linspace(a, b, 8)): lay('log', q, u(-.5, .5), u(-.14, .14), (.8, 1, .85, 1.1)[k % 4])
for a, b in shape.part('Rock garden'):
    for q in np.arange(a, b, 2.6): s_ = u(-2.8, 2.8); lay('stone', q, s_, u(0, 6), u(.7, 1.2)); lay('stone', q + 1.2, -s_ * .8 + u(-.7, .7), u(0, 6), u(.5, .95))
for a, b in shape.part('Rock steps'):
    for q in np.arange(a + 2, b - 5, 8.5):
        for s_ in (-2.6, -1, .7, 2.4): lay('stone', q + 1.4 + u(-.5, .5), s_ + u(-.4, .4), u(0, 6), u(.35, .65))
for n, k in (('Mud', 'puddle'), ('Mud hole', 'puddle')):
    for a, b in shape.part(n):
        for q in np.arange(a + 2, b, 4.2): lay(k, q, u(-1, 1), u(-.4, .4), u(.9, 1.25))
for a, b in shape.part('Leaf track'):
    for q in np.arange(a, b, 2.2): lay('leaves', q, u(-2.4, 2.4), u(0, 6), u(.8, 1.4))
for a, b in shape.part('Roots'):
    for q in np.arange(a, b, 2.4): lay('roots', q, u(-1.8, 1.8), u(-.7, .7), u(1, 1.7))
for a, b in shape.part('River'):
    for q in np.arange(a + 3, b - 2, 2.4): lay('stone', q, u(-2.9, 2.9), u(0, 6), u(.35, .6))
for q in shape.bridges: lay('bridge', q)
for q in caches: lay('trailGate', q); lay('fuelCache', q + 4)
clear = lambda q, r: min([abs(q - c) for c in [*shape.bridges, *caches]] + [99]) > r
for i, q in enumerate(np.arange(14, LONG - 24, 26)):
    if clear(q, 8): lay('marker', q, 3.7 * (1 if i % 2 else -1))
for q in np.arange(30, LONG - 30, 9):
    if clear(q, 8): lay('roots', q, wood.choice([-1, 1]) * u(2.6, 3.8), u(0, 6), u(.8, 1.2))
# Lianas over the way, and the old stones of the people who lived here
for q in np.arange(120, LONG - 60, 88):
    if clear(q + 9, 14) and not any(a - 6 < q + 9 < b + 6 for a, b in shape.part('River')): lay('liana', q + 9, 0, 0, u(.95, 1.1))
for q in np.arange(LONG * .55, LONG - 40, 105):
    if clear(q, 10): lay('idol', q, wood.choice([-1, 1]) * 5.4, 0, u(.9, 1.3))
for c in camps:
    for s_, turn in ((7, 0), (-7.4, np.pi)): lay('hut', c - 1, s_, turn, 1)
    lay('campfire', c + 6, 5.6, 0, .8); lay('canoe', c - 8, -5.6, .4, 1)
# On the water
lily = 0
while lily < 110:
    k = int(wood.integers(20, len(river_line) - 90)); way_ = river_line[k + 1] - river_line[k]; way_ /= np.hypot(*way_); side = wood.choice([-1, 1]) * u(1.5, 3.8); x, z = river_line[k] + np.array([-way_[1], way_[0]]) * side
    if abs(ru[k] - FALL) > .035 and at(trail, x, z) > 6.5: put('lily', x, z, u(0, 6), u(.6, 1.35)); lily += 1
anchors = []
for kind in ('kapok', 'jungle', 'acai', 'boulder', 'mound'):
    for x, z, _, k in plants[kind]:
        if 3.4 < at(trail, x, z) < 9.5 and (kind != 'boulder' or k > .9): anchors.append([round(float(near[int((z + HALF) * PX), int((x + HALF) * PX)]) / 2, 1), x, z])
anchors.sort()
stages_at = [0, *[caches[i] for i in (1, 3, 5)], LONG]; names = ['River bank', 'Deep jungle', 'Waterfall', 'Lost temple']
steps = np.arange(0, M, 6)
data = {'points': [[round(float(flat[i, 0]), 2), round(float(flat[i, 1]), 2), round(float(level[i] if m[i] < LONG - 14 else top), 2)] for i in steps], 'length': LONG - 1, 'parts': [[n, round(a, 1), round(b, 1)] for n, a, b in parts],
    'camps': [round(c, 1) for c in camps], 'checks': [round(c, 1) for c in caches], 'stages': [[n, round(a, 1), round(b if b < LONG else LONG - 1, 1)] for n, a, b in zip(names, stages_at, stages_at[1:])],
    'river': [[round(float(x), 1), round(float(z), 1), round(float(water(q)), 2)] for q in np.sort(np.concatenate([np.arange(.3, end - .02, .0095), FALL + np.array([-.008, -.005, -.002, .001, .004, .007])]))[::-1] for x, z in place(np.array([q]), river_r(np.array([q])))], 'fall': [round(float(v), 1) for v in place(np.array([FALL]), river_r(np.array([FALL])))[0]],
    'end': [round(float(END[0]), 1), round(float(END[1]), 1), round(float(top), 2), round(float(np.arctan2(-tangent[-30, 1], tangent[-30, 0])), 2)], 'anchors': anchors, 'plants': plants}
json.dump(data, open(f'{HERE}/../sources/data/amazon.json', 'w'), separators=(',', ':'))

# Metres to the middle of the trail (0 to 8), for the ruts
import io
Image.fromarray(np.clip(gaussian_filter(trail / narrow, .8) / 8 * 255, 0, 255).astype('u1')).save(f'{WORLD}/amazon/trail.png', optimize=True); print('trail', os.path.getsize(f'{WORLD}/amazon/trail.png') // 1024, 'KB', N)
# The big map: the island in the middle, the jungle around it. By day and by night, and a small one of the jungle alone
col = lambda *c: np.array(c, float); wide = lambda a: a[..., None]
patch = wide(noise(20, 8)); out = col(70, 128, 58) * (1 - patch) + col(116, 156, 58) * patch
gy, gx = np.gradient(gaussian_filter(h, 1.5) * PX * .5); out = out * wide(np.clip(1 + (gx + gy) * .35, .6, 1.25))
im = Image.new('L', (N, N)); d = ImageDraw.Draw(im)
for kind, r in (('jungle', 5), ('kapok', 9), ('acai', 3)):
    for x, z, _, k in plants[kind]: a, b = (x + HALF) * PX, (z + HALF) * PX; d.ellipse([a - r * k, b - r * k, a + r * k, b + r * k], fill=170 if kind != 'kapok' else 255)
t = wide(np.array(im.filter(ImageFilter.GaussianBlur(.8)))) / 255; out = out * (1 - t * .45) + col(38, 92, 54) * t * .45
w = wide(np.maximum(smooth(SEA + 2.2, SEA + .9, h), smooth(13, 6, shore_in + noise(9, 25) * 6))) * wide(smooth(4, 6, river)); out = out * (1 - w) + col(236, 160, 90) * w
w = wide(1 - smooth(2.2, 3.6, road + noise(9, 24))); out = out * (1 - w) + col(190, 142, 110) * w
w = wide(1 - smooth(4, 5.6, river)); out = out * (1 - w) + col(64, 178, 170) * w
w = wide(1 - smooth(1.9, 3.1, trail)); out = out * (1 - w) + col(214, 134, 84) * w
deep = lambda name: np.array(Image.open(f'{WORLD}/ui/map/map-{name}.webp').convert('RGB').getpixel((8, 8)), float)
pair = lambda name: np.array(Image.open(f'{HERE}/map-{name}-base.webp').convert('RGB').resize((256, 256), Image.BOX)).astype(float).reshape(-1, 3)
curved = lambda c: np.concatenate([c, c ** 2 / 255, np.ones(c.shape[:-1] + (1,)) * 255], -1); NIGHT = np.linalg.lstsq(curved(pair('day')), pair('night'), rcond=None)[0]
sea = open_ & (h < SEA - .15) & ((river > 6) | (FAR > shore - 6)); d = distance_transform_edt(sea) / PX; near_, far_ = wide(smooth(0, 2, d)), wide(smooth(2, 9, d))
k = 480 * PX; at_ = int((SIZE - 480) / 2 * PX); k = int(k); mask = np.maximum(smooth(-.6, .8, distance_transform_edt(~open_) / PX - distance_transform_edt(open_) / PX), smooth(2, 1.2, line / PX))[::-1, ::-1][..., None]
for name in ('day', 'night'):
    im = out * (1 - near_) + col(88, 178, 168) * near_
    if name == 'night': im = np.clip(curved(np.clip(im, 0, 255)) @ NIGHT, 0, 255)
    im = (im * (1 - far_) + deep(name) * far_)[::-1, ::-1]; home = im.copy(); home[at_:at_ + k, at_:at_ + k] = np.array(Image.open(f'{WORLD}/ui/map/map-{name}.webp').convert('RGB').resize((k, k), Image.LANCZOS))
    im = np.clip(im * (1 - mask) + home * mask, 0, 255).astype(np.uint8); Image.fromarray(im).resize((1920, 1920), Image.LANCZOS).save(f'{WORLD}/ui/map/world-{name}.webp', quality=84)
    if name == 'day': Image.fromarray(im).resize((960, 960), Image.LANCZOS).save(f'{WORLD}/ui/map/amazon.webp', quality=84)
g = np.gradient(level, .5)
for n, a, b in parts: q = slice(int(a * 2), int(b * 2)); print(f'{n:13}{a:7.0f}-{b:<6.0f} up {g[q].max():.2f} down {g[q].min():.2f}')
print('height', level.min(), level.max(), 'anchors', len(anchors), 'gap', max(np.diff([a[0] for a in anchors])), 'plants', sum(map(len, plants.values())))
