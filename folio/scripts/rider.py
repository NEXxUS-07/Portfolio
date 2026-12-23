"""Sculpts the rider of the dirt bike: distance fields, meshed, reduced, painted and weighted to the bones of Rider.js.

    python3 scripts/rider.py work ../world/bike      writes work/rider.glb and rider.webp (needs meshoptimizer next to work/simplify.mjs, a copy of rider-simplify.mjs)
    node scripts/bike-compress.mjs work/rider.glb ../world/bike/rider.glb

Space of the bike's chassis: forward +x, up +y, right +z.
"""
import sys, json, struct, subprocess, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, gaussian_filter
W, OUT = sys.argv[1], sys.argv[2]
V = lambda *a: np.array(a, 'f8')

# Joints, in step with sources/Game/World/Rider.js
PELVIS, NECK, HEAD = V(-.5, .7, 0), V(-.13, 1.27, 0), V(-.02, 1.5, 0)
SHOULDER, WRIST, HIP, ANKLE = V(-.17, 1.19, .24), V(.13, .87, .48), V(-.47, .66, .13), V(-.11, -.1, .345)
def bend(a, b, la, lb, pole):
    d = b - a; l = np.linalg.norm(d); d = d / l; x = (la * la - lb * lb + l * l) / (2 * l); h = np.sqrt(max(0, la * la - x * x))
    p = pole - d * pole.dot(d); return a + d * x + p / np.linalg.norm(p) * h
ELBOW = bend(SHOULDER, WRIST, .36, .34, V(-.3, .5, 1)); KNEE = bend(HIP, ANKLE, .575, .56, V(1, .2, .35))
print('elbow', ELBOW.round(3), 'knee', KNEE.round(3))
lerp = lambda a, b, t: a + (b - a) * t

# Distance fields
def cone(p, a, b, r0, r1, flat=(1, 1, 1)):
    f = np.array(flat); p = p * f; a = a * f; b = b * f; ba = b - a
    h = np.clip(((p - a) @ ba) / ba.dot(ba), 0, 1); return np.linalg.norm(p - a - h[..., None] * ba, axis=-1) - lerp(r0, r1, h)
def egg(p, c, r): r = np.array(r); q = (p - c) / r; k = np.linalg.norm(q, axis=-1); return k * (k - 1) / np.maximum(np.linalg.norm(q / r, axis=-1), 1e-6)
def block(p, c, h, r): q = np.abs(p - c) - (np.array(h) - r); return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
def join(k, *d):
    o = d[0]
    for e in d[1:]: h = np.clip(.5 + .5 * (e - o) / k, 0, 1); o = lerp(e, o, h) - k * h * (1 - h)
    return o
def cut(k, a, b): return -join(k, -a, b)
def folds(p, at, axis, size, reach, amp, seed=0):
    """Creases of cloth around a joint"""
    axis = axis / np.linalg.norm(axis); q = p - at; t = q @ axis; fall = np.exp(-(np.linalg.norm(q, axis=-1) / reach) ** 2)
    return amp * fall * (np.sin(t * size + 2.2 * np.sin(q[..., 2] * 19 + seed) + 1.7 * np.sin(q[..., 0] * 15 + seed * 2)) - .3)
M = V(1, 1, -1)
both = lambda p: np.stack([p[..., 0], p[..., 1], np.abs(p[..., 2])], -1)

def jersey(p):
    p = both(p)
    d = join(.07, cone(p, V(-.48, .78, 0), V(-.31, 1.0, 0), .152, .165, (1, 1, .74)), cone(p, V(-.31, 1.0, 0), V(-.2, 1.13, 0), .165, .168, (1, 1, .66)),
        cone(p, V(-.23, 1.12, .1), SHOULDER + V(0, -.01, -.02), .125, .108), cone(p, NECK + V(-.03, -.02, .02), SHOULDER, .1, .085))
    d = join(.045, d, cone(p, SHOULDER, ELBOW, .099, .084)); d = join(.03, d, cone(p, ELBOW, lerp(ELBOW, WRIST, .93), .086, .058))
    d = join(.03, d, cone(p, NECK, NECK + V(.035, .06, 0), .098, .094))
    d = join(.02, d, cone(p, V(-.5, .755, 0), V(-.485, .775, 0), .163, .16, (1, 1, .74)))
    d += folds(p, ELBOW, ELBOW - SHOULDER, 88, .13, .0085) + folds(p, V(-.42, .86, .1), V(.4, 1, 0), 62, .19, .009, 1) + folds(p, SHOULDER + V(-.02, -.09, -.05), V(.3, .5, 1), 70, .12, .008, 2) + folds(p, lerp(ELBOW, WRIST, .6), WRIST - ELBOW, 95, .12, .005, 3)
    return d
