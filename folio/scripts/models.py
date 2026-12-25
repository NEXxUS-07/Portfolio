"""
Prepares the car models of Kaushik for the off-road game, in the same format as cars.py: garage, ride and far.
    python folio/scripts/models.py <ridge | s70 | s79 | runner> <file.glb>
Letters of brands are left out, the front looks to +x, and the wheels get the size of those in the physics.
"""
import bpy, os, sys
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cars

CARS = {
    # scale, front and side place of the wheels, paint, wheel, left out
    'ridge': dict(scale=.86, paint='Graphite metallic', rubber='Mud terrain', out=('COMANCHE', 'Jeep')),
    's70': dict(scale=.82, paint='Glacier silver', rubber='Trail rubber', out=()),
    's79': dict(scale=.82, paint='Glacier silver', rubber='Trail rubber', out=()),
    'runner': dict(scale=.84, paint='Glacier silver', rubber='Trail rubber', out=('ANACONDA', 'TOYOTA', 'TRD PRO'))
}
LIGHT = {'Lens': .85, 'Reflectors': .7, 'Amber': .3, 'Brake': .3}
TARGET = {'wheel': 3600, 'body': 15000, 'bar': 2600, 'load': 4200, 'spare': 3000}

def read(name, path):
    car = CARS[name]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=path); k = car['scale']
    materials = [m for m in bpy.data.materials if m.node_tree and m.node_tree.nodes.get('Principled BSDF')]; mats = {}
    for m in materials:
        b = m.node_tree.nodes['Principled BSDF']; rgb = np.array(b.inputs['Base Color'].default_value[:3])
        if b.inputs['Base Color'].is_linked:
            image = next(n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image).image; a = np.empty(len(image.pixels), np.float32); image.pixels.foreach_get(a); a = a.reshape(-1, 4)[::97, :3]; print(m.name, 'picture', a.mean(0), 'varies', a.std(0)); rgb = a.mean(0) ** 2.2
        srgb = np.where(rgb < .0031, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-9) ** (1 / 2.4) - .055); srgb = np.maximum(srgb, .035)
        paint = m.name == car['paint']; rubber = m.name == car['rubber']
        mats[m.name] = ('#' + ''.join('%02x' % int(round(min(1, v) * 255)) for v in srgb), int(paint), .92 if paint else .14 if rubber else 1 - b.inputs['Roughness'].default_value * .95, 0 if paint else b.inputs['Metallic'].default_value * .45, LIGHT.get(m.name, 0))
    cars.MATS = mats; order = list(mats); pieces = {}; base = track = 0
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or any(word in o.name for word in car['out']): continue
        mesh = o.data; count = len(mesh.loop_triangles) or (mesh.calc_loop_triangles(), len(mesh.loop_triangles))[1]
        loops = np.empty(count * 3, int); mesh.loop_triangles.foreach_get('loops', loops); vertex = np.empty(len(mesh.loops), int); mesh.loops.foreach_get('vertex_index', vertex)
        co = np.empty(len(mesh.vertices) * 3); mesh.vertices.foreach_get('co', co); co = co.reshape(-1, 3); normal = np.empty(len(mesh.loops) * 3); mesh.corner_normals.foreach_get('vector', normal); normal = normal.reshape(-1, 3)
        world = np.array(o.matrix_world); turn = np.array(o.matrix_world.to_3x3().inverted_safe().transposed()); p = (co @ world[:3, :3].T + world[:3, 3])[vertex[loops]].reshape(-1, 3, 3); n = (normal[loops] @ turn.T); n = (n / np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]).reshape(-1, 3, 3)
        slot = np.empty(count, int); mesh.loop_triangles.foreach_get('material_index', slot); m = np.array([order.index(x.name) for x in mesh.materials])[slot]
        # Which piece each island of triangles belongs to
        flat = np.round(p.reshape(-1, 3), 4); _, ids = np.unique(flat, axis=0, return_inverse=True); ids = ids.reshape(-1, 3); parent = np.arange(ids.max() + 1)
        while True:
            low = parent[ids].min(1); new = parent.copy(); np.minimum.at(new, ids.reshape(-1), np.repeat(low, 3)); new = new[new]
            if (new == parent).all(): break
            parent = new
        island = parent[ids[:, 0]]; lo = np.full((len(parent), 3), 9.); hi = -lo; np.minimum.at(lo, island, p.min(1)); np.maximum.at(hi, island, p.max(1)); lo, hi = lo[island], hi[island]
        part = np.full(count, 'body', object); full = o.name
        if full.startswith('Wheel'): part[:] = 'wheel'
        elif name == 'ridge':
            if full == 'Fascia': part[(hi[:, 0] < -2.2) & (lo[:, 2] < .93) & (hi[:, 2] < 1.12)] = 'bar'
            if full == 'Rack':
                part[lo[:, 2] > 2.02] = 'load'; tyres = np.isin(m, [order.index('Mud terrain'), order.index('Forged bronze')]); box = p[tyres].reshape(-1, 3); near = (lo[:, 0] > box[:, 0].min() - .02) & (hi[:, 0] < box[:, 0].max() + .02) & (lo[:, 2] > box[:, 2].min() - .02); part[near] = 'spare'
        elif name == 's70':
            if full.startswith('Recovery'): part[:] = 'bar'
            if full.startswith('Overland'): part[:] = 'load'
            if full.startswith('Spare'): part[:] = 'spare'
        elif name == 's79':
            if full.startswith('Recovery'): part[:] = 'load'
            if full.startswith('Utility') and 'rubber' in full: part[:] = 'spare'
            if full.startswith('Fascia'): part[(hi[:, 0] < -2.2) & (lo[:, 2] < 1.12) & ('Lens' not in full)] = 'bar'
        else:
            if full.startswith('Roof platform'): part[:] = 'load'
            if full.startswith('Swing out'): part[:] = 'spare'
            if full.startswith('TRD front'): part[(hi[:, 0] < -2.2) & (hi[:, 2] < 1.14)] = 'bar'
        if part[0] == 'wheel':
            c = (p.reshape(-1, 3).min(0) + p.reshape(-1, 3).max(0)) / 2; base, track = max(base, abs(c[0])), max(track, 0)
            if not (('Front_L' in full) if name == 'ridge' else full.startswith(('Wheel -1.62 -1', 'Wheel -1.55 -1'))): continue
        for x in set(part): s = part == x; pieces.setdefault(x, []).append((p[s], n[s], m[s]))
    out = {x: [np.concatenate([a[i] for a in v]) for i in range(3)] for x, v in pieces.items()}
    p = out['wheel'][0]; lo, hi = p.reshape(-1, 3).min(0), p.reshape(-1, 3).max(0); c = (lo + hi) / 2; r = (hi[2] - lo[2]) / 2; place = (abs(c[0]) * k, abs(c[1]) * k); size = cars.RADIUS / r; print(name, 'wheels at', place, 'size', size / k)
    out['wheel'][0] = (p - c) * size
    for x in out:
        if x != 'wheel': out[x][0] = out[x][0] * k * np.array([-1, -1, 1]); out[x][1] = out[x][1] * np.array([-1, -1, 1])
    out['body'][0][:, :, 2] += cars.RADIUS - r * k; lift = cars.RADIUS - r * k
    for x in ('bar', 'load', 'spare'): out[x][0][:, :, 2] += lift
    return {x: tuple(v) for x, v in out.items()}, place

