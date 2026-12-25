# The jungle on the big map in the colours, the grass and the bushes of the island. Reads and writes world/ui/map, the ground itself
# stays as scripts/amazon.py made it. Run it once after amazon.py
import json, os, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, binary_opening
HERE = os.path.dirname(os.path.abspath(__file__)); MAP = f'{HERE}/../../world/ui/map'; OUT = os.environ.get('OUT', MAP)
rand = np.random.default_rng(4)
data = json.load(open(f'{HERE}/../sources/data/amazon.json'))
load = lambda name: np.array(Image.open(f'{MAP}/{name}.webp').convert('RGB')).astype(float)
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def noise(size, scale, seed):
    r = np.random.default_rng(seed); n = int(size / scale) + 3
    return np.array(Image.fromarray(r.random((n, n)).astype('f4')).resize((size, size), Image.BICUBIC))
for name in ('day', 'night'):
    im = load(f'world-{name}'); N = im.shape[0]; day = load('world-day') if name == 'day' else day_
    if name == 'day': day_ = im.copy()
    # Grass of the jungle: greener than all of the island, outside of it
    r, g, b = day_[..., 0], day_[..., 1], day_[..., 2]
    green = (g > r * 1.12) & (g > b * 1.25) & (g > 45)
    isle = Image.new('L', (N, N)); ImageDraw.Draw(isle).polygon(ISLE, fill=255) if (ISLE := [(int(x * N / 1920), int(y * N / 1920)) for x, y in [(455,760),(560,690),(660,585),(830,495),(960,452),(1160,428),(1310,470),(1430,580),(1452,700),(1400,800),(1372,960),(1365,1080),(1340,1290),(1250,1395),(1090,1462),(900,1450),(730,1400),(600,1290),(490,1160),(448,960)]]) else None
    inside = np.array(isle.filter(ImageFilter.GaussianBlur(3))) / 255
    mask = np.clip(gaussian_filter((green & (inside < .5)).astype(float), 1.1), 0, 1) * (1 - inside)
    # The island gives its own grass and sand
    gx = lambda x0, y0, w, h: load(f'world-{name}')[y0:y0 + h, x0:x0 + w].reshape(-1, 3)
    grass = np.median(gx(1190, 1235, 60, 40), 0); sand = np.array([236., 160., 90.]) if name == 'day' else np.median(gx(1425, 880, 20, 14), 0)
    fine = noise(N, 3, 1) * .5 + noise(N, 7, 2) * .5; wide = noise(N, 46, 3) * .6 + noise(N, 21, 5) * .4
    ground = grass * (.86 + fine[..., None] * .3) * (.9 + wide[..., None] * .22)
    clear = smooth(.60, .645, wide + (noise(N, 9, 8) - .5) * .12)[..., None]
    edge = smooth(.565, .60, wide + (noise(N, 9, 8) - .5) * .12)[..., None] * (1 - clear)
    ground = ground * (1 - clear) + sand * (.95 + fine[..., None] * .1) * clear
    ground = ground * (1 - edge * .16)
    m = mask[..., None]; im = im * (1 - m) + ground * m
    # Trees as on the mountain and bushes with flowers as on the island, with a small shadow
    k = 2; layer = Image.new('RGBA', (N * k, N * k)); d = ImageDraw.Draw(layer); shade = Image.new('L', (N * k, N * k)); ds = ImageDraw.Draw(shade)
    night = np.array([.34, .36, .62]) if name == 'night' else np.ones(3)
    tone = lambda c: tuple(int(v) for v in np.clip(np.array(c) * night, 0, 255))
    SIZE = 840.; at = lambda x, z: ((.5 - x / SIZE) * N, (.5 - z / SIZE) * N)
    todo = [(kind, x, z, s) for kind in ('bush', 'jungle', 'acai', 'kapok') for x, z, _, s in data['plants'][kind]]
    kinds = {'jungle': ([(34, 84, 58), (44, 98, 62), (56, 112, 60)], 6.2), 'kapok': ([(28, 72, 52), (38, 88, 58)], 9.5), 'acai': ([(150, 160, 40), (126, 146, 40)], 4), 'bush': ([(232, 92, 40), (226, 108, 150), (176, 176, 44), (150, 160, 40)], 4)}
    count = 0
    for n, (kind, x, z, s) in enumerate(todo):
        if kind == 'bush' and n % 2: continue
        X, Y = at(x, z)
        if not (0 <= X < N and 0 <= Y < N) or mask[int(Y), int(X)] < .75: continue
        cs, R = kinds[kind]; R *= s * k * .8; c = cs[rand.integers(len(cs))]; X *= k; Y *= k; count += 1
        ds.ellipse([X - R + 3, Y - R + 4, X + R + 5, Y + R + 6], fill=120)
        lobes = 7 if kind != 'acai' else 5; turn = rand.random() * 6
        for i in range(lobes):
            a = turn + i / lobes * 6.283; q = R * .5
            d.ellipse([X + np.cos(a) * R * .55 - q, Y + np.sin(a) * R * .55 - q, X + np.cos(a) * R * .55 + q, Y + np.sin(a) * R * .55 + q], fill=tone(np.array(c) * (.78 + .2 * (i % 2))) + (255,))
        d.ellipse([X - R * .5, Y - R * .55, X + R * .45, Y + R * .4], fill=tone(np.array(c) * 1.18) + (255,))
    sh = np.array(shade.resize((N, N), Image.BOX).filter(ImageFilter.GaussianBlur(1)))[..., None] / 255.
    im = im * (1 - sh * .5 * m)
    top = np.array(layer.resize((N, N), Image.BOX)).astype(float); a = top[..., 3:] / 255; col = np.where(a > 0, top[..., :3], 0)
    im = im * (1 - a) + col * a
    out = Image.fromarray(np.clip(im, 0, 255).astype('u1')); out.save(f'{OUT}/world-{name}.webp', quality=80, method=6)
    if name == 'day': out.resize((960, 960), Image.LANCZOS).save(f'{OUT}/amazon.webp', quality=82, method=6)
    print(name, count, 'plants', grass, sand, os.path.getsize(f'{OUT}/world-{name}.webp') // 1024, 'KB')