def pants(p):
    p = both(p)
    d = join(.06, egg(p, V(-.49, .7, 0), (.17, .15, .205)), egg(p, V(-.565, .655, .085), (.13, .135, .125)), cone(p, V(-.5, .72, 0), V(-.44, .82, 0), .15, .142, (1, 1, .78)))
    d = join(.07, d, cone(p, HIP, KNEE, .138, .104)); d = join(.03, d, cone(p, KNEE, lerp(KNEE, ANKLE, .62), .103, .096))
    d = join(.025, d, egg(p, KNEE + V(.028, .012, .01), (.1, .125, .098)))
    d += folds(p, KNEE + V(-.05, 0, 0), ANKLE - KNEE, 78, .13, .0085, 4) + folds(p, HIP + V(.07, -.02, 0), KNEE - HIP, 60, .16, .0095, 5) + folds(p, lerp(KNEE, ANKLE, .45), ANKLE - KNEE, 80, .12, .006, 6)
    return d
HEEL, TOE = V(-.155, -.19, .348), V(.15, -.2, .358)
def boot(p):
    top = lerp(KNEE, ANKLE, .4)
    d = join(.045, cone(p, top, ANKLE, .112, .083), cone(p, ANKLE, HEEL, .084, .066), cone(p, ANKLE + V(.03, -.02, 0), TOE, .076, .055, (1, 1, .95)), cone(p, HEEL, TOE, .066, .056))
    d = join(.02, d, cone(p, top + V(.055, -.02, 0), ANKLE + V(.05, .05, 0), .072, .055))
    d = np.minimum(d, block(p, V(.0, -.258, .353), (.225, .02, .062), .016))
    for i in range(4):
        c = lerp(top, ANKLE, .16 + i * .3) if i < 3 else ANKLE + V(.055, -.055, 0)
        d = join(.006, d, block(p, c + V(.01, 0, .1 - i * .008), (.036, .013, .016), .006))
    return cut(.01, d, cone(p, top, top + (top - ANKLE) * .3, .09, .09))
GRIP = V(.22, .812, .49)
def glove(p):
    d = join(.03, cone(p, WRIST - (GRIP - WRIST) * .25, WRIST, .064, .054), cone(p, WRIST, GRIP + V(-.03, .035, 0), .05, .046, (1, 1, .8)), egg(p, GRIP + V(-.012, .04, 0), (.062, .034, .066)))
    for i in range(4):
        z = -.05 + i * .033; r = .0185 if i < 3 else .0165
        k = [GRIP + V(.03, .042, z), GRIP + V(.062, .008, z), GRIP + V(.042, -.04, z), GRIP + V(-.002, -.045, z)]
        d = join(.008, d, *[cone(p, k[j], k[j + 1], r, r * .95) for j in range(3)]); d = join(.008, d, egg(p, k[0] + V(.004, .008, 0), (.021, .015, .015)))
    return join(.012, d, cone(p, WRIST + V(.02, -.02, -.04), GRIP + V(.0, -.028, -.062), .024, .019), cone(p, GRIP + V(.0, -.028, -.062), GRIP + V(.04, -.03, -.05), .019, .017))
def helmet(p):
    q = both(p) - HEAD
    d = join(.05, egg(q, V(-.01, .01, 0), (.205, .195, .168)), egg(q, V(-.05, -.06, 0), (.17, .15, .15)))
    d = join(.035, d, cone(q, V(.02, -.115, .115), V(.225, -.115, .03), .058, .046), cone(q, V(.225, -.115, 0), V(.235, -.115, .02), .05, .046))
    d = join(.012, d, cone(q, V(-.17, .1, .05), V(.1, .185, .035), .022, .018), cone(q, V(-.2, -.03, .07), V(-.03, -.06, .15), .02, .016))
    d = cut(.018, d, block(q, V(.2, .012, 0), (.15, .066, .2), .045)); d = cut(.015, d, cone(q, V(.02, -.1, 0), V(-.02, -.3, 0), .118, .135))
    for c, h in ((V(.262, -.112, .026), (.03, .012, .016)), (V(.14, -.13, .1), (.04, .009, .03)), (V(.13, .178, 0), (.03, .02, .02)), (V(-.2, .08, .05), (.03, .011, .02))): d = cut(.006, d, block(q, c, h, .006))
    return d
