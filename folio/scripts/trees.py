"""Trees and big plants of NEXX Peak, the Amazon and the Safari, made in Blender (pip install bpy): <blender python> scripts/trees.py
Each has a skeleton of branches. A fine, fused model of it gives the light and the shade to a light one with few triangles,
and the leaves stand on the real ends of the branches. Writes world/terrain/trees.bin, read by sources/Game/World/WildTrees.js"""
import json, os, struct, sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.noise import fractal, noise

OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/terrain/trees.bin'
CELL = {'sprig': (0, 0), 'palm': (1, 0), 'fern': (0, 1), 'pine': (1, 1)}
EDGE = 8 / 1024
V = lambda *a: np.array(a, float)
unit = lambda v: v / (np.linalg.norm(v) + 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def rgb(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

def curve(points, count):
    """count places on a soft line through points [x, y, z, radius]"""
    p = np.array(points, float); n = len(p); out = []
    for s in np.linspace(0, n - 1, count):
        i = min(int(s), n - 2); t = s - i; a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, n - 1)]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.array(out); out[:, 3] = np.maximum(out[:, 3], .008)
    return out

class Tree:
    def __init__(self, seed):
        self.r = np.random.default_rng(seed); self.wood = []; self.cards = []; self.strips = []

    def branch(self, points, sides, rings, colours, grain=1, flare=None, moss=None, tip=True):
        """points [x, y, z, radius]; tip: ends in a point"""
        self.wood.append(dict(points=points, sides=sides, rings=rings, colours=[rgb(c) for c in colours], grain=grain, flare=flare, moss=moss and rgb(moss), tip=tip))
        return points

    def bough(self, start, end, r0, r1, sides, rings, colours, sag=0, wild=.12, **more):
        """From start to end, first more upright (sag > 0: first more flat), a little crooked"""
        a, b = V(*start), V(*end); long = np.linalg.norm(b - a); pts = []
        for t in np.linspace(0, 1, 4):
            p = a + (b - a) * t; p[1] += np.sin(t * np.pi) * long * -sag
            if 0 < t < 1: p += self.r.normal(0, wild * long * .3, 3)
            pts.append([*p, r0 + (r1 - r0) * t ** .8])
        return self.branch(pts, sides, rings, colours, **more)

    def card(self, at, out, size, colour, middle, cell='sprig', sway=.3, face=.65, flat=False):
        """One picture of leaves at a place, that looks along out"""
        r = self.r; n = unit(unit(out) * face + r.normal(0, .55, 3) * (1 - face) + V(0, .3, 0))
        if flat: n = unit(V(out[0] * .45, 1, out[2] * .45) + r.normal(0, .2, 3))
        x = unit(np.cross(n, unit(r.normal(size=3)))); y = np.cross(n, x)
        self.cards.append(dict(at=V(*at), x=x * size / 2, y=y * size / 2, colour=colour, middle=V(*middle), cell=cell, sway=sway))

    def tuft(self, centre, radius, count, size, colours, crown, flat=.7, **more):
        """Leaves around the end of a branch, more of them on its upper half"""
        for i in range(count):
            a = i * 2.39996 + self.r.uniform(0, .7); up = 1 - (i + .5) / count * 1.55; f = np.sqrt(max(0, 1 - up * up)); d = V(np.cos(a) * f, up, np.sin(a) * f)
            far = radius * self.r.uniform(.55, 1)
            self.card(V(*centre) + d * V(far, far * flat, far), d + unit(V(*centre) - V(*crown)) * .5, size * self.r.uniform(.82, 1.18), rgb(colours[self.r.integers(len(colours))]) * self.r.uniform(.86, 1.12), crown, **more)

    def frond(self, at, angle, length, width, rise, hang, colour, cell='palm', steps=4, sway=.25, fold=.18, ribs=3, roll=0, curl=0):
        """A long leaf that rises and hangs down. ribs 2: flat, with half the triangles"""
        self.strips.append(dict(at=V(*at), angle=angle, length=length, width=width, rise=rise, hang=hang, colour=rgb(colour) if isinstance(colour, str) else colour, cell=cell, steps=steps, sway=sway, fold=fold, ribs=ribs, roll=roll, curl=curl))

    # ---- shapes
    def tube(self, b, sides, rings, wide=1):
        """Rings of a branch: places, how far along, and their own directions"""
        path = curve(b['points'], rings + 1); tangent = np.gradient(path[:, :3], axis=0); side = None; out = []
        for i, (p, t) in enumerate(zip(path, tangent)):
            t = unit(t); side = unit(np.cross(t, V(0, 0, 1) if abs(t[2]) < .9 else V(1, 0, 0))) if side is None else unit(side - t * side.dot(t)); up = np.cross(t, side); ring = []
            for k in range(sides):
                a = k / sides * 2 * np.pi; d = side * np.cos(a) + up * np.sin(a); radius = p[3] * wide
                if b['flare']: radius *= 1 + b['flare'](np.arctan2(d[2], d[0]), i / rings)
                ring.append(p[:3] + d * radius)
            out.append(ring)
        return path, np.array(out)

    def fused(self, voxel, relief):
        """All the wood as one fine model with bark"""
        verts, faces = [], []
        for b in self.wood:
            sides, rings = 14 if b['flare'] is None else 48, max(10, b['rings'] * 4); _, rows = self.tube(b, sides, rings); n = len(verts); verts += list(rows.reshape(-1, 3))
            for i in range(rings):
                for k in range(sides): faces.append((n + i * sides + k, n + i * sides + (k + 1) % sides, n + (i + 1) * sides + (k + 1) % sides, n + (i + 1) * sides + k))
            faces += [tuple(n + k for k in range(sides))[::-1], tuple(n + rings * sides + k for k in range(sides))]
        mesh = bpy.data.meshes.new('wood'); mesh.from_pydata([tuple(v) for v in verts], [], faces); mesh.update()
        ob = bpy.data.objects.new('wood', mesh); bpy.context.collection.objects.link(ob)
        m = ob.modifiers.new('fuse', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel
        m = ob.modifiers.new('soft', 'SMOOTH'); m.factor = .5; m.iterations = 3
        done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        points = [v.co.copy() for v in done.vertices]; normals = [v.normal.copy() for v in done.vertices]
        # Furrows along the trunk
        for i, (p, n) in enumerate(zip(points, normals)):
            f = noise(Vector((p.x / relief * .5, p.y / relief * .1, p.z / relief * .5)))
            points[i] = p + n * (relief * .16 * (abs(f) * 2 - .5))
        polygons = [tuple(p.vertices) for p in done.polygons]; tree = BVHTree.FromPolygons(points, polygons)
        bpy.data.objects.remove(ob)
        return tree, normals, polygons

    def shade(self, p):
        """How much light of the sky comes to these places through the leaves: 0..1"""
        if not self.discs: return np.ones(len(p))
        at = np.array([d[0] for d in self.discs]); area = np.array([d[1] for d in self.discs]); way = at[None] - p[:, None]; far = np.linalg.norm(way, axis=2)
        high = np.clip(way[..., 1] / (far + .01) * .75 + .25, 0, 1)
        return np.exp(-(area[None] * high / (far ** 2 * 4 + area[None] * 3 + .05)).sum(1) * .5)

    def leaf_shapes(self):
        P, N, UV, C, S, I, M = [], [], [], [], [], [], []
        def place(cell, u, v): cu, cv = CELL[cell]; return ((cu + EDGE + u * (1 - 2 * EDGE)) / 2, (cv + EDGE + v * (1 - 2 * EDGE)) / 2)
        for c in self.cards:
            n = len(P)
            for u, v in ((0, 0), (1, 0), (1, 1), (0, 1)):
                p = c['at'] + c['x'] * (u * 2 - 1) + c['y'] * (v * 2 - 1); q = (p - c['middle']) * V(1, 1.5, 1)
                P.append(p); N.append(unit(unit(q) + V(0, .35, 0))); UV.append(place(c['cell'], u, v)); C.append(c['colour']); S.append(c['sway']); M.append(1)
            I += [(n, n + 1, n + 2), (n, n + 2, n + 3)]
        for s in self.strips:
            n = len(P); cos, sin = np.cos(s['angle']), np.sin(s['angle']); along = high = 0; k = s['ribs']; over = V(-sin, 0, cos)
            for i in range(s['steps'] + 1):
                t = i / s['steps']; tilt = s['rise'] - s['hang'] * t; step = s['length'] / s['steps']
                if i: a = tilt + s['hang'] / s['steps'] / 2; along += np.cos(a) * step; high += np.sin(a) * step
                lift = V(-np.sin(tilt) * cos, np.cos(tilt), -np.sin(tilt) * sin); wide = over * np.cos(s['roll']) + lift * np.sin(s['roll'])
                for side in ((-1, 0, 1) if k == 3 else (-1, 1)):
                    p = s['at'] + V(cos * along, high, sin * along) + over * s['curl'] * t * t * s['length'] + wide * side * s['width'] / 2
                    if side and k == 3: p[1] -= s['width'] * s['fold']
                    P.append(p); N.append(unit(lift * V(.6, 1, .6) + V(cos * .25, .15, sin * .25) + over * side * .35)); UV.append(place(s['cell'], t, side / 2 + .5))
                    C.append(s['colour'] * (.74 + t * .36)); S.append(s['sway'] * t); M.append(0)
                if i:
                    for j in range(k - 1): a = n + (i - 1) * k + j; I += [(a, a + k, a + 1), (a + 1, a + k, a + k + 1)]
        return [np.array(x, float) for x in (P, N, UV, C, S)] + [np.array(I, int)]

    def build(self, voxel=.05, relief=.12, thick=1.0, bright=1.0):
        self.discs = [(c['at'], (np.linalg.norm(c['x']) * 2) ** 2 * .45) for c in self.cards]
        for s in self.strips: self.discs.append((s['at'] + V(np.cos(s['angle']) * .5, np.sin(s['rise'] - s['hang'] * .5) * .5, np.sin(s['angle']) * .5) * s['length'], s['length'] * s['width'] * .4))
        tree, normals, polygons = self.fused(voxel, relief)
        leaves = None
        if self.cards or self.strips:
            P, N, UV, C, S, I = self.leaf_shapes(); light = self.shade(P); light = light / np.quantile(light, .9)
            C = C * (.36 + .72 * np.clip(light, 0, 1.1) ** thick)[:, None] * bright
            leaves = dict(position=P, normal=N, uv=UV, color=C, sway=S, index=I)
        rays = []
        for i in range(48):
            a = i * 2.39996; y = 1 - (i + .5) / 48 * 1.5; f = np.sqrt(1 - y * y); rays.append(Vector((np.cos(a) * f, y, np.sin(a) * f)))
        P, N, G, C, K, I = [], [], [], [], [], []
        for b in self.wood:
            sides, rings = b['sides'], b['rings']; path, rows = self.tube(b, sides, rings, 1.06); n = len(P)
            long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path[:, :3], axis=0), axis=1))]); mean = path[:, 3].mean(); wide = max(.28, mean * 2); turns = max(1, round(2 * np.pi * mean / wide)); shift = self.r.random()
            last = rings - 1 if b['tip'] else rings
            for i in range(last + 1):
                for k in range(sides + 1):          # The first and the last are one place, with two places in the picture of the bark
                    p = rows[i, k % sides]; v = Vector(p); hit, _, face, _ = tree.find_nearest(v); own = Vector(unit(p - path[i, :3])); normal = own
                    if face is not None:
                        normal = sum((normals[j] for j in polygons[face]), Vector()).normalized()
                        if normal.dot(own) < -.2: normal = own
                        normal = (normal * .7 + own * .3).normalized()
                    start = v + own * (voxel * 1.6 + relief * .2); lit = np.mean([0 if tree.ray_cast(start, d, 3)[0] is not None else 1 for d in rays if d.dot(normal) > .05] or [0])
                    light = 1.14 * (.5 + .6 * lit) * (.55 + .45 * self.shade(p[None])[0]) * (.66 + .38 * smooth(-.1, .9, p[1]))
                    f = fractal(Vector((p[0] * 3.1, p[1] * 1.1, p[2] * 3.1)), 1, 2, 3); m = np.clip(.5 + f * 1.1, 0, 1); c = b['colours'][0] * (1 - m) + b['colours'][-1] * m
                    if b['moss'] is not None:
                        g = np.clip(smooth(.1, .8, noise(Vector((p[0] * 1.3 + 9, p[1] * .7, p[2] * 1.3))) + normal.y * .8 + .5 - p[1] * .05), 0, 1) * .65; c = c * (1 - g) + b['moss'] * g
                    P.append(p); N.append(normal); C.append(c * light); K.append(b['grain']); G.append((k / sides * turns + shift, long[i] / wide / 1.6 + shift))
            for i in range(last):
                for k in range(sides): a = n + i * (sides + 1) + k; d = a + sides + 1; I += [(a, d, a + 1), (a + 1, d, d + 1)]
            if b['tip']:
                end = len(P); P.append(path[-1, :3]); N.append(unit(path[-1, :3] - path[-2, :3])); C.append(C[-1]); K.append(b['grain']); G.append((shift + turns / 2, long[-1] / wide / 1.6 + shift))
                I += [(n + last * (sides + 1) + k, end, n + last * (sides + 1) + k + 1) for k in range(sides)]
        P, I = np.array(P), np.array(I, int)
        # Outsides are outside
        a, b, c = (P[I[:, k]] for k in range(3)); want = np.array(N)[I].mean(1); turned = (np.cross(b - a, c - a) * want).sum(1).sum() < 0
        if turned: I = I[:, ::-1]
        return dict(position=P, normal=np.array(N, float), grain=np.array(G), kind=np.array(K), color=np.array(C), index=I), leaves

