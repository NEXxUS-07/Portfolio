"""Turns the single-mesh dirt bike (Tripo export) into moving parts.

    node scripts/bike-simplify.mjs model.glb work    reduces it, writes work/*.bin and the textures (needs meshoptimizer)
    python3 scripts/bike.py work ../world/bike       this file: splits it, cleans the lettering, adds NEXXUS29 (work/font.ttf)
    node scripts/bike-compress.mjs work/bike.glb ../world/bike/bike.glb

Bike space: forward +x, up +y, right +z, one unit long. Scaled by K for the game.
"""
import json, struct, sys, os, io
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, binary_dilation
W = sys.argv[1]; OUT = sys.argv[2]; HERE = os.path.dirname(os.path.abspath(__file__))
load = lambda n, t, c: np.fromfile(f'{W}/{n}.bin', t).reshape(-1, c)
P, N, U, I = load('P', 'f4', 3), load('N', 'f4', 3), load('U', 'f4', 2), load('I', 'u4', 3)
turn = lambda a: np.stack([a[:, 2], a[:, 1], -a[:, 0]], 1).astype('f4')
P, N = turn(P), turn(N)
K, TH = 2.75, .473
FRONT, REAR, PIVOT = np.array([.34, -.168, 0]), np.array([-.347, -.173, 0]), np.array([-.095, -.093, 0])
c = P[I].mean(1); x, y, z = c.T; az = np.abs(z)
nrm = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
fd, rd = np.hypot(x - FRONT[0], y - FRONT[1]), np.hypot(x - REAR[0], y - REAR[1])
part = np.full(len(I), 'body', dtype='<U9')
o = np.array([.239, -.007]); d = (x - o[0]) * np.cos(TH) + (y - o[1]) * np.sin(TH); s = -(x - o[0]) * np.sin(TH) + (y - o[1]) * np.cos(TH)
shroud = (y > .0) & (y < .16) & (az > .066) & (d < .035)
steer = (d > -.03) & ~shroud & (y > -.33) | (y > .235) & (x > .03)
part[steer] = 'steering'
part[steer & (s < -.005) & (y < .02)] = 'slider'
part[(x < -.1) & (y < -.045 - (x + .1) * .12) & (rd < .3)] = 'swingarm'
part[(part == 'swingarm') & (az < .045) & (x > -.245) & (x < -.18) & (y > -.092)] = 'body'  # mudflap
part[(fd < .165) & (az < .036)] = 'front'; part[(rd < .16) & (az < .036)] = 'rear'
part[(x < -.285) & (y > .02) & (y < .13) & (az < .042) & (x > -.45) & ((y - .04) < (-x - .28) * .55 + .05)] = 'energy'
print({k: int((part == k).sum()) for k in np.unique(part)})

# Texture: old lettering out
img = np.array(Image.open(f'{W}/Color.jpg').convert('RGB')); H = len(img)
def cover(sel):
    m = Image.new('L', (H, H), 0); dr = ImageDraw.Draw(m)
    for t in U[I[sel]]: dr.polygon([(a * H, b * H) for a, b in t], fill=255, outline=255)
    return np.array(m) > 0
side = np.abs(nrm[:, 2]) > .25
green = lambda a: (a[..., 1].astype(int) - np.maximum(a[..., 0], a[..., 2])) > 45
for area in ((x > -.26) & (x < -.13) & (y > .1) & (y < .17) & side, (x > .0) & (x < .2) & (y > .035) & (y < .14) & (az > .06) & side & (part == 'body'), (x > -.09) & (x <= .0) & (y > .095) & (y < .145) & (az > .04) & side & (part == 'body')):
    m = cover(area) ; bad = m & ~green(img)
    good = binary_dilation(m, iterations=3) & green(img) & ~binary_dilation(bad, iterations=3)
    _, idx = distance_transform_edt(~good, return_indices=True)
    grow = binary_dilation(bad, iterations=3) & m; img[grow] = img[idx[0][grow], idx[1][grow]]

# Decals: own mesh and texture, projected on the bodywork
FONT = f'{W}/font.ttf'
S = 4
def lettering(text, w, h, size, fill, skew=.22, stroke='#0b0b12', sw=10):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); f = ImageFont.truetype(FONT, size); dr = ImageDraw.Draw(im)
    dr.text((w / 2, h / 2), text, font=f, fill=fill, anchor='mm', stroke_width=sw, stroke_fill=stroke)
    return im.transform((w, h), Image.AFFINE, (1, skew, -skew * h / 2, 0, 1, 0), Image.BICUBIC)
