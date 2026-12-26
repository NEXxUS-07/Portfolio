"""Pictures from photo scans (Poly Haven, CC0) for the off-road maps. python3 scripts/scans.py <models> <textures>
scans.webp: one square of 512 for each model of scans.mjs. detail.webp: red = grass, green = earth with stones, blue = rock. wood.webp: red = furrowed bark, green = smooth bark, blue = planks"""
import glob, os, re, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
pick = lambda name, *kinds: next(f for k in kinds for f in glob.glob(f'{M}/{name}/*_{k}_1k.*'))
M, T = sys.argv[1:3]; HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'{HERE}/../../world/terrain/'
CELLS = re.findall(r"'(\w+)'", re.search(r'CELLS = \[(.*?)\]', open(f'{HERE}/scans.mjs').read()).group(1))
def save(a, name, q): Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).save(OUT + name, quality=q, method=6); print(name, os.path.getsize(OUT + name) >> 10, 'KB')
# Light and dark of the small cracks is in the picture, so no second one is needed
atlas = np.zeros((2048, 2048, 3))
for i, name in enumerate(CELLS):
    get = lambda *k: np.asarray(Image.open(pick(name, *k)).convert('RGB').resize((512, 512), Image.LANCZOS), float) / 255
    colour, shade, bent = get('diff'), get('arm', 'ao', 'diff')[..., :1], get('nor_gl')
    side = (bent[..., :1] - .5) * .5 + (bent[..., 1:2] - .5) * .75
    y, x = i // 4 * 512, i % 4 * 512
    colour = colour * (.42 / colour.mean())         # All as light as each other
    atlas[y:y + 512, x:x + 512] = colour * (.35 + .65 * shade) * (1 + side)
    print(name, np.round(colour.mean((0, 1)), 2))
save(atlas, 'scans.webp', 80); im = Image.open(OUT + 'scans.webp').resize((1024, 1024), Image.LANCZOS); im.save(OUT + 'scans-small.webp', quality=80, method=6); print(os.path.getsize(OUT + 'scans-small.webp') >> 10, 'KB small')
def grey(name, size=1024):
    get = lambda k: next((np.asarray(Image.open(f).convert('L').resize((size, size), Image.LANCZOS), float) / 255 for f in glob.glob(f'{T}/{name}_{k}.*')), None)
    a = get('diff'); ao = get('ao'); a = a * (.4 + .6 * ao) if ao is not None else a
    # The same brightness everywhere, only the small things stay: it repeats without spots
    a = a / (gaussian_filter(a, size / 9, mode='wrap') + .02); lo, hi = np.percentile(a, (.7, 99.3)); return np.clip((a - lo) / (hi - lo), 0, 1)
def level(a, mean, spread): return np.clip((a - a.mean()) / a.std() * spread + mean, 0, 1)
old = np.asarray(Image.open(OUT + 'detail.webp'), float)[..., :3] / 255 if len(sys.argv) < 4 else np.asarray(Image.open(sys.argv[3]), float)[..., :3] / 255
rows = [ level(np.maximum(grey('forrest_ground_01'), grey('leafy_grass') * .8), old[..., 0].mean(), old[..., 0].std()), level(np.maximum(grey('rocky_trail'), grey('brown_mud_03') * .55), old[..., 1].mean(), old[..., 1].std()), level(grey('dry_riverbed_rock') * .55 + grey('cliff_side') * .45, old[..., 2].mean(), old[..., 2].std() * .95) ]
save(np.dstack(rows), 'detail.webp', 82)
save(np.dstack([grey('bark_brown_02', 512), grey('eucalyptus_bark', 512), grey('brown_planks_03', 512)]), 'wood.webp', 84)
