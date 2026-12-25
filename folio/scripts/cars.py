"""
What models.py needs to write a car: its materials, the shade between its parts, and the file. No car is made here.
Colours: COLOR_0 is sRGB with 1 in alpha where the paint goes, COLOR_1 is gloss, metal, shade from the things around, light.
"""
import bpy, os, subprocess, json, struct
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
RADIUS, AXLE, TRACK = 0.46, 1.05, 0.78
#        colour     paint gloss metal light
MATS = {
    'paint': ('#ffffff', 1, .92, .0, 0), 'black': ('#17181a', 0, .35, .0, 0), 'trim': ('#202224', 0, .5, .0, 0), 'gloss': ('#0c0d0f', 0, .95, .0, 0),
    'steel': ('#2a2c30', 0, .55, .5, 0), 'alu': ('#c3c7cc', 0, .72, .9, 0), 'chrome': ('#e6e9ec', 0, .95, 1, 0), 'rubber': ('#1b1b1c', 0, .16, .0, 0), 'gum': ('#262627', 0, .1, .0, 0),
    'glass': ('#0a0f14', 0, 1, .15, 0), 'under': ('#101112', 0, .15, .0, 0), 'white': ('#f0efe9', 0, .3, 0, 0), 'lens': ('#dfe8ee', 0, 1, .35, .22), 'led': ('#fff6df', 0, .5, 0, 1),
    'amber': ('#ff8a1c', 0, .95, 0, .35), 'red': ('#c9151b', 0, .95, 0, .3), 'hook': ('#d3301c', 0, .7, .1, 0), 'rope': ('#c4311f', 0, .1, 0, 0), 'orange': ('#ee6a1e', 0, .4, 0, 0),
    'olive': ('#535b38', 0, .4, 0, 0), 'case': ('#33373a', 0, .4, 0, 0), 'strap': ('#d99b2b', 0, .15, 0, 0), 'wood': ('#a8713d', 0, .35, 0, 0), 'spring': ('#e8a21d', 0, .8, .1, 0), 'rim': ('#34373b', 0, .8, .6, 0), 'disc': ('#8f9499', 0, .7, .9, 0)
}
L = 1                       # 1 for the garage, 0 for the ride

# ---- Together: long edges are split, so that the shade between things is soft
def split(p, n, m, longest):
    for _ in range(6):
        e = np.stack([np.linalg.norm(p[:, (i + 1) % 3] - p[:, i], axis=1) for i in range(3)], 1) > longest
        if not e.any(): break
        out = [[], [], []]; keep = ~e.any(1); out[0].append(p[keep]); out[1].append(n[keep]); out[2].append(m[keep])
        mid = lambda a, i: (a[:, i] + a[:, (i + 1) % 3]) / 2
        for code in range(1, 8):
            s = np.array([(e[:, 0] * 1 + e[:, 1] * 2 + e[:, 2] * 4) == code])[0]
            if not s.any(): continue
            on = [bool(code >> i & 1) for i in range(3)]; count = sum(on)
            for a, store in ((p[s], out[0]), (n[s], out[1])):
                c = [a[:, i] for i in range(3)]; q = [mid(a, i) for i in range(3)]; tri = lambda *v: store.append(np.stack(v, 1))
                if count == 3: tri(c[0], q[0], q[2]); tri(q[0], c[1], q[1]); tri(q[2], q[1], c[2]); tri(q[0], q[1], q[2])
                elif count == 1: i = on.index(True); j, k = (i + 1) % 3, (i + 2) % 3; tri(c[i], q[i], c[k]); tri(q[i], c[j], c[k])
                else: i = on.index(False); j, k = (i + 1) % 3, (i + 2) % 3; tri(c[k], q[k], q[j]); tri(q[k], c[i], c[j]); tri(q[k], c[j], q[j])
            out[2] += [m[s]] * (count + 1)
        p, n, m = (np.concatenate(o) for o in out)
    n = n / np.maximum(1e-9, np.linalg.norm(n, axis=2))[:, :, None]; return p, n, m

def shade(meshes, others, away=.004, least=0):
    """ How open each corner is to the sky and the sides. "least" is for paint: small parts behind a panel make no stains on it """
    soup = np.concatenate([m[0] for m in meshes.values()] + others + [np.array([[[-9, -9, 0], [9, -9, 0], [9, 9, 0]], [[-9, -9, 0], [9, 9, 0], [-9, 9, 0]]], float)])
    tree = BVHTree.FromPolygons(soup.reshape(-1, 3).tolist(), np.arange(len(soup) * 3).reshape(-1, 3).tolist()); count = 24 if L else 40
    k = np.arange(count) + .5; z = np.sqrt(1 - k / count); a = k * 2.39996; rays = np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1); out = {}
    for name, (p, n, m) in meshes.items():
        keys = np.concatenate([np.round(p.reshape(-1, 3), 4), np.round(n.reshape(-1, 3), 2)], 1); unique, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True); values = np.empty(len(unique))
        for i, f in enumerate(first):
            q, v = p.reshape(-1, 3)[f], n.reshape(-1, 3)[f]; t = np.cross(v, (1, 0, 0) if abs(v[0]) < .8 else (0, 1, 0)); t /= max(1e-9, np.linalg.norm(t)); b = np.cross(v, t); d = rays[:, :1] * t + rays[:, 1:2] * b + rays[:, 2:] * v; o = Vector(q + v * away); free = 0
            for x in d:
                hit = tree.ray_cast(o, Vector(x), .7)[3]; free += 1 if hit is None else min(1, hit / .7) ** .6 * .85
            values[i] = free / count
        out[name] = values[back.reshape(-1)]
        if least: paint = np.repeat(np.array([v[1] for v in MATS.values()])[m], 3) > 0; out[name][paint] = least + (1 - least) * out[name][paint]
    return out