def peak(p):
    q = both(p) - HEAD; x = q[..., 0]; w = lerp(.15, .105, np.clip((x - .02) / .32, 0, 1)); y = .172 + (x - .05) * .17 - q[..., 2] ** 2 * 2.6
    d = np.maximum.reduce([np.abs(q[..., 1] - y) - .011 - .012 * np.exp(-((np.abs(q[..., 2]) - .06) / .02) ** 2), q[..., 2] - w, .0 - x, x - .35 + q[..., 2] ** 2 * 3])
    return d * .8
def goggles(p):
    q = both(p) - HEAD
    face = egg(q, V(-.015, 0, 0), (.165, .16, .138)); frame = np.maximum(egg(q, V(0, .012, 0), (.196, .15, .158)), block(q, V(.1, .012, 0), (.14, .06, .2), .03))
    return np.minimum(face, cut(.006, frame, np.maximum(-egg(q, V(-.004, .012, 0), (.19, .15, .15)), block(q, V(.15, .012, 0), (.1, .043, .128), .025))))
NAMES = dict(jersey=(jersey, (-.75, .55, -.75), (.32, 1.45, .75), .0125, False), pants=(pants, (-.75, .0, -.56), (.2, .92, .56), .0125, False), helmet=(helmet, (-.28, 1.25, -.2), (.28, 1.74, .2), .0075, False),
    peak=(peak, (-.05, 1.6, -.18), (.36, 1.78, .18), .006, False), goggles=(goggles, (-.22, 1.3, -.18), (.22, 1.7, .18), .0075, False), boot=(boot, (-.28, -.3, .2), (.26, .38, .54), .0095, True), glove=(glove, (.0, .7, .37), (.32, .97, .6), .0058, True))
FULL = dict(jersey=3400, pants=2700, helmet=1900, peak=320, goggles=620, boot=1000, glove=950); LOW = dict(jersey=620, pants=480, helmet=380, peak=60, goggles=90, boot=170, glove=90)

def mesh(f, lo, hi, s):
    """Surface nets"""
    ax = [np.arange(a, b + s, s) for a, b in zip(lo, hi)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1); D = f(G); I = D < 0; n = np.array(D.shape) - 1
    pos, cnt = np.zeros((*n, 3)), np.zeros(n); edges = []
    for a in range(3):
        sl = lambda o: tuple(slice(o, o + D.shape[i] - 1) if i == a else slice(None) for i in range(3)); d0, d1 = D[sl(0)], D[sl(1)]; x = I[sl(0)] != I[sl(1)]; e = np.argwhere(x)
        t = d0[x] / (d0[x] - d1[x]); pt = e.astype('f8'); pt[:, a] += t; edges.append((a, e, I[sl(0)][x]))
        b, c = (a + 1) % 3, (a + 2) % 3
        for i in (0, 1):
            for j in (0, 1):
                k = e.copy(); k[:, b] -= i; k[:, c] -= j; ok = ((k >= 0) & (k < n)).all(1); np.add.at(pos, tuple(k[ok].T), pt[ok]); np.add.at(cnt, tuple(k[ok].T), 1)
    on = cnt > 0; ids = np.full(n, -1); ids[on] = np.arange(on.sum()); P = pos[on] / cnt[on][:, None] * s + np.array(lo); T = []
    for a, e, inside in edges:
        b, c = (a + 1) % 3, (a + 2) % 3; q = []
        for i, j in ((1, 1), (0, 1), (0, 0), (1, 0)): k = e.copy(); k[:, b] -= i; k[:, c] -= j; q.append(k)
        ok = np.all([((k >= 0) & (k < n)).all(1) for k in q], 0); q = np.stack([ids[tuple(k[ok].T)] for k in q], 1); q[~inside[ok]] = q[~inside[ok]][:, ::-1]; T += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    return P, np.concatenate(T).astype('u4')
def normal(f, P, e=.004):
    N = np.stack([f(P + V(*o) * e) - f(P - V(*o) * e) for o in np.eye(3)], -1); return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
jobs = []
for name, (f, lo, hi, s, m) in NAMES.items():
    P, T = mesh(f, lo, hi, s); N = normal(f, P); P.astype('f4').tofile(f'{W}/{name}.p'); N.astype('f4').tofile(f'{W}/{name}.n'); T.tofile(f'{W}/{name}.i'); jobs += [name, name, str(FULL[name]), name, name + '-low', str(LOW[name])]