around = lambda n, f=0: [(i / n * 2 * np.pi + f, i) for i in range(n)]
GREENS = ['#34552a', '#56773a', '#42672f', '#6c843c']; UMBRELLA = ['#6f7c2c', '#8c9236', '#5b6e2a', '#a39a3c']; BUSH = ['#64782c', '#7f8c38', '#526a28']
KAPOK, TRUNK, PALM = ['#6b5b4a', '#a89781'], ['#3f2f23', '#7c6249'], ['#6f6252', '#a39479']; VINE = ['#3f4f26', '#6b7a3a']
ACACIA, BAOBAB, GREY, DOUM, CACTUS = ['#4a2b1e', '#8f5a3b'], ['#6d4a3a', '#b98a6a'], ['#6a5c50', '#a99684'], ['#5f4a38', '#a08464'], ['#4e6a34', '#7d9450']
roots = lambda n, high, much, start=0: lambda a, t: max(0, np.cos(a * n + start)) ** 2 * max(0, 1 - t * high) ** 1.5 * much

def conifer(t, high, wide, count, colours, bark, first, foot):
    t.branch([[0, -.3, 0, foot * 1.25], [.02, .5, 0, foot], [.03, high * .5, .02, foot * .62], [0, high * .99, 0, .02]], 5, 3, bark, flare=roots(5, 5, .4))
    for i in range(count):
        # From below to the top, in uneven whorls. The young ones above rise, the old ones hang
        k = (i + .5) / count; y = first + (high - first) * (1 - (1 - k) ** .74) ; y += t.r.uniform(-.09, .09); long = wide * (1 - (y - first) / (high - first + .32)) ** .82 * t.r.uniform(.78, 1.12) + .22
        c = rgb(colours[t.r.integers(len(colours))]) * t.r.uniform(.84, 1.16)
        t.frond((0, y + .08, 0), i * 2.39996 + t.r.uniform(-.25, .25), long, long * .56 + .34, .12 + k * .62 + t.r.uniform(-.14, .14), .62, c, 'pine', 1, .12, fold=t.r.uniform(.2, .36), curl=t.r.uniform(-.1, .1))      # Folded like a roof, so it is not a blade from the side
    top = high - .5
    for a, i in around(3): t.frond((0, top, 0), a, .85, .42, 1.42, .1, colours[i % len(colours)], 'pine', 1, .1, ribs=2)

