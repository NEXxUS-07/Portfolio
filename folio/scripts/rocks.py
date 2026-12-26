"""The rocks of Red Rock, made in Blender (pip install bpy): python3 scripts/rocks.py [preview folder]
A fine model with layers, cracks and worn edges gives its light and shade to one with few triangles. The colour of the layers comes from the material,
so rocks and ground belong together. Writes world/redrock/rocks.bin, read by sources/Game/Worlds/redrocks.js"""
import json, os, struct, sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.noise import fractal, noise
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/redrock/rocks.bin'
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def spline(points, n):
    p = np.array(points, float); s = np.linspace(0, len(p) - 1, n); out = []
    for v in s:
        i = min(int(v), len(p) - 2); t = v - i; a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]; out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)
def add(verts, faces):
    mesh = bpy.data.meshes.new('m'); mesh.from_pydata([tuple(map(float, v)) for v in verts], [], faces); mesh.update(); o = bpy.data.objects.new('m', mesh); bpy.context.collection.objects.link(o); return o
def tube(points, sides=20, rings=40):
    """points [x, y, z, half across the way, half along it]. y is up"""
    p = spline(points, rings); V, F = [], []; t = np.gradient(p[:, :3], axis=0); t /= np.linalg.norm(t, axis=1)[:, None]
    for i in range(rings):
        side = np.array([1., 0, 0]); up = np.cross(t[i], side); up /= np.linalg.norm(up)
        for k in range(sides): a = k / sides * 2 * np.pi; c, s = np.cos(a), np.sin(a); c, s = np.sign(c) * abs(c) ** .75, np.sign(s) * abs(s) ** .75; V.append(p[i, :3] + side * c * p[i, 4] + up * s * p[i, 3])
    for i in range(rings - 1):
        for k in range(sides): a, b = i * sides + k, i * sides + (k + 1) % sides; F.append((a, b, b + sides, a + sides))
    F += [tuple(range(sides))[::-1], tuple((rings - 1) * sides + k for k in range(sides))]; return add(V, F)
def lathe(profile, wide=(1, 1), at=(0, 0), seed=0, lobes=.16, sides=36, square=1.):
    """profile [radius, y] from below to above"""
    p = spline(profile, 40); V, F = [], []
    for i, (r, y) in enumerate(p):
        for k in range(sides):
            a = k / sides * 2 * np.pi; c, s = np.cos(a), np.sin(a); f = 1 + lobes * noise(Vector((c * 1.3 + seed, s * 1.3, y * .06 + seed))) * 1.6 + lobes * .5 * noise(Vector((c * 3 + seed, s * 3, y * .1)))
            c, s = np.sign(c) * abs(c) ** square, np.sign(s) * abs(s) ** square; V.append((c * r * f * wide[0] + at[0], y, s * r * f * wide[1] + at[1]))
    n = len(p)
    for i in range(n - 1):
        for k in range(sides): a, b = i * sides + k, i * sides + (k + 1) % sides; F.append((a, a + sides, b + sides, b))
    F += [tuple(range(sides)), tuple((n - 1) * sides + k for k in range(sides))[::-1]]; return add(V, F)

