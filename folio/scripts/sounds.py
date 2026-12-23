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

# Two-stroke engine. One combustion per turn sends a pressure pulse through the expansion
# chamber and the silencer. Loops at five engine speeds, crossfaded in Engine.js.
OUT = os.path.join(OUT, '../engine'); os.makedirs(OUT, exist_ok=True)
from scipy.signal import fftconvolve, butter, sosfilt
def ring(freqs, d=.09):
    t = T(d); return sum(a * np.exp(-t * k) * np.sin(2 * np.pi * f * t + p) for f, a, k, p in freqs)
# Pipe, body and air box
PIPE = ring([(150, .7, 55, 0), (235, 1, 60, .4), (410, .9, 75, 1.1), (640, .75, 95, .2), (1050, .55, 130, 2), (1720, .42, 180, .7), (2650, .3, 240, 1.4), (4100, .17, 330, .3)])
def engine(rpm, load, cycles_s=2.6, seed=0):
    r = np.random.default_rng(seed); f = rpm / 60; n = int(round(cycles_s * f / 4) * 4); L = int(round(n / f * SR)); y = np.zeros(L); hiss = np.zeros(L)
    drift = np.cumsum(r.normal(0, 1, n)); drift -= np.linspace(drift[0], drift[-1], n); drift = drift / (np.abs(drift).max() + 1e-9) * .10
    rough = np.interp(rpm, (1800, 5000, 11000), (.30, .13, .05)) * (1.3 - .5 * load)
    for i in range(n):
        at = (i + drift[i] + r.normal(0, .02 * (rough / .13))) / n * L; a = 1 + r.normal(0, rough)
        if load < .5 and i % 2: a *= .55                    # Fires better every other turn when idling
        if r.random() < .06 * (1 - load): a *= 1.7
        w = int(SR * np.interp(rpm, (1800, 11000), (.0030, .0011))); t = np.arange(w) / w
        pulse = a * (np.exp(-t * 5) * np.sin(np.pi * np.minimum(t * 6, 1) / 2) - .28 * np.sin(np.pi * t) ** 2)
        k = (int(at) + np.arange(w)) % L; y[k] += pulse
        hw = int(min(SR / f * .6, SR * .012)); k = (int(at) + np.arange(hw)) % L; hiss[k] += a * np.exp(-np.arange(hw) / hw * 5)
    wrap = lambda a, h: (lambda c: c[:L] + np.pad(c[L:L * 2], (0, max(0, L - len(c[L:L * 2])))))(fftconvolve(a, h))   # keeps the loop seamless
    noise = r.standard_normal(L); N = np.fft.rfft(noise); q = np.fft.rfftfreq(L, 1 / SR); N *= (q / 1800) / (1 + (q / 1800) ** 2) * (q < 9000); noise = np.fft.irfft(N, L); noise /= np.abs(noise).max()
    body = wrap(y, PIPE); body /= np.abs(body).max()
    ph = np.arange(L) / L * n
    whine = sum(np.sin(2 * np.pi * ph * m) * a for m, a in ((14, .5), (21, .3))) * .012 * rpm / 10000
    out = np.tanh(body * (1.6 + 2.2 * load)) + noise * hiss / hiss.max() * (.35 + .35 * load) + whine
    F = np.fft.rfft(out); F *= (1 + (q / 1300) ** 2) ** .5 * (q / 70) ** 2 / (1 + (q / 70) ** 2) / np.sqrt(1 + (q / np.interp(rpm, (1800, 11000), (5200, 9500))) ** 4); return np.fft.irfft(F, L)
def wave(name, y, peak, rate='96k'):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, f'{OUT}/{name}.mp3'], input=(y / np.abs(y).max() * peak * 32767).astype('<i2').tobytes(), check=True)
for i, (rpm, load) in enumerate(((1900, 0), (3600, .5), (5800, .8), (8200, 1), (10600, 1))):
    y = engine(rpm, load, seed=i); reps = int(np.ceil(5.2 / (len(y) / SR))); wave(f'rpm{i}', np.tile(y, reps), .85)
for i in range(3):   # Unburnt fuel lighting up in the pipe
    r = np.random.default_rng(40 + i); y = np.zeros(int(SR * .5))
    for k, a in ((0, 1), (.06 + .03 * i, .7), (.16 + .02 * i, .35)):
        s = int(SR * k); w = int(SR * .006); y[s:s + w] += a * np.exp(-np.arange(w) / w * 4) * (1 + r.normal(0, .4, w))
    y = np.tanh(fftconvolve(y, PIPE)[:len(y)] / 6 * 1.0); wave(f'pop{i}', y, .8)

# Aircraft, falling bombs and warnings
OUT = os.path.join(OUT, '../ride')
def turning(f, chop, tone, seconds=4, seed=60):
    L = int(SR * seconds); f = round(f * seconds) / seconds; t = np.arange(L) / SR; r = np.random.default_rng(seed)
    N = np.fft.rfft(r.standard_normal(L)); q = np.fft.rfftfreq(L, 1 / SR); N *= (q / tone) / (1 + (q / tone) ** 3); n = np.fft.irfft(N, L); n /= np.abs(n).max()
    beat = np.abs(np.sin(np.pi * f * t)) ** chop
    return np.tanh((n * beat * 1.6 + sum(np.sin(2 * np.pi * f * k * t + k) / k ** .8 for k in range(1, 9)) * .22) * 1.5)
wave('plane', turning(62, 1.5, 500), .8); wave('heli', turning(11, 5, 260), .85)
t = T(1.3); wave('whistle', np.sin(2 * np.pi * np.cumsum(1900 - 1050 * (t / 1.3) ** 1.4) / SR) * np.minimum(t * 5, 1) * np.minimum((1.3 - t) * 20, 1), .5)
t = T(.32); wave('alarm', np.sign(np.sin(2 * np.pi * 1250 * t)) * ((t % .16) < .09) * .5 + 0, .35)
t = T(.9); r = np.random.default_rng(70); wave('rocket', r.standard_normal(len(t)) * np.minimum(t * 12, 1) * np.exp(-t * 2.5), .6)