def lighter(meshes):
    """ The same car with fewer triangles """
    out = {}
    for x, (p, n, m) in meshes.items():
        flat, ids = np.unique(np.round(p.reshape(-1, 3), 4), axis=0, return_inverse=True); faces = ids.reshape(-1, 3); good = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
        mesh = bpy.data.meshes.new('m'); mesh.from_pydata(flat.tolist(), [], faces[good].tolist()); [mesh.materials.append(bpy.data.materials.get(k)) for k in cars.MATS]; mesh.polygons.foreach_set('material_index', m[good]); mesh.validate()
        o = bpy.data.objects.new('m', mesh); bpy.context.scene.collection.objects.link(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, TARGET[x] / len(p)); o.modifiers.new('t', 'TRIANGULATE')
        done = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); done.shade_smooth(); done.set_sharp_from_angle(angle=.6); c = len(done.loops)
        co = np.empty(len(done.vertices) * 3); done.vertices.foreach_get('co', co); v = np.empty(c, int); done.loops.foreach_get('vertex_index', v); q = np.empty(c * 3); done.corner_normals.foreach_get('vector', q); s = np.empty(c // 3, int); done.polygons.foreach_get('material_index', s)
        out[x] = (co.reshape(-1, 3)[v].reshape(-1, 3, 3), q.reshape(-1, 3, 3), s)
    return out

if __name__ == '__main__':
    name, path = sys.argv[1:3]; full, (x, y) = read(name, path); small = lighter(full)
    for L, meshes in ((0, small), (1, full)):
        cars.L = L; meshes = {k: cars.split(*v, .2 if L else .8) for k, v in meshes.items()}
        if '--preview' in sys.argv: cars.AXLE, cars.TRACK = x, y; cars.preview(f'{sys.argv[-1]}/{name}{L}-', meshes, None); print({k: len(v[0]) for k, v in meshes.items()}); continue
        others = [small['wheel'][0] * np.array([s, s, 1]) + np.array([a, -s * y, cars.RADIUS]) for a in (x, -x) for s in (1, -1)]
        shades = cars.shade({k: v for k, v in meshes.items() if k != 'wheel'}, others, .02, .6) | cars.shade({'wheel': meshes['wheel']}, [], .01)
        cars.write(f'{cars.ROOT}/world/vehicle/{name}{"-studio" if L else ""}.glb', meshes, shades)