def finish(objects, voxel, target, layer, deep, rough, seed, cracks=0., soft=2):
    """One stone out of all pieces: layers worn in, cracks, then few triangles with the light of the many"""
    for o in objects: o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1: bpy.ops.object.join()
    o = objects[0]; q = o.modifiers.new('r', 'REMESH'); q.mode = 'VOXEL'; q.voxel_size = voxel; q = o.modifiers.new('s', 'SMOOTH'); q.factor = .5; q.iterations = soft
    mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    n = len(mesh.vertices); p = np.empty(n * 3); mesh.vertices.foreach_get('co', p); p = p.reshape(-1, 3); nv = np.array([v.normal[:] for v in mesh.vertices]); r = np.random.default_rng(seed)
    # Soft and hard layers lie flat, a little wavy: the soft ones are worn away
    table = r.random(400); bent = np.array([noise(Vector((a * .09 + seed, b * .02, c * .09))) for a, b, c in p]) * layer * 1.2; t = (p[:, 1] + bent) / layer + 100; i = t.astype(int); f = t - i; hard = table[i] * (1 - smooth(.72, 1, f)) + table[i + 1] * smooth(.72, 1, f); groove = np.exp(-((f - .86) / .1) ** 2)
    side = 1 - np.abs(nv[:, 1]); big = np.array([fractal(Vector((a / 3.1 + seed, b / 3.1, c / 3.1)), 1., 2., 3) for a, b, c in p / max(1, layer)]); tiny = np.array([fractal(Vector(v * 1.9), .9, 2., 3) for v in p])
    crack = np.array([1 - abs(noise(Vector((a * .55 / layer ** .5, b * .1, c * .55 / layer ** .5 + seed)))) for a, b, c in p]); crack = smooth(.93, .99, crack)
    move = side * ((hard - .5) * deep - groove * deep * .55) + big * rough + tiny * rough * .22 - crack * cracks * side; q_ = p + nv * move[:, None]; mesh.vertices.foreach_set('co', q_.reshape(-1)); mesh.update()
    fine = BVHTree.FromPolygons([Vector(v) for v in q_], [tuple(f.vertices) for f in mesh.polygons]); fine_n = np.array([v.normal[:] for v in mesh.vertices]); fine_f = [tuple(f.vertices) for f in mesh.polygons]
    o = bpy.data.objects.new('low', mesh); bpy.context.collection.objects.link(o); count = sum(len(f) - 2 for f in fine_f); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, target / count); o.modifiers.new('t', 'TRIANGULATE')
    low = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    P = np.array([v.co[:] for v in low.vertices]); I = np.array([f.vertices[:] for f in low.polygons]); keep = P[I][:, :, 1].max(1) > -.35 * layer; I = I[keep]; used = np.unique(I); new = np.zeros(len(P), int); new[used] = np.arange(len(used)); P, I = P[used], new[I]; low_n = np.array([v.normal[:] for v in low.vertices])[used]
    rays = []
    for i in range(40): a = i * 2.39996; y = 1 - (i + .5) / 40 * 1.3; f = np.sqrt(max(0, 1 - y * y)); rays.append(Vector((np.cos(a) * f, y, np.sin(a) * f)))
    N, L = [], []; span = np.ptp(P, 0).max()
    for v, own in zip(P, low_n):
        hit, normal, face, _ = fine.find_nearest(Vector(v)); mean = np.mean([fine_n[j] for j in fine_f[face]], 0); m = mean * .75 + own * .25; m /= np.linalg.norm(m); up = Vector(m); start = Vector(v) + up * voxel * 1.2
        lit = np.mean([0. if fine.ray_cast(start, d, span * .35)[0] is not None else 1. for d in rays if d.dot(up) > .05] or [0.]); N.append(m); L.append((.38 + .68 * lit) * (.7 + .3 * float(smooth(-.2, .12 * span, v[1]))))
    return P, np.array(N), np.clip(L, 0, 1), I

def hulls(P, cuts):
    """Bodies for the physics: the corners that stand out furthest, for each piece of the shape"""
    out = []; r = [];
    for i in range(18): a = i * 2.39996; y = 1 - (i + .5) / 18 * 2; f = np.sqrt(1 - y * y); r.append((np.cos(a) * f, y, np.sin(a) * f))
    for inside in cuts:
        q = P[inside(P)]
        if len(q) < 8: continue
        out.append([round(float(v), 2) for i in sorted(set((q @ np.array(r).T).argmax(0).tolist())) for v in q[i]])
    return out
everything = [lambda p: p[:, 1] > -9]

def arch(half, high, thick, seed, heavy=1.):
    """Over the way, which goes along x: half as wide as the way below it, and so high inside"""
    z = half + thick; top = high + thick * .62
    return [tube([(0, -2.2, -z - .9, thick * 1.35 * heavy, thick * 1.5), (.1, high * .28, -z, thick * 1.02 * heavy, thick * 1.12), (.2, high * .68, -z * .84, thick * .92, thick * .95), (0, top * .985, -z * .42, thick * .78, thick * .86), (-.2, top, z * .12, thick * .66, thick * .8), (-.1, high * .86, z * .66, thick * .74, thick * .84), (.1, high * .4, z * .97, thick * .95, thick * 1.02), (0, -2.2, z + .7, thick * 1.3, thick * 1.4)], 24, 60)]