def broad(t, trunk, ends, fork, bark, thick, sides, rings, twigs, moss=None):
    """Boughs from the trunk to the ends, each with some twigs. Gives the places of all tips"""
    path = curve(trunk, 40); tips = []
    for i, e in enumerate(ends):
        y = fork[0] + (fork[1] - fork[0]) * (i * .618 % 1); s = path[np.argmin(abs(path[:, 1] - y))]
        b = t.bough(s[:3], e, min(thick, s[3] * .85), thick * .2, sides, rings, bark, sag=-.08 if e[1] - s[1] < 1 else .1, moss=moss); tips.append(V(*e)); p = curve(b, 20)
        for k in range(twigs):
            q = p[8 + k * 4]; d = unit(V(*e) - s[:3]); d = unit(d + np.cross(d, V(0, 1, 0)) * (1 if k % 2 else -1) * .9 + V(0, .35, 0)); l = np.linalg.norm(V(*e) - s[:3]) * t.r.uniform(.34, .46)
            end = q[:3] + d * l; t.branch([[*q[:3], q[3] * .8], [*(q[:3] + d * l * .5 + V(0, .06, 0)), q[3] * .5], [*end, .01]], 3, 1, bark); tips.append(end)
    return tips

def fir(t): conifer(t, 5.45, 1.95, 95, ['#3f5c33', '#4d6b3a', '#36523a'], ['#4a372b', '#6e5644'], .55, .2); return dict(voxel=.04, relief=.07, thick=1.1, bright=1.05)
def pine(t): conifer(t, 4.05, 1.5, 63, ['#8fa6a0', '#6f8a80', '#b9c9c9'], ['#4a372b', '#6e5644'], .45, .17); return dict(voxel=.04, relief=.07, bright=1.05)
def gum(t):
    trunk = t.branch([[0, -.3, 0, .32], [.03, .5, 0, .22], [.16, 1.9, .05, .17], [.05, 3.3, 0, .11], [.1, 4.6, .1, .03]], 5, 4, ['#6a5342', '#a08a72'], flare=roots(4, 6, .4))
    ends = [(1.35, 4.25, .3), (-1.15, 4.4, -.7), (-.25, 4.2, 1.15), (.35, 4.6, -1.2)]; broad(t, trunk, ends, (2, 3), ['#6a5342', '#a08a72'], .1, 3, 2, 0)
    for e, n in zip([(.1, 5.05, .1)] + ends, (16, 13, 13, 12, 11)): t.tuft(e, .82, n - 1, 1.05, ['#667f38', '#7e9440', '#56743a'], (0, 3.9, 0), .68)
    return dict(voxel=.035, relief=.06)
