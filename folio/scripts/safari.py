"""Builds the Safari, the third map of the off-road game: seven kilometres through a ring of Africa around the jungle, with a wide river between them.

    python3 folio/scripts/safari.py          needs numpy, scipy and Pillow

Run it after amazon.py. Writes world/safari/heights.bin (736 x 736 uint16, row = z, height + 10 metres, x 500), world/safari/trail.png and soils.png, the pictures of the whole map (world/ui/map/whole-*.webp)
and sources/data/safari.json: the trail, the water holes, the plants and what a winch can hold on to. The middle of the island is 0, 0, and x and z are turned round in the game.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates, zoom
from scipy.interpolate import RBFInterpolator
from offroad import Shape, smooth, width
from route import even, grow, length, trim

HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'
LONG, SIZE, R = 7000, 1102.5, 736
INNER, OUTER = 408, 540                 # Shores of the ring
N = 2205; PX = N / SIZE; HALF = SIZE / 2; SEA = 3.
line_ = (np.arange(N) + .5) / PX - HALF; X, Z = np.meshgrid(line_, line_); FAR = np.hypot(X, Z)
def noise(cell, seed, n=N):
    r = np.random.default_rng(seed); k = int(SIZE / cell) + 4
    return np.clip(zoom(r.random((k, k)), n / (k - 3), order=3)[:n, :n], 0, 1)
def value_at(a, x, z): return float(a[int(np.clip((z + HALF) * PX, 0, N - 1)), int(np.clip((x + HALF) * PX, 0, N - 1))])
def pick(a, p): return map_coordinates(a, [(p[:, 1] + HALF) * PX - .5, (p[:, 0] + HALF) * PX - .5], order=1, mode='nearest')

q = trim(grow(1, LONG=10400, GAP=32, rounds=1000)); q = even(q, round(length(q)))[330:][:LONG + 6]; s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); print('route', round(s[-1]))
m = np.arange(0, LONG, .5); flat = np.column_stack([gaussian_filter1d(np.interp(m, s, q[:, k]), 5, mode='nearest') for k in range(2)]); M = len(m)
tangent = np.gradient(flat, axis=0); tangent /= np.hypot(*tangent.T)[:, None]
grid = np.zeros((N, N), bool); ti, tj = ((flat + HALF) * PX).astype(int).clip(0, N - 1).T; grid[tj, ti] = True
index = np.zeros((N, N), int); index[tj, ti] = np.arange(M)
trail, (nj, ni) = distance_transform_edt(~grid, return_indices=True); trail /= PX; near = index[nj, ni]

# What waits on the way. Every stage has a list of its own, and each is worse than the one before
STAGES = [('Grass plains', 0, 1560), ('Water holes', 1560, 3330), ('Sand sea', 3330, 5210), ('Old caves', 5210, LONG)]
WANT = [
    [('Ruts', 44), ('Sand', 46), ('Logs', 34), ('Mud', 36), 'cache', ('Steep climb', 22), ('Rock garden', 34), ('River', 28), ('Sand', 50), 'cache', ('Ruts', 46), ('Side slope', 40), ('Steep climb', 24), ('Mud hole', 34), 'camp'],
    [('Mud hole', 40), ('River', 30), ('Logs', 42), ('Swamp', 56), 'cache', ('Steep climb', 25), ('Mud', 50), ('Rock steps', 42), ('River', 32), 'cache', ('Swamp', 64), ('Side slope', 48), ('Mud hole', 46), ('Plank bridge', 16), 'cache', ('Steep climb', 26), ('River', 34), ('Rock garden', 46), ('Swamp', 66), 'camp'],
    [('Sand', 60), ('Deep sand', 50), ('Steep climb', 27), ('Side slope', 54), 'cache', ('Deep sand', 62), ('Steep climb', 28), ('Sand', 70), ('Ruts', 50), 'cache', ('Side slope', 58), ('Deep sand', 70), ('Steep climb', 29), ('Rock steps', 46), 'cache', ('Deep sand', 76), ('Side slope', 58), ('Steep climb', 30), ('Deep sand', 74), 'camp'],
    [('Rock garden', 58), ('Steep climb', 30), ('Rock steps', 58), ('Deep sand', 60), 'cache', ('Side slope', 56), ('Mud hole', 52), ('Steep climb', 31), ('Rock garden', 64), 'cache', ('Plank bridge', 16), ('Rock steps', 64), ('Deep sand', 66), ('Steep climb', 32), 'cache', ('Side slope', 60), ('Rock garden', 66), ('River', 36), ('Rock steps', 66), 'cache', ('Deep sand', 60), ('Steep climb', 33)]]
parts, caches, camps, extras = [], [], [], []
EXTRA = iter(['Cross axle', 'Crest', 'Rock slabs'] * 8)
for (name, a, b), want in zip(STAGES, WANT):
    first, last = a + (55 if a == 0 else 16), b - (70 if b == LONG else 0)
    gap = (last - first - sum(24 if isinstance(w, str) else w[1] for w in want)) / len(want); at_ = first
    for k, w in enumerate(want):
        size = 24 if isinstance(w, str) else w[1]; here = at_ + gap * (.5 if k == 0 else 1)
        if k % 4 == 2 and gap > 26: e = at_ + gap / 2 - (0 if k else gap / 4); extras.append([next(EXTRA), round(e - 10), round(e + 10)])
        if isinstance(w, str): caches.append(here + 12); camps += [here + 12] if w == 'camp' else []
        else: parts.append([w[0], here, here + size])
        at_ = here + size
    print(name, 'gap', round(gap, 1))
borders = camps[:3]
stages = [[n, round(a, 1), round(b, 1)] for (n, _, _), a, b in zip(STAGES, [0, *borders], [*borders, LONG - 1])]

# Which land it is: 0 grass, 1 wet, 2 sand, 3 rock. Softly from one to the next
at_stage = np.interp(m, np.concatenate([[c - 45, c + 45] for c in borders]), [0, 1, 1, 2, 2, 3]); land = gaussian_filter(at_stage[near], 9); share = lambda k: np.clip(1 - np.abs(land - k), 0, 1)
grass, wet, sand, rock = (share(k) for k in range(4))
wind = np.radians(35); across = X * np.cos(wind) + Z * np.sin(wind) + 26 * noise(70, 11); wave = (across / 47) % 1; dune = np.where(wave < .7, wave / .7, (1 - wave) / .3); dune = gaussian_filter(dune, 3) * (.45 + .9 * noise(60, 12))
# The mountain stands where the ring is closed, between the end and the start
END = flat[-16]; gap = np.degrees(np.arctan2(flat[0, 1] + END[1], flat[0, 0] + END[0])); to = 474 * np.array([np.cos(np.radians(gap)), np.sin(np.radians(gap))]) - END; inward = to / np.hypot(*to); HILL = END + inward * 72
print('hill', HILL.round(), 'free', np.hypot(*(flat - HILL).T).min().round(), 'gap', to.round())
hill = smooth(84, 26, np.hypot(X - HILL[0], Z - HILL[1]) + 9 * noise(22, 13) - 4)
body = SEA + 3.2 + grass * (4.5 * noise(75, 1) + 1.5 * noise(28, 2)) + wet * (1.6 * noise(80, 3) + .8 * noise(26, 4)) + sand * (3 + 9 * dune) + rock * (7 + 15 * noise(66, 5))
level = gaussian_filter1d(pick(body, flat), 9, mode='nearest')
level += 9 * smooth(LONG - 160, LONG - 40, m)
shape = Shape([[n, a / LONG, b / LONG] for n, a, b in parts], [c / LONG for c in camps], LONG, M, [.27, .3, .36, .4, .43, .46, .5, .54, .55, .58, .6, .61, .62])
level, cut = shape.lift(level); within = shape.within
for a, b in shape.part('Swamp'): level -= 1.1 * smooth(a, a + 12, m) * (1 - smooth(b - 12, b, m))
for n in ('Deep sand', 'Sand'):
    for a, b in shape.part(n): level += (.32 if n == 'Deep sand' else .14) * np.sin((m - a) * .74) * smooth(a, a + 6, m) * (1 - smooth(b - 6, b, m))
pools = []
for a, b in shape.part('River'):
    c = (a + b) / 2; i = int(c * 2); low = level[max(0, i - 40):i + 40].min() - .9; k = np.exp(-((m - c) / 9.5) ** 4); level = level * (1 - k) + (low - .55) * k; pools.append([*flat[i], low, (b - a) / 2 + 3.5])
# No climb is steeper than a car can get up in its lowest gear
most = np.interp(m, [0, *borders, LONG], [.36, .44, .54, .58, .62]) / 2
for i in range(1, M): level[i] = min(level[i], level[i - 1] + most[i])
for i in range(M - 2, -1, -1): level[i] = min(level[i], level[i + 1] + most[i] * 1.15)
level = gaussian_filter1d(level, 1.6, mode='nearest'); low = SEA + 1.2; level = np.where(level > low + 1, level, low + np.exp(np.minimum(0, level - low - 1)))

# The land follows the trail, and rises between the lanes
known = flat[::10]; lift = (level - pick(body, flat))[::10]; cells = np.meshgrid(np.arange(-HALF, HALF + 7, 7.), np.arange(-HALF, HALF + 7, 7.)); ring = np.abs(np.hypot(*cells) - 474) < 82; more = np.zeros(cells[0].shape)
more[ring] = RBFInterpolator(known, lift, kernel='linear', neighbors=24)(np.column_stack([c[ring] for c in cells]))
h = body + map_coordinates(more, [(Z + HALF) / 7, (X + HALF) / 7], order=1, mode='nearest') * smooth(42, 14, trail)
wild = smooth(5.5, 15, trail)
h += wild * (grass * (2.4 * noise(17, 6)) + wet * 1.2 * noise(16, 7) + sand * (6 * dune + 2 * noise(20, 8)))
cliff = smooth(.3, .62, noise(24, 9)); h += rock * (1 - hill) * cliff * (smooth(6, 9.5, trail) * (4.5 + 5 * noise(15, 10)) + smooth(10, 13, trail) * 4)
# The mountain in the middle: steps of rock
peak = 62 * hill ** .8 + 7 * noise(12, 14) * hill; step = 5.5; t = peak / step; peak = step * (np.floor(t) + smooth(.35, .8, t % 1)); h += peak * smooth(5.5, 13, trail)
h = gaussian_filter(h, 1.6) * (1 - rock * .6) + h * rock * .6
# Water holes in the free places between the lanes
room = np.where((wet > .8) & (FAR < OUTER - 26) & (FAR > INNER + 24), trail, 0)
for _ in range(7):
    j, i = np.unravel_index(room.argmax(), room.shape); d = room[j, i]
    if d < 14: break
    x, z = X[j, i], Z[j, i]; e = np.hypot(flat[:, 0] - x, flat[:, 1] - z); pools.append([x, z, float(level[e < d + 12].min()) - 1.1, min(15, d - 6)]); room[np.hypot(X - x, Z - z) < 48] = 0
# The last river comes over a cliff, on the side with more room
fx, fz, fy, fr = [p for p in pools if p[3] > 16][-1]; turn = max(np.arange(0, 6.28, .1), key=lambda a: min(value_at(trail, fx + np.cos(a) * d, fz + np.sin(a) * d) for d in (fr + 3, fr + 10, fr + 16)) if INNER + 14 < np.hypot(fx + np.cos(a) * (fr + 8), fz + np.sin(a) * (fr + 8)) < OUTER - 14 else -1)
out = (X - fx) * np.cos(turn) + (Z - fz) * np.sin(turn); aside = -(X - fx) * np.sin(turn) + (Z - fz) * np.cos(turn); face = fr + 1.5 + aside ** 2 * .012 + 1.6 * noise(9, 31)
FALL = [fx + np.cos(turn) * (fr + 1.2), fz + np.sin(turn) * (fr + 1.2), fy, turn, 15.]; cliff_ = smooth(face - .2, face + 2.4, out) * smooth(face + 26, face + 12, out) * smooth(24, 12, np.abs(aside)) * smooth(4.5, 9, trail)
water = np.full((N, N), 99.); surface = np.full((N, N), -99.)
for x, z, y, r in pools:
    e = (np.hypot(X - x, Z - z) + 3 * noise(9, int(abs(x)) + 50) - 1.5) / r; d = (e - 1) * r
    k = 1 - smooth(-1, 7, d); h = h * (1 - k) + np.where(d < 0, y - 1.5 * smooth(0, -5, d) - .1, np.maximum(np.minimum(h, y + 1 + d * .5), y + .1 + d * .14)) * k
    surface = np.where(d < water, y, surface); water = np.minimum(water, d)
h = np.maximum(h, (fy + 15.2 - 1.6 * smooth(3.5, 1.5, np.abs(aside)) + 2 * noise(11, 33)) * cliff_ + h * (1 - cliff_))
camp = shape.camp; broad = 3 + 4.4 * camp[near]; on = 1 - smooth(broad, broad + 2.8, trail)
aside = (X - flat[near, 0]) * -tangent[near, 1] + (Z - flat[near, 1]) * tangent[near, 0]
tilt = -within('Side slope', 8)[near] * aside * (.24 + .13 * near / M); gorge = 3 * cut
h = h * (1 - on) + (level[near] + tilt - gorge[near]) * on
wall = (1 - within('Side slope', 6)) * (1 - camp) * (1 - np.minimum(1, cut * 1.5)) * (1 - within('River', 8)) * smooth(20, 40, m) * (1 - smooth(LONG - 60, LONG - 36, m))
narrow = width(m, borders)[near]; h += .55 * np.exp(-((trail - 4.1 * narrow) / 1.1) ** 2) * wall[near]
# The place in front of the caves, cut into the mountain
CAVE = END + inward * 14.5; top = float(level[-40]); e = np.hypot(X - CAVE[0], Z - CAVE[1])
k = 1 - smooth(16.5, 20, e); h = h * (1 - k) + top * k
START = flat[14]; k = (1 - smooth(9, 14, np.hypot(X - START[0], Z - START[1]))) * .9; h = h * (1 - k) + level[14] * k
# The coast: beaches, and cliffs outside in the land of rock
away = FAR + 9 * noise(40, 21) - 4.5; coast = np.maximum(INNER - away, away - OUTER); steep_ = rock * smooth(474, 500, FAR)
c = smooth(-13 + 9 * steep_, 6 - 3 * steep_, coast); h = np.maximum(h, SEA + .8) * (1 - c) + 1.7 * c
h = np.where(FAR < 396, np.minimum(h, 1.7), h); h = np.where(FAR < 385, .3, h); h = np.clip(h, .3, 110)
os.makedirs(f'{WORLD}/safari', exist_ok=True)
gj, gi = np.meshgrid((np.arange(R) * 1.5) * PX - .5, (np.arange(R) * 1.5) * PX - .5, indexing='ij')
H = map_coordinates(h, [gj, gi], order=1, mode='nearest'); ((H + 10) * 500 + .5).astype('<u2').tofile(f'{WORLD}/safari/heights.bin')
# What the ground is made of, for the colours: rock, sand, grass
small = lambda a: map_coordinates(a, [gj, gi], order=1, mode='nearest')
Image.fromarray(np.dstack([np.clip(small(a) * 255, 0, 255).astype('u1') for a in (np.maximum(rock, smooth(.02, .2, hill)), sand, wet)])).save(f'{WORLD}/safari/soils.png', optimize=True)

# Plants
wood = np.random.default_rng(78); taken = np.zeros((N, N), bool); plants = {}
gy, gx = np.gradient(gaussian_filter(h, 2) * PX); steep = np.hypot(gx, gy); camp_room = camp[near] * (trail < 9); bridge_room = cut[near] * (trail < 7)
def put(kind, x, z, rot, scale): plants.setdefault(kind, []).append([round(float(x), 1), round(float(z), 1), round(float(rot) % 6.283, 2), round(float(scale), 2)])
def forest(kind, count, gap, clear, lo, hi, where, most=1.1, far=99, dry=3., belt=0.):
    done = tries = 0; r = int(gap * PX)
    while done < count and tries < count * 160:
        tries += 1
        if wood.random() < belt:
            k = int(wood.integers(20, M - 60)); side = wood.choice([-1, 1]) * wood.uniform(clear, clear + 8); x, z = flat[k, 0] - tangent[k, 1] * side, flat[k, 1] + tangent[k, 0] * side
        else: a, k = wood.uniform(0, 6.283), wood.uniform(INNER, OUTER); x, z = k * np.cos(a), k * np.sin(a)
        t = value_at(trail, x, z)
        if value_at(coast, x, z) > -14 or t < clear or t > far or wood.random() > value_at(where, x, z) or value_at(water, x, z) < dry or value_at(steep, x, z) > most or value_at(camp_room, x, z) > .3 or value_at(bridge_room, x, z) > .2 or np.hypot(x - CAVE[0], z - CAVE[1]) < 24 or np.hypot(x - START[0], z - START[1]) < 11: continue
        i, j = int((x + HALF) * PX), int((z + HALF) * PX)
        if taken[max(0, j - r):j + r + 1, max(0, i - r):i + r + 1].any(): continue
        taken[j, i] = True; put(kind, x, z, wood.uniform(0, 6.28), wood.uniform(lo, hi)); done += 1
    return done
green, bare = np.clip(grass + wet, 0, 1) * (1 - hill), np.clip(1 - hill * 1.5, 0, 1); moist = smooth(22, 5, water)
print([(k, forest(k, *q)) for k, q in (
    ('baobab', (26, 14, 8.5, .8, 1.25, green * .9 + .1 * rock)), ('acacia', (250, 6, 5.6, .75, 1.3, green, 1.1, 99, 4, .45)), ('kopje', (46, 9, 8, .7, 1.3, rock * .9 + grass * .35 + .1 * wet, 3, 99, 6, .3)), ('doum', (52, 3, 5.4, .8, 1.25, moist, 1, 99, 1.5, .2)), ('euphorbia', (60, 4, 5, .8, 1.3, rock + .25 * grass, 1.6, 99, 4, .5)),
    ('deadtree', (74, 5, 5.2, .8, 1.3, np.clip(sand * .8 + rock + .2, 0, 1), 1.2, 99, 4, .6)), ('mound', (90, 3, 4.8, .7, 1.5, np.clip(grass + .25 * wet + .15 * rock, 0, 1), .9, 60, 5, .5)), ('thorn', (420, 1.6, 4.6, .7, 1.5, np.clip(green + .5 * rock + .06, 0, 1), 1.4, 60, 3, .6)), ('drygrass', (900, .9, 4.0, .7, 1.5, np.clip(green + .3 * rock + .12 * sand, 0, 1), 1.4, 34, 1.5, .7)),
    ('reeds', (240, .8, 4.6, .8, 1.4, smooth(5, 2, water), 1.5, 99, .3, 0)), ('aloe', (190, 1.1, 4.1, .8, 1.6, np.clip(rock + .3 * grass + .1, 0, 1), 1.7, 30, 3, .7)), ('boulder', (260, 1.6, 4.7, .5, 1.6, np.clip(rock + .25 * grass + .12 * sand + hill, 0, 1), 9, 99, 3, .5)), ('stone', (170, 1.1, 4.4, .6, 1.4, np.clip(rock + .3, 0, 1), 9, 24, 3, .8)),
    ('scree', (170, 1.5, 4.5, .8, 1.5, rock, 9, 26, 3, .6)), ('pebbles', (240, 1, 4, .8, 1.6, bare, 9, 16, 1, .8)), ('bones', (30, 6, 4.6, .8, 1.2, np.clip(sand + .5 * rock + .3 * grass, 0, 1), .8, 16, 5, .9)), ('skull', (46, 4, 4.2, .8, 1.2, np.clip(sand + .5, 0, 1), .8, 12, 4, .95)), ('tumble', (60, 3, 4.6, .7, 1.3, sand, 1, 40, 4, .7)))])
def beside(q, side=0):
    k = int(np.clip(q * 2, 0, M - 1)); return flat[k, 0] - tangent[k, 1] * side, flat[k, 1] + tangent[k, 0] * side, float(np.arctan2(-tangent[k, 1], tangent[k, 0]))
def lay(kind, q, side=0, turn=0, scale=1): x, z, a = beside(q, side); put(kind, x, z, a + turn, scale)
u = wood.uniform
for a, b in shape.part('Logs'):
    for k, q in enumerate(np.linspace(a, b, 8)): lay('log', q, u(-.5, .5), u(-.14, .14), (.8, 1, .85, 1.1)[k % 4])
for a, b in shape.part('Rock garden'):
    big = .1 * a / LONG
    for q in np.arange(a, b, 2.6): s_ = u(-2.8, 2.8); lay('stone', q, s_, u(0, 6), u(.7, 1.15) + big); lay('stone', q + 1.2, -s_ * .8 + u(-.7, .7), u(0, 6), u(.5, .95) + big)
for a, b in shape.part('Rock steps'):
    for q in np.arange(a + 2, b - 5, 8.5):
        for s_ in (-2.6, -1, .7, 2.4): lay('stone', q + 1.4 + u(-.5, .5), s_ + u(-.4, .4), u(0, 6), u(.35, .65))
for a, b in shape.part('River'):
    for q in np.arange(a + 5, b - 4, 2.4): lay('stone', q, u(-2.9, 2.9), u(0, 6), u(.35, .6))
for q in shape.bridges: lay('bridge', q)
for q in caches: lay('trailGate', q); lay('fuelCache', q + 4)
clear = lambda q, r: min([abs(q - c) for c in [*shape.bridges, *caches]] + [99]) > r
for i, q in enumerate(np.arange(14, LONG - 34, 26)):
    if clear(q, 8): lay('marker', q, 3.7 * (1 if i % 2 else -1))
for c in camps:
    lay('tent', c - 2, 7.4, 0, 1); lay('tent', c + 6, 8.4, .5, .8); lay('tower', c - 9, -8.6, 0, 1); lay('boma', c + 3, -8, np.pi, 1); lay('table', c - 6, 5.6, .6, 1)
    lay('campfire', c + 2, 5.6, 0, .8); lay('pots', c - 7, -5.4, .4, 1)
anchors = []
for kind in ('baobab', 'acacia', 'doum', 'deadtree', 'euphorbia', 'kopje', 'boulder', 'mound'):
    for x, z, _, k in plants[kind]:
        if 3.4 < value_at(trail, x, z) < 9.8 and (kind != 'boulder' or k > .85): anchors.append([round(float(near[int((z + HALF) * PX), int((x + HALF) * PX)]) / 2, 1), x, z])
anchors.sort()
# Nowhere without something to hold the winch
holes = [0, *[a[0] for a in anchors], LONG]
for a, b in zip(holes, holes[1:]):
    for q in np.arange(a + 14, b - 12, 15):
        if clear(q, 7) and q < LONG - 30: x, z, _ = beside(q, 5.4 * wood.choice([-1, 1])); put('mound', x, z, u(0, 6), 1.1); anchors.append([round(float(q), 1), round(float(x), 1), round(float(z), 1)])
anchors.sort()
steps = np.arange(0, M, 6); fix = lambda i: float(level[i] if m[i] < LONG - 24 else top)
data = {'points': [[round(float(flat[i, 0]), 2), round(float(flat[i, 1]), 2), round(fix(i), 2)] for i in steps], 'length': LONG - 1, 'parts': [[n, round(a, 1), round(b, 1)] for n, a, b in parts], 'extras': extras,
    'camps': [round(c, 1) for c in camps], 'checks': [round(c, 1) for c in caches], 'stages': stages, 'fall': [round(float(v), 2) for v in FALL], 'hill': [round(float(v), 1) for v in HILL], 'pools': [[round(float(v), 2) for v in p] for p in pools],
    'cave': [round(float(CAVE[0]), 1), round(float(CAVE[1]), 1), round(top, 2), round(float(np.arctan2(-inward[1], inward[0])), 3)], 'anchors': anchors, 'plants': plants}
json.dump({'stages': stages, 'extras': extras}, open(f'{HERE}/../sources/data/safariTrail.json', 'w'), separators=(',', ':'))
json.dump(data, open(f'{HERE}/../sources/data/safari.json', 'w'), separators=(',', ':'))
Image.fromarray(np.clip(gaussian_filter(trail / narrow, .8) / 8 * 255, 0, 255).astype('u1')).resize((1470, 1470), Image.BOX).save(f'{WORLD}/safari/trail.png', optimize=True)

# The map
col = lambda *c: np.array(c, float); wide = lambda a: a[..., None]
patch = wide(noise(20, 8)); out = (col(206, 166, 84) * (1 - patch) + col(178, 150, 70) * patch) * wide(grass) + (col(150, 154, 74) * (1 - patch) + col(186, 164, 82) * patch) * wide(wet) + (col(236, 164, 92) + col(-14, -26, -24) * wide(dune)) * wide(sand) + (col(190, 126, 84) * (1 - patch) + col(166, 106, 74) * patch) * wide(rock)
gy, gx = np.gradient(gaussian_filter(h, 1.5) * PX * .5); out = out * wide(np.clip(1 + (gx + gy) * .3, .6, 1.25)); out = out * (1 - wide(hill) * .5) + col(150, 100, 80) * wide(np.clip(1 + (gx + gy) * .3, .6, 1.3)) * wide(hill) * .5
im = Image.new('L', (N, N)); d = ImageDraw.Draw(im)
for kind, r in (('acacia', 6), ('baobab', 8), ('doum', 4), ('kopje', 5)):
    for x, z, _, k in plants[kind]: a, b = (x + HALF) * PX, (z + HALF) * PX; d.ellipse([a - r * k, b - r * k, a + r * k, b + r * k], fill=235 if kind != 'kopje' else 90)
t = wide(np.array(im.filter(ImageFilter.GaussianBlur(.8)))) / 255; out = out * (1 - t * .6) + col(104, 120, 52) * t * .6
w = wide(smooth(SEA + 2, SEA + .9, h)); out = out * (1 - w) + col(240, 200, 140) * w
w = wide(1 - smooth(-1, 1, water)); out = out * (1 - w) + col(64, 158, 170) * w
w = wide(1 - smooth(1.9, 3.1, trail)); out = out * (1 - w) + col(150, 78, 46) * w
deep = lambda name: np.array(Image.open(f'{WORLD}/ui/map/map-{name}.webp').convert('RGB').getpixel((8, 8)), float)
pair = lambda name: np.array(Image.open(f'{HERE}/map-{name}-base.webp').convert('RGB').resize((256, 256), Image.BOX)).astype(float).reshape(-1, 3)
curved = lambda c: np.concatenate([c, c ** 2 / 255, np.ones(c.shape[:-1] + (1,)) * 255], -1); NIGHT = np.linalg.lstsq(curved(pair('day')), pair('night'), rcond=None)[0]
sea = h < SEA - .15; sea &= water > 3; d = distance_transform_edt(sea) / PX; near_, far_ = wide(smooth(0, 2, d)), wide(smooth(4, 14, d)); hole = FAR < 396
WHOLE, PIC = 1130, 2200; K = PIC / WHOLE
for name in ('day', 'night'):
    im = out * (1 - near_) + col(88, 178, 168) * near_
    if name == 'night': im = np.clip(curved(np.clip(im, 0, 255)) @ NIGHT, 0, 255)
    im = np.clip((im * (1 - far_) + deep(name) * far_)[::-1, ::-1], 0, 255); show = Image.fromarray((gaussian_filter((~hole).astype(float), 5)[::-1, ::-1] * 255).astype('u1'))
    page = Image.new('RGB', (PIC, PIC), tuple(int(round(v)) for v in deep(name))); put_ = lambda size: ((round(size * K),) * 2, (round(PIC / 2 - size * K / 2),) * 2)
    size, box = put_(840); page.paste(Image.open(f'{WORLD}/ui/map/world-{name}.webp').convert('RGB').resize(size, Image.LANCZOS), box)
    size, box = put_(SIZE); page.paste(Image.fromarray(im.astype('u1')).resize(size, Image.LANCZOS), box, show.resize(size, Image.LANCZOS)); page.save(f'{WORLD}/ui/map/whole-{name}.webp', quality=82)
    if name == 'day': page.resize((960, 960), Image.LANCZOS).save(f'{WORLD}/ui/map/safari.webp', quality=82)
g = np.gradient(level, .5)
for n, a, b in parts:
    if n in ('Steep climb', 'River', 'Side slope'): q = slice(int(a * 2), int(b * 2)); print(f'{n:13}{a:7.0f}-{b:<6.0f} up {g[q].max():.2f} down {g[q].min():.2f}')
steepest = np.abs(g); print('steepest per stage', [round(float(g[int(a * 2):int(b * 2)].max()), 2) for _, a, b in stages], 'down', [round(float(g[int(a * 2):int(b * 2)].min()), 2) for _, a, b in stages])
print('stages', stages); print('checks', data['checks']); print('extras', extras)
print('height', level.min(), level.max(), h.max(), 'top', top, 'anchors', len(anchors), 'gap', max(np.diff([a[0] for a in anchors])), 'plants', sum(map(len, plants.values())), 'pools', len(pools), 'cave', data['cave'], os.path.getsize(f'{HERE}/../sources/data/safari.json') // 1024, 'KB')