def write(path, meshes, shades):
    doc = {'asset': {'version': '2.0', 'generator': 'folio/scripts/models.py'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': [{}], 'materials': [{'name': 'car'}]}; data = b''
    table = np.array([[*(int(v[0][i:i + 2], 16) for i in (1, 3, 5)), v[1] * 255] for v in MATS.values()]).astype(np.uint8); kind = np.array([[v[2], v[3], 0, v[4]] for v in MATS.values()]); total = 0
    def add(a, kind, form, normal=False):
        nonlocal data
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(data), 'byteLength': a.nbytes}); one = {'bufferView': len(doc['bufferViews']) - 1, 'componentType': kind, 'count': len(a), 'type': form}
        if normal: one['normalized'] = True
        if form == 'VEC3' and kind == 5126: one['min'], one['max'] = a.min(0).tolist(), a.max(0).tolist()
        doc['accessors'].append(one); data += a.tobytes(); data += b'\0' * (-len(data) % 4); return len(doc['accessors']) - 1
    for name, (p, n, m) in meshes.items():
        q, v = p.reshape(-1, 3), n.reshape(-1, 3); q, v = (np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype(np.float32) for a in (q, v)); m3 = np.repeat(m, 3); look = kind[m3].copy(); look[:, 2] = shades[name]
        rows = np.concatenate([np.round(q, 4), np.round(v, 2), table[m3] / 255., np.round(look, 2)], 1); _, first, back = np.unique(rows, axis=0, return_index=True, return_inverse=True); total += len(p)
        at = {'POSITION': add(q[first], 5126, 'VEC3'), 'NORMAL': add(v[first], 5126, 'VEC3'), 'COLOR_0': add(table[m3][first], 5121, 'VEC4', True), 'COLOR_1': add((look[first] * 255).round().astype(np.uint8), 5121, 'VEC4', True)}
        doc['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': add(back.reshape(-1).astype(np.uint32), 5125, 'SCALAR'), 'material': 0}]}); doc['nodes'].append({'name': name, 'mesh': len(doc['meshes']) - 1}); doc['scenes'][0]['nodes'].append(len(doc['nodes']) - 1)
        print('  ', name, len(p), 'triangles')
    doc['buffers'][0]['byteLength'] = len(data); text_ = json.dumps(doc).encode(); text_ += b' ' * (-len(text_) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text_) + len(data)) + struct.pack('<I4s', len(text_), b'JSON') + text_ + struct.pack('<I4s', len(data), b'BIN\0') + data)
    if not L:                   # For the others on the trail
        subprocess.run([ROOT + '/folio/node_modules/.bin/gltf-transform', 'simplify', path, path[:-4] + '-far.glb', '--ratio', '0.25', '--error', '0.02'], check=True, stdout=subprocess.DEVNULL); compress(path[:-4] + '-far.glb')
    compress(path); print(path, total, 'triangles', os.path.getsize(path) // 1024, 'KB')

def compress(path):
    subprocess.run([ROOT + '/folio/node_modules/.bin/gltf-transform', 'draco', path, path, '--quantize-position', '14', '--quantize-normal', '9', '--quantize-color', '8', '--quantize-generic', '8'], check=True, stdout=subprocess.DEVNULL)

def preview(path, meshes, shades):
    bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; table = [v for v in MATS.values()]; mats = []
    for (c, paint, gloss, metal, light) in table:
        m = bpy.data.materials.new('m'); b = m.node_tree.nodes['Principled BSDF']; rgb = [(int((c if not paint else '#b8301c')[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = 1 - gloss * .85; b.inputs['Metallic'].default_value = metal; b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = light * 2; mats.append(m)
    sets = [(p, n, m) for k, (p, n, m) in meshes.items() if k != 'wheel']
    for x in (AXLE, -AXLE):
        for s in (1, -1): p, n, m = meshes['wheel']; f = np.array([s, s, 1]); sets.append((p * f + np.array([x, -s * TRACK, RADIUS]), n * f, m))
    for p, n, m in sets:
        mesh = bpy.data.meshes.new('m'); mesh.from_pydata(p.reshape(-1, 3).tolist(), [], np.arange(len(p) * 3).reshape(-1, 3).tolist()); [mesh.materials.append(x) for x in mats]; mesh.polygons.foreach_set('material_index', m); mesh.shade_smooth(); mesh.normals_split_custom_set(n.reshape(-1, 3).tolist()); scene.collection.objects.link(bpy.data.objects.new('m', mesh))
    bpy.ops.mesh.primitive_plane_add(size=40); world = bpy.data.worlds.new('w'); scene.world = world; world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .6, .7, 1)
    light = bpy.data.lights.new('l', 'AREA'); light.energy = 500; light.size = 3; o = bpy.data.objects.new('l', light); o.location = (3, -4, 5); o.rotation_euler = (Vector((0, 0, 1)) - o.location).to_track_quat('-Z', 'Y').to_euler(); scene.collection.objects.link(o)
    camera = bpy.data.cameras.new('c'); camera.lens = 50; o = bpy.data.objects.new('c', camera); scene.collection.objects.link(o); scene.camera = o; scene.render.engine = 'CYCLES'; scene.cycles.samples = 24; scene.cycles.use_denoising = True; scene.render.resolution_x, scene.render.resolution_y = 1000, 640
    for i, at in enumerate(((5.2, -4.4, 2.6), (-5.2, -4.2, 3.0))):
        o.location = at; o.rotation_euler = (Vector((0, 0, 1.1)) - o.location).to_track_quat('-Z', 'Y').to_euler(); scene.render.filepath = f'{path}{i}.png'; bpy.ops.render.render(write_still=True)
