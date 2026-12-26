"""The animals of the off-road maps, built in Blender: bones and muscles as soft shapes that melt into one body, cut into a fine
mesh, reduced to a few thousand triangles (more in the face), then coloured, with the shade that lies between legs and under a belly.

    python3 -m venv v && v/bin/pip install bpy scikit-image
    v/bin/python folio/scripts/animals.py [--look folder] [names ...]

Writes world/terrain/animals-safari.bin and animals-amazon.bin, read by sources/Game/Worlds/bodies.js. +x is forward, +y up, the feet stand on 0.
Movement is in "joint", see World/Animals.js: legs have two and more, with the sign of their step
"""
import json, os, sys
import numpy as np, bpy
from skimage.measure import marching_cubes
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/terrain/animals-%s.bin')
AMAZON = 'jaguar capybara caiman dolphin monkey sloth toucan frog snake viper'.split()
REDROCK = 'ram coyote lizard'.split(); LAND = lambda n: 'amazon' if n in AMAZON else 'redrock' if n in REDROCK else 'safari'
V = lambda *a: np.array(a, float)
lin = lambda h: (lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4))(np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255)
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * np.asarray(t)[..., None]

rng = np.random.default_rng(7); TABLE = rng.random((64, 64, 64))
def noise(p):
    i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = np.abs(1 - dx - f[..., 0]) * np.abs(1 - dy - f[..., 1]) * np.abs(1 - dz - f[..., 2])
                out = out + w * TABLE[(i[..., 0] + dx) & 63, (i[..., 1] + dy) & 63, (i[..., 2] + dz) & 63]
    return out

class Body:
    """A list of soft cones [a, b, radius a, radius b, how wide, how soft, tag], both sides at once"""
    def __init__(self): self.parts = []; self.cuts = []; self.extra = []; self.waves = None; self.floor = None
    def cone(self, a, b, ra, rb=None, wide=1, soft=.06, tag='body'):
        a, b = [V(*q, 0) if len(q) == 2 else V(*q) for q in (a, b)]; self.parts.append((a, b, ra, ra if rb is None else rb, wide, soft, tag)); return self
    def ball(self, a, r, wide=1, soft=.05, tag='body'): return self.cone(a, a, r, r, wide, soft, tag)
    def chain(self, knots, soft=.06, tag='body'):          # knots [x, y, radius, wide] or [x, y, z, radius, wide]
        k = [(q[0], q[1], 0, *q[2:]) if len(q) == 4 else q for q in knots]
        for a, b in zip(k, k[1:]): self.cone(a[:3], b[:3], a[3], b[3], (a[4] + b[4]) / 2, soft, tag)
        return self
    def cut(self, a, r, soft=.02, wide=1, b=None): self.cuts.append((V(*a), V(*(b or a)), r, wide, soft)); return self
    @staticmethod
    def far(p, a, b, ra, rb, wide):
        s = V(1, 1, 1 / wide); q, u, w = p * s, a * s, b * s; d = w - u; n = d @ d
        t = np.clip(((q - u) @ d) / n, 0, 1) if n > 1e-9 else np.zeros(q.shape[:-1])
        # Flat shapes measure too long across: brought back
        return (np.sqrt(((q - u - t[..., None] * d) ** 2).sum(-1)) - (ra + (rb - ra) * t)) * min(1, wide)
    def __call__(self, p, tags=False):
        p = np.concatenate([p[..., :2], np.abs(p[..., 2:])], -1); out = None; near = {}
        for a, b, ra, rb, wide, soft, tag in self.parts:
            d = self.far(p, a, b, ra, rb, wide)
            if tags: near[tag] = np.minimum(near.get(tag, 9), d)
            if out is None: out = d; continue
            h = np.clip(.5 + .5 * (out - d) / soft, 0, 1); out = out + (d - out) * h - soft * h * (1 - h)
        for a, b, r, wide, soft in self.cuts:
            d = -self.far(p, a, b, r, r, wide); h = np.clip(.5 - .5 * (out - d) / soft, 0, 1); out = out + (d - out) * h + soft * h * (1 - h)
        if self.waves is not None: out = out + self.waves(p)
        if self.floor is not None: out = np.maximum(out, self.floor - p[..., 1])
        return (out, near) if tags else out

