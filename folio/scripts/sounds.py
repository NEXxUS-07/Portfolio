"""Makes the desert, winter and interactive sounds in world/sounds/ride/.   python3 folio/scripts/sounds.py   (numpy, ffmpeg)"""
import os, subprocess
import numpy as np
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/ride'); os.makedirs(OUT, exist_ok=True)
SR = 44100; rng = np.random.default_rng(3); T = lambda d: np.arange(int(SR * d)) / SR
def save(name, y, peak=.8):
    y = y / np.abs(y).max() * peak; k = min(200, len(y) // 8)
    if 'loop' not in name: y[-k:] *= np.linspace(1, 0, k)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '80k', f'{OUT}/{name}.mp3'], input=(y * 32767).astype('<i2').tobytes(), check=True)
def band(d, lo, hi):
    n = int(SR * d); f = np.fft.rfftfreq(n, 1 / SR); s = np.fft.rfft(rng.standard_normal(n)); s *= np.exp(-((np.log2(np.maximum(f, 1)) - np.log2((lo * hi) ** .5)) / (np.log2(hi / lo) / 2)) ** 2); y = np.fft.irfft(s, n); return y / np.abs(y).max()
def mallet(f, d=1.3):
    t = T(d); return sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * k) for m, a, k in ((1, 1, 4.5), (3.93, .35, 11), (9.2, .12, 24))) * np.minimum(t * 700, 1)
for i, st in enumerate((0, 2, 4, 7, 9, 12, 14, 16)): save(f'note{i}', mallet(392 * 2 ** (st / 12)))
t = T(.6); save('bounce', np.sin(2 * np.pi * np.cumsum(140 + 420 * t / .6 + 40 * np.sin(2 * np.pi * 17 * t)) / SR) * np.exp(-t * 6))
t = T(.9); save('boost', band(.9, 500, 5000) * np.sin(np.pi * t / .9) ** 1.5 + .5 * np.sin(2 * np.pi * np.cumsum(180 + 900 * t) / SR) * np.exp(-t * 4))
t = T(.5); save('coin', np.where(t < .07, np.sin(2 * np.pi * 988 * t), np.sin(2 * np.pi * 1319 * t)) * np.exp(-np.maximum(t - .07, 0) * 8))
y = np.zeros(int(SR * 2.4))
for i, st in enumerate((0, 4, 7, 12, 16, 19)): m = mallet(523 * 2 ** (st / 12)); k = int(SR * .1 * i); y[k:k + len(m)] += m
save('fanfare', y)
for i in range(3): t = T(.35); save(f'snow{i}', band(.35, 300 + i * 120, 2600) * np.exp(-t * 13) + .6 * np.sin(2 * np.pi * 85 * t) * np.exp(-t * 22))
for i in range(2): t = T(.28); save(f'squeak{i}', np.sin(2 * np.pi * np.cumsum(900 + i * 150 + 500 * np.sin(np.pi * t / .28)) / SR) * np.sin(np.pi * t / .28) ** 2)
for i in range(2): t = T(.4); save(f'ball{i}', np.sin(2 * np.pi * np.cumsum(210 + i * 40 - 90 * t) / SR) * np.exp(-t * 14))
def loop(y, k=SR):  # crossfade the ends
    a = y[:-k].copy(); w = np.linspace(0, 1, k); a[:k] = a[:k] * w ** .5 + y[-k:] * (1 - w) ** .5; return a
def gust(d, seed):
    g = np.interp(np.linspace(0, 1, int(SR * d)), np.linspace(0, 1, 14), np.random.default_rng(seed).uniform(.35, 1, 14)); return np.convolve(g, np.ones(8000) / 8000, 'same')
save('loopDesert', loop(band(13, 180, 900) * gust(13, 1) + .25 * band(13, 2500, 8000) * gust(13, 2)), .6)
save('loopWinter', loop(band(13, 350, 1300) * gust(13, 4) ** 2), .6)
g = band(5, 700, 4500) * (np.abs(band(5, 12, 40)) ** .7 + .08); save('loopSnowRide', loop(g, SR // 2), .7)
save('loopSandRide', loop(band(5, 900, 6000) * (.7 + .3 * band(5, 3, 9)), SR // 2), .7)