def make():
    S = {}
    a = arch(6.4, 7.4, 3.3, 3, 1.15); S['arch'] = (finish(a, .2, 2300, 1.25, .5, .42, 5, .25), 'arch')
    a = arch(8.4, 9.2, 4.9, 8, 1.35) + [lathe([(4.2, -2), (3.9, 2), (3.1, 5), (2.2, 7.5), (.4, 8.6)], at=(1.8, -19), seed=4), lathe([(3, -2), (2.6, 1.5), (1.2, 3.6), (.2, 4.1)], at=(-1.6, 18), seed=9)]; S['archWide'] = (finish(a, .26, 2900, 1.5, .62, .5, 12, .3), 'arch')
    a = [lathe([(1.7, -.8), (1.35, .4), (.8, 1.5), (.92, 2.5), (.62, 3.4), (.7, 4.2), (.5, 4.8), (1.25, 5.25), (1.2, 5.9), (.5, 6.3), (.1, 6.4)], seed=2, lobes=.2), lathe([(.9, -.6), (.62, .8), (.42, 2.1), (.62, 2.6), (.3, 3.1), (.05, 3.2)], at=(1.5, .5), seed=7, lobes=.2)]; S['hoodoo'] = (finish(a, .11, 900, .62, .3, .16, 21, .1), 'towers')
    a = [lathe([(17, -3), (14.5, 1), (11, 5), (8.6, 7.4), (8.2, 9), (7.8, 16), (7.6, 21), (6.9, 22.6), (.5, 23.4)], (1.25, .9), seed=11, lobes=.3, sides=60, square=.8), lathe([(7, -2), (5, 4), (3.3, 8), (3, 14), (2.2, 15.6), (.3, 16)], at=(-13.5, 3), seed=17, lobes=.3)]; S['butte'] = (finish(a, .55, 1700, 3.2, 1.3, 1.1, 33, .8), 'butte')
    a = [lathe([(6, -1.4), (5.6, .4), (4.9, 2.1), (3.6, 3.6), (1.8, 4.5), (.2, 4.75)], (1.2, .85), seed=31, lobes=.24), lathe([(3, -1), (2.7, .5), (1.9, 1.8), (.7, 2.5), (.1, 2.6)], at=(4.9, 2.6), seed=36)]; S['dome'] = (finish(a, .19, 900, .95, .42, .3, 44, .16, 3), 'dome')
    a = [lathe([(1.0, -.5), (1.12, .1), (1.02, .7), (.72, 1.12), (.1, 1.2)], (1.15, .9), seed=51, lobes=.42, square=.72), lathe([(.45, -.3), (.45, .12), (.32, .42), (.05, .5)], at=(1.25, .5), seed=57, lobes=.4, square=.8)]; S['boulder'] = (finish(a, .055, 420, .42, .13, .12, 55, .05), 'one')
    a = [lathe([(w, y - .05), (w * 1.02, y + .1), (w * .98, y + t - .08), (w * .8, y + t), (.1, y + t + .02)], (1.35, .8), at, s, .3, 40, .72) for w, y, t, at, s in ((2.1, -.6, 1.05, (0, 0), 61), (1.75, .42, .42, (-.3, .15), 64), (1.35, .82, .5, (-.55, -.1), 69), (.8, 1.3, .3, (-.8, .1), 71))]; S['ledgeRock'] = (finish(a, .08, 620, .46, .16, .12, 66, .06, 1), 'one')
    a = [lathe([(w, -.35), (w, .05), (w * .93, .2 + k * .05), (.1, .26 + k * .06)], (1.4, .9), at, 81 + k, .3, 34, .7) for k, (w, at) in enumerate(((1.25, (0, 0)), (.6, (1.35, .8))))]; S['slab'] = (finish(a, .05, 320, .2, .05, .05, 88, .03, 1), 'one')
    return S
