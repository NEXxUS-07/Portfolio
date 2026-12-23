"""Engine loops from two real two-stroke recordings, both CC0:

    https://freesound.org/s/148868/  Honda CRM 250 enduro, onboard, by martian
    https://freesound.org/s/675214/  two-stroke dirt bike, by craigsmith

    python3 folio/scripts/engine.py crm.mp3 dirtbike.mp3          needs numpy and ffmpeg

Finds steady stretches, flattens their pitch, and joins short pieces in random order so the loop doesn't
sound like a repeated sample. Writes world/sounds/engine/rpm0..4.mp3 and prints the speeds for Engine.js.
"""
import os, subprocess, sys
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/engine')
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', 'highpass=f=45', '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, '<i2') / 32768

def spectrum(x):
    F = np.abs(np.fft.rfft(x * np.hanning(len(x)), 1 << 16)); return np.log1p(F / (np.median(F) + 1e-9))
FREQS = np.fft.rfftfreq(1 << 16, 1 / SR)
def comb(S, c): k = np.arange(1, 9); return np.interp(np.outer(c, k), FREQS, S).mean(1) - np.interp(np.outer(c, k - .5), FREQS, S).mean(1)
GRID = np.arange(26, 190, .25)

def steady(d, low, high, length=.8, hop=.05, window=.22):
    """Clearest stretch whose turns per second stay between low and high."""
    n = int(window * SR); times = np.arange(0, len(d) / SR - window, hop)
    grid = GRID[(GRID >= low) & (GRID <= high)]
    scores = np.array([comb(spectrum(d[int(t * SR):int(t * SR) + n]), grid) for t in times])
    span = int(length / hop); best = (-9,)
    for i in range(len(times) - span):
        piece = d[int(times[i] * SR):int((times[i] + length) * SR)]
        if piece.std() < .008: continue
        clicks = max(0, np.abs(np.diff(piece)).max() / piece.std() - .6)
        # Best smooth path through the scores
        part = scores[i:i + span]; total = part[0].copy(); back = []
        for row in part[1:]:
            moves = np.array([np.pad(total, (8, 8), constant_values=-1e9)[8 + m:len(total) + 8 + m] - abs(m) * .03 for m in range(-6, 7)])
            k = moves.argmax(0); back.append(k - 6); total = moves[k, np.arange(len(total))] + row
        if total.max() / span - clicks > best[0]:
            j = int(total.argmax()); path = [j]
            for b in reversed(back): j = j + b[j]; path.append(j)
            best = (total.max() / span - clicks, times[i], grid[path[::-1]])
    return best

def flatten(d, start, track, hop=.05, window=.22):
    """Same number of samples for every turn."""
    f = float(np.median(track)); t = np.arange(int(start * SR), int((start + len(track) * hop + window) * SR)); t = t[t < len(d)]
    speed = np.interp(t / SR, start + window / 2 + np.arange(len(track)) * hop, np.convolve(np.pad(track, 1, 'edge'), [.25, .5, .25], 'valid'))
    phase = np.concatenate([[0], np.cumsum(speed / f)[:-1]])
    return f, np.interp(np.arange(int(phase[-1])), phase, d[t])

def weave(x, f, seconds, rng):
    """Random pieces, each joined where the waves match."""
    turn = SR / f; size = int(turn * max(5, round(f * .09))); fade = int(turn * 1.5); search = int(turn * 1.1)
    env = np.sqrt(np.convolve(x ** 2, np.ones(int(turn * 6)) / int(turn * 6), 'same')) + 1e-6; x = x * np.median(env) / env
    match = lambda tail, at: at + int(np.argmax([np.dot(tail, x[at + s:at + s + fade]) / (np.linalg.norm(x[at + s:at + s + fade]) + 1e-6) for s in range(0, search, 3)])) * 3
    ramp = np.linspace(0, 1, fade); top = len(x) - size - fade - search
    first = int(rng.integers(0, top)); out = x[first:first + size].copy()
    while len(out) < seconds * SR:
        at = match(out[-fade:], int(rng.integers(0, top)))
        out[-fade:] = out[-fade:] * (1 - ramp) + x[at:at + fade] * ramp; out = np.concatenate([out, x[at + fade:at + size]])
    # Close the loop on its own beginning
    head = out[:fade]; tail = [np.dot(head, out[len(out) - fade - s:len(out) - s]) / (np.linalg.norm(out[len(out) - fade - s:len(out) - s]) + 1e-6) for s in range(search)]
    end = len(out) - int(np.argmax(tail)); out = out[:end]
    out[-fade:] = out[-fade:] * (1 - ramp) + head * ramp
    return out[fade:]

if __name__ == '__main__':
    crm, dirt = load(sys.argv[1]), load(sys.argv[2]); rng = np.random.default_rng(3); speeds = []
    # Last number: treble in dB, because the two microphones don't sound alike
    for i, (source, low, high, treble) in enumerate(((crm, 48, 58, 9), (crm, 60, 70, 11), (crm, 78, 108, 7), (dirt, 108, 128, 3), (dirt, 134, 160, -6))):
        score, start, track = steady(source, low, high); f, x = flatten(source, start, track); y = weave(x, f, 5, rng)
        q = np.fft.rfftfreq(len(y), 1 / SR) / 1400; y = np.fft.irfft(np.fft.rfft(y) * 10 ** (treble / 20 * q ** 2 / (1 + q ** 2)), len(y))
        y = y / np.sqrt(np.mean(y ** 2)); y = np.tanh(y * .32) / .32 * .22
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', f'{OUT}/rpm{i}.mp3'], input=(np.clip(y, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
        speeds.append(round(f * 60 / 50) * 50); print(i, f'score {score:.2f} at {start:.2f}s, {track.min():.0f}-{track.max():.0f} turns/s, seam {abs(y[0] - y[-1]):.3f}, step {np.abs(np.diff(y)).max():.3f}, length {len(y) / SR:.2f}')
    print('LOOPS', speeds)
