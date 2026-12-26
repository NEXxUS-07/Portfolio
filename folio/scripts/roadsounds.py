"""What a car does to the ground, from real recordings of freesound.org, all CC0:

    577504 car tyre on gravel, TRP          543930 walking through thick wet mud, walthamstow_walker
    321594 wading in a shallow river, macdaddyno1       426174 soil slide, NeoSpica
    683806 electric actuator under load, mpuffenbarger  828794 creaking bridge, flumpytripod
    508279 old truck, metal rattle, dilsun  819656 jump down to gravel, DeqstersLab
    560886 big piece drops on water, jakubp.jp          797835 car antilag, modusmogulus

    457443 deflating tyre, SamuelGremaud    185515 air compressor valve, soneproject
    118804 air compressor on and off, lmbubec

    python3 folio/scripts/roadsounds.py <folder with 577504.mp3 ...>          needs numpy, scipy and ffmpeg

Writes world/sounds/road/*.mp3: loops without a seam, and single hits
"""
import os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt
SR = 44100; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/road'); os.makedirs(OUT, exist_ok=True)
def load(i, low=40, high=15000):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{sys.argv[1]}/{i}.mp3', '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, '<i2') / 32768
    return sosfilt(butter(2, [low, high], 'band', fs=SR, output='sos'), x)
def save(name, x, level, rate=80):
    x = x / np.sqrt(np.mean(x ** 2)) * level; x = np.tanh(x * 1.15) / 1.15
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', f'{OUT}/{name}.mp3'], input=(np.clip(x, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
def loop(name, i, seconds, level, even=0.6, **band):
    """The steadiest stretch, evened out, its end faded into its beginning"""
    x = load(i, **band); n = int(seconds * SR); f = int(.6 * SR); hop = SR // 10
    e = np.sqrt(np.convolve(x ** 2, np.ones(hop) / hop, 'same')[::hop]); w = (n + f) // hop
    at = min(range(3, len(e) - w - 3), key=lambda k: np.std(e[k:k + w]) / np.mean(e[k:k + w]) - .15 * np.mean(e[k:k + w]) / e.max()) * hop
    y = x[at:at + n + f].copy(); g = np.sqrt(np.convolve(y ** 2, np.ones(SR // 2) / (SR // 2), 'same')); y /= (g / g.mean()) ** even
    k = np.linspace(0, 1, f); out = y[:n].copy(); out[:f] = y[:f] * np.sqrt(k) + y[n:] * np.sqrt(1 - k); save(name, out, level)
def hits(name, i, count, length, level, before=.012, **band):
    """The loudest moments, one file each"""
    x = load(i, **band); e = np.convolve(np.abs(x), np.ones(400) / 400, 'same'); n = int(length * SR)
    for c in range(count):
        at = max(0, int(np.argmax(e)) - int(before * SR)); y = x[at:at + n].copy(); e[max(0, at - n):at + n] = 0
        y[:200] *= np.linspace(0, 1, 200); y *= np.linspace(1, 0, len(y)) ** 1.4; save(f'{name}{c}', y, level)
loop('gravel', 577504, 6, .13); loop('mud', 543930, 9, .13, .8, high=3200); loop('water', 321594, 8, .13); loop('slide', 426174, 3.4, .13, .9, high=5200); loop('winch', 683806, 4, .1)
loop('hiss', 457443, 3.2, .1, .9, low=500); loop('pump', 118804, 4, .12, .8, low=60); hits('valve', 185515, 1, .4, .14)
hits('creak', 828794, 3, 1.3, .1); hits('splash', 560886, 1, 1.6, .15); hits('crack', 797835, 3, .4, .2); hits('rattle', 508279, 2, .45, .1)
# A spring that runs out of travel: the frame gets a blow, stones jump
stone = load(819656); rng = np.random.default_rng(4); top = int(np.argmax(np.abs(stone)))
for c in range(3):
    t = np.arange(int(.42 * SR)) / SR; f = [62, 74, 54][c]
    y = np.sin(2 * np.pi * (f + 45 * np.exp(-t * 45)) * t) * np.exp(-t * 15) + .22 * np.sin(2 * np.pi * f * 5.3 * t) * np.exp(-t * 50)
    part = stone[top - 300:top - 300 + len(t)]; y[:len(part)] += part / np.abs(part).max() * [.35, .2, .5][c]
    save(f'thump{c}', y * np.minimum(1, t * 900), .16)
