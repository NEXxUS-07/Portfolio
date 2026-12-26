"""What lives and blows beside the off-road maps, and the last noises of the car, from real recordings of freesound.org, all CC0:

    675264 car gear shift lever, craigsmith             399449 cemetery gate, celadon_noise
    481702 car with squeaky brakes, craigsmith          480042 heavy wood cart crosses bridge, craigsmith
    512874 wood logs impact, pblzr                      770112 plants or ferns, Vrymaa
    478389 pine forest, twigs, elonen                   528422 rubber squeak, Sonicquinn
    162116 water dripping, large echo, editor_adp       177958 water dripping in cave, Sclolex
    826443 stream, flowing, bubbling, RealSquink        454092 mountain wind, Swiss Alps, kyles
    737513 Amazon in the morning, Tambopata, alberto_cendra_woodman     737477 jungle nighttime, SarahAGGross
    515055 cicadas, Nox_Sound       175020 night field cricket, sengjinn        546159 frogs, quality83
    812933 howler monkey, zachrau    163115 chestnut-mandibled toucan, agarwalkunal
    504988 macaw screaming, felix.blume     879960 blue-and-gold macaw, TheKingOfGeeks360
    869003 lions roaring, Filmscore         885934 elephant trumpeting, okaywhatever444     819668 elephant, ikbenraar
    680844 hyena laugh, sounagix            759858 hippopotamus, cmp1       850661 Grant's zebra, TheKingOfGeeks360
    867549 American bison, nasal huffs, TheKingOfGeeks360    188041 vulture, AntumDeluge     770032 red-shouldered hawk, Vrymaa

    python3 folio/scripts/wildsounds.py <folder with 675264.mp3 ...>          needs numpy, scipy and ffmpeg

Writes world/sounds/wild/*.mp3: loops without a seam, single hits and calls
"""
import os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt
SR = 32000; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/sounds/wild'); os.makedirs(OUT, exist_ok=True)
def load(i, low=40, high=14000):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'quiet', '-i', f'{sys.argv[1]}/{i}.mp3', '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, '<i2') / 32768
    return sosfilt(butter(2, [low, high], 'band', fs=SR, output='sos'), x)
def mean(x, n):      # Over n samples around each one
    c = np.cumsum(np.concatenate([np.zeros(n // 2 + 1), x, np.zeros(n - n // 2 - 1)])); return (c[n:] - c[:-n])[:len(x)] / n
def save(name, x, level, rate=56):
    x = x / np.sqrt(np.mean(x ** 2)) * level; x = np.tanh(x * 1.15) / 1.15
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', f'{OUT}/{name}.mp3'], input=(np.clip(x, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
def loop(name, i, seconds, level, even=0.6, rate=56, **band):
    """The steadiest stretch, evened out, its end faded into its beginning"""
    x = load(i, **band); n = int(seconds * SR); f = int(.8 * SR); hop = SR // 10
    e = np.sqrt(mean(x ** 2, hop)[::hop].clip(0)); w = (n + f) // hop
    at = min(range(3, len(e) - w - 3), key=lambda k: np.std(e[k:k + w]) / np.mean(e[k:k + w]) - .15 * np.mean(e[k:k + w]) / e.max()) * hop
    y = x[at:at + n + f].copy(); g = np.sqrt(mean(y ** 2, SR // 2).clip(0)) + 1e-6; y /= (g / g.mean()) ** even
    k = np.linspace(0, 1, f); out = y[:n].copy(); out[:f] = y[:f] * np.sqrt(k) + y[n:] * np.sqrt(1 - k); save(name, out, level, rate)
def hits(name, i, count, length, level, before=.012, rate=56, **band):
    """The loudest moments, one file each"""
    x = load(i, **band); e = mean(np.abs(x), 400); n = int(length * SR)
    for c in range(count):
        at = max(0, int(np.argmax(e)) - int(before * SR)); y = x[at:at + n].copy(); e[max(0, at - n):at + n] = 0
        y[:200] *= np.linspace(0, 1, 200); y *= np.linspace(1, 0, len(y)) ** 1.4; save(f'{name}{c}', y, level, rate)
def call(name, i, at, length, level, rate=56, **band):
    """A voice from here to there, soft at both ends"""
    x = load(i, **band)[int(at * SR):int((at + length) * SR)].copy(); f = int(min(.12, length / 6) * SR)
    x[:f] *= np.linspace(0, 1, f); x[-2 * f:] *= np.linspace(1, 0, 2 * f) ** 1.2; save(name, x, level, rate)
# The car
hits('gear', 675264, 3, .34, .13, .03); hits('low', 399449, 1, .8, .13, .02, high=5000); hits('brake', 481702, 2, 1.1, .08, .05, low=500)
hits('plank', 480042, 3, .7, .16, .03); hits('log', 512874, 3, .45, .15); hits('branch', 770112, 2, .9, .09, .08, low=200); hits('twig', 478389, 2, .7, .08, .05, low=300)
loop('scrub', 528422, 4, .1, .8, high=5000)
# The place
loop('river', 826443, 7, .12, rate=48); loop('wind', 454092, 11, .12, .3, 40, high=5000); loop('cave', 177958, 14, .1, .25, 40); hits('drip', 162116, 3, .9, .06, .02, low=300)
loop('amazonDay', 737513, 10, .1, .5); loop('amazonNight', 737477, 10, .1, .7); loop('safariDay', 515055, 8, .09); loop('safariNight', 175020, 8, .08, .6)
loop('frogs', 546159, 8, .1, .5, 48)
# Who lives there
call('howler0', 812933, 3.8, 5, .13); hits('toucan', 163115, 2, 1.1, .11, .1); call('macaw0', 504988, 5.4, .9, .12); call('macaw1', 879960, 0, .62, .13)
call('lion0', 869003, .4, 4.6, .15); call('lion1', 869003, 9.2, 4.6, .15); call('elephant0', 885934, .5, 2.3, .13); call('elephant1', 819668, 0, 1.2, .13)
call('hyena0', 680844, 0, 2.39, .12); call('hippo0', 759858, 0, 2.6, .15); call('zebra0', 850661, 0, 3.3, .12); call('buffalo0', 867549, 0, 1.7, .13); call('buffalo1', 867549, 1.8, 1.7, .13)
call('vulture0', 188041, 0, 1.19, .1); call('hawk0', 770032, 0, 1.1, .1); call('hawk1', 770032, 4.1, 1.3, .1)