def snag(t):
    B = ['#776d63', '#a89d90']; t.branch([[0, -.3, 0, .32], [.02, .6, 0, .2], [-.05, 2.4, .05, .14], [.1, 4.5, 0, .05]], 6, 4, B, flare=roots(4, 5, .5))
    for y, l, a, up in ((1.4, .95, .9, .35), (1.95, 1.1, 2.9, .5), (2.4, .9, 4.5, .1), (2.8, .8, 1.7, .6), (3.2, .65, 5.6, .5), (3.6, .55, 3.4, .7), (3.95, .4, .4, .8)):
        c, s = np.cos(a), np.sin(a); t.branch([[0, y, 0, .06], [c * l * .5, y + up * l * .3, s * l * .5, .04], [c * l, y + up * l, s * l, .01]], 3, 2, B)
    return dict(voxel=.03, relief=.06)
def kapok(t):
    trunk = t.branch([[0, -.4, 0, 1.0], [.03, .9, 0, .78], [0, 2.8, .04, .62], [-.08, 6, 0, .55], [.06, 9.2, .04, .44], [0, 11.6, 0, .16]], 15, 9, KAPOK, flare=roots(5, 3.1, 1.45), moss='#5b6b34')
    ends = [(np.cos(a) * (3.3 + i % 2 * .9), 11.6 + i % 3 * .5, np.sin(a) * (3.3 + i % 2 * .9)) for a, i in around(7, .4)]
    tips = broad(t, trunk, ends, (8.2, 10.2), KAPOK, .27, 5, 3, 2) + [V(0, 13.1, 0), V(1, 12.8, 1), V(-1, 12.7, -.9)]
    for i, e in enumerate(tips): t.tuft(e + V(0, .15, 0), 1.25, 9 if i % 3 else 11, 1.5, GREENS, (0, 10.4, 0), .5)
    for x, y, z, l in ((1.9, 11, 1.3, 2.8), (-1.7, 11, 1.5, 3.4), (-1, 11, -2.1, 2.6), (1.4, 11, -1.9, 3.6)): t.branch([[x, y, z, .03], [x + .14, y - .5 - l * .4, z, .03], [x, y - .5 - l, z + .1, .015]], 3, 3, VINE, 0)
    return dict(voxel=.08, relief=.22)
def jungle(t):
    trunk = t.branch([[0, -.3, 0, .34], [.02, .5, 0, .25], [.12, 2, .06, .2], [-.04, 3.8, 0, .14], [0, 5.5, 0, .04]], 6, 5, TRUNK, flare=roots(4, 5, .8), moss='#55682f')
    ends = [(1.5, 5, .4), (-1.3, 5.15, -.8), (-.3, 4.75, 1.5), (.6, 5.2, -1.45), (-1.35, 5.5, .75)]
    tips = broad(t, trunk, ends, (2.5, 4), TRUNK, .11, 3, 2, 1) + [V(0, 6.1, 0)]
    for i, e in enumerate(tips): t.tuft(e, .82 if i % 2 else .95, 12 if i in (0, 2, 4, 10) else 11, 1.08, GREENS, (0, 4.6, 0), .65)
    t.branch([[1.05, 4.7, .5, .025], [.8, 3.3, .6, .03], [1, 2.3, .7, .012]], 3, 2, VINE, 0)
    return dict(voxel=.04, relief=.08)