def surface(body, cell):
    lo = np.min([np.minimum(a, b) - max(ra, rb) * max(1, w) for a, b, ra, rb, w, _, _ in body.parts], 0) - cell * 4; hi = np.max([np.maximum(a, b) + max(ra, rb) * max(1, w) for a, b, ra, rb, w, _, _ in body.parts], 0) + cell * 4
    hi[2] = np.ceil(hi[2] / cell) * cell; lo[2] = -hi[2]
    n = np.ceil((hi - lo) / cell - 1e-6).astype(int) + 1; n[2] = 2 * round(hi[2] / cell) + 1; half = n[2] // 2
    axes = [lo[i] + np.arange(n[i]) * cell for i in range(3)]; p = np.stack(np.meshgrid(axes[0], axes[1], axes[2][half:], indexing='ij'), -1)
    f = body(p); f = np.concatenate([f[:, :, :0:-1], f], 2) if n[2] % 2 else f
    v, t, _, _ = marching_cubes(f, 0, spacing=(cell,) * 3); return v + lo, t[:, ::-1]
def grad(body, p, e):
    return np.stack([body(p + V(*np.eye(3)[i]) * e) - body(p - V(*np.eye(3)[i]) * e) for i in range(3)], -1) / (2 * e)
def unit(n): return n / np.maximum(1e-9, np.linalg.norm(n, axis=-1, keepdims=True))

def reduce(v, t, count, weight):
    big = 10 / np.ptp(v, 0).max(); v = v * big          # It is not exact with small numbers
    me = bpy.data.meshes.new('m'); me.from_pydata(v.tolist(), [], t.tolist()); ob = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(ob)
    g = ob.vertex_groups.new(name='keep')
    for level in range(11):
        at = np.nonzero(np.round(weight * 10) == level)[0]
        if len(at): g.add(at.tolist(), 1 - level * .085, 'REPLACE')
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, count / len(t)); m.vertex_group = 'keep'; m.vertex_group_factor = 1.2; m.use_collapse_triangulate = True
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); out.calc_loop_triangles()
    a = np.empty(len(out.vertices) * 3); out.vertices.foreach_get('co', a); b = np.empty(len(out.loop_triangles) * 3, int); out.loop_triangles.foreach_get('vertices', b)
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); return a.reshape(-1, 3) / big, b.reshape(-1, 3)

# Horns, ears, tails, eyes: small ones of their own. Points [x, y, z, half high, half wide]
def tube(points, colour, sides=6, steps=2, joint=0., both=False, end=None, flat=None):
    k = np.array(points, float); n = (len(k) - 1) * steps + 1; s = np.linspace(0, len(k) - 1, n); i = np.minimum(s.astype(int), len(k) - 2); f = (s - i)[:, None]
    q = np.concatenate([k[:1] * 2 - k[1:2], k, k[-1:] * 2 - k[-2:-1]]); a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
    r = .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3); r[:, 3:] = np.maximum(.002, r[:, 3:])
    way = unit(np.gradient(r[:, :3], axis=0)); side = np.zeros_like(way); last = V(0, 0, 1) if flat is None else V(*flat)
    for j in range(n): last = unit(last - way[j] * (last @ way[j])); side[j] = last
    up = np.cross(side, way); ang = np.arange(sides) / sides * 2 * np.pi; cc, ss = np.cos(ang), np.sin(ang)
    v = r[:, None, :3] + up[:, None] * (cc * r[:, 3:4])[..., None] + side[:, None] * (ss * r[:, 4:5])[..., None]
    m = unit(up[:, None] * (cc / r[:, 3:4])[..., None] + side[:, None] * (ss / r[:, 4:5])[..., None]); v, m = v.reshape(-1, 3), m.reshape(-1, 3)
    t = [q for j in range(n - 1) for e in range(sides) for q in ((j * sides + e, j * sides + (e + 1) % sides, (j + 1) * sides + e), (j * sides + (e + 1) % sides, (j + 1) * sides + (e + 1) % sides, (j + 1) * sides + e))]
    for j, w in ((0, -1), (n - 1, 1)):
        v = np.concatenate([v, [r[j, :3] + way[j] * w * r[j, 3:].min() * .3]]); m = np.concatenate([m, [way[j] * w]]); z = len(v) - 1
        t += [(j * sides + e, z, j * sides + (e + 1) % sides) if w < 0 else (j * sides + (e + 1) % sides, z, j * sides + e) for e in range(sides)]
    t = np.array(t); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); bad = (fn * m[t].sum(1)).sum(1) < 0; t[bad] = t[bad][:, ::-1]
    along = np.append(np.repeat(np.linspace(0, 1, n), sides), [0, 1]); c = mix(lin(colour)[None], lin(end or colour)[None], along); c = c * (.86 + noise(v * 23) * .28)[:, None]
    return [(v * V(1, 1, s), m * V(1, 1, s), c, t if s > 0 else t[:, ::-1], np.full(len(v), joint)) for s in ((1, -1) if both else (1,))]
