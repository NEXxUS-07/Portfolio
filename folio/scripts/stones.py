"""More on NEXX Peak: outcrops, scree, dead trees and the tufts of the high meadow.

    python3 folio/scripts/stones.py          needs numpy and scipy

Run it after harder.py, as often as you like. Writes sources/data/peakDetail.json: [kind, x, z, rotation, scale]
"""
import json, os
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = f'{HERE}/../sources/data'
trail = json.load(open(f'{DATA}/trail.json')); points = np.array(trail['points']); line = np.column_stack([np.interp(np.arange(0, len(points) - 1, .25), np.arange(len(points)), points[:, k]) for k in range(2)])
way = cKDTree(line); raw = np.fromfile(f'{HERE}/../../world/terrain/heights.bin', '<u2').reshape(2, 321, 321) / 1000.
def at(x, z, k=0): return float(map_coordinates(raw[k], [[(z + 240) / 1.5], [(x + 120) / 1.5]], order=1)[0])
places = json.load(open(f'{DATA}/biomesLayout.json')); ROOM = {'crag': 2.4, 'cabin': 4, 'tent': 3, 'fuelCache': 7, 'trailGate': 5, 'bridge': 10, 'fir': .9, 'gum': 1, 'pine': .9, 'stone': .8}
used = [(i[1], i[2], ROOM.get(i[0], .6)) for i in places if i[1] > 96 and i[2] < -20]
r = np.random.default_rng(77); items = []
marks = [points[int(c / 3)][:2] for c in trail['checks'] + trail['camps']] + [points[0][:2], points[-1][:2]]
def grow(kind, count, near, far, room, lo, hi, low=1.5, top=62, steep=(0, 9), keep=True):
    done = tries = 0
    while done < count and tries < count * 120:
        tries += 1; q = line[r.integers(len(line))]; a, d = r.uniform(0, 6.283), r.uniform(near, far); x, z = q[0] + np.cos(a) * d, q[1] + np.sin(a) * d
        if not (106 < x < 325 and -218 < z < -42) or way.query((x, z))[0] < near or at(x, z, 1) > .02 or (kind != 'alpine' and any(np.hypot(x - m[0], z - m[1]) < 9 for m in marks)): continue
        h = at(x, z); s = np.hypot(at(x + 1.5, z) - at(x - 1.5, z), at(x, z + 1.5) - at(x, z - 1.5)) / 3
        if not low <= h <= top or not steep[0] <= s <= steep[1] or any(np.hypot(x - u[0], z - u[1]) < u[2] + room for u in used): continue
        items.append([kind, round(x, 2), round(z, 2), round(r.uniform(0, 6.28), 2), round(r.uniform(lo, hi), 2)]); done += 1
        if keep: used.append((x, z, room))
    print(kind, done)
grow('outcrop', 70, 6.9, 15, 1.4, .5, .9, 1, 60, (.15, 9)); grow('snag', 44, 5, 13, .7, .8, 1.3, 8, 52); grow('stone', 150, 4.7, 9, .8, .5, 1.25)
grow('scree', 300, 4.5, 11, .8, .7, 1.35, steep=(.12, 9)); grow('pebbles', 170, 4, 7, .2, .8, 1.5, keep=False); grow('alpine', 420, 4.1, 10, .15, .8, 1.5, 9, 40, (0, 1.1), False)
json.dump(items, open(f'{DATA}/peakDetail.json', 'w'), separators=(',', ':'))