print(subprocess.run(['node', f'{W}/simplify.mjs', W, *jobs], capture_output=True, text=True).stdout)

# Paint, from places in space
font = lambda s: ImageFont.truetype(f'{W}/font.ttf', s)
def stamp(lines, w=512, h=512):
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im)
    for t, y, s in lines: d.text((w / 2, y), t, font=font(s), fill=255, anchor='mm')
    return np.array(im) / 255.
BACK, SIDE = stamp([('NEXXUS', 90, 112), ('29', 320, 330)]), stamp([('29', 256, 400)])
def look(img, u, v): h, w = img.shape; ok = (u > 0) & (u < 1) & (v > 0) & (v < 1); return np.where(ok, img[np.clip((1 - v) * h, 0, h - 1).astype(int), np.clip(u * w, 0, w - 1).astype(int)], 0)
GREEN, BLACK, WHITE, GREY, RED = V(66, 186, 46), V(24, 24, 30), V(236, 236, 240), V(120, 122, 132), V(255, 84, 30)
def paint(name, P, N):
    p = both(P); az = p[:, 2]; c = np.tile(WHITE, (len(P), 1)); g = np.full(len(P), .12)
    def put(m, col, gloss=None):
        m = np.clip(m, 0, 1)[:, None] if m.dtype != bool else m[:, None]; c[:] = c * (1 - m) + np.asarray(col) * m
        if gloss is not None: g[:] = np.where(m[:, 0] > .5, gloss, g)
    seg = lambda a, b: np.clip(((p - a) @ (b - a)) / (b - a).dot(b - a), -.3, 1.3); dist = lambda a, b: np.linalg.norm(p - a - np.clip(((p - a) @ (b - a)) / (b - a).dot(b - a), 0, 1)[:, None] * (b - a), axis=1)
    if name == 'jersey':
        up = (NECK - PELVIS) / np.linalg.norm(NECK - PELVIS); t = (p - PELVIS) @ up; arm = np.minimum(dist(SHOULDER, ELBOW), dist(ELBOW, WRIST)) < np.where(az > .3, .16, .0); s1, s2 = seg(SHOULDER, ELBOW), seg(ELBOW, WRIST); fore = arm & (dist(ELBOW, WRIST) < dist(SHOULDER, ELBOW))
        put(np.ones(len(P), bool), GREEN); body = ~arm
        put(body & (az > .165 + .05 * np.sin(t * 9)) & (t < .52), BLACK); put(body & (np.abs(az - (.165 + .05 * np.sin(t * 9))) < .007) & (t < .52), WHITE)
        put(arm & ~fore & (s1 > .55), BLACK); put(arm & ~fore & (np.abs(s1 - .52) < .035), WHITE); put(fore, BLACK); put(fore & (np.abs(s2 - .45) < .05), GREEN); put(fore & (np.abs(s2 - .57) < .02), WHITE)
        put(t > .672, BLACK); put(body & (t < .085), BLACK)
        back = N @ V(-up[1], up[0], 0) > .1; ink = look(BACK, P[:, 2] / .4 + .5, (t - .15) / .42)
        put(np.where(back & body, ink, 0), WHITE); front = N @ V(-up[1], up[0], 0) < -.3; put(np.where(front & body, look(SIDE, -P[:, 2] / .2 + .5, (t - .38) / .2), 0), WHITE)
    elif name == 'pants':
        t = seg(HIP, KNEE); s = seg(KNEE, ANKLE); leg = p[:, 0] > -.42; out = N[:, 2] * np.sign(P[:, 2] + 1e-9)
        c[:] = V(226, 226, 232); low = (np.linalg.norm(p - KNEE, axis=1) < .15) | (p[:, 1] < KNEE[1])
        put(low, BLACK); put(low & (np.linalg.norm(p - KNEE - V(.09, .02, .02), axis=1) < .1), V(50, 50, 58), .35); put(low & (np.abs(np.linalg.norm(p - KNEE - V(.09, .02, .02), axis=1) - .1) < .006), GREEN)
        put(leg & (out < -.35), V(40, 40, 48)); line = (p[:, 1] - HIP[1]) - (KNEE[1] - HIP[1]) * t; w = .055 * (1 - t * .55); put((out > .25) & (np.abs(line - .015) < w) & (t > .02) & ~low, BLACK); put((out > .25) & (np.abs(line - .015) < w * .6) & (t > .06) & ~low, GREEN)
        put(p[:, 1] > .8, BLACK); put((p[:, 0] < -.6) & (np.abs(p[:, 1] - .72) < .035) & (az < .1), BLACK)
    elif name == 'boot':
        t = seg(KNEE, ANKLE); g[:] = .42; put(p[:, 1] < -.236, V(18, 18, 22), .1); put((p[:, 0] > .1) & (p[:, 1] < -.16), BLACK); put((t < .47), BLACK)
        front = (p[:, 0] > lerp(KNEE, ANKLE, t.clip(0, 1)[:, None])[:, 0] + .045) & (t < 1.0); put(front, V(40, 40, 46), .5); inner = P[:, 2] < .31; put(inner & (t < .95), BLACK)
        for i in range(4):
            cc = lerp(lerp(KNEE, ANKLE, .4), ANKLE, .16 + i * .3) if i < 3 else ANKLE + V(.055, -.055, 0); put((np.abs(p[:, 1] - cc[1]) < .014) & (P[:, 2] > .33), BLACK); put((np.abs(p - cc - V(.01, 0, .115 - i * .008)) < V(.034, .012, .03)).all(1), GREEN)
    elif name == 'glove':
        put(np.ones(len(P), bool), BLACK, .2); put((N[:, 1] > .45) & (p[:, 0] > .17) & (p[:, 0] < .242), GREEN); put((p[:, 0] < .115), V(46, 46, 54)); put((np.abs(p[:, 0] - .118) < .006), WHITE); put((N[:, 1] > .2) & (p[:, 0] > .262) & (np.abs(((P[:, 2] - .4235) / .033) % 1 - .5) < .22), V(70, 70, 80))
    elif name in ('helmet', 'peak', 'goggles'):
        q = p - HEAD; x, y, z = q.T; g[:] = .9
        if name == 'helmet':
            wave = y - .055 - .35 * x - .07 * np.sin(x * 14); put(wave > .0, GREEN); put(np.abs(wave + .013) < .013, BLACK); w2 = y + .055 + .25 * x; put((w2 < 0) & (x < .1), BLACK); put(np.abs(w2 - .012) < .006, GREEN); put((np.abs(z) < .028) & (y > 0), WHITE); put((np.abs(np.abs(z) - .036) < .005) & (y > 0), BLACK)
            put((x > .17) & (y < -.05), BLACK, .3); put((np.abs(y - .012) < .03) & (z > .09) & (x < .12) | (np.abs(y - .012) < .03) & (x < -.1), V(30, 30, 36), .1); put((np.abs(np.abs(y - .012) - .024) < .0035) & ((z > .09) & (x < .12) | (x < -.1)), RED, .1)
            put((np.linalg.norm(q / V(.2, .19, .165), axis=1) < .84) * 1. * (N @ V(1, 0, 0) < .2), V(20, 20, 24), .05)
        if name == 'peak': put(np.ones(len(P), bool), GREEN); put((z < .03) | (x > .325 - z ** 2 * 3), BLACK); put(np.abs(z - .037) < .006, WHITE); put(N[:, 1] < -.2, BLACK, .2)
        if name == 'goggles':
            c[:] = V(26, 26, 30); g[:] = .15; lens = (np.abs(y - .012) < .046) & (z < .13) & (x > .1); ht = np.clip((y + .034) / .09, 0, 1)[:, None]; col = lerp(V(255, 60, 20), V(255, 196, 60), ht); col = lerp(col, V(255, 240, 210), np.clip(1 - np.abs(y - .035 - z * .3) / .008, 0, 1)[:, None] * .7)
            c[:] = np.where(lens[:, None], col, c); g[:] = np.where(lens, 1, g)
    return c, g
