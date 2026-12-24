"""The tracks made for this world, from nothing but sums. They loop without a gap.

    python3 folio/scripts/music.py NeonRider|FullThrottle|DeepPacket            ( needs numpy and ffmpeg )
"""
import os, subprocess, sys
import numpy as np

AM = [(45, [57, 60, 64, 71]), (41, [57, 60, 65, 69]), (48, [55, 60, 64, 71]), (43, [55, 59, 62, 69])]     # Am9 F C^7 Gadd9
EM = [(40, [52, 55, 59, 64]), (41, [53, 57, 60, 65]), (40, [52, 55, 59, 62]), (38, [50, 53, 57, 65])]     # Em F Em7 Dm: low and tense
DM = [(38, [53, 57, 60, 64]), (38, [53, 57, 62, 64]), (34, [53, 58, 62, 65]), (43, [55, 58, 62, 65])]     # Dm9 Bb Gm7
# Tempo, bars, chords, notes of the line, parts with a line, quiet parts, brightness of the bass, kicks on every beat, seed
SONGS = {
    'NeonRider': (118, 36, AM, [76, 72, 71, 69, 65, 64], (2, 3, 6, 7, 8), (5,), 520, True, 29),
    'FullThrottle': (152, 32, EM, [76, 77, 74, 71, 72, 64], (3, 5, 7), (), 1100, True, 7),
    'DeepPacket': (96, 24, DM, [74, 77, 72, 69, 65, 62], (2, 4), (3,), 420, False, 13)
}
NAME = sys.argv[1] if len(sys.argv) > 1 else 'NeonRider'
BPM, BARS, chords, KOTO, LEADS, QUIET, TOP, FOUR, SEED = SONGS[NAME]
SR = 44100; BEAT = 60 / BPM; N = int(BARS * 4 * BEAT * SR)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/musics', NAME + '.mp3')
rng = np.random.default_rng(SEED)
mix = np.zeros((N, 2)); wet = np.zeros((N, 2)); duck = np.ones(N)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

def add(bus, when, sound, gain, pan=0.0):      # What rings past the end comes back at the start
    i = (int(when * BEAT * SR) + np.arange(len(sound))) % N
    bus[i, 0] += sound * gain * np.cos((pan + 1) * np.pi / 4); bus[i, 1] += sound * gain * np.sin((pan + 1) * np.pi / 4)
def saw(f, n, top, phase=0.0):                 # Band limited, "top": brightness in Hz over time
    t = np.arange(n) / SR; out = np.zeros(n)
    for k in range(1, min(40, int(15000 / f)) + 1): out += np.sin(2 * np.pi * (f * k * t + phase * k)) / k / (1 + (f * k / top) ** 4)
    return out
def env(n, a, d, s, r):
    t = np.arange(n) / SR; e = np.minimum(1, t / a) * (s + (1 - s) * np.exp(-t / d)); m = int(r * SR); e[-m:] *= np.linspace(1, 0, m); return e

kick_n = int(.34 * SR); t = np.arange(kick_n) / SR
kick = np.sin(2 * np.pi * (46 * t + 7.2 * (1 - np.exp(-t * 32)))) * np.exp(-t * 9) + .25 * rng.normal(size=kick_n) * np.exp(-t * 400)
t = np.arange(int(.26 * SR)) / SR; noise = rng.normal(size=len(t)); snare = (noise - np.convolve(noise, np.ones(9) / 9, 'same')) * np.exp(-t * 17) * .55 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 26) * .6
t = np.arange(int(.06 * SR)) / SR; hat = np.diff(rng.normal(size=len(t) + 1)) * np.exp(-t * 80)
for bar in range(BARS):
    part = bar // 4; root, notes = chords[bar % 4]; b0 = bar * 4
    full = part not in (0, *QUIET); lead = part in LEADS; quiet = part in QUIET
    for b in range(4):
        if not quiet and (FOUR or b % 2 == 0):
            add(mix, b0 + b, kick, .8); i = int((b0 + b) * BEAT * SR); m = int(.3 * SR); duck[i:i + m] = np.minimum(duck[i:i + m], .35 + .65 * np.linspace(0, 1, len(duck[i:i + m])) ** .7)
        if b % 2 and full: add(mix, b0 + b, snare, .5); add(wet, b0 + b, snare, .22)
    if part:
        for s in range(16): add(mix, b0 + s / 4, hat, (.16 if s % 4 == 2 else .07) * (.5 if quiet else 1), .25 if s % 2 else -.25)
    if not quiet:
        for s in range(8):                      # Driving bass in eighths
            n = int(BEAT * .5 * SR * .92); note = root - 12 + (12 if s in (3, 6) else 0)
            add(mix, b0 + s / 2, saw(hz(note), n, TOP + 60 * part) * env(n, .004, .16, .45, .02), .34)
    n = int(4 * BEAT * SR)
    for j, m in enumerate(notes):               # Wide pad
        for det, pan in ((-.06, -.8), (.06, .8)):
            add(wet, b0, saw(hz(m + det), n, 1100 if quiet else 1700, rng.random()) * env(n, .25, 9, .9, .3), .055, pan)
    if part:
        order = [0, 2, 3, 1, 2, 3, 0, 3] * 2
        for s in range(16):
            n = int(.2 * SR); add(wet if s % 2 else mix, b0 + s / 4, saw(hz(notes[order[s]] + 12), n, 2600) * env(n, .003, .07, .1, .03), .085, .55 if s % 2 else -.55)
    if lead or quiet:                           # Plucked line, like a koto
        line = [[(0, 0), (1.5, 1), (2, 2), (3, 3)], [(0, 4), (1, 5), (1.5, 4), (3, 3)], [(0, 0), (.75, 1), (1.5, 0), (2.5, 2)], [(0, 2), (1, 3), (2, 5), (2.5, 4), (3, 3)]][bar % 4]
        for at, k in line:
            f = hz(KOTO[k] + (12 if part in (7, 8) and k < 3 else 0)); n = int(1.3 * SR); t = np.arange(n) / SR
            bend = 1 + .018 * np.exp(-t * 28) + .003 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t * 3)
            ph = 2 * np.pi * np.cumsum(f * bend) / SR
            tone = sum(np.sin(ph * h) / h ** 1.1 * np.exp(-t * (2.2 + h * 1.5)) for h in range(1, 9)); add(mix, b0 + at, tone, .2, .12); add(wet, b0 + at, tone, .16, -.2)
mix *= duck[:, None]; wet *= (.35 + .65 * duck)[:, None]
# Echo and room, both around the loop
echo = np.zeros_like(wet)
for k in range(1, 6): echo += np.roll(wet[:, ::-1] if k % 2 else wet, int(k * .75 * BEAT * SR), 0) * .42 ** k
size = int(1.8 * SR); room = rng.normal(size=(size, 2)) * np.exp(-np.arange(size) / SR * 3.4)[:, None]; room[1:] = room[1:] * .5 + room[:-1] * .5; room /= np.sqrt((room ** 2).sum(0))
F = np.fft.rfft(wet, axis=0) * np.fft.rfft(np.vstack([room, np.zeros((N - size, 2))]), axis=0)
out = mix + wet * .8 + echo * .7 + np.fft.irfft(F, N, axis=0) * .4
out = np.tanh(out / np.percentile(np.abs(out), 99.7) * 1.05) * .89
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '128k', OUT], input=(out * 32767).astype('<i2').tobytes(), check=True)
print(round(N / SR, 1), 's', 'rms', np.sqrt((out ** 2).mean()).round(3), 'joint', np.abs(out[0] - out[-1]).max().round(3))
