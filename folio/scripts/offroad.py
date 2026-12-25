"""The hard parts of an off-road trail, the same for NEXX Peak (terrain.py) and the Amazon (amazon.py).

"parts" are [name, from, to] in parts of the whole trail, "metres" the distance of every point of it, half a metre apart.
"""
import numpy as np
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def width(metres, borders):
    """How wide the track is, stage by stage: 1.06 in the first one down to 0.72 in the last. "borders" are the metres where a stage ends"""
    w = np.linspace(1.06, .72, len(borders) + 1); return w[0] + sum((w[i + 1] - w[i]) * smooth(b - 20, b + 20, metres) for i, b in enumerate(borders))

class Shape:
    def __init__(self, parts, camps, long, count, climbs):
        self.parts, self.camps, self.long, self.climbs = parts, camps, long, climbs
        self.metres = np.arange(count) / 2
    def part(self, name): return [(a * self.long, b * self.long) for n, a, b in self.parts if n == name]
    def within(self, name, soft=4):
        m = self.metres; return np.max([smooth(a - soft, a + soft, m) * (1 - smooth(b - soft, b + soft, m)) for a, b in self.part(name)] or [m * 0], axis=0)
    def lift(self, level):
        """Walls, ledges, holes. Returns the new height and how deep the gorges are"""
        m, level = self.metres, level.copy()
        for k, (a, b) in enumerate(self.part('Steep climb')): up = self.climbs[k % len(self.climbs)] * (b - a) / 1.5; level += up * (smooth(a, b, m) - smooth(b + 4, b + 78, m))
        level += self.within('Ruts') * np.sin(m * 1.05) * .3
        for a, b in self.part('Rock steps'):
            for s in np.arange(a + 2, b - 5, 8.5): level += .95 * (smooth(s, s + 2.6, m) - smooth(s + 3.4, s + 8.5, m))
        for name, deep in (('Mud', .9), ('Mud hole', 1.55)):
            for a, b in self.part(name): level -= deep * smooth(a, a + 9, m) * (1 - smooth(b - 8, b, m))
        for a, b in self.part('Jump'): level += 1.1 * smooth(a, a + 7, m) * (1 - smooth(b - 8, b + 1, m))
        cut = np.zeros(len(m)); self.bridges = [np.mean(q) for q in self.part('Plank bridge')]
        for q in self.bridges:
            cut += np.exp(-((m - q) / 4.2) ** 4); k = np.exp(-((m - q) / 13) ** 4); level = level * (1 - k) + level[int(q * 2)] * k
        self.camp = np.max([np.exp(-((m - c * self.long) / 9) ** 4) for c in self.camps], axis=0)
        for c in self.camps: k = np.exp(-((m - c * self.long) / 12) ** 4); level = level * (1 - k) + level[int(c * self.long * 2)] * k
        return level, cut