ALL = lambda p: np.minimum.reduce([jersey(p), pants(p), helmet(p), peak(p), boot(both(p)), glove(both(p))])
def shade(name, P, N):
    o = np.zeros(len(P))
    for i, h in enumerate((.02, .05, .1, .17)): o += np.maximum(0, h - ALL(P + N * h)) / h * (.34 - i * .05)
    f = NAMES[name][0]; h = .012; curve = sum(f(P + V(*e) * h) + f(P - V(*e) * h) for e in np.eye(3)) - 6 * f(P)   # hollows are darker, ridges worn
    return np.clip(1.06 - o * .8, .35, 1.06) * np.clip(1 + curve / h * .55, .78, 1.12) if name in ('jersey', 'pants') else np.clip(1.06 - o * .7, .4, 1.06)

# Bones: 0 pelvis 1 chest 2 head, then upper arm, forearm, hand, thigh, shin, foot for the right (3-8) and the left (9-14)
def weights(name, P):
    p = both(P); left = P[:, 2] < 0; w = np.zeros((len(P), 15)); sm = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
    along = lambda a, b: ((p - a) @ (b - a)) / (b - a).dot(b - a)
    def side(i, v): w[~left, i] += v[~left]; w[left, i + 6] += v[left]
    if name in ('helmet', 'peak', 'goggles'): w[:, 2] = 1
    elif name == 'glove': side(5, np.ones(len(P)))
    elif name == 'boot': t = sm((along(KNEE, ANKLE) - .84) / .22); side(8, t); side(7, 1 - t)
    elif name == 'jersey':
        up = (NECK - PELVIS); t = sm(((p - PELVIS) @ up) / up.dot(up) / .62 - .12); k = sm((np.einsum('ij,j->i', p - SHOULDER, (ELBOW - SHOULDER) / .36) + .1) / .15) * sm((p[:, 2] - .15) / .13); e = sm((along(ELBOW, WRIST) + .22) / .44) * k; far = sm((along(ELBOW, WRIST) - .85) / .2) * .5 * e
        near = np.linalg.norm(p - ELBOW, axis=1) < .4; e *= near; far *= near; w[:, 0] = (1 - k) * (1 - t); w[:, 1] = (1 - k) * t; side(3, k - e); side(4, e - far); side(5, far)
    else:
        k = sm((np.einsum('ij,j->i', p - HIP, (KNEE - HIP) / .575) + .09) / .2) * sm((p[:, 2] - .0) / .06 + .3); s = sm((along(KNEE, ANKLE) + .2) / .4) * k; top = sm((p[:, 1] - .72) / .2) * .5 * (1 - k); w[:, 0] = 1 - k - top; w[:, 1] = top; side(6, k - s); side(7, s)
    o = np.argsort(-w, 1)[:, :4]; v = np.take_along_axis(w, o, 1); return o.astype('u1'), (v / v.sum(1, keepdims=True)).astype('f4')

