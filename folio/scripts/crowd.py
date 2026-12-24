"""The crowd of the championship in world/sounds/crowd/: cheers from recordings, claps, drums, horns and the song of the podium from sums.

    python3 folio/scripts/crowd.py FOLDER          ( needs numpy, scipy and ffmpeg )

FOLDER holds the recordings from freesound.org, all CC0: 397434.mp3 (FoolBoyMedia), 130568.mp3 (benfree), 829453.mp3 (itmightgetloud)
"""
import os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
SOURCE = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/crowd'); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(12)

def read(name, start, seconds):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-t', str(seconds), '-i', f'{SOURCE}/{name}.mp3', '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<i2') / 32768
def save(name, y, peak=.8, rate='64k'):
    y = np.tanh(y / np.percentile(np.abs(y), 99.7) * .8)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, f'{OUT}/{name}.mp3'], input=(y * peak * 32767).astype('<i2').tobytes(), check=True)
def fade(y, begin, end):
    y = y.copy(); a, b = int(begin * SR), int(end * SR); y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.linspace(1, 0, b) ** 1.5; return y
def loop(y, seconds=1.5):
    k = int(seconds * SR); w = np.linspace(0, 1, k); a = y[:-k].copy(); a[:k] = a[:k] * w ** .5 + y[-k:] * (1 - w) ** .5; return a

# Recordings
save('murmur', loop(read('130568', 3.2, 6.8)), .6)
save('cheer0', fade(read('397434', .4, 6.2), .08, 2.6))
save('cheer1', fade(read('829453', 33.4, 5.6), .12, 2.4))
save('cheer2', fade(read('829453', 7, 4.4), .1, 1.8))
save('ooh', fade(read('829453', 22.4, 4), .1, 2), .7)

# Many hands at almost the same time
def clap(people=26, spread=.016):
    y = np.zeros(int(SR * .3))
    for _ in range(people):
        n = int(SR * .035); t = np.arange(n) / SR; f = rng.uniform(900, 2300)
        s = sosfilt(butter(2, [f * .7, min(f * 1.5, 9000)], 'band', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-t * rng.uniform(90, 190))
        i = int(max(0, rng.normal(.03, spread)) * SR); y[i:i + n] += s * rng.uniform(.4, 1)
    t = np.arange(len(y)) / SR
    return y + sosfilt(butter(1, 2600, fs=SR, output='sos'), rng.standard_normal(len(y))) * np.exp(-t * 17) * .35
def drum(f=62, d=.42):
    t = np.arange(int(SR * d)) / SR; return np.sin(2 * np.pi * (f * t + 3.4 * (1 - np.exp(-t * 26)))) * np.exp(-t * 8.5) * 5 + rng.standard_normal(len(t)) * np.exp(-t * 90) * .8
def snare(gain=1):
    t = np.arange(int(SR * .16)) / SR; return (rng.standard_normal(len(t)) * np.exp(-t * 24) * 1.4 + np.sin(2 * np.pi * 196 * t) * np.exp(-t * 26) * 1.2) * gain
def brass(midi, seconds, gain=1):
    f = 440 * 2 ** ((midi - 69) / 12); n = int(seconds * SR); t = np.arange(n) / SR; y = np.zeros(n)
    top = 700 + 2400 * np.minimum(t * 14, 1) * np.exp(-t * 1.5)
    for k in range(1, 16):
        if f * k > 9000: break
        for off in (-.0022, .0026): y += np.sin(2 * np.pi * f * k * (1 + off) * t + k) / k / (1 + (f * k / top) ** 3)
    e = np.minimum(1, t * 45) * np.minimum(1, (seconds - t) * 14); return y * e * gain
def bus(beats, bpm): return np.zeros(int(beats * 60 / bpm * SR))
def add(y, beat, bpm, s, gain=1):      # What rings past the end comes back at the start
    i = (int(beat * 60 / bpm * SR) + np.arange(len(s))) % len(y); y[i] += s * gain

# Drums of the fans, with everybody clapping: long long, short short short, short short short short, together
BPM = 126; y = bus(16, BPM)
for b in (0, 1, 2, 2.5, 3, 4, 4.5, 5, 5.5, 6, 7): add(y, b, BPM, clap()); add(y, b + 8, BPM, clap())
for b in range(16): add(y, b, BPM, drum(58 if b % 2 == 0 else 74), .75 if b % 2 == 0 else .45)
for b in np.arange(0, 16, .5): add(y, b, BPM, snare(.24 if b % 1 else .1))
for b in (14, 14.25, 14.5, 14.75, 15, 15.25, 15.5, 15.75): add(y, b, BPM, snare(.3 + (b - 14) * .3))
save('drums', y, .7)

# Horns that motocross fans bring
t = np.arange(int(SR * 1.15)) / SR; y = np.zeros(len(t))
for start, length in ((0, .22), (.3, .8)):
    q = t - start; e = np.clip(q * 60, 0, 1) * np.clip((length - q) * 40, 0, 1)
    for f in (311, 392, 466): y += np.sign(np.sin(2 * np.pi * f * t + .4 * np.sin(2 * np.pi * 23 * t))) * e
y = sosfilt(butter(2, [280, 3600], 'band', fs=SR, output='sos'), y); save('horn', y, .5)

# Song of the podium: eight bars of brass, drums and claps
BPM = 128; y = bus(32, BPM); beat = 60 / BPM
for bar, notes in enumerate(((48, 60, 64, 67), (43, 59, 62, 67), (45, 60, 64, 69), (41, 60, 65, 69)) * 2):
    b0 = bar * 4
    for b, long in ((0, 1.4), (1.5, .4), (2, .9), (3, .4), (3.5, .4)):
        for m in notes[1:]: add(y, b0 + b, BPM, brass(m, long * beat, .5))
        add(y, b0 + b, BPM, brass(notes[0], long * beat, .9))
    for b in range(4): add(y, b0 + b, BPM, drum(56), .7)
    for b in (1, 3): add(y, b0 + b, BPM, clap()); add(y, b0 + b, BPM, snare(.9))
    for b in np.arange(0, 4, .5): add(y, b0 + b, BPM, snare(.2))
MELODY = ((0, 72, 1), (1, 76, .5), (1.5, 79, 1.5), (3, 76, .5), (3.5, 77, .5), (4, 79, 1.5), (5.5, 77, .5), (6, 74, 2), (8, 76, 1), (9, 79, .5), (9.5, 84, 1.5), (11, 81, 1), (12, 81, 1), (13, 79, .5), (13.5, 77, .5), (14, 79, 2),
    (16, 72, 1), (17, 76, .5), (17.5, 79, 1.5), (19, 84, 1), (20, 83, 1.5), (21.5, 79, .5), (22, 74, 2), (24, 84, 1), (25, 83, .5), (25.5, 81, 1.5), (27, 79, 1), (28, 81, 1), (29, 83, 1), (30, 84, 2))
for b, m, long in MELODY: add(y, b, BPM, brass(m, long * beat * .94, 1.5)); add(y, b, BPM, brass(m - 12, long * beat * .94, .6))
save('podium', y, .75, '80k')