def acai(t):
    t.branch([[0, -.2, 0, .2], [.03, .35, 0, .125], [.16, 2.4, .05, .1], [.02, 5.15, 0, .085]], 7, 7, PALM, flare=lambda a, k: max(0, 1 - k * 9) * .4, tip=False)
    t.branch([[.02, 5.05, 0, .1], [0, 5.5, 0, .12], [0, 6.05, 0, .03]], 7, 3, ['#54702f', '#7a9244'], 0)
    for a, i in around(3, .5): c, s = np.cos(a), np.sin(a); t.branch([[c * .08, 5.12, s * .08, .03], [c * .34, 5.05, s * .34, .07], [c * .42, 4.6, s * .42, .1], [c * .42, 4.35, s * .42, .03]], 5, 3, ['#34203f', '#4c3158'], 0)
    for i in range(15):
        k = i / 14; dry = i < 2; t.frond((0, 5.72 + k * .16, 0), i * 2.39996, 2.75 - k * .5 + t.r.uniform(-.15, .15), 1.15, .1 + k * 1.22, 1.75 - k * .35, '#8a7440' if dry else ['#46682f', '#5f7c38', '#557436'][i % 3], 'palm', 6, .25, .24, curl=t.r.uniform(-.12, .12))
    return dict(voxel=.03, relief=.05, bright=1.05)
def bamboo(t):
    for a, i in around(13):
        q = .16 + (i * .618 % 1) * .42; c, s = np.cos(a), np.sin(a); h = 4.7 + (i * .37 % 1) * 1.4; lean = .35 + (i * .53 % 1) * .75
        B = [['#8f9c4a', '#a9ab5c'], ['#7a8c3e', '#8f9c4a'], ['#a39a50', '#8c9446']][i % 3]
        b = t.branch([[c * q, -.2, s * q, .07], [c * (q + lean * .12), h * .45, s * (q + lean * .12), .065], [c * (q + lean * .45), h * .8, s * (q + lean * .45), .045], [c * (q + lean), h, s * (q + lean), .012]], 4, 3, B, 0); p = curve(b, 30)
        for k in range(16):
            v = p[10 + int(k * 1.2)]; t.frond(v[:3], a + (k * 2.4) + t.r.uniform(-.4, .4), t.r.uniform(.85, 1.25), .62, t.r.uniform(-.1, .6), 1.4, ['#6f8a3a', '#5a7634', '#7d9444'][(i + k) % 3], 'palm', 1, .3, ribs=2, roll=t.r.uniform(-.5, .5))
    return dict(voxel=.03, relief=.03)
def bush(t):
    for a, i in around(4, .4): t.branch([[0, -.1, 0, .05], [np.cos(a) * .5, .55, np.sin(a) * .5, .01]], 3, 1, TRUNK)
    for e, n, s in (((0, .72, 0), 17, .68), ((.72, .45, .3), 12, .52), ((-.6, .45, -.42), 12, .55), ((-.15, .4, .7), 9, .45)): t.tuft(e, s, n, .86, GREENS, (0, 0, 0), .8, sway=.12)
    return dict(voxel=.02, relief=.03)
def liana(t):
    for s in (-1, 1):
        trunk = t.branch([[0, -.3, s * 6.35, .55], [0, .8, s * 6.28, .42], [.08, 4, s * 6.2, .34], [0, 7, s * 6.05, .26], [.1, 8.6, s * 6, .08]], 8, 6, TRUNK, flare=roots(5, 4.5, .75), moss='#55682f')
        ends = [(1.5, 8.5, s * 5.2), (-1.7, 8.3, s * 5.6), (.5, 8.6, s * 7.6), (-.9, 8, s * 7.5)]; tips = broad(t, trunk, ends, (5, 6.8), TRUNK, .16, 4, 2, 1) + [V(.1, 9.4, s * 6)]
        for i, e in enumerate(tips): t.tuft(e, .95, 10, 1.3, GREENS, (0, 7, s * 6.2), .6)
        t.tuft((.2, 7.75, s * 3.4), .55, 6, .8, GREENS, (0, 7, s * 3.4), .6)
    t.branch([[0, 7.3, -6.1, .22], [.12, 7.55, -3.6, .15], [-.05, 7.3, -1, .13], [.1, 7.35, 1.6, .13], [0, 7.6, 3.8, .15], [0, 7.3, 6.1, .22]], 5, 9, TRUNK, moss='#55682f', tip=False)
    t.branch([[.1, 7.0, -6, .06], [-.2, 7.75, -3, .05], [.2, 7.1, -.5, .05], [-.2, 7.6, 2.4, .05], [.15, 7, 6, .06]], 3, 9, VINE, 0, tip=False)
    for i, z in enumerate((-3.6, -2.3, -1, .5, 1.7, 3.1)): l = 1.2 + (i * 7 % 5) * .4; t.branch([[0, 7.4, z, .04], [.1, 7.3 - l * .5, z + .08, .04], [0, 7.2 - l, z, .015]], 3, 3, VINE, 0)
    for i, z in enumerate((-2.8, .2, 2.4)):
        for a, k in around(3, i): t.frond((.05, 7.5, z), a, .55, .22, 1.1, .8, ['#8a5a4a', '#5d7a3a', '#a85c4c'][k], 'fern', 1, .05, ribs=2)
    return dict(voxel=.06, relief=.14)
