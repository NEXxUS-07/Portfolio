"""Lays the railway of the train heist into the terrain. Run it after terrain.py.

    python3 folio/scripts/track.py          needs numpy, scipy and Pillow

Reads the middle of the track, a point every 3 metres, from sources/data/track.json as [x, z, height].
Flattens the hills under it in world/terrain/heights.bin, takes the grass away in terrain-large.png and draws it on the two maps.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter1d

HERE = os.path.dirname(os.path.abspath(__file__))
WORLD, DATA = os.path.join(HERE, '../../world'), os.path.join(HERE, '../sources/data/track.json')
WEST, NORTH, SIZE = -120, -240, 480
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
track = np.array(json.load(open(DATA)))[:, :2]

def line(n, width=1):
    """Distance to the track in metres on a grid of n x n, and which point is the closest"""
    s = n / SIZE
    im = Image.new('L', (n, n))
    points = [((x - WEST) * s, (z - NORTH) * s) for x, z in [*track, track[0]]]
    ImageDraw.Draw(im).line(points, fill=255, width=width)
    d, (j, i) = distance_transform_edt(np.array(im) == 0, return_indices=True)
    return d / s, i / s + WEST, j / s + NORTH

# Hills: the height along the track, softened, in the middle and slowly back to the hills beside it
R = 321
grids = np.fromfile(f'{WORLD}/terrain/heights.bin', '<u2').astype(float) / 10000
hill, water = grids[:R * R].reshape(R, R), grids[R * R:].reshape(R, R)
cell = SIZE / (R - 1)
at = lambda a, x, z: a[np.clip(np.round((z - NORTH) / cell).astype(int), 0, R - 1), np.clip(np.round((x - WEST) / cell).astype(int), 0, R - 1)]
level = gaussian_filter1d(at(hill, track[:, 0], track[:, 1]), 5, mode='wrap')
gx, gz = np.meshgrid(WEST + np.arange(R) * cell, NORTH + np.arange(R) * cell)
near = np.hypot(gx[..., None] - track[None, None, :, 0], gz[..., None] - track[None, None, :, 1])
closest, away = near.argmin(-1), near.min(-1)
part = 1 - smooth(4.5, 13, away)
hill = hill * (1 - part) + level[closest] * part
np.concatenate([hill.ravel(), water.ravel()]).__mul__(10000).round().astype('<u2').tofile(f'{WORLD}/terrain/heights.bin')
# Over the sea the track stays at the height of the beach
points = [[round(float(x), 2), round(float(z), 2), round(float(max(0, y)), 3), round(float(w), 2)] for (x, z), y, w in zip(track, level, at(water, track[:, 0], track[:, 1]))]
json.dump(points, open(DATA, 'w'), separators=(',', ':'))

# No grass between the rails
picture = np.array(Image.open(f'{WORLD}/terrain/terrain-large.png').convert('RGB')).astype(float)
picture[..., 1] *= smooth(2.6, 4.2, line(len(picture))[0])
Image.fromarray(picture.round().astype(np.uint8)).save(f'{WORLD}/terrain/terrain-large.png', optimize=True)

# Maps: 4 pixels a metre, drawn twice as large for soft edges
for name, bed, rail in (('day', (92, 66, 62), (255, 236, 205)), ('night', (26, 22, 58), (150, 160, 235))):
    im = Image.open(f'{WORLD}/ui/map/map-{name}.webp').convert('RGB')
    big = im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
    s = big.width / SIZE
    points = [((x - WEST) * s, (z - NORTH) * s) for x, z in [*track, track[0]]]
    draw = ImageDraw.Draw(big)
    draw.line(points, fill=bed, width=26, joint='curve')
    for a, b in zip(points, points[1:]):
        for t in (.25, .75):
            x, z, d = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, np.hypot(b[0] - a[0], b[1] - a[1])
            u, v = (b[0] - a[0]) / d, (b[1] - a[1]) / d
            draw.line([(x - v * 9, z + u * 9), (x + v * 9, z - u * 9)], fill=rail, width=5)
    big.resize(im.size, Image.LANCZOS).save(f'{WORLD}/ui/map/map-{name}.webp', quality=86)

# A tent stood where the ramp is
path = os.path.join(HERE, '../sources/data/biomesLayout.json')
layout = json.load(open(path))
for item in layout:
    if item[:3] == ['tent', -61.0, 113.0]:
        item[1:3] = [-55.0, 106.0]
json.dump(layout, open(path, 'w'), separators=(',', ':'))
