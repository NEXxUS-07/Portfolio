"""The coast and the trail of Red Rock, drawn after the plan of the map: metres from the middle of the island, x and z turned round as everywhere.

    python3 folio/scripts/coastline.py <picture of the plan> <land mask .npz>        writes scripts/redrock.npz

The plan is wider than the world: the ring outside the Safari is pressed together, and the trail gets bends until it is nine kilometres long again.
"""
import os, sys
import numpy as np
from scipy.ndimage import binary_closing, distance_transform_edt, gaussian_filter, gaussian_filter1d, label, minimum_filter1d, map_coordinates
from scipy.spatial import cKDTree
from route import check, even, length
HERE = os.path.dirname(os.path.abspath(__file__)); LONG = 9030
CX, CY, IN, K, SAFARI = 400., 385., 190., 1.47, 545.
WAY = [(646,400),(664,404),(680,412),(692,424),(697,440),(690,457),(675,460),(655,455),(636,456),(625,470),(634,488),(655,497),(676,503),(688,522),(695,550),(704,585),(706,606),(696,614),(684,600),(672,577),(655,570),(636,570),(622,553),(596,544),(572,549),(566,564),(580,583),(608,597),(630,617),(633,638),(620,657),(602,658),(582,640),(562,612),(545,604),(520,596),(500,592),(476,608),(450,632),(420,645),(388,641),(362,624),(340,614),(318,612),(295,619),(270,605),(240,574),(212,548),(192,545),(175,560),(160,577),(130,575),(97,557),(86,538),(100,529),(130,531),(155,530),(169,513),(163,497),(140,487),(124,460),(127,436),(148,428),(166,424),(167,388),(163,358),(140,352),(112,341),(99,322),(114,307),(138,298),(143,284),(134,260),(142,236),(165,231),(195,240),(212,225),(223,193),(215,165),(204,140),(214,115),(240,97),(263,95),(270,110),(258,140),(270,166),(297,176),(326,163),(346,134),(368,100),(398,90),(430,100),(456,118),(446,138),(412,141),(376,147),(367,167),(388,182),(440,187),(490,195),(516,175),(540,150),(566,145),(602,162),(624,190),(612,216),(580,221),(553,228),(566,252),(596,284),(616,284),(642,258),(668,252),(695,265),(700,288),(682,306),(655,318),(640,340),(616,350)]
def metres(p):
    d = np.array(p, float) - (CX, CY); r = np.hypot(*d.T); a = np.arctan2(d[:, 1], d[:, 0]); r = np.maximum(SAFARI + (r - IN) * K, 566); return -np.column_stack([r * np.cos(a), r * np.sin(a)])