def acacia(t):
    trunk = t.branch([[0, -.3, 0, .42], [.03, .4, 0, .3], [.2, 1.5, .08, .24], [.05, 2.7, 0, .2], [.1, 3.4, .1, .08]], 7, 5, ACACIA, flare=roots(4, 5, .65))
    ends = [(np.cos(a + i % 2 * .3) * (2.7 + i % 3 * .5), 5.0 + i % 2 * .25, np.sin(a + i % 2 * .3) * (2.7 + i % 3 * .5)) for a, i in around(6)]; tips = []; path = curve(trunk, 40)
    for i, e in enumerate(ends):
        # Up and out like the ribs of an umbrella
        e = V(*e); y = 1.9 + i % 3 * .35; s = path[np.argmin(abs(path[:, 1] - y))][:3]; b = [[*s, .14], [s[0] + e[0] * .3, 3.15, s[2] + e[2] * .3, .105], [e[0] * .66, 4.2, e[2] * .66, .065], [*e, .012]]; t.branch(b, 4, 3, ACACIA); p = curve(b, 20); tips.append(e)
        for k, (at, turn) in enumerate(((10, 1), (13, -1))): q = p[at]; d = unit(V(e[0], 0, e[2])); d = unit(d + np.cross(d, V(0, 1, 0)) * turn * .8); end = q[:3] + d * 1.15; end[1] = 5.1; t.branch([[*q[:3], .05], [*((q[:3] + end) / 2 + V(0, .1, 0)), .035], [*end, .01]], 3, 2, ACACIA); tips.append(end)
    tips += [V(.2, 5.5, .1), V(1, 5.45, -.7), V(-.9, 5.45, .6)]
    for i, e in enumerate(tips):
        # Lie in layers, like a roof
        for j, q in enumerate((.1, .55, .7, .85, .95, 1.05, .8)):
            a = j * 2.4 + i; at = e + V(np.cos(a) * q, .22 + j % 3 * .15 + t.r.uniform(-.06, .06), np.sin(a) * q)
            t.card(at, V(e[0] * .15, 1, e[2] * .15), t.r.uniform(1.05, 1.42), rgb(UMBRELLA[t.r.integers(4)]) * t.r.uniform(.86, 1.1), (0, 1.5, 0), sway=.2, flat=True)
    return dict(voxel=.05, relief=.1, thick=1.1, bright=.86)
def baobab(t):
    trunk = t.branch([[0, -.5, 0, 1.95], [0, .7, 0, 1.8], [.1, 2.6, 0, 1.78], [.02, 4.6, .05, 1.5], [0, 6.2, 0, 1.05], [0, 7.4, 0, .5], [.1, 8.3, 0, .15]], 16, 9, BAOBAB, flare=lambda a, k: np.cos(a * 7) * .045 + max(0, np.cos(a * 5 + 1)) * max(0, 1 - k * 5) * .3)
    for a, i in around(8):
        far = 3.1 + i % 2 * 1.2; f = a + .15; e = V(np.cos(f) * far, 8.9 + i % 3 * .6, np.sin(f) * far); y = 5.5 + i % 3 * .6
        b = [[np.cos(a) * .5, y, np.sin(a) * .5, .48], [np.cos(a) * far * .42, y + 1.05, np.sin(a) * far * .42, .3], [np.cos(a - .1) * far * .72, y + 2.05, np.sin(a - .1) * far * .72, .17], [*e, .03]]; t.branch(b, 6, 4, BAOBAB); p = curve(b, 24); tips = [e]
        for at, turn, l in ((13, 1, 1.5), (17, -1, 1.2), (20, .6, .8)): q = p[at]; d = V(np.cos(f), 0, np.sin(f)); d = unit(d * .7 + np.cross(d, V(0, 1, 0)) * turn + V(0, .75, 0)); end = q[:3] + d * l; t.branch([[*q[:3], q[3] * .6], [*(q[:3] + d * l * .5 + V(0, -.05, 0)), q[3] * .35], [*end, .012]], 3, 2, BAOBAB); tips.append(end)
        for k, e in enumerate(tips): t.tuft(e, .62, 5 if k < 3 else 4, .92, UMBRELLA, (0, 7.5, 0), .55, sway=.25)
    return dict(voxel=.09, relief=.3)
