"""Builds Red Rock, the fourth map of the off-road game: nine kilometres of sandstone along the coast outside the Safari, clockwise.

    python3 folio/scripts/redrock.py          needs numpy, scipy and Pillow

Run it after coastline.py and safari.py. Writes world/redrock/heights.bin (1191 x 1191 uint16, row = z, height + 10 metres, x 500), trail.png, soils.png,
the pictures of the whole map (world/ui/map/whole-*.webp) and sources/data/redrock.json. The middle of the island is 0, 0, and x and z are turned round in the game.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates, zoom
from scipy.interpolate import RBFInterpolator
from offroad import Shape, smooth, width

HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'
LONG, SIZE, R, SEA, INNER = 9000, 1785., 1191, 3., 540
N = 2380; PX = N / SIZE; HALF = SIZE / 2
line_ = ((np.arange(N) + .5) / PX - HALF).astype('f4'); X, Z = np.meshgrid(line_, line_); FAR = np.hypot(X, Z)
def noise(cell, seed, n=N):
    r = np.random.default_rng(seed); k = int(SIZE / cell) + 4
    return np.clip(zoom(r.random((k, k)).astype('f4'), n / (k - 3), order=3)[:n, :n], 0, 1)
def value_at(a, x, z): return float(a[int(np.clip((z + HALF) * PX, 0, N - 1)), int(np.clip((x + HALF) * PX, 0, N - 1))])
def pick(a, p): return map_coordinates(a, [(p[:, 1] + HALF) * PX - .5, (p[:, 0] + HALF) * PX - .5], order=1, mode='nearest')

plan = np.load(f'{HERE}/redrock.npz'); q = plan['route'].astype(float)[52:]; s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); q, s = q[s <= LONG + 8], s[s <= LONG + 8]; print('route', round(s[-1]))
m = np.arange(0, LONG, .5); flat = np.column_stack([gaussian_filter1d(np.interp(m, s, q[:, k]), 4, mode='nearest') for k in range(2)]); M = len(m)
tangent = np.gradient(flat, axis=0); tangent /= np.hypot(*tangent.T)[:, None]
grid = np.zeros((N, N), bool); ti, tj = ((flat + HALF) * PX).astype(int).clip(0, N - 1).T; grid[tj, ti] = True
index = np.zeros((N, N), int); index[tj, ti] = np.arange(M)
trail, (nj, ni) = distance_transform_edt(~grid, return_indices=True); trail = (trail / PX).astype('f4'); near = index[nj, ni]; del nj, ni, index, grid
ZOOM = np.array([(Z + HALF) / 1.5 + .5, (X + HALF) / 1.5 + .5], 'f4'); shore = map_coordinates(plan['shore'].astype('f4') / 4, ZOOM, order=1) + 5 * noise(13, 40) - 2.5; del ZOOM

# What waits on the way. Every stage has a list of its own, and each is worse than the one before
STAGES = [('Ember Fins', 0, 2250), ('Axle Alley', 2250, 4500), ('Arch Basin', 4500, 6750), ('Rim Return', 6750, LONG)]
WANT = [
    [('Fin', 70), ('Steep climb', 22), ('Rock garden', 30), 'cache', ('Fin', 80), ('Side slope', 40), ('Hot tub', 20), ('Steep climb', 24), 'cache', ('Ledges', 34), ('Fin', 90), ('Twist', 36), 'cache', ('Steep climb', 26), ('Slot', 90), ('Sand', 44), ('Fin', 80), 'camp'],
    [('Twist', 46), ('Ledges', 40), ('Rock garden', 40), 'cache', ('Twist', 54), ('Slot', 100), ('Steep climb', 26), ('Rock steps', 42), 'cache', ('Hot tub', 20), ('Twist', 60), ('Ledges', 44), 'cache', ('Side slope', 46), ('Rock garden', 46), ('Twist', 64), ('Steep climb', 28), 'camp'],
    [('Sand', 60), ('Arch', 24), ('River', 30), ('Hot tub', 20), 'cache', ('Deep sand', 50), ('Arch', 24), ('Rock garden', 50), ('Ledges', 44), 'cache', ('Slot', 110), ('Arch', 24), ('Twist', 60), ('Deep sand', 56), 'cache', ('River', 32), ('Hot tub', 20), ('Arch', 24), ('Steep climb', 28), ('Side slope', 52), 'camp'],
    [('Rim', 110), ('Ledges', 50), ('Steep climb', 30), ('Twist', 64), 'cache', ('Rim', 130), ('Rock steps', 58), ('Side slope', 56), ('Fin', 90), 'cache', ('Steep climb', 31), ('Rim', 140), ('Rock garden', 60), ('Ledges', 56), 'cache', ('Hot tub', 20), ('Twist', 70), ('Steep climb', 32), ('Rim', 120), ('Ledges', 60)]]
parts, caches, camps, extras = [], [], [], []
EXTRA = iter(['Rock slabs', 'Cross axle', 'Crest'] * 8)
for (name, a, b), want in zip(STAGES, WANT):
    first, last = a + (60 if a == 0 else 18), b - (80 if b == LONG else 0)
    gap = (last - first - sum(24 if isinstance(w, str) else w[1] for w in want)) / len(want); at_ = first
    for k, w in enumerate(want):
        size = 24 if isinstance(w, str) else w[1]; here = at_ + gap * (.5 if k == 0 else 1)
        if k % 5 == 2 and gap > 30: e = at_ + gap / 2; extras.append([next(EXTRA), round(e - 10), round(e + 10)])
        if isinstance(w, str): caches.append(here + 12); camps += [here + 12] if w == 'camp' else []
        else: parts.append([w[0], here, here + size])
        at_ = here + size
    print(name, 'gap', round(gap, 1))
borders = camps[:3]
stages = [[n, round(a, 1), round(b, 1)] for (n, _, _), a, b in zip(STAGES, [0, *borders], [*borders, LONG - 1])]

# How high the way goes: up over the fins, down into the basin, up to the rim
PLAN = [(0, 9), (250, 15), (900, 27), (1500, 23), (2250, 34), (2900, 27), (3700, 36), (4300, 24), (4600, 14), (5600, 10), (6350, 13), (6800, 26), (7500, 42), (8100, 47), (8700, 60), (9000, 66)]
way = np.interp(m, *np.array(PLAN, float).T); way = gaussian_filter1d(way, 90, mode='nearest') + 3.4 * np.sin(m / 61) + 1.7 * np.sin(m / 23 + 1)
at_stage = np.interp(m, np.concatenate([[c - 60, c + 60] for c in borders]), [0, 1, 1, 2, 2, 3])
shape = Shape([[n, a / LONG, b / LONG] for n, a, b in parts], [c / LONG for c in camps], LONG, M, [.3, .36, .42, .45, .48, .52, .55, .58, .6, .63, .66, .68])
level, cut = shape.lift(way); within = shape.within
def stairs(a, b, n, high):
    """ Ledges: up in steps as high as half a wheel, and slowly down again """
    global level
    for s_ in np.linspace(a + 3, b - 6, n): level = level + high * smooth(s_, s_ + 1.7, m)
    level = level - high * n * smooth(b + 4, b + 70, m)
for k, (a, b) in enumerate(shape.part('Ledges')): stairs(a, b, 5 + k // 2, .62 + .035 * k)
tubs = shape.part('Hot tub')
for k, (a, b) in enumerate(tubs): c = (a + b) / 2; level = level - (2.0 + .16 * k) * np.exp(-((m - c) / 6.6) ** 4)
for n in ('Deep sand', 'Sand'):
    for a, b in shape.part(n): level += (.32 if n == 'Deep sand' else .14) * np.sin((m - a) * .74) * smooth(a, a + 6, m) * (1 - smooth(b - 6, b, m))
pools = []
for a, b in shape.part('River'):
    c = (a + b) / 2; i = int(c * 2); low = max(SEA + 1.4, level[max(0, i - 40):i + 40].min() - .9); k = np.exp(-((m - c) / 9.5) ** 4); level = level * (1 - k) + (low - .55) * k; pools.append([*flat[i], low, (b - a) / 2 + 4])
for a, b in shape.part('Arch'): c = (a + b) / 2; k = np.exp(-((m - c) / 12) ** 4); level = level * (1 - k) + level[int(c * 2)] * k
most = np.interp(m, [0, *borders, LONG], [.42, .5, .56, .62, .7]) / 2
for i in range(1, M): level[i] = min(level[i], level[i - 1] + most[i])
for i in range(M - 2, -1, -1): level[i] = min(level[i], level[i + 1] + most[i] * 1.1)
level = gaussian_filter1d(level, 1.5, mode='nearest'); low = SEA + 1.6; level = np.where(level > low + 1, level, low + np.exp(np.minimum(0, level - low - 1)))

# The land follows the trail and rises between the lanes
known = flat[::14]; cells = np.meshgrid(np.arange(-HALF, HALF + 9, 9.), np.arange(-HALF, HALF + 9, 9.)); ring = np.hypot(*cells) > 505; h_ = np.zeros(cells[0].shape)
h_[ring] = RBFInterpolator(known, level[::14], kernel='linear', neighbors=20)(np.column_stack([c[ring] for c in cells]))
body = map_coordinates(gaussian_filter(h_, .7), [(Z + HALF) / 9, (X + HALF) / 9], order=1, mode='nearest').astype('f4'); stage = gaussian_filter(at_stage[near].astype('f4'), 12)
share = lambda k: np.clip(1 - np.abs(stage - k), 0, 1); fins, alley, basin, rim = (share(k) for k in range(4))
wild = smooth(5.5, 17, trail)
# Fins: long backs of rock side by side. Domes, buttes with flat tops, and layers as they were laid down
turn = np.radians(28); along, across = X * np.cos(turn) + Z * np.sin(turn), -X * np.sin(turn) + Z * np.cos(turn); wave = across / 27 + 1.6 * noise(95, 11); ridge = np.abs(np.sin(np.pi * wave)) ** .7 * smooth(.2, .5, noise(48, 12))
dome = smooth(.38, .8, noise(34, 9)); butte = smooth(.60, .68, noise(58, 5)) * smooth(17, 25, trail)
rise = fins * (12 * ridge + 2) + alley * (10 * dome + 4 * ridge) + basin * (3 * dome + 1.5 * noise(18, 6)) + rim * (9 * dome + 5 * ridge) + butte * (15 + 9 * noise(80, 7)) * (1 - .4 * rim)
h = body + wild * (rise + 1.1 * noise(9, 13) - .5)
# Layers: a wall, then a shelf
step = 3.6; bent = h + 2.6 * noise(70, 14); t = bent / step; layered = step * (np.floor(t) + smooth(.12, .62, t % 1)) - (bent - h); h += (layered - h) * wild * .82; del bent, t, layered
# Canyon walls, open sides of the fins and of the rim. "outside" is where the sea is
aside = (X - flat[near, 0]) * -tangent[near, 1] + (Z - flat[near, 1]) * tangent[near, 0]
seaside = np.sign((flat * np.column_stack([-tangent[:, 1], tangent[:, 0]])).sum(1)); out = (aside * seaside[near]).astype('f4')
fin, slot, ledge = (within(n, 9)[near] for n in ('Fin', 'Slot', 'Rim')); soft = smooth(4.4, 13, trail)
h = h * (1 - fin * soft) + (level[near] - 8.5 * smooth(4.2, 12, trail) + 3 * smooth(13, 22, trail)) * fin * soft
walls = level[near] + 9.5 * smooth(5.2, 7.6, trail) + 3 * smooth(9, 12, trail) + 1.5 * noise(14, 17); k = slot * smooth(4.6, 6, trail) * smooth(24, 15, trail); h = h * (1 - k) + np.maximum(h, walls) * k
k = ledge * smooth(4.4, 5.4, out) * smooth(34, 20, trail); h = h * (1 - k) + (level[near] - 14 * smooth(4.6, 13, out) - 6 * smooth(14, 26, out)) * k
k = ledge * smooth(4.6, 6, -out) * smooth(26, 14, trail); h = h * (1 - k) + np.maximum(h, level[near] + 8 * smooth(5, 8, -out) + 5 * smooth(9.5, 12, -out)) * k
h = gaussian_filter(h, .75)

# The impossible places, beside the way: two bowls and a wall. [name, x, z, height of the rim, radius, how deep (below 0: high), metres]
WHERE = [('Ember tub', 600, 2100, 14, 6.), ('Devil bowl', 5000, 6600, 21, 10.5), ('Widow wall', 7000, 8800, 17, -9.5)]; dares = []
for name, a, b, r, deep in WHERE:
    best = None
    for i in range(int(a * 2), int(b * 2), 6):
        if any(p[1] - 30 < m[i] < p[2] + 30 for p in parts if p[0] in ('Fin', 'Slot', 'Rim', 'Arch', 'River')) or min(abs(m[i] - c) for c in caches) < 34: continue
        for side in (-1, 1):
            x, z = flat[i] + np.array([-tangent[i, 1], tangent[i, 0]]) * side * (r + 8.5); free = np.hypot(*(flat - (x, z)).T); far_ = np.hypot(flat[:, 0] - x, flat[:, 1] - z)[np.abs(m - m[i]) > 45].min(); room = min(far_ - r - 5, value_at(shore, x, z) - r - 5, free.min() - r - 5, np.hypot(x, z) - INNER - r - 5)
            if room > 0 and (best is None or room > best[0]): best = (room, x, z, i)
    if best is None: print('no room for', name); continue
    _, x, z, i = best; e = np.hypot(X - x, Z - z); y = float(level[i]); k = 1 - smooth(r + 5.5, r + 13, e); k *= smooth(3.8, 7, trail); h = h * (1 - k) + y * k
    # One side is only steep. All of the others are nearly walls, and nothing says which one it is
    good = np.arctan2(flat[i, 1] - z, flat[i, 0] - x) + 2.2; bend = smooth(.35, .95, np.abs(np.angle(np.exp(1j * (np.arctan2(Z - z, X - x) - good)))))
    foot = .06 + bend * .4 if deep > 0 else bend * .4; wall_ = np.clip((np.minimum(1, e / r) - foot) / (1 - foot), 0, 1)
    h = np.where(e < r, y - deep * np.cos(wall_ * np.pi / 2) ** (1.25 if deep > 0 else 1.0) * (smooth(3.5, 4.5, trail)), h); dares.append([name, round(float(x), 1), round(float(z), 1), round(y, 2), r, deep, round(float(m[i]), 1)])
    if deep > 0: pools.append([x, z, y - deep + .35, 2.6])
print('dares', dares)
# Water: creeks over the way, and potholes full of rain
water = np.full((N, N), 99., 'f4')
for n, (x, z, y, r) in enumerate(pools):
    e = (np.hypot(X - x, Z - z) + (2.4 * noise(9, n + 50) - 1.2 if r > 4 else 0)) ; d = e - r
    if r > 4: k = 1 - smooth(-1, 7, d); h = h * (1 - k) + np.where(d < 0, y - 1.5 * smooth(0, -5, d) - .1, np.maximum(np.minimum(h, y + 1 + d * .5), y + .1 + d * .14)) * k
    water = np.minimum(water, d)
camp = shape.camp; broad = 3 + 4.4 * camp[near] + 2.2 * within('Arch', 4)[near] + 1.4 * within('Hot tub', 3)[near]; on = 1 - smooth(broad, broad + 2.6, trail)
twist = np.zeros(M)
for k, (a, b) in enumerate(shape.part('Twist')): twist += np.sin((m - a) * 1.02) * smooth(a, a + 5, m) * (1 - smooth(b - 5, b, m)) * (.21 + .012 * k)
tilt = aside * (twist[near] - within('Side slope', 8)[near] * (.25 + .13 * near / M) * seaside[near]) - within('Fin', 6)[near] * .03 * np.minimum(trail, 6) ** 2
h = h * (1 - on) + (level[near] + tilt) * on
wall = (1 - within('Side slope', 6)) * (1 - camp) * (1 - within('River', 8)) * (1 - within('Fin', 8)) * (1 - within('Rim', 8)) * (1 - within('Arch', 8)) * smooth(20, 40, m) * (1 - smooth(LONG - 70, LONG - 44, m))
narrow = width(m, borders)[near]; h += .5 * np.exp(-((trail - 4.1 * narrow) / 1.1) ** 2) * wall[near]
# On the open sides a low edge keeps the wheels
edge = np.maximum(within('Fin', 4), within('Rim', 4))[near]; h += .34 * np.exp(-((trail - 4.0) / .7) ** 2) * edge
# The end: a place on top of the rim, and the start
END = flat[-20]; top = float(level[-44]); e = np.hypot(X - END[0], Z - END[1]); k = 1 - smooth(15, 21, e); h = h * (1 - k) + top * k
START = flat[14]; k = (1 - smooth(9, 14, np.hypot(X - START[0], Z - START[1]))) * .9; h = h * (1 - k) + level[14] * k
# The coast: cliffs, with a little sand below them. Inside it meets the shore of the Safari
c = smooth(9, -1.5, shore); h = np.maximum(h, SEA + 1) * (1 - c) + 1.8 * c; h = np.where(shore < -7, .3, h)
saf = np.fromfile(f'{WORLD}/safari/heights.bin', '<u2').reshape(736, 736) / 500. - 10; S = map_coordinates(saf, [(Z + 551.25) / 1.5, (X + 551.25) / 1.5], order=1, mode='constant', cval=.3).astype('f4')
t = np.maximum(0, FAR - 543 - 5 * noise(17, 41)) * 1.25; low = SEA + 1.8 + 3.6 * (np.floor(t / 3.6 * 3.2) + smooth(.1, .7, t / 3.6 * 3.2 % 1)); h = np.where((FAR < 562) & (trail > 4.5), np.maximum(np.minimum(h, low), SEA + .7), h); k = smooth(526, 537, FAR); h = np.where(FAR < 540, (S - 1.4) * (1 - k) + h * k, h); h = np.where(FAR < 524, 0, h); h = np.clip(h, 0, 118)
os.makedirs(f'{WORLD}/redrock', exist_ok=True)
gj, gi = np.meshgrid((np.arange(R) * 1.5) * PX - .5, (np.arange(R) * 1.5) * PX - .5, indexing='ij')
small = lambda a: map_coordinates(np.asarray(a, 'f4'), [gj, gi], order=1, mode='nearest')
H = small(h); ((H + 10) * 500 + .5).clip(0, 65535).astype('<u2').tofile(f'{WORLD}/redrock/heights.bin')
# What the ground is made of: bare rock, sand, and where something grows
gy, gx = np.gradient(gaussian_filter(h, 1.2) * PX); steep = np.hypot(gx, gy)
sandy = np.maximum(basin * smooth(.45, .75, noise(40, 21)) * smooth(.5, .2, steep), smooth(8, 0, shore) * smooth(8, 4, h)); sandy = np.maximum(sandy, smooth(560, 540, FAR)); green = smooth(.5, .8, noise(23, 22)) * smooth(.55, .25, steep) * (1 - sandy)
half = lambda a: Image.fromarray(np.clip(a * 255, 0, 255).astype('u1'))
Image.fromarray(np.dstack([np.array(half(small(v))) for v in (1 - np.maximum(sandy, green * .6), sandy, green)])).save(f'{WORLD}/redrock/soils.png', optimize=True)

# Plants and stones
wood = np.random.default_rng(91); taken = np.zeros((N, N), bool); plants = {}; camp_room = camp[near] * (trail < 9)
def put(kind, x, z, rot, scale): plants.setdefault(kind, []).append([round(float(x), 1), round(float(z), 1), round(float(rot) % 6.283, 2), round(float(scale), 2)])
def free_of_dares(x, z, more=3): return all(np.hypot(x - d[1], z - d[2]) > d[4] + more for d in dares) and np.hypot(x - END[0], z - END[1]) > 17 and np.hypot(x - START[0], z - START[1]) > 11
def forest(kind, count, gap, clear, lo, hi, where, most=1.1, far=99, dry=2., belt=0., sea=10):
    done = tries = 0; r = int(gap * PX)
    while done < count and tries < count * 90:
        tries += 1; k = int(wood.integers(20, M - 60)); side = wood.choice([-1, 1]) * (wood.uniform(clear, clear + 9) if wood.random() < belt else wood.uniform(clear, 80)); x, z = flat[k, 0] - tangent[k, 1] * side, flat[k, 1] + tangent[k, 0] * side
        t = value_at(trail, x, z)
        if value_at(shore, x, z) < sea or np.hypot(x, z) < 546 or t < clear or t > far or wood.random() > value_at(where, x, z) or value_at(water, x, z) < dry or value_at(steep, x, z) > most or value_at(camp_room, x, z) > .3 or not free_of_dares(x, z): continue
        i, j = int((x + HALF) * PX), int((z + HALF) * PX)
        if taken[max(0, j - r):j + r + 1, max(0, i - r):i + r + 1].any(): continue
        taken[j, i] = True; put(kind, x, z, wood.uniform(0, 6.28), wood.uniform(lo, hi)); done += 1
    return done
one = np.ones((N, N), 'f4'); open_ = 1 - np.maximum(np.maximum(fin, slot * (trail < 20)), ledge * (trail < 9))
print([(k, forest(k, *q)) for k, q in (
    ('butte', (30, 30, 27, .8, 1.35, open_, 9, 90, 4, 0, 24)), ('hoodoo', (86, 9, 8.5, .75, 1.35, open_, 1.6, 60, 4, .3, 12)), ('dome', (120, 11, 9.5, .7, 1.3, open_, 1.6, 70, 4, .35, 12)),
    ('juniper', (330, 4.4, 5.6, .75, 1.3, np.clip(green + .28, 0, 1), .9, 70, 2, .45)), ('pinyon', (240, 3.6, 5.4, .75, 1.25, np.clip(green + .22, 0, 1), .95, 70, 2, .45)), ('snag', (70, 5, 5.2, .8, 1.2, one, .9, 60, 3, .5)),
    ('sage', (1150, 1.3, 4.3, .7, 1.4, np.clip(green + .3, 0, 1), 1, 40, .6, .7)), ('yucca', (330, 1.4, 4.4, .8, 1.4, np.clip(green + .35, 0, 1), .9, 36, 1, .7)), ('cactus', (260, 1.4, 4.4, .8, 1.4, np.clip(green + .3, 0, 1), .9, 30, 2, .7)), ('drygrass', (700, 1, 4.2, .7, 1.3, np.clip(green + .25 + basin * .2, 0, 1), .9, 32, .6, .75)),
    ('boulder', (420, 2.2, 4.9, .55, 1.7, open_, 1.5, 60, 2, .55)), ('ledgeRock', (260, 3.6, 5.6, .7, 1.35, open_, 1.3, 40, 2, .6)), ('scree', (300, 1.7, 4.5, .8, 1.5, open_, 2, 26, 1.5, .6)), ('pebbles', (380, 1, 4, .8, 1.6, one, 1.4, 16, .6, .8)))])
def beside(q, side=0):
    k = int(np.clip(q * 2, 0, M - 1)); return flat[k, 0] - tangent[k, 1] * side, flat[k, 1] + tangent[k, 0] * side, float(np.arctan2(-tangent[k, 1], tangent[k, 0]))
def lay(kind, q, side=0, turn=0, scale=1): x, z, a = beside(q, side); put(kind, x, z, a + turn, scale)
u = wood.uniform
for a, b in shape.part('Rock garden'):
    big = .1 * a / LONG
    for q in np.arange(a, b, 2.6): s_ = u(-2.8, 2.8); lay('stone', q, s_, u(0, 6), u(.7, 1.1) + big); lay('stone', q + 1.2, -s_ * .8 + u(-.7, .7), u(0, 6), u(.5, .9) + big)
for a, b in [*shape.part('Rock steps'), *shape.part('Ledges')]:
    for q in np.arange(a + 2, b - 5, 8.5):
        for s_ in (-2.7, -.9, .8, 2.5): lay('stone', q + 1.4 + u(-.5, .5), s_ + u(-.4, .4), u(0, 6), u(.3, .55))
for a, b in shape.part('River'):
    for q in np.arange(a + 5, b - 4, 2.4): lay('stone', q, u(-2.9, 2.9), u(0, 6), u(.35, .6))
for n, (a, b) in enumerate(shape.part('Arch')): lay('arch' if n % 2 == 0 else 'archWide', (a + b) / 2)
lay('archWide', LONG - 34)
for q in caches: lay('trailGate', q); lay('fuelCache', q + 4)
clear = lambda q, r: min([abs(q - c) for c in caches] + [abs(q - (a + b) / 2) for a, b in shape.part('Arch')] + [99]) > r
for i, q in enumerate(np.arange(14, LONG - 44, 26)):
    if clear(q, 12): lay('banner' if i % 4 == 0 else 'marker', q, 3.75 * (1 if i % 2 else -1))
for d in dares:
    q = d[6]; k = int(q * 2); side = np.sign((d[1] - flat[k, 0]) * -tangent[k, 1] + (d[2] - flat[k, 1]) * tangent[k, 0])
    for s_ in (-4.5, 4.5): lay('banner', q + s_, side * 5.2)
for c in camps:
    lay('tent', c - 2, 7.4, 0, 1); lay('tent', c + 6, 8.4, .5, .8); lay('campfire', c + 2, 5.6, 0, .8); lay('table', c - 6, 5.6, .6, 1); lay('ledgeRock', c + 3, -8.6, u(0, 6), .9)
# Rings of steel in the rock, and what else a winch can hold
anchors = []
for kind in ('juniper', 'pinyon', 'snag', 'boulder', 'hoodoo', 'ledgeRock'):
    for x, z, _, k in plants[kind]:
        if 3.4 < value_at(trail, x, z) < 9.8 and (kind != 'boulder' or k > .85): anchors.append([round(float(near[int((z + HALF) * PX), int((x + HALF) * PX)]) / 2, 1), x, z])
rings = [b + 3 for a, b in shape.part('Steep climb')] + [b + 2 for a, b in shape.part('Ledges')] + [(a + b) / 2 + 9 for a, b in tubs]
for q in rings: x, z, a = beside(q, 1.6); put('ring', x, z, a, 1); anchors.append([round(float(q), 1), round(float(x), 1), round(float(z), 1)])
anchors.sort(); holes = [0, *[a[0] for a in anchors], LONG]
for a, b in zip(holes, holes[1:]):
    for q in np.arange(a + 13, b - 11, 14):
        if clear(q, 7) and q < LONG - 40: x, z, t = beside(q, 3.7 * wood.choice([-1, 1])); put('ring', x, z, t, 1); anchors.append([round(float(q), 1), round(float(x), 1), round(float(z), 1)])
anchors.sort()
steps = np.arange(0, M, 6); fix = lambda i: float(level[i] if m[i] < LONG - 30 else top)
data = {'points': [[round(float(flat[i, 0]), 2), round(float(flat[i, 1]), 2), round(fix(i), 2)] for i in steps], 'length': LONG - 1, 'parts': [[n, round(a, 1), round(b, 1)] for n, a, b in parts], 'extras': extras,
    'camps': [round(c, 1) for c in camps], 'checks': [round(c, 1) for c in caches], 'stages': stages, 'dares': dares, 'pools': [[round(float(v), 2) for v in p] for p in pools], 'end': [round(float(END[0]), 1), round(float(END[1]), 1), round(top, 2)], 'anchors': anchors, 'plants': plants}
DATA = f'{HERE}/../sources/data'
json.dump({'stages': stages, 'extras': extras}, open(f'{DATA}/redrockTrail.json', 'w'), separators=(',', ':')); json.dump(data, open(f'{DATA}/redrock.json', 'w'), separators=(',', ':'))
Image.fromarray(np.clip(gaussian_filter(trail / narrow, .55) / 8 * 255, 0, 255).astype('u1')).resize((1786, 1786), Image.BILINEAR).save(f'{WORLD}/redrock/trail.png', optimize=True)
np.savez_compressed('/tmp/redrock-map.npz', h=h.astype('f4'), steep=steep.astype('f4'), sandy=sandy.astype('f4'), green=green.astype('f4'), trail=trail, shore=shore.astype('f4'), water=water)
g = np.gradient(level, .5); print('steepest per stage', [round(float(g[int(a * 2):int(b * 2)].max()), 2) for _, a, b in stages], 'down', [round(float(g[int(a * 2):int(b * 2)].min()), 2) for _, a, b in stages])
print('stages', stages, 'extras', len(extras)); print('height', level.min().round(1), level.max().round(1), float(h.max()), 'top', round(top, 1), 'anchors', len(anchors), 'gap', round(max(np.diff([a[0] for a in anchors])), 1), 'plants', sum(map(len, plants.values())), 'pools', len(pools), 'KB', os.path.getsize(f'{DATA}/redrock.json') // 1024, os.path.getsize(f'{WORLD}/redrock/heights.bin') // 1024)

# The pictures of all of the map, and of this one
wide = lambda a: a[..., None]; col = lambda *c: np.array(c, float)
wave = gaussian_filter(np.random.default_rng(3).normal(size=h.shape), 9); wave /= abs(wave).max(); band = np.sin((h + wave * 2) * 1.9) * .5 + .5; white = np.exp(-((((h + wave * 2.4) % 11) - 7) / .55) ** 2)
out = col(176, 80, 42) * wide(1 - band) + col(214, 116, 68) * wide(band); out = out * (1 - wide(white) * .75) + col(238, 206, 174) * wide(white) * .75
w = wide(sandy); out = out * (1 - w) + col(232, 158, 98) * w; w = wide(green) * .75; out = out * (1 - w) + col(146, 128, 70) * w
gy, gx = np.gradient(gaussian_filter(h, 1) * PX); out = out * wide(np.clip(1 + (gx + gy) * .3, .5, 1.3))
w = wide(1 - smooth(0, 1.5, water)); out = out * (1 - w) + col(70, 165, 168) * w; w = wide(1 - smooth(2, 3.4, trail)); out = out * (1 - w) + col(255, 224, 186) * w
curved = lambda c: np.concatenate([c, c ** 2 / 255, np.ones(c.shape[:-1] + (1,)) * 255], -1); deep = lambda name: np.array(Image.open(f'{WORLD}/ui/map/map-{name}.webp').convert('RGB').getpixel((8, 8)), float)
pair = lambda name: np.array(Image.open(f'{HERE}/map-{name}-base.webp').convert('RGB').resize((256, 256), Image.BOX)).astype(float).reshape(-1, 3); NIGHT = np.linalg.lstsq(curved(pair('day')), pair('night'), rcond=None)[0]
from scipy.ndimage import distance_transform_edt
d = distance_transform_edt(h < SEA - .1) / PX; near_, far_ = wide(smooth(0, 2, d)), wide(smooth(5, 18, d)); WHOLE, INNER, PIC = 1830, 1130, 2560
for name in ('day', 'night'):
    im = out * (1 - near_) + col(88, 178, 168) * near_
    if name == 'night': im = np.clip(curved(np.clip(im, 0, 255)) @ NIGHT, 0, 255)
    im = Image.fromarray(np.clip((im * (1 - far_) + deep(name) * far_)[::-1, ::-1], 0, 255).astype('u1')); page = Image.new('RGB', (PIC, PIC), tuple(int(round(v)) for v in deep(name))); K = PIC / WHOLE
    size = round(2 * HALF * K); at = round((PIC - size) / 2); page.paste(im.resize((size, size), Image.LANCZOS), (at, at))
    size = round(INNER * K); at = round((PIC - size) / 2); yy, xx = np.mgrid[:size, :size]; show = Image.fromarray((np.clip((542 * K - np.hypot(xx - size / 2, yy - size / 2)) / 6, 0, 1) * 255).astype('u1')); page.paste(Image.open(f'{WORLD}/ui/map/lands-{name}.webp').convert('RGB').resize((size, size), Image.LANCZOS), (at, at), show)
    page.save(f'{WORLD}/ui/map/whole-{name}.webp', quality=80)
    if name == 'day': page.resize((960, 960), Image.LANCZOS).save(f'{WORLD}/ui/map/redrock.webp', quality=82)
