"""Leaves for the crowns of the Amazon: a sprig, a palm frond, a fern and a pine branch. Red = where the leaf is, green = how light it is."""
import os
import numpy as np
from PIL import Image, ImageDraw
OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/terrain/leaves.webp'
S = 1024; r = np.random.default_rng(9)
def sheet():
    a, b = Image.new('L', (S, S), 0), Image.new('L', (S, S), 110); return a, b, ImageDraw.Draw(a), ImageDraw.Draw(b)
def leaf(da, db, x, y, angle, length, width, tone, point=1.25):
    t = np.linspace(0, 1, 15); w = np.sin(np.pi * t ** .8) ** point * width; c, s = np.cos(angle), np.sin(angle); bend = np.sin(t * 2) * length * .06
    side = lambda k: [(x + c * u * length - s * (v * k + e), y + s * u * length + c * (v * k + e)) for u, v, e in zip(t, w, bend)]
    one, two, mid = side(1), side(-1), side(0); da.polygon(one + two[::-1], fill=255)
    db.polygon(one + mid[::-1], fill=int(np.clip(tone * 1.14, 0, 255))); db.polygon(mid + two[::-1], fill=int(tone * .84)); db.line(mid, fill=int(np.clip(tone * 1.4, 0, 255)), width=max(2, int(width * .1)))
    if width > 26:
        for u in range(3, 13, 2):
            for q in (one, two): db.line([mid[u - 1], q[min(14, u + 1)]], fill=int(tone * .74), width=3)
def sprig():
    a, b, da, db = sheet()
    for k in range(8):
        turn = k / 8 * 6.283 + r.uniform(-.25, .25); n = r.uniform(330, 440); ex, ey = S / 2 + np.cos(turn) * n * .62, S / 2 + np.sin(turn) * n * .62
        for d_, f in ((da, 255), (db, 60)): d_.line([(S / 2, S / 2), (ex, ey)], fill=f, width=9)
        for i in range(8):
            u = .22 + i / 8 * .8; side = 1 if i % 2 else -1
            leaf(da, db, S / 2 + (ex - S / 2) * u, S / 2 + (ey - S / 2) * u, turn + side * r.uniform(.55, 1), r.uniform(120, 190), r.uniform(27, 40), r.uniform(95, 205))
        leaf(da, db, ex, ey, turn, 170, 36, r.uniform(140, 215))
    return a, b
# Along x: grows from the left edge to the right one
def frond(count, long_, wide, first=.06, lean=.75, saw=False):
    a, b, da, db = sheet(); my = S / 2
    for d_, f in ((da, 255), (db, 150)): d_.polygon([(0, my - 13), (S * .96, my - 2), (S * .96, my + 2), (0, my + 13)], fill=f)
    for i in range(count):
        u = first + i / count * (.97 - first); n = long_ * np.sin(np.pi * (u * .86 + .12)) ** .7
        for side in (-1, 1): leaf(da, db, u * S, my, side * (1.2 - lean * u) + r.uniform(-.06, .06), n * r.uniform(.9, 1.06), wide * (.6 + .4 * np.sin(np.pi * u)), r.uniform(105, 190), 1 if saw else 1.25)
    leaf(da, db, S * .9, my, 0, S * .1, wide, 170); return a, b
def pine():
    a, b, da, db = sheet(); my = S / 2
    def branch(x, y, angle, n, width, depth):
        ex, ey = x + np.cos(angle) * n, y + np.sin(angle) * n
        for d_, f in ((da, 255), (db, 70)): d_.line([(x, y), (ex, ey)], fill=f, width=width)
        for u in np.linspace(.02, 1, int(n / 7)):
            for side in (-1, 1):
                g = angle + side * r.uniform(.7, 1.05); q = r.uniform(34, 56) * (1.1 - u * .35); px, py = x + (ex - x) * u, y + (ey - y) * u; line = [(px, py), (px + np.cos(g) * q, py + np.sin(g) * q)]
                da.line(line, fill=255, width=6); db.line(line, fill=int(r.uniform(70, 205)), width=6)
        if depth:
            for u in np.linspace(.12, .88, 9):
                for side in (-1, 1): branch(x + (ex - x) * u, y + (ey - y) * u, angle + side * .8, n * .44 * (1.12 - u * .8), 6, 0)
    branch(0, my, 0, S * .93, 16, 1); return a, b
out = Image.new('RGB', (1024, 1024))
for k, (a, b) in enumerate((sprig(), frond(26, 420, 21), frond(24, 390, 34, .04, .55, True), pine())):
    a, b = a.resize((500, 500), Image.LANCZOS), b.resize((500, 500), Image.LANCZOS)
    out.paste(Image.merge('RGB', (a, b, Image.new('L', a.size, 0))), (k % 2 * 512 + 6, k // 2 * 512 + 6))
out.save(OUT, quality=88, method=6); print(os.path.getsize(OUT) // 1024, 'KB')