def doum(t):
    t.branch([[0, -.3, 0, .28], [0, .9, 0, .19], [.03, 2, 0, .18]], 7, 4, DOUM, flare=lambda a, k: max(0, 1 - k * 4) * .3, tip=False); heads = []
    for s, y in ((1, 3.4), (-1, 3)):
        t.branch([[0, 1.75, 0, .16], [s * .28, 2.35, .04 * s, .15], [s * .6, y, .1 * s, .13]], 6, 3, DOUM, tip=False)
        for k, (dx, dz, up) in enumerate(((.42, .35, 1.75), (-.12, -.5, 1.35))): e = V(s * (.6 + dx), y + up, .1 * s + dz * s); t.branch([[s * .6, y - .12, .1 * s, .12], [s * .6 + dx * s * .7, y + up * .4, .1 * s + dz * s * .7, .105], [*e, .09]], 5, 3, DOUM, tip=False); heads.append(e)
    for j, e in enumerate(heads):
        for i in range(11): k = i / 10; t.frond(e, i * 2.39996 + j, 1.3 + t.r.uniform(-.1, .15), .95, -.45 + k * 1.75, .75, ['#a08a4c', '#6f8238', '#8a9444', '#7a8a3c'][0 if i == 0 else 1 + i % 3], 'palm', 2, .2, .2)
        for a, i in around(2, j): c, s = np.cos(a), np.sin(a); t.branch([[e[0] + c * .1, e[1] - .08, e[2] + s * .1, .04], [e[0] + c * .22, e[1] - .22, e[2] + s * .22, .11], [e[0] + c * .24, e[1] - .4, e[2] + s * .24, .03]], 4, 2, ['#7a431f', '#a8642f'], 0)
    return dict(voxel=.04, relief=.07)
def euphorbia(t):
    t.branch([[0, -.3, 0, .3], [0, .6, 0, .22], [0, 1.7, 0, .17]], 7, 3, GREY, flare=roots(4, 4, .3), tip=False)
    for i in range(24):
        a = i * 2.39996; k = i / 23; far = .16 + np.sqrt(k) * 1.18; c, s = np.cos(a), np.sin(a); top = 4 - k * 1.05 + t.r.uniform(-.15, .15); y = 1.65 - k * .55
        t.branch([[c * .05, y, s * .05, .08], [c * far * .7, y + .28, s * far * .7, .1], [c * far, y + .95, s * far, .115], [c * far * 1.06, top, s * far * 1.06, .05]], 4, 3, CACTUS, 0)
    return dict(voxel=.035, relief=.04)
def deadtree(t):
    trunk = t.branch([[0, -.3, 0, .34], [.1, .9, 0, .22], [-.08, 2.3, .08, .15], [.22, 3.4, 0, .08], [.35, 4.4, .05, .012]], 6, 5, GREY, flare=roots(4, 5, .6))
    broad(t, trunk, [(1.45, 2.95, .55), (-1.25, 3.35, .75), (-.2, 3.6, -1.25), (.75, 2.35, -.95), (-.7, 2.2, -.55)], (1.3, 2.9), GREY, .1, 4, 3, 2)
    return dict(voxel=.035, relief=.08)
def thorn(t):
    for a, i in around(6, .3): c, s = np.cos(a), np.sin(a); t.branch([[0, -.1, 0, .05], [c * .3, .45, s * .3, .035], [c * .75, 1.0 - i % 2 * .2, s * .75, .008]], 3, 1, ['#4e3a2c', '#8a6f58'])
    for e, n, s in (((0, 1.0, 0), 16, .72), ((.85, .66, .35), 13, .56), ((-.72, .68, -.5), 13, .58), ((-.25, .55, .8), 11, .5), ((.35, .6, -.8), 8, .45)): t.tuft(e, s, n, .72, BUSH, (0, .1, 0), .75, sway=.12)
    return dict(voxel=.02, relief=.03)

# Red Rock, a file of its own: trees.py redrock
JUNIPER = ['#5a4a3e', '#a8917a']; DUSTY = ['#5f7340', '#74854a', '#4f6338', '#889457']
def juniper(t):
    # Old, short and twisted, half of it dead
    trunk = t.branch([[0, -.3, 0, .36], [.1, .35, .05, .26], [-.12, 1.05, .12, .21], [.12, 1.75, -.05, .15], [.1, 2.5, 0, .05]], 6, 5, JUNIPER, flare=roots(4, 4, .6))
    ends = [(1.15, 2.1, .5), (-1.2, 1.95, .3), (.2, 2.35, -1.1), (-.35, 2.3, 1.05)]; tips = broad(t, trunk, ends, (.7, 1.7), JUNIPER, .12, 4, 3, 1) + [V(.1, 2.95, 0), V(.5, 2.7, .5), V(-.5, 2.65, -.4)]
    t.branch([[.05, 1.2, 0, .08], [.8, 1.6, -.7, .05], [1.35, 2.35, -1.05, .01]], 3, 3, ['#8d8378', '#bdb3a6']); t.branch([[-.05, .9, 0, .07], [-.8, 1.1, -.75, .04], [-1.3, 1.65, -1.1, .01]], 3, 3, ['#8d8378', '#bdb3a6'])
    for i, e in enumerate(tips): t.tuft(e, .62 if i % 2 else .72, 9, .82, DUSTY, (0, 1.5, 0), .72, sway=.12)
    return dict(voxel=.035, relief=.09, bright=1.05)
def pinyon(t):
    trunk = t.branch([[0, -.3, 0, .28], [.04, .6, 0, .19], [-.06, 1.7, .06, .14], [.05, 3.1, 0, .03]], 6, 4, ['#4d3a2e', '#8a6c55'], flare=roots(4, 5, .4))
    for i in range(11):
        k = i / 10; a = i * 2.39996; y = .95 + k * 1.95; far = 1.35 * (1 - k * .62); e = V(np.cos(a) * far, y + .22, np.sin(a) * far); t.branch([[0, y - .15, 0, .055], [*(e * V(.55, 1, .55) + V(0, -.12, 0)), .035], [*e, .008]], 3, 2, ['#4d3a2e', '#8a6c55']); t.tuft(e, .52, 6, .78, ['#4f6a3a', '#62793f', '#435c35'], (0, 1.4, 0), .7, sway=.12)
    t.tuft((0, 3.15, 0), .42, 6, .66, ['#4f6a3a', '#62793f'], (0, 1.4, 0), .9, sway=.12); return dict(voxel=.035, relief=.07)