CUT = {'one': everything, 'dome': [lambda p: p[:, 0] < 4, lambda p: p[:, 0] > 3], 'towers': [lambda p: (p[:, 1] < 1.6), lambda p: (p[:, 1] > 1.2) & (p[:, 1] < 4.9) & (p[:, 0] < 1), lambda p: p[:, 1] > 4.6], 'butte': [lambda p: (p[:, 1] < 6) & (p[:, 0] > -9), lambda p: (p[:, 1] > 5) & (p[:, 0] > -9), lambda p: p[:, 0] < -8],
    'arch': [(lambda p, i=i: (np.abs(np.arctan2(p[:, 1] + 1.5, p[:, 2]) - (i + .5) * np.pi / 9) < np.pi / 14)) for i in range(-1, 10)]}
if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True); head, body = {}, b''
    def pack(a, kind):
        global body
        body += b'\0' * (-len(body) % 4); at = len(body); body += np.ascontiguousarray(a).astype(kind).tobytes(); return at
    shapes = make()
    for name, ((P, N, L, I), cut) in shapes.items():
        scale = round(float(abs(P).max()), 4); a, b, c = (P[I[:, k]] for k in range(3))
        if (np.cross(b - a, c - a) * N[I].mean(1)).sum() < 0: I = I[:, ::-1]
        bodies = hulls(P, CUT[cut]); head[name] = dict(count=len(P), triangles=len(I), scale=scale, position=pack(np.round(P / scale * 32767), '<i2'), normal=pack(np.round(N * 127), 'i1'), light=pack(np.round(L * 255), 'u1'), index=pack(I, '<u2'), hulls=bodies)
        print(f'{name:10} {len(P):5} corners {len(I):5} triangles  box {P.min(0).round(1)} {P.max(0).round(1)} bodies {len(bodies)} light {L.min():.2f}-{L.max():.2f}', flush=True)
    text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4); open(OUT, 'wb').write(struct.pack('<I', len(text)) + text + body); print(os.path.getsize(OUT) >> 10, 'KB')
    if len(sys.argv) > 1:
        # A picture of all of them
        scene = bpy.context.scene; x = 0; mat = bpy.data.materials.new('r'); mat.use_nodes = True; nt = mat.node_tree; b = nt.nodes['Principled BSDF']; g = nt.nodes.new('ShaderNodeNewGeometry'); s = nt.nodes.new('ShaderNodeSeparateXYZ'); w = nt.nodes.new('ShaderNodeTexNoise'); w.noise_dimensions = '1D'; w.inputs['Scale'].default_value = 1.6; r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = (.32, .075, .03, 1); r.color_ramp.elements[1].color = (.62, .24, .12, 1); r.color_ramp.elements[0].position = .4; r.color_ramp.elements[1].position = .6; nt.links.new(g.outputs['Position'], s.inputs[0]); nt.links.new(s.outputs['Z'], w.inputs['W']); nt.links.new(w.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .9
        for name, ((P, N, L, I), _) in shapes.items():
            k = 9 / np.ptp(P, 0).max(); mesh = bpy.data.meshes.new(name); mesh.from_pydata([(-p[2] * k + x, -p[0] * k, p[1] * k) for p in P], [], I.tolist()); mesh.materials.append(mat); mesh.shade_smooth(); mesh.normals_split_custom_set_from_vertices([(-n[2], -n[0], n[1]) for n in N]); o = bpy.data.objects.new(name, mesh); scene.collection.objects.link(o); x += 10
        bpy.ops.mesh.primitive_plane_add(size=300); sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 4; sun.rotation_euler = (.9, .2, .6); scene.collection.objects.link(sun); scene.world = bpy.data.worlds.new('w'); scene.world.use_nodes = True; scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .8, 1); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = x; cam.location = (x / 2 - 5, -60, 24); cam.rotation_euler = (1.22, 0, 0); scene.collection.objects.link(cam); scene.camera = cam
        scene.render.engine = 'CYCLES'; scene.cycles.samples = 12; scene.cycles.device = 'CPU'; scene.render.resolution_x = 1800; scene.render.resolution_y = 330; scene.render.filepath = sys.argv[1] + '/rocks.png'; bpy.ops.render.render(write_still=True)