BALL = None
def eye(at, r, colour='#120d0a', glint=True, white=None):
    out = []; u, w = np.meshgrid(np.linspace(0, np.pi, 5), np.arange(7) / 7 * 2 * np.pi, indexing='ij'); n = np.stack([np.sin(u) * np.cos(w), np.cos(u), np.sin(u) * np.sin(w)], -1).reshape(-1, 3)
    t = np.array([q for j in range(4) for e in range(7) for q in ((j * 7 + e, j * 7 + (e + 1) % 7, j * 7 + 7 + e), (j * 7 + (e + 1) % 7, j * 7 + 7 + (e + 1) % 7, j * 7 + 7 + e)) if not (j == 0 and q[1] < 7 and q[0] < 7) or True]); v = n * r + V(*at)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); keep = np.linalg.norm(fn, axis=1) > 1e-12; t, fn = t[keep], fn[keep]; bad = (fn * n[t].sum(1)).sum(1) < 0; t[bad] = t[bad][:, ::-1]
    c = np.tile(lin(colour), (len(v), 1)); pupil = n @ unit(V(.45, .1, .9)) > .8; c[pupil] = lin('#0b0806')
    return [(v * V(1, 1, s), n * V(1, 1, s), c, t if s > 0 else t[:, ::-1], np.zeros(len(v))) for s in (1, -1)]
# An ear like a cup: from the root to the tip, "wide" across, opened to the front
def ear(root, tip, wide, out, inside, thick=.012, joint=0., steps=2):
    a, b = V(*root), V(*tip); way = (-.75, 0, .66); at = lambda k, shift=0: a * (1 - k) + b * k + V(.66, 0, .75) * thick * shift
    back = tube([[*at(0), thick, wide * .62], [*at(.4), thick, wide * 1.15], [*at(.78), thick, wide * .95], [*at(1), thick * .6, wide * .3]], out, 8, steps, joint, True, flat=way)
    return back + tube([[*at(.12, .75), thick * .6, wide * .3], [*at(.42, .75), thick * .6, wide * .8], [*at(.85, .75), thick * .4, wide * .45]], inside, 6, 1, joint, True, flat=way)

# Legs. "front" are elbow to toe, "back" are hip to toe: [x, y, radius]
def legs(b, front, back, zf, zb, soft=.05, wide=.9):
    for name, line, z in (('front', front, zf), ('back', back, zb)):
        k = [(x, y, z * (1 if i else .86), r, wide if i else .7) for i, (x, y, r) in enumerate(line)]
        b.chain(k[:2], soft * 1.6, name); b.chain(k[1:], soft * .55, name)
    return b

def build(name, spec):
    b, paint, info = spec(); b.floor = 0 if info.get('hasLegs', True) else None; cell = info['cell']; v, t = surface(b, cell); size = info.get('size', (4200, 1050))
    hip = info.get('hip', 1); keep = np.zeros(len(v)); face = info.get('face')
    if face: keep = np.maximum(keep, 1 - step(np.linalg.norm(v[:, :2] - V(*face[:2]), axis=1), face[2] * .8, face[2] * 1.5))
    keep = np.maximum(keep, .35 * (1 - step(v[:, 1], hip * .25, hip * .7))) if info.get('hasLegs', True) else keep
    made = {}
    for level, count in zip(('high', 'low'), size):
        extra = b.extra if level == 'high' else [e for e in b.extra if len(e[3]) > info.get('least', 30)]
        rest = max(count * .55, count - sum(len(e[3]) for e in extra)); p, f = reduce(v, t, rest, keep * (1 if level == 'high' else .3))
        for _ in range(2): g = grad(b, p, cell * .7); p = p - g * (b(p) / np.maximum(.2, (g ** 2).sum(-1)))[:, None] * .9
        n = unit(grad(b, p, cell * 1.1)); fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
        if (fn * n[f].sum(1)).sum() < 0: f = f[:, ::-1]
        _, near = b(p, True); shade = np.ones(len(p)); r = hip * .05
        for i in range(1, 6): h = r * i * 1.5; shade -= np.maximum(0, h - b(p + n * h)) / h * .3 / i ** .5
        shade = np.clip(shade, .3, 1) ; shade *= .82 + .18 * step(n[:, 1], -.9, .2); c = paint(p, n, near) * shade[:, None]
        w = np.zeros(len(p))
        if info.get('hasLegs', True):
            body = near['body']; front, back = near.get('front', np.full(len(p), 9.)), near.get('back', np.full(len(p), 9.)); isLeg = (np.minimum(front, back) < body) & (p[:, 1] < hip)
            way = np.where(front < back, 1, -1) * np.sign(p[:, 2] + 1e-9); w = np.where(isLeg, way * (2 + np.maximum(0, hip - p[:, 1]) * .5), 0)
        head = info.get('head')
        if head: w = np.where(w == 0, step(p[:, 0], head[0], head[1]) * step(p[:, 1], *head[3:]) * head[2] if len(head) > 3 else step(p[:, 0], head[0], head[1]) * head[2], w)
        fit = info.get('fit', (1, 0)); g = info['open'](p) if 'open' in info else np.zeros(len(p))
        m = info['mark'](p, near) if 'mark' in info else np.zeros(len(p)); lists = [(p, n, c, f, w, m, g)] + [(*e, np.zeros(len(e[0])), info['open'](e[0]) if 'open' in info else np.zeros(len(e[0]))) for e in extra]; at = 0; out = [[] for _ in range(7)]
        for q in lists:
            for k in range(7): out[k].append(q[k] + at if k == 3 else q[k])
            at += len(q[0])
        made[level] = [np.concatenate(k) for k in out]; made[level][0] = made[level][0] * fit[0] + V(0, fit[1], 0)
    return made