def load(name, low):
    P = np.fromfile(f'{W}/{name}.p', 'f4').reshape(-1, 3).astype('f8'); T = np.fromfile(f'{W}/{name}{"-low" if low else ""}.s', 'u4').reshape(-1, 3); u, i = np.unique(T, return_inverse=True); P = P[u]; T = i.reshape(-1, 3)
    if name in ('goggles',): c = P[T].mean(1) - HEAD; keep = (c[:, 0] > .02) & (np.abs(c[:, 1]) < .1); T = T[keep]; u, i = np.unique(T, return_inverse=True); P = P[u]; T = i.reshape(-1, 3)
    N = normal(NAMES[name][0], P, .006); yield P, N, T
    if NAMES[name][4]: yield P * M, N * M, T[:, ::-1]

# Atlas: every piece is seen from six sides
SIZE = 1024; DENSE = float(os.environ.get('DENSE', 235)); charts = []; verts = []
for name in NAMES:
    for side_, (P, N, T) in enumerate(load(name, False)):
        if side_: verts.append((name, P, N, T, None)); continue
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12; k = np.argmax(np.concatenate([fn, -fn], 1) * V(1, 1, 1.15, 1, 1, 1.15), 1); region = np.zeros(len(T), int)
        if name in ('jersey', 'pants'): region = (P[T].mean(1)[:, 2] > 0).astype(int)
        mid = P[T].mean(1)
        if name == 'helmet': region = (mid[:, 0] > HEAD[0] + .1) + 2 * (np.linalg.norm((mid - HEAD - V(-.01, .01, 0)) / V(.205, .195, .168), axis=1) < .86)
        if name == 'boot': region = ((cone(mid, lerp(KNEE, ANKLE, .3), lerp(KNEE, ANKLE, .55), 0, 0) < .096) & (mid[:, 1] > .1)).astype(int)
        parts = []
        for r in np.unique(region):
            for a in range(6):
                q = T[(k == a) & (region == r)]
                if not len(q): continue
                u, i = np.unique(q, return_inverse=True); ax = [(2, 1), (0, 2), (0, 1)][a % 3]; uv = P[u][:, ax] * DENSE; lo = uv.min(0); parts.append(dict(name=name, P=P[u], N=N[u], T=i.reshape(-1, 3), uv=uv - lo + 3, size=np.ceil(uv.max(0) - lo + 6).astype(int)))
        charts += parts; verts.append((name, None, None, None, parts))
