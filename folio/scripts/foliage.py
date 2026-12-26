"""Leaves and pine twigs from photos (Poly Haven, CC0), laid out as whole branches into terrain/leaves.webp: red = shape, green = light. python3 scripts/foliage.py <photos> <leaves.webp of leaves.py>"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import label, find_objects, gaussian_filter
D, OLD = sys.argv[1:3]; OUT = f'{os.path.dirname(os.path.abspath(__file__))}/../../world/terrain/leaves.webp'; N = 1024; r = np.random.default_rng(4)
def cut(file, box, least):
    a = np.asarray(Image.open(f'{D}/{file}').convert('RGB').crop(box), float); mask = a.max(2) > 26; names, n = label(mask); out = []
    for i, s in enumerate(find_objects(names)):
        if (names[s] == i + 1).sum() > least:
            on = names[s] == i + 1; g = a[s].mean(2) / 255; g = np.clip((g - g[on].mean()) / g[on].std() * .17 + .6, .08, 1)
            out.append(Image.fromarray((np.dstack([g, on]) * 255).astype('u1'), 'LA'))
    return out
def lay(board, piece, x, y, size, turn, light):      # The stalk, below in the picture, comes to x, y
    k = size / piece.height; p = piece.resize((max(2, int(piece.width * k)), max(2, int(size))), Image.LANCZOS); w = int(size * 2 + 8)
    q = Image.new('LA', (w, w)); q.paste(p, ((w - p.width) // 2, w // 2 - p.height)); q = q.rotate(turn, Image.BICUBIC); g, a = q.split()
    board.paste(Image.merge('LA', (g.point(lambda v: int(min(255, v * light))), a)), (int(x - w / 2), int(y - w / 2)), a)
def show(board): g, a = board.split(); return np.asarray(a, float), np.asarray(g, float)
leaves = cut('island_tree_01_leaves_diff_1k.jpg', (0, 0, 1024, 1024), 6000); print(len(leaves), 'leaves')
# Seen from the end of a branch: rings of leaves, the inner ones above
sprig = Image.new('LA', (N, N)); c = N / 2
for ring, (count, far, size, light) in enumerate([ (13, 215, 285, .66), (11, 135, 280, .82), (9, 60, 260, 1), (6, 10, 200, 1.16) ]):
    for i in range(count):
        a = (i + ring * .37 + r.uniform(-.22, .22)) / count * 360; x, y = c - np.sin(np.radians(a)) * far, c - np.cos(np.radians(a)) * far
        lay(sprig, leaves[r.integers(len(leaves))], x, y, size * r.uniform(.82, 1.08), a + r.uniform(-16, 16), light * r.uniform(.88, 1.1))
twigs = cut('pine_tree_01_twig_diff_1k.jpg', (0, 40, 215, 460), 2500); twigs = [ t for t in twigs if t.height > 200 ] ; print(len(twigs), 'twigs')
# A branch that grows to the right, wide in the middle
pine = Image.new('LA', (N, N))
for i in range(30):
    t = i / 29; x = 990 - t * 0 - (1 - t) * 0 ; x = 60 + t * 720; wide = (np.sin(min(1, t * 1.25 + .16) * np.pi * .86) * .75 + .32)
    for side in (-1, 1): lay(pine, twigs[r.integers(len(twigs))], x, c, 330 * wide * r.uniform(.8, 1.05), -90 + side * (62 - t * 38) * r.uniform(.8, 1.15), r.uniform(.72, 1.15))
for t in np.linspace(0, 1, 9): lay(pine, twigs[r.integers(len(twigs))], 40 + t * 700, c, 250, -90 + r.uniform(-9, 9), 1.1)
old = np.asarray(Image.open(OLD).convert('RGB'), float); H = old.shape[0] // 2; sheet = old.copy()
for board, (u, v) in ((sprig, (0, 0)), (pine, (1, 1))):
    a, g = show(board); seen = a > 90; soft = gaussian_filter(np.where(seen, g, 0), 14) / (gaussian_filter(seen.astype(float), 14) + 1e-3); g = np.where(seen, g, np.clip(soft, 90, 190))
    small = lambda m: np.asarray(Image.fromarray(m.astype('u1')).resize((H, H), Image.LANCZOS), float)
    sheet[v * H:(v + 1) * H, u * H:(u + 1) * H, 0] = small(a); sheet[v * H:(v + 1) * H, u * H:(u + 1) * H, 1] = small(g); sheet[v * H:(v + 1) * H, u * H:(u + 1) * H, 2] = 0
im = Image.fromarray(np.clip(sheet, 0, 255).astype('u1')); im.save(OUT, quality=84, method=6); print(os.path.getsize(OUT) >> 10, 'KB', [ round((sheet[v * H:(v + 1) * H, u * H:(u + 1) * H, 0] > 115).mean(), 2) for u, v in ((0, 0), (1, 1)) ], [ round((old[v * H:(v + 1) * H, u * H:(u + 1) * H, 0] > 115).mean(), 2) for u, v in ((0, 0), (1, 1)) ])
