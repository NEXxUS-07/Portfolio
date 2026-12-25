# Where the missions of the Safari happen: flat places beside the trail, chosen by hand. Run after safari.py
import json, math
FILE = 'sources/data/safari.json'
SITES = [('gate', 171, 1, 7.5), ('tyre', 1182, 1, 7.5), ('photo', 1935, -1, 8), ('patrol', 4191, 1, 8)]
KEEP = {'trailGate', 'fuelCache', 'marker', 'bridge', 'log'}
import numpy as np
data = json.load(open(FILE)); points = data['points']; step = data['length'] / (len(points) - 1)
level = np.fromfile('../world/safari/heights.bin', np.uint16).reshape(736, 736) / 500 - 10
height = lambda x, z: float(np.mean([level[int(round((z + b + 551.25) / 1.5)), int(round((x + a + 551.25) / 1.5))] for a in (-1.5, 0, 1.5) for b in (-1.5, 0, 1.5)]))
data['sites'] = []
for name, metres, side, room in SITES:
    i = round(metres / step); x, z, y = points[i][:3]; dx, dz = points[i + 1][0] - points[i - 1][0], points[i + 1][1] - points[i - 1][1]; long = math.hypot(dx, dz); fx, fz = dx / long, dz / long
    data['sites'].append({'name': name, 'metres': round(i * step, 1), 'side': side, 'x': x, 'z': z, 'y': y, 'turn': round(math.atan2(-fz, fx), 4), 'ground': round(height(x - fz * side * room, z + fx * side * room) - y, 2)})
    def far(p):
        a, b = p[0] - x, p[1] - z; ahead, right = a * fx + b * fz, (-a * fz + b * fx) * side
        return not (abs(ahead) < 9 and -8 < right < 15)
    n = sum(map(len, data['plants'].values()))
    for kind in data['plants']:
        if kind not in KEEP: data['plants'][kind] = [p for p in data['plants'][kind] if far(p)]
    print(name, data['sites'][-1], 'cleared', n - sum(map(len, data['plants'].values())))
# Nothing grows in the mine and in the crystal cave, see Game/Worlds/Tunnels.js
way = [p[:2] for a, b in ((6132, 6226), (6476, 6558)) for p in points[round(a / step):round(b / step) + 1]]
n = sum(map(len, data['plants'].values()))
for kind in data['plants']:
    if kind not in KEEP: data['plants'][kind] = [p for p in data['plants'][kind] if min(math.hypot(p[0] - a, p[1] - b) for a, b in way) > 11.5]
print('tunnels cleared', n - sum(map(len, data['plants'].values())))
# Firm ground where a dune is steeper than any tyre climbs in deep sand, and in the mine, that is left against the clock
def change(a, b, kind):
    parts = []
    for name, u, v in data['parts']:
        if name != 'Deep sand' or v <= a or u >= b: parts.append([name, u, v]); continue
        parts += [part for part in ([name, u, a], [kind, max(u, a), min(v, b)], [name, b, v]) if part[2] - part[1] > 6]
    data['parts'] = parts
change(3810, 3840, 'Steep climb'); change(5096, 5120, 'Steep climb'); change(6130, 6230, 'Sand')
json.dump(data, open(FILE, 'w'), separators=(',', ':'))