def sage(t):
    for a, i in around(4, .4): t.branch([[0, -.08, 0, .035], [np.cos(a) * .3, .3, np.sin(a) * .3, .008]], 3, 1, ['#6b5d4e', '#9a8a76'])
    for e, n, s in (((0, .42, 0), 11, .42), ((.36, .28, .2), 8, .33), ((-.32, .28, -.24), 8, .34), ((-.08, .25, .38), 6, .28)): t.tuft(e, s, n, .5, ['#8d9670', '#a3a981', '#7c8762', '#b0ad84'], (0, 0, 0), .8, sway=.1)
    return dict(voxel=.02, relief=.02, bright=1.08)
def yucca(t):
    for i in range(22): k = i / 21; t.frond((0, .06, 0), i * 2.39996, .78 + t.r.uniform(-.1, .1), .16, .28 + k * 1.15, .25, ['#7f8f58', '#96a06a', '#6d7f4c', '#a89b62'][i % 4], 'palm', 1, .04, ribs=2)
    t.branch([[0, 0, 0, .03], [.03, 1, 0, .025], [.05, 1.9, .02, .01]], 3, 2, ['#8a7a4c', '#b5a068'], 0)
    for i in range(6): a = i * 2.4; t.branch([[.04, 1.2 + i * .1, 0, .015], [.04 + np.cos(a) * .1, 1.25 + i * .1, np.sin(a) * .1, .05], [.04 + np.cos(a) * .12, 1.16 + i * .1, np.sin(a) * .12, .02]], 3, 1, ['#d9cda0', '#efe6c4'], 0)
    return dict(voxel=.02, relief=.02)
def cactus(t):
    # Prickly pear: flat pads on pads, red fruit
    def pad(at, a, lean, size):
        up = V(np.cos(a) * np.sin(lean), np.cos(lean), np.sin(a) * np.sin(lean)); t.branch([[*(at - up * .03), .03 * size], [*(at + up * .16 * size), .13 * size], [*(at + up * .32 * size), .15 * size], [*(at + up * .47 * size), .02]], 6, 3, ['#5f7f42', '#86a058'], 0); return at + up * .44 * size
    for a, i in around(5, .3):
        p = pad(V(np.cos(a) * .16, 0, np.sin(a) * .16), a, .35, 1.0)
        for k in (-1, 1):
            q = pad(p, a + k * 1.2, .55, .78)
            if (i + k) % 2: e = q; t.branch([[*e, .02], [*(e + V(0, .06, 0)), .035], [*(e + V(0, .11, 0)), .01]], 4, 1, ['#b0305a', '#d8486a'], 0)
    return dict(voxel=.02, relief=.015)
RED = dict(juniper=430, pinyon=460, sage=110, yucca=130, cactus=700)

# Triangles of the plants that stood there before: no more than those
MOST = dict(fir=416, gum=192, pine=288, snag=128, kapok=1178, jungle=386, acai=1122, bamboo=684, bush=114, liana=956, baobab=1260, acacia=590, doum=946, euphorbia=592, deadtree=218, thorn=142)
if 'redrock' in sys.argv: MOST, OUT = RED, OUT.replace('terrain/trees', 'redrock/plants')
only = sys.argv[1:]; head, body = {}, b''; bpy.ops.wm.read_factory_settings(use_empty=True)
def pack(a, kind):
    global body
    if len(body) % 2: body += b'\0'
    at = len(body); body += np.ascontiguousarray(a).astype(kind).tobytes(); return at
bad = 0
for i, (name, most) in enumerate(MOST.items()):
    tree = Tree(100 + i); more = globals()[name](tree); wood, leaves = tree.build(**more); entry = {}
    for key, g in (('wood', wood), ('leaves', leaves)):
        if g is None: continue
        scale = float(abs(g['position']).max()); n = len(g['position'])
        e = dict(count=n, triangles=len(g['index']), scale=round(scale, 5), position=pack(np.round(g['position'] / round(scale, 5) * 32767).clip(-32767, 32767), '<i2'), index=pack(g['index'], '<u2'), normal=pack(np.round(g['normal'] * 127), 'i1'), color=pack(np.round(np.sqrt(g['color'].clip(0, 1)) * 255), 'u1'))
        if key == 'wood': e |= dict(grain=pack(np.round(g['grain'] * 1024).clip(-32767, 32767), '<i2'), kind=pack(g['kind'], 'u1'))
        else: e |= dict(uv=pack(np.round(g['uv'] * 65535), '<u2'), sway=pack(np.round(g['sway'] * 255), 'u1'))
        entry[key] = e
    head[name] = entry; w, l = entry['wood']['triangles'], entry.get('leaves', {}).get('triangles', 0); bad += w + l > most
    P = np.vstack([g['position'] for g in (wood, leaves) if g]); print(f"{name:10} wood {w:4} leaves {l:4} sum {w + l:5} before {most:5} {'TOO MANY' if w + l > most else ''}  box {P.min(0).round(1)} {P.max(0).round(1)}", flush=True)
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
if bad: sys.exit(f'{bad} with too many triangles, nothing written')
open(OUT, 'wb').write(struct.pack('<I', len(text)) + text + body); print(os.path.getsize(OUT) >> 10, 'KB')
