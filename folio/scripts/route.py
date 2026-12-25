"""A trail that fills a ring of land without ever crossing itself: it grows like a plant, and its lanes push each other away. Used by safari.py"""
import numpy as np
from scipy.spatial import cKDTree
def even(q, k):
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); return np.column_stack([np.interp(np.linspace(0, s[-1], k + 1), s, q[:, c]) for c in range(2)])
length = lambda q: np.hypot(*np.diff(q, axis=0).T).sum()
def grow(seed, LONG=8600., STEP=4., GAP=36., INNER=428, OUTER=523, rounds=700, turn=(170, 484)):
    """Grows like a plant: every piece gets longer, lanes keep their distance, corners stay round"""
    r = np.random.default_rng(seed); a = np.radians(np.linspace(*turn, 200)); rad = 476 + 8 * np.sin(np.arange(200) * .5); q = np.column_stack([rad * np.cos(a), rad * np.sin(a)]); first, last = q[0].copy(), q[-1].copy()
    q = even(q, round(length(q) / STEP))
    for n in range(rounds):
        want = min(LONG, 2700 * (LONG / 2700) ** (n / rounds / .82)); k = max(len(q) - 1, round(want / STEP))
        if k > len(q) - 1: q = even(q, k)
        rest = want / (len(q) - 1); q[1:-1] += r.normal(0, .03, (len(q) - 2, 2))
        pairs = cKDTree(q).query_pairs(GAP, output_type='ndarray')
        pairs = pairs[np.abs(pairs[:, 0] - pairs[:, 1]) * rest > GAP * 1.5]
        for _ in range(3):
            e = np.diff(q, axis=0); d = np.hypot(*e.T)[:, None] + 1e-9; f = e / d * (rest - d) * .24; q[1:] += f; q[:-1] -= f
            b = np.zeros_like(q); w = 2; b[w:-w] = q[2 * w:] + q[:-2 * w] - 2 * q[w:-w]; q[w:-w] += .05 * b[w:-w]; q[2 * w:] -= .025 * b[w:-w]; q[:-2 * w] -= .025 * b[w:-w]
            if len(pairs):
                v = q[pairs[:, 0]] - q[pairs[:, 1]]; d = np.hypot(*v.T)[:, None] + 1e-6; f = v / d * np.maximum(0, GAP - d) * .05; push = np.zeros_like(q); np.add.at(push, pairs[:, 0], f); np.add.at(push, pairs[:, 1], -f); size = np.hypot(*push.T)[:, None] + 1e-9; q = q + push / size * np.minimum(size, .9)
            rad = np.hypot(*q.T); z = np.clip(rad, INNER, OUTER); q *= (z / rad)[:, None]; q[0] = first; q[-1] = last
    q = even(q, round(length(q))); from scipy.ndimage import gaussian_filter1d; return np.column_stack([gaussian_filter1d(q[:, c], 4, mode='nearest') for c in range(2)])
def trim(q, gap=24):
    """Away with the ends where they run into themselves"""
    a, b = 0, len(q)
    while a < 900:
        t = cKDTree(q[a:b]); hit = [i for i in range(0, 260) if any(abs(i - j) > 48 for j in t.query_ball_point(q[a + i], gap))]
        if not hit: break
        a += max(hit[-1] // 2, 1)
    while len(q) - b < 900:
        t = cKDTree(q[a:b]); m = b - a; hit = [i for i in range(0, 260) if any(abs(m - 1 - i - j) > 48 for j in t.query_ball_point(q[b - 1 - i], gap))]
        if not hit: break
        b -= max(hit[-1] // 2, 1)
    print('trim', a, len(q) - b); return q[a:b]
def check(q):
    L = length(q); t = np.gradient(q, axis=0); a = np.unwrap(np.arctan2(t[:, 1], t[:, 0])); from_ = np.abs(a[6:] - a[:-6]) / 6
    pr = cKDTree(q).query_pairs(30, output_type='ndarray'); pr = pr[np.abs(pr[:, 0] - pr[:, 1]) > 48]; gap = np.hypot(*(q[pr[:, 0]] - q[pr[:, 1]]).T).min() if len(pr) else 30
    return round(L), round(1 / from_.max(), 1), round(float(gap), 1)