SPECIES = {}
def species(f): SPECIES[f.__name__] = f; return f
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'species.py')).read())

def look(made, file, pattern=None):
    s = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    p, n, c, f, w, m, g = made; me = bpy.data.meshes.new('a'); me.from_pydata((p[:, [0, 2, 1]] * V(1, -1, 1)).tolist(), [], f.tolist()); ob = bpy.data.objects.new('a', me); s.collection.objects.link(ob)
    a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.clip(c, 0, 1), np.ones((len(c), 1))], 1).ravel()); me.normals_split_custom_set_from_vertices((n[:, [0, 2, 1]] * V(1, -1, 1)).tolist())
    mat = bpy.data.materials.new('m'); mat.use_nodes = True; at = mat.node_tree.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'c'; bs = mat.node_tree.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = .9; mat.node_tree.links.new(at.outputs[0], bs.inputs['Base Color']); me.materials.append(mat)
    lo, hi = p.min(0), p.max(0); mid = (lo + hi) / 2; big = max(hi[0] - lo[0], (hi[1] - lo[1]) * 1.25)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam; from mathutils import Vector; target = Vector((mid[0], 0, mid[1])); cam.location = target + Vector((.62, -1.5, .28)) * big; cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 48
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.4; sun.rotation_euler = (.75, .3, .5); s.collection.objects.link(sun); s.world = s.world or bpy.data.worlds.new('w'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .6, .68, 1)
    s.render.engine = 'CYCLES'; s.cycles.samples = 12; s.cycles.use_denoising = False; s.cycles.max_bounces = 2; s.render.resolution_x, s.render.resolution_y = 460, 340; s.render.filepath = file; s.view_settings.view_transform = 'Standard'; bpy.ops.render.render(write_still=True)

args = sys.argv[1:]; folder = args.pop(args.index('--look') + 1) if '--look' in args else None; args = [a for a in args if a != '--look']
names = args or list(SPECIES); cache = (folder or '/tmp') + '/animals.npz.d'; os.makedirs(cache, exist_ok=True)
for name in names:
    made = build(name, SPECIES[name]); print(name.ljust(11), *[f'{k} {len(m[3])} triangles, {len(m[0])} corners' for k, m in made.items()], 'size', np.round(made['high'][0].min(0), 2), np.round(made['high'][0].max(0), 2), flush=True)
    np.save(f'{cache}/{name}.npy', made, allow_pickle=True); folder and look(made['high'], f'{folder}/{name}.png')
# All that were made so far, a file for each land: places in 16 bits, directions and colours (their root) in 8
for land in sorted({LAND(n) for n in names}):
    head, parts, at = {}, [], 0
    def put(a, kind):
        global at
        raw = np.ascontiguousarray(a, kind).tobytes(); raw += b'\0' * (-len(raw) % 4); parts.append(raw); at += len(raw); return at - len(raw)
    for name in [n for n in SPECIES if LAND(n) == land and os.path.exists(f'{cache}/{n}.npy')]:
        made = np.load(f'{cache}/{name}.npy', allow_pickle=True).item(); head[name] = {}
        for level, (p, n, c, f, w, m, g) in made.items():
            lo = p.min(0); span = np.ptp(p, 0).max(); q = {'count': len(p), 'low': lo.round(5).tolist(), 'span': round(float(span), 5), 'triangles': len(f)}
            q['position'] = put(np.round((p - lo) / span * 65535), '<u2'); q['normal'] = put(np.round(n * 127), 'i1'); q['color'] = put(np.round(np.sqrt(np.clip(c, 0, 1)) * 255), 'u1'); q['swing'] = put(np.round(w * 8000), '<i2')
            if g.any(): q['open'] = put(np.round(g * 8000), '<i2')
            if m.any(): q['mark'] = put(np.round(m * 100), '<i2')
            q['index'] = put(f, '<u2'); head[name][level] = q
    text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4); open(OUT % land, 'wb').write(len(text).to_bytes(4, 'little') + text + b''.join(parts)); print(land, len(head), 'kinds', os.path.getsize(OUT % land) >> 10, 'KB')