if __name__ == '__main__':
    land = np.load(sys.argv[2])['land']; lab, n = label(land); land = lab == np.argmax(np.bincount(lab.ravel())[1:]) + 1; land = binary_closing(land, iterations=3)
    n = 1192; g = np.arange(n) * 1.5 - 893.25; X, Z = np.meshgrid(g, g); R = np.hypot(X, Z); a = np.arctan2(-Z, -X); rp = IN + (R - SAFARI) / K
    soft = gaussian_filter(land.astype(float), 2); isle = map_coordinates(soft, [CY + rp * np.sin(a), CX + rp * np.cos(a)], order=1) > .5; isle &= (R < 884) & (np.maximum(abs(X), abs(Z)) < 880); isle |= R < 560
    lab, _ = label(isle); isle = lab == lab[n // 2, n // 2]
    shore = np.where(isle, distance_transform_edt(isle), -distance_transform_edt(~isle)) * 1.5; at = lambda f, q: map_coordinates(f, [(q[:, 1] + 893.25) / 1.5, (q[:, 0] + 893.25) / 1.5], order=1); sf = gaussian_filter(shore, 3); gz, gx = np.gradient(sf, 1.5)
    q = metres(WAY); q = even(q, len(q) * 6); q = np.column_stack([gaussian_filter1d(q[:, k], 4, mode='nearest') for k in range(2)]); start = length(q); print('plan', round(start), 'closest to the sea', at(shore, q).min())
    # Bends to both sides as far as there is room, wide enough for nine kilometres
    q = even(q, round(start)); m = np.arange(len(q)); t = np.gradient(q, axis=0); t /= np.hypot(*t.T)[:, None]; side = np.column_stack([-t[:, 1], t[:, 0]]); rad = np.hypot(*q.T); wave = np.sin(m / 15.5 + 1.1 * np.sin(m / 130))
    room = np.zeros((2, len(q)))
    for k, sign in enumerate((1, -1)):
        for far in range(2, 60, 2): p = q + side * far * sign; ok = (at(shore, p) > 17) & (np.hypot(*p.T) > 566); room[k] = np.where(ok & (room[k] == far - 2), far, room[k])
    # Half of the way to the next lane at the most
    lanes = np.array([min([np.hypot(*(q[j] - q[i])) for j in range(0, len(q), 4) if abs(i - j) > 150]) for i in m]); room = np.minimum(room, np.clip(lanes / 2 - 13, 3, 99))
    bend = np.gradient(np.unwrap(np.arctan2(t[:, 1], t[:, 0]))); bend = gaussian_filter1d(bend, 9)      # Metres to the middle of a corner
    for k, sign in enumerate((1, -1)): room[k] = np.minimum(room[k], np.where(bend * sign > 0, .42 / np.maximum(1e-3, abs(bend)), 99))
    room = gaussian_filter1d(minimum_filter1d(np.maximum(room, 3), 9, axis=1), 6, axis=1); ends = np.clip(np.minimum(m, len(m) - m) / 60, 0, 1); lo, hi = 0, 1.6
    for _ in range(20): amp = (lo + hi) / 2; p = q + side * (np.where(wave > 0, np.minimum(room[0], 48 * amp), np.minimum(room[1], 48 * amp)) * np.minimum(1, amp) * np.tanh(wave * 1.6) / .92 * ends)[:, None]; lo, hi = (amp, hi) if length(p) < LONG + 1800 else (lo, amp)
    q = p; start = length(q); print('with bends', round(start), 'amp', amp)
    # Round corners, lanes away from each other
    for _ in range(140):
        q = even(q, round(length(q) / 3)); first, last = q[0].copy(), q[-1].copy(); pairs = cKDTree(q).query_pairs(27, output_type='ndarray'); pairs = pairs[np.abs(pairs[:, 0] - pairs[:, 1]) > 17]
        b = np.zeros_like(q); b[3:-3] = (q[6:] + q[:-6]) / 2 - q[3:-3]; size = np.hypot(*b.T)[:, None] + 1e-9; q = q + b / size * np.maximum(0, size - 3) * .3; push = np.zeros_like(q)
        if len(pairs): v = q[pairs[:, 0]] - q[pairs[:, 1]]; d = np.hypot(*v.T)[:, None] + 1e-6; f = v / d * (27 - d) * .05; np.add.at(push, pairs[:, 0], f); np.add.at(push, pairs[:, 1], -f)
        size = np.hypot(*push.T)[:, None] + 1e-9; q = q + push / size * np.minimum(size, .8); q += np.column_stack([at(gx, q), at(gz, q)]) * np.clip(15 - at(sf, q), 0, 1)[:, None] * .3; q[0], q[-1] = first, last
    q = even(q, round(length(q))); q = np.column_stack([gaussian_filter1d(q[:, k], 4, mode='nearest') for k in range(2)]); print('trail', check(q), 'sea', at(shore, q).min().round(1), 'far', np.hypot(*q.T).max().round(), 'ends', np.hypot(*(q[0] - q[-1])).round())
    np.savez_compressed(f'{HERE}/redrock.npz', shore=np.clip(shore * 4, -400, 1200).astype('i2'), route=q.astype('f4'))
    from PIL import Image, ImageDraw
    im = Image.fromarray(np.where(isle, 150, 40).astype('u1')).convert('RGB'); d = ImageDraw.Draw(im); d.line([((x + 893) / 1.5, (z + 893) / 1.5) for x, z in q], fill=(255, 230, 160), width=4); [d.ellipse([595 - v / 1.5, 595 - v / 1.5, 595 + v / 1.5, 595 + v / 1.5], outline=(90, 200, 90)) for v in (404, 540)]
    im = im.transpose(Image.ROTATE_180); im.save(sys.argv[3])
