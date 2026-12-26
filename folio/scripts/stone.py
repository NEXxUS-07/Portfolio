"""Sandstone from close by, for Red Rock: a picture that repeats without a seam. Red and green are how the surface leans to x and y,
blue is how dark it is: cracks, pits and grain. python3 scripts/stone.py"""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

N = 1024
rng = np.random.default_rng(62)
yy, xx = np.mgrid[0:N, 0:N] / N

def noise(low, high, seed):
    """Waves between "low" and "high" to the side, any direction: 0 to 1, repeats"""
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((N, N)))
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N))
    a = np.real(np.fft.ifft2(f * np.where((k >= low) & (k <= high), 1 / np.maximum(k, 1) ** 1.3, 0)))
    a = (a - a.mean()) / a.std()
    return np.clip(a * 0.22 + 0.5, 0, 1)

def cells(count, seed, warp):
    """Distance to the border between two cells: the lines where a slab of stone broke"""
    r = np.random.default_rng(seed)
    p = r.random((count, 2))
    all_ = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    at = np.stack([xx + (noise(2, 14, seed + 1) - 0.5) * warp, yy + (noise(2, 14, seed + 2) - 0.5) * warp], -1).reshape(-1, 2)
    d, _ = cKDTree(all_).query(at, k=2)
    return (d[:, 1] - d[:, 0]).reshape(N, N)

soft = noise(1, 9, 1)
grain, fine = noise(30, 200, 2), noise(140, 480, 3)
# Thin beds that the wind laid down, cut off where the next dune came
warp = (noise(1, 5, 4) - 0.5) * 0.5
beds = np.sin((yy * 11 + xx * 3 + warp * 9) * 2 * np.pi) * 0.5 + 0.5
beds = beds ** 2 * np.clip(noise(1, 6, 5) * 2.4 - 0.75, 0, 1)
crack = cells(26, 11, 0.12)
hair = cells(150, 21, 0.08)
crack = np.exp(-(crack / 0.0065) ** 2) * np.clip(noise(1, 6, 31) * 2.6 - 0.7, 0, 1)
hair = np.exp(-(hair / 0.0042) ** 2) * np.clip(noise(2, 9, 32) * 2.6 - 1.05, 0, 1)
pits = np.clip((noise(18, 60, 41) - 0.68) * 5, 0, 1)

high = soft * 9 + beds * 5 + grain * 1.9 + fine * 0.6 - crack * 7 - hair * 2.6 - pits * 2.4
high = gaussian_filter(high, 0.7, mode='wrap')
dx = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) / 2
dy = (np.roll(high, -1, 0) - np.roll(high, 1, 0)) / 2
lean = lambda d: np.clip(0.5 + np.tanh(d * 1.15) * 0.5, 0, 1)
dark = 0.62 + (grain - 0.5) * 0.42 + (fine - 0.5) * 0.24 + (soft - 0.5) * 0.3 + beds * 0.2 - crack * 0.5 - hair * 0.22 - pits * 0.2
image = np.stack([lean(dx), lean(dy), np.clip(dark, 0, 1)], -1)
Image.fromarray((image * 255).astype(np.uint8)).save('../world/redrock/stone.webp', quality=80, method=6)