x = y = row = 0
for ch in sorted(charts, key=lambda c: -c['size'][1]):
    w, h = ch['size']
    if x + w > SIZE: x, y, row = 0, y + row, 0
    ch['at'] = (x, y); x += w; row = max(row, h)
print('atlas', y + row, 'of', SIZE); assert y + row <= SIZE
SS = 2; big = SIZE * SS; col = np.zeros((big, big, 3)); glo = np.zeros((big, big)); done = np.zeros((big, big), bool)
for ch in charts:
    uv = (ch['uv'] + ch['at']) * SS; w, h = ch['size'] * SS; pos = np.zeros((h, w, 3)); nor = np.zeros((h, w, 3)); hit = np.zeros((h, w), bool); o = np.array(ch['at']) * SS
    for t in ch['T']:
        a, b, c = uv[t] - o; lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int).clip(0); hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1; X, Y = np.meshgrid(np.arange(lo[0], min(hi[0], w)), np.arange(lo[1], min(hi[1], h))); q = np.stack([X + .5, Y + .5], -1); den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9: continue
        l0 = ((b[1] - c[1]) * (q[..., 0] - c[0]) + (c[0] - b[0]) * (q[..., 1] - c[1])) / den; l1 = ((c[1] - a[1]) * (q[..., 0] - c[0]) + (a[0] - c[0]) * (q[..., 1] - c[1])) / den; l2 = 1 - l0 - l1; m = (l0 > -.02) & (l1 > -.02) & (l2 > -.02); L = np.stack([l0, l1, l2], -1)[m]; pos[Y[m], X[m]] = L @ ch['P'][t]; nor[Y[m], X[m]] = L @ ch['N'][t]; hit[Y[m], X[m]] = True
    if not hit.any(): continue
    n = nor[hit]; n /= np.linalg.norm(n, axis=1, keepdims=True); f = NAMES[ch['name']][0]; p = pos[hit]; p = p - n * f(p)[:, None]; cc, gg = paint(ch['name'], p, n); cc = cc * shade(ch['name'], p, n)[:, None]
    _, (iy, ix) = distance_transform_edt(~hit, return_indices=True); full = np.zeros((h, w, 3)); full[hit] = cc; gl = np.zeros((h, w)); gl[hit] = gg; oy, ox = o[1], o[0]; col[oy:oy + h, ox:ox + w] = full[iy, ix]; glo[oy:oy + h, ox:ox + w] = gl[iy, ix]
im = np.dstack([col.clip(0, 255), 255 * (.25 + .75 * glo)]).astype('u1'); im = Image.fromarray(im, 'RGBA').resize((SIZE, SIZE), Image.BOX); os.makedirs(OUT, exist_ok=True); im.save(f'{OUT}/rider.webp', quality=90, method=6, exact=True); im.convert('RGB').save(f'{W}/atlas.png')

def glb(path, P, N, T, extra):
    blob, views, acc = b'', [], []
    def add(a, kind, comp, target):
        nonlocal blob
        a = np.ascontiguousarray(a); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target)); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); e = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=kind)
        if len(acc) == 0: e.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        acc.append(e); return len(acc) - 1
    at = dict(POSITION=add(P.astype('f4'), 'VEC3', 5126, 34962), NORMAL=add(N.astype('f4'), 'VEC3', 5126, 34962)); at.update({k: add(a, kind, comp, 34962) for k, (a, kind, comp) in extra.items()})
    g = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(name='rider', mesh=0)], meshes=[dict(name='rider', primitives=[dict(attributes=at, indices=add(T.reshape(-1).astype('u4'), 'SCALAR', 5125, 34963))])], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    j = json.dumps(g).encode(); j += b' ' * (-len(j) % 4); open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob)
A = []; base = 0; last = None
for name, P, N, T, parts in verts:
    for ch in (parts or last):
        s = V(1, 1, 1) if parts else M; p, n, t = ch['P'] * s, ch['N'] * s, ch['T'] if parts else ch['T'][:, ::-1]; o, w = weights(name, p); A.append((p, n, (ch['uv'] + ch['at']) / SIZE, o, w, t + base)); base += len(p)
    last = parts or last
