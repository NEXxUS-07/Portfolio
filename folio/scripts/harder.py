"""NEXX Peak gets harder stage by stage: flatter at the foot, steeper at the top, and a trail that gets narrower.

    python3 folio/scripts/harder.py          needs numpy, scipy and Pillow

Run it once, after terrain.py, track.py and coast.py. Changes world/terrain/heights.bin, world/terrain/peak.webp and sources/data/trail.json.
"""
import json, os
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from offroad import smooth, width
HERE = os.path.dirname(os.path.abspath(__file__)); WORLD = f'{HERE}/../../world'
path = f'{HERE}/../sources/data/trail.json'; data = json.load(open(path))
if data.get('isHarder'): raise SystemExit('Done before')
TOP = 62.
# The slope of the new height: 0.78 of the old one at the foot, 1.22 of it on top. The summit stays where it is
bend = lambda y: np.where((y > 0) & (y < TOP), .78 * y + .22 * y ** 2 / TOP, y)
raw = np.fromfile(f'{WORLD}/terrain/heights.bin', '<u2').reshape(2, 321, 321) / 1000.
x, z = np.meshgrid(np.arange(321) * 1.5 - 120, np.arange(321) * 1.5 - 240)
points = np.array(data['points']); away = np.hypot(x - 212, z + 124)
near = cKDTree(points[:, :2]).query(np.column_stack([x.ravel(), z.ravel()]))[0].reshape(x.shape)
inside = (1 - smooth(16, 30, near)) * (1 - smooth(-40, -34, z)); inside[(away < 60)] = 1
raw[0] = raw[0] * (1 - inside) + bend(raw[0]) * inside
(raw * 1000).round().astype('<u2').tofile(f'{WORLD}/terrain/heights.bin')
points[:, 2] = bend(points[:, 2]); data['points'] = points.round(2).tolist(); data['isHarder'] = True
json.dump(data, open(path, 'w'), separators=(',', ':'))
# The picture of the ground: metres to the middle of the trail / 8, how wet, how much bare rock
im = np.array(Image.open(f'{WORLD}/terrain/peak.webp').convert('RGB')) / 255.; n = len(im); g = (np.arange(n) + .5) / n * 240
px, pz = np.meshgrid(99.75 + g, g - 240); i = cKDTree(points[:, :2]).query(np.column_stack([px.ravel(), pz.ravel()]))[1].reshape(n, n)
borders = [s[1] for s in data['stages'][1:]]; metres = i * 3.; level = sum(smooth(b - 20, b + 20, metres) for b in borders) / len(borders)
im[..., 0] = np.clip(im[..., 0] / width(metres, borders), 0, 1); im[..., 1] = np.clip(im[..., 1] + .3 * level * (im[..., 0] < .6) * smooth(1960, 1700, metres), 0, 1)
Image.fromarray((im * 255).astype('u1')).save(f'{WORLD}/terrain/peak.webp', quality=88, method=6)
slope = np.gradient(points[:, 2], 3); print([(s[0], round(float(slope[int(s[1] / 3):int(s[2] / 3)].max()), 2)) for s in data['stages']], points[:, 2].max())
