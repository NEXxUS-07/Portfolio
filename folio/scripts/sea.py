"""Sounds of the world below the sea in world/sounds/sea/, from nothing but sums.   python3 folio/scripts/sea.py   (numpy, scipy, ffmpeg)"""
import os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/sea'); os.makedirs(OUT, exist_ok=True)
SR = 44100; rng = np.random.default_rng(5)
def save(name, y, peak): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', f'{OUT}/{name}.mp3'], input=(y / np.abs(y).max() * peak * 32767).astype('<i2').tobytes(), check=True)
def low(y, f, n=2): return sosfilt(butter(n, f, fs=SR, output='sos'), y)
def echo(y, times, gain=.5, top=1400):
    out = np.concatenate([y, np.zeros(int(SR * 3))]); wet = low(out, top)
    for k, d in enumerate(times): s = int(d * SR); out[s:] += wet[:-s] * gain ** (k + 1)
    return out
def bubble(f, d):
    t = np.arange(int(SR * d)) / SR; return np.sin(2 * np.pi * f * (t + 2.2 * t ** 2)) * np.exp(-t * 16 / d * .35) * np.minimum(t * 300, 1)

# Whale: slow glides with a little growl
def whale(points, seconds):
    t = np.arange(int(SR * seconds)) / SR; f = np.interp(t / seconds, [p[0] for p in points], [p[1] for p in points]); f = np.convolve(np.pad(f, 3000, 'edge'), np.ones(6001) / 6001, 'valid')[:len(t)]
    p = 2 * np.pi * np.cumsum(f * (1 + .008 * np.sin(2 * np.pi * 5.2 * t))) / SR
    return (np.sin(p) + .45 * np.sin(2 * p + .5) + .2 * np.sin(3 * p) + .1 * np.sin(5 * p)) * np.sin(np.pi * t / seconds) ** .7
gap = np.zeros(int(SR * .5))
song = np.concatenate([whale([(0, 210), (.3, 330), (.7, 300), (1, 170)], 2.6), gap, whale([(0, 150), (.5, 420), (1, 520)], 1.5), gap, whale([(0, 390), (.4, 300), (1, 120)], 2.4)])
save('song', echo(song, (.31, .67, 1.13, 1.7), .55), .7)

n = int(SR * 1.1); y = np.zeros(n)
for _ in range(34):
    b = bubble(rng.uniform(380, 1300), rng.uniform(.05, .13)); i = int(rng.beta(1.2, 2.4) * (n - len(b))); y[i:i + len(b)] += b * rng.uniform(.3, 1)
save('bubbles', y, .7)

# Twelve seconds that go round
L = int(SR * 12); t = np.arange(L) / SR; f = np.fft.rfftfreq(L, 1 / SR)
noise = np.fft.irfft(np.fft.rfft(rng.standard_normal(L)) / (1 + (f / 170) ** 3), L); noise /= np.abs(noise).max()
y = noise * (.7 + .3 * np.sin(2 * np.pi * t / 6)) + sum(.09 * np.sin(2 * np.pi * round(h * 12) / 12 * t + h) * (1 + .5 * np.sin(2 * np.pi * k * t / 12)) for k, h in ((1, 55), (2, 82.4), (3, 110), (1, 164.8)))
for _ in range(46):
    b = bubble(rng.uniform(300, 1000), rng.uniform(.06, .16)) * rng.uniform(.02, .1); y[(int(rng.uniform(0, L)) + np.arange(len(b))) % L] += b
save('deep', y, .7)