P, N, U, J, WG, T = (np.concatenate([a[i] for a in A]) for i in range(6)); print('rider', len(P), 'points', len(T), 'triangles')
glb(f'{W}/rider.glb', P, N, T, dict(TEXCOORD_0=(U.astype('f4'), 'VEC2', 5126), JOINTS_0=(J, 'VEC4', 5121), WEIGHTS_0=(WG, 'VEC4', 5126)))
# Rivals and ghosts: bike and rider in one small mesh, painted on the points. bike.json is the bike at rest, taken from the running game
low = []; base = 0
for name in NAMES:
    for P, N, T in load(name, True): f = NAMES[name][0]; Q = both(P) if NAMES[name][4] else P; c, _ = paint(name, Q, N * np.where(NAMES[name][4] & (P[:, 2:] < 0), M, 1)); low.append((P, N, c * shade(name, Q, N * np.where(NAMES[name][4] & (P[:, 2:] < 0), M, 1))[:, None], T + base)); base += len(P)
P, N, C, T = (np.concatenate([a[i] for a in low]) for i in range(4))
pants_ = np.concatenate([np.full(len(q), name == 'pants') for name in NAMES for q, _, _ in load(name, True)])
bike = json.load(open(f'{W}/bike.json')); tex = np.array(Image.open(f'{OUT}/color.webp' if os.path.exists(f'{OUT}/color.webp') else f'{W}/color.webp').convert('RGB')) / 1.; bp, bt, bc = [], [], []; n = 0
for q in bike['parts']:
    if 'decal' in q['name'] or q['name'] in ('stopLights', 'tubes'): continue
    p = np.array(q['p']).reshape(-1, 3) + V(0, bike['groundY'], 0); u = np.array(q['u']).reshape(-1, 2); i = np.array(q['i'] or range(len(p))).reshape(-1, 3); bc.append(tex[(u[:, 1] * len(tex)).astype(int).clip(0, len(tex) - 1), (u[:, 0] * len(tex)).astype(int).clip(0, len(tex) - 1)]); bp.append(p); bt.append(i + n); n += len(p)
bp, bt, bc = np.concatenate(bp), np.concatenate(bt), np.concatenate(bc); _, first, inv = np.unique(bp.round(3), axis=0, return_index=True, return_inverse=True); bt = inv.reshape(-1)[bt]; bp = bp[first]; soft = np.zeros((len(bp), 3)); np.add.at(soft, inv.reshape(-1), bc); bc = soft / np.bincount(inv.reshape(-1))[:, None]; bt = bt[(bt[:, 0] != bt[:, 1]) & (bt[:, 1] != bt[:, 2]) & (bt[:, 0] != bt[:, 2])]
bp.astype('f4').tofile(f'{W}/moto.p'); (bc / 255).astype('f4').tofile(f'{W}/moto.n'); bt.astype('u4').tofile(f'{W}/moto.i'); print(subprocess.run(['node', f'{W}/simplify.mjs', W, 'moto', 'moto', '3000'], capture_output=True, text=True).stdout)
t = np.fromfile(f'{W}/moto.s', 'u4').reshape(-1, 3); u, i = np.unique(t, return_inverse=True); bp, bc, t = bp[u], bc[u], i.reshape(-1, 3); fn = np.cross(bp[t[:, 1]] - bp[t[:, 0]], bp[t[:, 2]] - bp[t[:, 0]]); bn = np.zeros_like(bp); [np.add.at(bn, t[:, k], fn) for k in range(3)]; bn /= np.linalg.norm(bn, axis=1, keepdims=True) + 1e-12
T = np.concatenate([T, t + len(P)]); pants_ = np.concatenate([pants_, np.zeros(len(bp), bool)]); P, N, C = np.concatenate([P, bp]), np.concatenate([N, bn]), np.concatenate([C, bc * 1.25]).clip(0, 255)
lin = (C / 255) ** 2.2; main = np.clip((lin[:, 1] - np.maximum(lin[:, 0], lin[:, 2])) / .12, 0, 1) * np.clip(lin[:, 1] / .3, .45, 1.2); second = pants_ * np.clip(lin.min(1) - .25, 0, .6) / .5
print('rival', len(P), 'points', len(T), 'triangles')
glb(f'{W}/rival.glb', P + V(0, .87, 0), N, T, dict(COLOR_0=(lin.astype('f4'), 'VEC3', 5126), _MASK=(np.stack([main, second], 1).astype('f4'), 'VEC2', 5126)))