atlas = Image.new('RGBA', (2048, 1024), (0, 0, 0, 0))
atlas.alpha_composite(lettering('NEXXUS29', 2048, 420, 330, '#ffffff'), (0, 0))
sh = Image.new('RGBA', (1024, 512), (0, 0, 0, 0)); dr = ImageDraw.Draw(sh)
dr.polygon([(90, 420), (330, 90), (980, 90), (800, 420)], fill='#0d1020'); dr.polygon([(20, 420), (260, 90), (305, 90), (65, 420)], fill='#ffffff')
sh.alpha_composite(lettering('N29', 1024, 512, 300, '#ffffff', sw=0)); atlas.alpha_composite(sh, (0, 460))
fp = Image.new('RGBA', (512, 512), (0, 0, 0, 0)); ImageDraw.Draw(fp).rounded_rectangle((20, 60, 492, 452), 60, fill='#ffffff')
fp.alpha_composite(lettering('29', 512, 512, 380, '#0d1020', skew=0, sw=0)); atlas.alpha_composite(fp, (1100, 460))
decals = []
def project(sel, u, v, box, rect):
    """box: x0,y0,x1,y1 in the projection; rect: pixels in the atlas."""
    a, b, c_, e = box; q = I[sel]; tu, tv = u[q], v[q]
    keep = (tu.max(1) > min(a, c_)) & (tu.min(1) < max(a, c_)) & (tv.max(1) > b) & (tv.min(1) < e); q = q[keep]
    uu = rect[0] + (u[q] - a) / (c_ - a) * rect[2]; vv = rect[1] + (1 - (v[q] - b) / (e - b)) * rect[3]
    decals.append((P[q].reshape(-1, 3) + N[q].reshape(-1, 3) * .0012, N[q].reshape(-1, 3), np.stack([uu / 2048, vv / 1024], -1).reshape(-1, 2), np.repeat(np.array([[rect[0] / 2048, rect[1] / 1024, (rect[0] + rect[2]) / 2048, (rect[1] + rect[3]) / 1024]]), len(q) * 3, 0)))
DEC = json.load(open(f'{HERE}/bike-decals.json'))
for sg in (1, -1):
    face = (nrm[:, 2] * sg > .3) & (z * sg > .03) & (part == 'body')
    for name, rect in (('name', (0, 0, 2048, 420)), ('shroud', (0, 460, 1024, 512))):
        x0, y0, x1, y1, rot = DEC[name]; cs, sn = np.cos(rot), np.sin(rot); mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        px = (P[:, 0] - mx) * cs + (P[:, 1] - my) * sn + mx; py = -(P[:, 0] - mx) * sn + (P[:, 1] - my) * cs + my
        project(face & (az > (.05 if name == 'shroud' else .02)), px, py, (x0, y0, x1, y1) if sg > 0 else (x1, y0, x0, y1), rect)
sideCount = len(decals)
f = DEC['front']; project((nrm[:, 0] > .35) & (part == 'steering') & (x > f[4]), -P[:, 2], P[:, 1], (f[0], f[1], f[2], f[3]), (1100, 460, 512, 512))

# Local spaces of the moving parts
cs, sn = np.cos(TH), np.sin(TH)
def local(p, n, name):
    if name in ('steering', 'slider', 'front', 'plate'):
        p = p - FRONT; R = np.array([[cs, sn, 0], [-sn, cs, 0], [0, 0, 1]]) if name != 'front' else np.eye(3); return p @ R.T * K, n @ R.T
    return (p - {'rear': REAR, 'swingarm': PIVOT}.get(name, 0)) * K, n
prims = []
for name in ('body', 'energy', 'steering', 'slider', 'swingarm', 'front', 'rear'):
    q = I[part == name]; u_, inv = np.unique(q, return_inverse=True); p, n = local(P[u_], N[u_], name)
    prims.append((name, p, n, U[u_], None, inv.reshape(-1).astype('u4'), 0))
for name, ds in (('decalBody', decals[:sideCount]), ('decalPlate', decals[sideCount:])):
    p, n, uv_, r_ = (np.concatenate([d_[k] for d_ in ds]) for k in range(4)); p, n = local(p, n, 'plate' if name == 'decalPlate' else 'body')
    prims.append((name, p, n, uv_, r_, np.arange(len(p), dtype='u4'), 1))
blob, views, acc, meshes, nodes = b'', [], [], [], []
def add(a, kind, comp, target):
    global blob
    a = np.ascontiguousarray(a); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target)); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4)
    e = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=kind)
    if kind == 'VEC3': e.update(min=a.min(0).tolist(), max=a.max(0).tolist())
    acc.append(e); return len(acc) - 1
for name, p, n, uv_, r_, idx, mat in prims:
    at = dict(POSITION=add(p.astype('f4'), 'VEC3', 5126, 34962), NORMAL=add(n.astype('f4'), 'VEC3', 5126, 34962), TEXCOORD_0=add(uv_.astype('f4'), 'VEC2', 5126, 34962))
    if r_ is not None: at['_RECT'] = add(r_.astype('f4'), 'VEC4', 5126, 34962)
    meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=add(idx, 'SCALAR', 5125, 34963), material=mat)])); nodes.append(dict(name=name, mesh=len(meshes) - 1))
g = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=[dict(name='bike'), dict(name='decal')], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
j = json.dumps(g).encode(); j += b' ' * (-len(j) % 4)
open(f'{W}/bike.glb', 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob)
os.makedirs(OUT, exist_ok=True)
Image.fromarray(img).save(f'{OUT}/color.webp', quality=88); Image.open(f'{W}/ORM.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/orm.webp', quality=80); atlas.save(f'{OUT}/decals.webp', quality=92)
