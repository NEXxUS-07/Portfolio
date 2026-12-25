"""Engine of the cars from two real diesel recordings, both CC0:

    https://freesound.org/s/379914/  a large diesel 4x4, started and revved, by Alex_hears_things
    https://freesound.org/s/827860/  a diesel held at one speed after the other, by Mihacappy

    python3 folio/scripts/carengine.py 379914.mp3 827860.mp3          needs numpy, scipy and ffmpeg

Steady loops as in engine.py, with the low end of a big exhaust and the knock of every single combustion. Besides the loops: the
starter, the turbo, a gear that goes in and the pedal that is let go. Writes world/sounds/engine/car*.mp3 and prints the speeds for Engine.js.
"""
import os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt
from engine import OUT, SR, flatten, steady, weave
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', 'highpass=f=20', '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, '<i2') / 32768
def band(x, low, high): return sosfilt(butter(2, [low, high], 'band', fs=SR, output='sos'), x)
def save(name, x, rate=96):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', f'{OUT}/{name}.mp3'], input=(np.clip(x, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
level = lambda x, to: x / np.sqrt(np.mean(x ** 2)) * to
rng = np.random.default_rng(5)

def combustion(count, f):
    """One bang for every cylinder that fires: a push of the exhaust and the hard knock of a diesel. Closed as a loop"""
    turns = max(1, round(count / SR * f / 4)) * 4; out = np.zeros(count + SR); every = count / turns; uneven = 1 + np.array([.0, .16, -.1, .07])
    t = np.arange(int(.09 * SR)) / SR
    for i in range(turns):
        at = max(0, int(i * every + rng.normal(0, .004) * every)); strong = uneven[i % 4] * rng.uniform(.88, 1.12)
        push = np.sin(2 * np.pi * (52 + 20 * np.exp(-t * 60)) * t) * np.exp(-t * 34) + .5 * np.sin(2 * np.pi * 118 * t + .4) * np.exp(-t * 48)
        knock = rng.normal(0, 1, len(t)) * np.exp(-t * 420) * .5
        out[at:at + len(t)] += strong * push; out[at:at + len(t)] += strong * knock * .22
    out[:SR] += out[count:]; return out[:count]

if __name__ == '__main__':
    truck, held = load(sys.argv[1]), load(sys.argv[2]); speeds = []
    plan = ((truck[int(29.3 * SR):int(33 * SR)], 24, 31, .8, .55), (held[int(8.9 * SR):int(12 * SR)], 58, 74, .55, .6), (held[int(15.6 * SR):int(21 * SR)], 80, 96, .5, .5), (held[int(30.5 * SR):int(34 * SR)], 105, 130, .45, .45))
    for i, (source, low, high, thump, seconds) in enumerate(plan):
        import engine; engine.GRID = np.arange(20, 190, .25)
        score, start, track = steady(source, low, high, seconds); f, x = flatten(source, start, track); y = weave(x, f, 4, rng)
        # The phone of the second recording heard no low end
        q = np.fft.rfftfreq(len(y), 1 / SR); warm = 1 + 1.6 * np.exp(-(q / 170) ** 2) - .45 * (q > 2500) * (1 - np.exp(-((q - 2500) / 2500) ** 2))
        y = level(np.fft.irfft(np.fft.rfft(y) * warm, len(y)), 1) + level(combustion(len(y), f), thump)
        y = np.tanh(level(y, 1) * .42) / .42 * .22
        save(f'car{i}', y); speeds.append(int(round(f * 30 / 25) * 25)); print(i, f'score {score:.2f} at {start:.2f}s, {f:.1f} a second, seam {abs(y[0] - y[-1]):.3f}, length {len(y) / SR:.2f}, peak {np.abs(y).max():.2f}')
    # The starter, until it catches
    x = truck[int(45.62 * SR):int(47.6 * SR)].copy(); x[:400] *= np.linspace(0, 1, 400); x[-int(.7 * SR):] *= np.linspace(1, 0, int(.7 * SR)) ** 1.5; save('carstart', np.tanh(level(x, .2) * 1.6) / 1.6)
    # Turbo: air and a thin whistle, one second and a half that closes
    n = int(1.5 * SR); t = np.arange(n) / SR; air = rng.normal(0, 1, n * 3); air = band(air, 1500, 5200)[n:2 * n + 4000]; k = np.linspace(0, 1, 4000); air[:4000] = air[:4000] * k + air[n:] * (1 - k); air = air[:n]
    save('carturbo', level(air, .07) + .05 * np.sin(2 * np.pi * 2400 * t) * (1 + .15 * np.sin(2 * np.pi * 4 * t)) + .02 * np.sin(2 * np.pi * 3600 * t), 64)
    # The pedal is let go: pressed air goes out
    n = int(.55 * SR); t = np.arange(n) / SR; air = band(rng.normal(0, 1, n), 900, 6500); save('carrelease', level(air, .2) * np.minimum(1, t / .02) * np.exp(-t * 8) * (1 + .5 * np.sin(2 * np.pi * (34 - 26 * t) * t)), 64)
    # A gear goes in
    n = int(.3 * SR); t = np.arange(n) / SR; x = np.sin(2 * np.pi * 74 * t) * np.exp(-t * 26) + .4 * np.sin(2 * np.pi * 410 * t) * np.exp(-t * 70) + .25 * band(rng.normal(0, 1, n), 700, 3000) * np.exp(-t * 60); save('carshift', x * .5, 64)
    print('LOOPS', speeds)
