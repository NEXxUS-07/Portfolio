"""Signs and shops of the night city in one picture: world/city/signs.webp

    python3 folio/scripts/signs.py DelaGothicOne-Regular.ttf ReggaeOne-Regular.ttf

Both fonts are from Google Fonts (SIL Open Font License). Only the picture is part of the site.
Upper half: 16 tall signs of 128 x 512, then 8 wide signs of 512 x 128 above two boards of 512 x 512.
Lower half: 10 shops of 512 x 200, then two screens, lantern, station and four patterns.
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

DELA, REGGAE = sys.argv[1:3]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/city/signs.webp')
im = Image.new('RGBA', (2048, 2048)); d = ImageDraw.Draw(im)
RED, PINK, BLUE, GOLD, VIOLET, WHITE, INK = '#e0261c', '#ff3d9a', '#1c6fe0', '#ffb31c', '#7a3cf0', '#fff6e6', '#1c1420'
def panel(x, y, w, h, back, line):
    d.rounded_rectangle((x + 4, y + 4, x + w - 5, y + h - 5), 12, fill=back); d.rounded_rectangle((x + 11, y + 11, x + w - 12, y + h - 12), 7, outline=line, width=4)
def fit(text, path, w, h, size):
    while True:
        f = ImageFont.truetype(path, size); b = f.getbbox(text)
        if b[2] - b[0] <= w and b[3] - b[1] <= h: return f, b
        size -= 2
def centred(text, path, x, y, w, h, colour, size=200):
    f, b = fit(text, path, w, h, size); d.text((x + (w - b[2] + b[0]) / 2 - b[0], y + (h - b[3] + b[1]) / 2 - b[1]), text, font=f, fill=colour)

tall = [('ラーメン', RED, WHITE), ('居酒屋', INK, GOLD), ('カラオケ', PINK, WHITE), ('寿司', WHITE, RED), ('電気街', BLUE, WHITE), ('焼肉', GOLD, INK), ('秋葉原', INK, PINK), ('夜市', RED, GOLD),
        ('ゲーム', VIOLET, WHITE), ('薬局', WHITE, '#12935a'), ('喫茶', INK, '#5fd0ff'), ('牛丼', '#ff7a1c', WHITE), ('渋谷', PINK, INK), ('新宿', RED, WHITE), ('麻雀', '#12935a', WHITE), ('祭', RED, WHITE)]
for i, (word, back, ink) in enumerate(tall):
    x, y = i % 8 * 128, i // 8 * 512; panel(x, y, 128, 512, back, ink); each = min(140, 452 / len(word))
    for j, letter in enumerate(word):
        cy = y + 256 + (j - len(word) / 2) * each
        if letter == 'ー':       # Stands up in vertical writing
            d.rounded_rectangle((x + 57, cy + each * .12, x + 71, cy + each * .88), 6, fill=ink)
        else: centred(letter, DELA, x + 18, cy + 4, 92, each - 8, ink)
wide = [('NEXXUS29', INK, PINK), ('PYTHON パイソン', BLUE, WHITE), ('REACT リアクト', INK, '#5fd0ff'), ('PYTORCH AI', '#ff5a1c', WHITE), ('CYBER 警備', INK, '#53f0a0'), ('HIRE ME 採用', RED, WHITE), ('夜 NIGHT CITY', INK, GOLD), ('KAUSHIK DB', PINK, WHITE)]
for i, (word, back, ink) in enumerate(wide):
    x, y = 1024 + i % 2 * 512, i // 2 * 128; panel(x, y, 512, 128, back, ink); centred(word, DELA, x + 28, y + 22, 456, 84, ink)

# Board 1: rising sun over Fuji. Board 2: drift
def board(x, sky, sun, rays):
    layer = Image.new('RGBA', (512, 512), sky); q = ImageDraw.Draw(layer)
    for a in range(0, 360, 20): q.pieslice((-260, -300, 772, 732), a, a + 10, fill=rays)
    q.ellipse((136, 96, 376, 336), fill=sun); return layer, q
layer, q = board(0, '#ff9ac4', '#e0261c', '#ffc2da')
q.polygon([(0, 512), (0, 440), (190, 250), (225, 236), (290, 236), (322, 250), (512, 440), (512, 512)], fill='#3a2a78')
q.polygon([(148, 292), (190, 250), (225, 236), (290, 236), (322, 250), (364, 292), (332, 300), (306, 280), (278, 312), (254, 286), (226, 312), (204, 282), (180, 302)], fill='#fff6e6')
im.paste(layer, (1024, 512)); centred('ネクサス', REGGAE, 1024 + 30, 512 + 14, 452, 92, WHITE); centred('NEXXUS29', DELA, 1024 + 40, 512 + 386, 432, 96, WHITE)
layer, q = board(0, '#1c1420', '#ffb31c', '#3a1838')
bike = [(150, 330), (190, 262), (250, 250), (300, 210), (330, 214), (352, 300), (318, 300), (300, 262), (262, 318), (220, 318), (196, 298), (180, 330)]
q.polygon(bike, fill='#e0261c')
for cx in (150, 346): q.ellipse((cx - 44, 276, cx + 44, 364), fill='#fff6e6'); q.ellipse((cx - 28, 292, cx + 28, 348), fill='#1c1420')
q.polygon([(222, 252), (214, 190), (244, 160), (278, 176), (284, 226), (262, 250)], fill='#fff6e6'); q.ellipse((228, 118, 282, 172), fill='#e0261c')
im.paste(layer, (1536, 512)); centred('夜のドリフト', REGGAE, 1536 + 24, 512 + 16, 464, 90, PINK); centred('走れ！', DELA, 1536 + 60, 512 + 392, 392, 92, WHITE)

# Shops, as seen from the street: what is sold, a short curtain or a striped edge, and things behind the glass
R = lambda seed: np.random.default_rng(seed)
CREAM, WOOD, DARK, LIGHT, GREEN = '#ffe2b0', '#8a4a26', '#3a2030', '#fff3d6', '#12935a'
def shelves(q, r, x, y, w, h, rows, colours):
    each = h / rows
    for j in range(rows):
        cx = x + 3
        while cx < x + w - 10:
            cw, ch = int(r.integers(7, 15)), int(each * r.uniform(.45, .78)); q.rectangle((cx, y + each * (j + 1) - ch - 4, cx + cw, y + each * (j + 1) - 5), fill=colours[int(r.integers(len(colours)))]); cx += cw + 2
        q.rectangle((x, y + each * (j + 1) - 4, x + w, y + each * (j + 1) - 1), fill='#c99a66')
def person(q, x, y, s, shirt, hair=INK):
    q.ellipse((x - 11 * s, y - 24 * s, x + 11 * s, y - 2 * s), fill='#ffc79a'); q.pieslice((x - 12 * s, y - 27 * s, x + 12 * s, y - 3 * s), 180, 360, fill=hair); q.rounded_rectangle((x - 17 * s, y - 1, x + 17 * s, y + 50 * s), int(9 * s), fill=shirt)
def noren(q, x, y, w, h, colour, text, ink, n=4):
    for k in range(n):
        q.rectangle((x + k * w / n + 1, y, x + (k + 1) * w / n - 2, y + h), fill=colour)
        if k < len(text): 
            f, b = fit(text[k], DELA, w / n - 12, h - 12, 60); q.text((x + (k + .5) * w / n - (b[0] + b[2]) / 2, y + h / 2 - (b[1] + b[3]) / 2), text[k], font=f, fill=ink)
def door(q, x, y, w, h, glass=LIGHT, frame=DARK):
    q.rectangle((x, y, x + w, y + h), fill=frame)
    for k in (0, 1): q.rectangle((x + 5 + k * (w / 2 - 1), y + 5, x + w / 2 - 3 + k * (w / 2 - 1), y + h), fill=glass)
def shop(index, name, kind):
    W, H = 512, 200; layer = Image.new('RGBA', (W, H), DARK); q = ImageDraw.Draw(layer); r = R(index)
    def title(text, box, ink, size=60):
        f, b = fit(text, DELA, box[2], box[3], size); q.text((box[0] + (box[2] - b[2] - b[0]) / 2, box[1] + (box[3] - b[3] - b[1]) / 2), text, font=f, fill=ink)
    if kind == 'konbini':
        q.rectangle((0, 0, W, 46), fill='#fff6e6')
        for y, c in ((4, '#ff7a1c'), (32, GREEN), (39, RED)): q.rectangle((0, y, W, y + 5), fill=c)
        title(name, (120, 9, 272, 24), GREEN, 26); q.rectangle((0, 46, W, H), fill='#ffffff'); q.rectangle((0, 48, W, 60), fill='#fffbe8')
        for x in (6, 134, 372): shelves(q, r, x, 64, 116 if x < 300 else 132, 112, 4, [RED, BLUE, GOLD, GREEN, PINK, '#ff7a1c', '#7fd4ff'])
        door(q, 258, 62, 106, 138, '#fff3c8', '#d8d0c8'); person(q, 312, 112, 1, GREEN); q.rectangle((0, 184, W, H), fill='#cfc6bd')
    elif kind == 'ramen':
        q.rectangle((0, 0, W, 50), fill=RED); title(name, (20, 4, 472, 42), WHITE)
        q.rectangle((0, 50, W, H), fill='#ffb765'); q.rectangle((0, 150, W, H), fill=WOOD)
        for x in range(0, W, 26): q.rectangle((x, 152, x + 2, H), fill='#6e381c')
        for k in range(5): person(q, 60 + k * 72 + (60 if k > 2 else 0), 122, 1, [WHITE, '#2a5a9a', RED, '#5d4a56', GOLD][k])
        q.rectangle((0, 142, W, 152), fill='#5a2c18')
        for x in (110, 190, 330): q.pieslice((x, 122, x + 34, 154), 0, 180, fill=WHITE); q.line((x + 8, 134, x + 20, 104), fill=INK, width=2)
        noren(q, 30, 50, 452, 46, '#c81e18', 'らーめん', WHITE)
    elif kind == 'sushi':
        q.rectangle((0, 0, W, H), fill='#e8c890'); q.rectangle((0, 0, W, 44), fill=INK); title(name, (20, 4, 472, 36), WHITE)
        for x in range(0, W, 9): q.rectangle((x, 96, x + 3, H), fill=WOOD)
        q.rectangle((40, 60, 200, 176), fill='#ffd79a'); person(q, 90, 104, 1.1, WHITE, WHITE); person(q, 158, 112, .9, BLUE)
        q.rectangle((40, 140, 200, 150), fill='#5a2c18')
        for k in range(5): q.ellipse((50 + k * 30, 128, 72 + k * 30, 142), fill=WHITE); q.ellipse((52 + k * 30, 122, 70 + k * 30, 133), fill=['#ff6d4a', '#ffd23a', RED][k % 3])
        door(q, 270, 56, 150, 144, '#ffe7b8', WOOD); noren(q, 268, 50, 154, 54, '#22407a', '寿し', WHITE, 3)
    elif kind == 'game':
        q.rectangle((0, 0, W, H), fill='#3a1a6a'); q.rectangle((0, 0, W, 52), fill=PINK); title(name, (16, 4, 480, 44), WHITE)
        for k in range(6):
            x = 10 + k * 84; c = [BLUE, GOLD, RED, GREEN, '#ff7a1c', VIOLET][k]
            q.rectangle((x, 66, x + 72, 190), fill=c); q.rectangle((x + 7, 76, x + 65, 140), fill='#dff6ff')
            for m in range(9): px, py = x + 12 + m % 4 * 12, 116 + m // 4 * 8; q.ellipse((px, py, px + 13, py + 13), fill=[PINK, GOLD, WHITE, GREEN, RED][int(r.integers(5))])
            q.line((x + 36, 76, x + 36, 98), fill=INK, width=3); q.line((x + 28, 104, x + 36, 97, x + 44, 104), fill=INK, width=3); q.rectangle((x + 14, 150, x + 58, 158), fill=WHITE); q.ellipse((x + 20, 164, x + 32, 176), fill=WHITE)
    elif kind == 'drug':
        q.rectangle((0, 0, W, H), fill='#ffe94a'); title(name, (12, 4, 488, 46), RED); q.rectangle((0, 54, W, H), fill='#fffbe8')
        for x in (4, 176, 348): shelves(q, r, x, 60, 160, 128, 5, [RED, BLUE, PINK, GREEN, '#7fd4ff', '#ff7a1c', GOLD])
        for k in range(6): x = 14 + k * 84; q.rectangle((x, 58, x + 52, 82), fill=RED if k % 2 else BLUE); title(['98円', '大人気', '特価', '198円', '新発売', '半額'][k], (x + 3, 60, 46, 18), WHITE, 17)
    elif kind == 'izakaya':
        q.rectangle((0, 0, W, H), fill='#5a2c18'); q.rectangle((14, 8, 498, 48), fill='#2a1614'); title(name, (30, 10, 452, 34), GOLD)
        for x0, w in ((14, 150), (350, 148)):
            q.rectangle((x0, 62, x0 + w, 176), fill='#ffc06a')
            for k in range(3): person(q, x0 + 26 + k * 48, 118, .9, [RED, WHITE, BLUE][k])
            for x in range(int(x0), int(x0 + w), 13): q.rectangle((x, 62, x + 3, 176), fill='#5a2c18')
            q.rectangle((x0, 104, x0 + w, 108), fill='#5a2c18')
        door(q, 190, 60, 134, 140, '#ffd79a', '#3a1a10'); noren(q, 186, 56, 142, 52, INK, '酒処', WHITE, 3)
    elif kind == 'cafe':
        q.rectangle((0, 0, W, H), fill='#2a6a5e'); title(name, (20, 6, 472, 40), CREAM); q.rectangle((14, 56, 498, 180), fill='#ffd79a')
        for k in range(9): q.ellipse((30 + k * 54, 66, 52 + k * 54, 84), fill='#fff6d8'); q.line((41 + k * 54, 56, 41 + k * 54, 68), fill=INK, width=2)
        for x in (70, 170, 390): person(q, x, 118, 1, [PINK, WHITE, GOLD][x % 3]); q.rectangle((x - 40, 152, x + 46, 158), fill=WOOD); q.ellipse((x + 18, 140, x + 34, 153), fill=WHITE)
        for x in (14, 134, 254, 374, 494): q.rectangle((x, 56, x + 5, 180), fill='#1f4f46')
        q.rectangle((262, 60, 372, 200), fill='#1f4f46'); q.rectangle((272, 70, 362, 200), fill='#ffe7b8')
    elif kind == 'books':
        q.rectangle((0, 0, W, H), fill='#fff0d8'); q.rectangle((0, 0, W, 48), fill=BLUE); title(name, (16, 5, 480, 38), WHITE); shelves(q, r, 6, 54, 230, 136, 5, [RED, BLUE, GOLD, GREEN, VIOLET, WHITE, PINK]); shelves(q, r, 344, 54, 162, 136, 5, [RED, BLUE, GOLD, GREEN, VIOLET, WHITE, PINK]); door(q, 246, 54, 90, 146, '#ffe7b8', '#25427a')
    elif kind == 'koban':
        q.rectangle((0, 0, W, H), fill='#e8e2dc'); q.rectangle((0, 0, W, 48), fill='#25427a'); title(name, (70, 6, 372, 36), WHITE); q.ellipse((20, 8, 54, 40), fill=RED); q.ellipse((458, 8, 492, 40), fill=RED); q.rectangle((40, 66, 300, 150), fill='#cfeaff'); person(q, 110, 108, 1.1, '#25427a', '#25427a'); q.rectangle((40, 142, 300, 152), fill='#6d645e'); door(q, 330, 60, 130, 140, '#dff6ff', '#8a8f9a'); q.rectangle((190, 78, 280, 130), fill='#fff6e6'); q.line((200, 90, 240, 110, 270, 86), fill=GREEN, width=4); q.line((206, 122, 262, 100), fill=RED, width=4)
    else:
        q.rectangle((0, 0, W, H), fill='#ffd1dc'); q.rectangle((0, 0, W, 46), fill='#ffffff'); title(name, (16, 4, 480, 38), PINK)
        for j in range(3):
            for k in range(19): x, y = 4 + k * 27 + j % 2 * 12, 78 + j * 34 + int(r.integers(-6, 6)); c = [PINK, RED, GOLD, WHITE, VIOLET, '#ff7a1c'][int(r.integers(6))]; q.ellipse((x - 4, y + 8, x + 22, y + 34), fill=GREEN); [q.ellipse((x + dx, y + dy, x + dx + 11, y + dy + 11), fill=c) for dx, dy in ((0, 5), (8, 0), (15, 6), (7, 11))]
        q.rectangle((0, 178, W, H), fill=WOOD); door(q, 214, 52, 86, 148, '#fff3d6', '#c86a8a')
    im.paste(layer, (index % 2 * 512, 1024 + index // 2 * 200))
for i, (name, kind) in enumerate([('コンビニ 24', 'konbini'), ('らーめん 一番', 'ramen'), ('寿司 江戸前', 'sushi'), ('ゲームセンター', 'game'), ('ドラッグ 薬局', 'drug'), ('居酒屋 祭', 'izakaya'), ('喫茶 さくら', 'cafe'), ('本屋 まんが', 'books'), ('交番 KOBAN', 'koban'), ('花屋 はな', 'flowers')]): shop(i, name, kind)

# Two more screens for the crossing: the great wave, and the lucky cat
layer = Image.new('RGBA', (512, 512), '#ffe2b0'); q = ImageDraw.Draw(layer); q.ellipse((300, 60, 440, 200), fill=RED)
q.polygon([(250, 300), (330, 214), (350, 222), (372, 212), (462, 300)], fill='#3a57a8'); q.polygon([(302, 244), (330, 214), (350, 222), (372, 212), (404, 246), (380, 240), (362, 252), (344, 238), (326, 252)], fill=WHITE)
for j, (base, c) in enumerate(((300, '#2f7fd0'), (360, '#1c5aa8'), (420, '#163f82'))):
    pts = [(0, 512)] + [(x, base + 26 * np.sin(x / 46 + j * 2.1)) for x in range(0, 516, 6)] + [(512, 512)]; q.polygon(pts, fill=c); q.line(pts[1:-1], fill=WHITE, width=7)
q.polygon([(0, 420), (0, 190), (60, 110), (150, 84), (226, 120), (250, 176), (214, 160), (190, 178), (160, 170), (150, 204), (128, 250), (150, 330), (210, 420)], fill='#1c5aa8')
for x, y, s in ((226, 128, 22), (250, 160, 18), (206, 160, 20), (176, 170, 18), (150, 92, 20), (190, 102, 20), (110, 92, 18), (152, 194, 15), (74, 108, 17), (262, 190, 11), (276, 214, 8), (244, 208, 9)): q.ellipse((x - s, y - s, x + s, y + s), fill=WHITE)
for k in range(3): q.arc((-120 + k * 26, 130 + k * 24, 210 - k * 14, 470), 210, 330, fill='#7fc4ff', width=7)
im.paste(layer, (1024, 1024)); centred('夜市', DELA, 1024 + 260, 1024 + 400, 230, 96, WHITE)
layer = Image.new('RGBA', (512, 512), RED); q = ImageDraw.Draw(layer)
for a in range(0, 360, 24): q.pieslice((-200, -200, 712, 712), a, a + 12, fill='#ff6a3a')
q.ellipse((150, 230, 362, 520), fill=WHITE); q.ellipse((146, 110, 366, 300), fill=WHITE)
for s in (-1, 1):
    q.polygon([(256 + s * 96, 180), (256 + s * 92, 84), (256 + s * 34, 124)], fill=WHITE); q.polygon([(256 + s * 84, 160), (256 + s * 82, 106), (256 + s * 50, 128)], fill=PINK); q.arc((256 + s * 48 - 20, 180, 256 + s * 48 + 20, 214), 180, 360, fill=INK, width=7); [q.line((256 + s * 74, 226 + k * 14, 256 + s * 128, 218 + k * 20), fill=INK, width=4) for k in (0, 1)]
q.ellipse((246, 214, 266, 228), fill=PINK); q.arc((232, 218, 257, 246), 0, 180, fill=INK, width=5); q.arc((255, 218, 280, 246), 0, 180, fill=INK, width=5); q.rounded_rectangle((176, 288, 336, 312), 10, fill='#c81e18'); q.ellipse((236, 292, 276, 334), fill=GOLD); q.rounded_rectangle((344, 120, 404, 330), 28, fill=WHITE); q.ellipse((196, 356, 316, 496), fill=GOLD)
f = ImageFont.truetype(DELA, 46); q.text((233, 366), '招', font=f, fill=INK); q.text((233, 424), '福', font=f, fill=INK)
im.paste(layer, (1536, 1024)); centred('千客万来', DELA, 1536 + 40, 1024 + 14, 432, 76, WHITE)

# Paper lantern of the great gate, station sign, plate of the drag race, exit of the motorway
q = d; q.rectangle((1024, 1536, 1535, 2047), fill=RED)
for y in range(1536, 2048, 32): q.rectangle((1024, y, 1535, y + 5), fill='#b01510')
q.rectangle((1024, 1536, 1535, 1580), fill=INK); q.rectangle((1024, 2004, 1535, 2047), fill=INK); q.rectangle((1024, 1580, 1535, 1588), fill=GOLD); q.rectangle((1024, 1996, 1535, 2004), fill=GOLD)
for k in (0, 1): centred('雷', DELA, 1024 + k * 256 + 38, 1600, 180, 190, INK, 190); centred('門', DELA, 1024 + k * 256 + 38, 1796, 180, 190, INK, 190)
q.rectangle((1536, 1536, 2047, 1663), fill='#ffffff'); q.rectangle((1536, 1620, 2047, 1644), fill='#7ac943'); q.rectangle((1770, 1612, 1812, 1652), fill=GREEN); centred('渋谷', DELA, 1536 + 120, 1540, 272, 52, INK, 60); centred('Shibuya', DELA, 1536 + 180, 1594, 152, 22, INK, 24)
q.rectangle((1536, 1664, 2047, 1791), fill='#12803e'); q.rectangle((1543, 1671, 2040, 1784), outline=WHITE, width=5); centred('首都高速 湾岸線', DELA, 1536 + 24, 1676, 464, 54, WHITE, 60); centred('BAYSHORE ROUTE', DELA, 1536 + 40, 1740, 432, 36, WHITE, 40)
# Waves, hemp leaves, checks, cherry blossoms: 128 x 128 each, two rows of the same four in two colours
def pattern(x, y, kind, back, ink):
    layer = Image.new('RGBA', (256, 256), back); q = ImageDraw.Draw(layer)
    if kind == 0:
        for j in range(-1, 10):
            for k in range(-1, 6):
                cx, cy = k * 64 + j % 2 * 32, j * 32
                for m, s in enumerate((32, 24, 16, 8)): q.ellipse((cx - s, cy - s + 32, cx + s, cy + s + 32), fill=ink if m % 2 == 0 else back)
    elif kind == 1:
        for j in range(-1, 5):
            for k in range(-1, 5):
                cx, cy = k * 64 + j % 2 * 32, j * 64
                for a in range(0, 360, 60): t = np.radians(a); u = np.radians(a + 60); p = (cx + 37 * np.cos(t), cy + 37 * np.sin(t)); q.line((cx, cy, *p), fill=ink, width=4); q.line((*p, cx + 37 * np.cos(u), cy + 37 * np.sin(u)), fill=ink, width=4); v = np.radians(a + 30); q.line((*p, cx + 20 * np.cos(v), cy + 20 * np.sin(v), cx + 37 * np.cos(u), cy + 37 * np.sin(u)), fill=ink, width=3)
    elif kind == 2:
        for j in range(8):
            for k in range(8):
                if (j + k) % 2: q.rectangle((k * 32, j * 32, k * 32 + 31, j * 32 + 31), fill=ink)
    else:
        for cx, cy, s in ((60, 60, 40), (190, 40, 26), (150, 150, 46), (40, 190, 30), (220, 220, 30)):
            for a in range(5): t = np.radians(a * 72 - 90); q.ellipse((cx + s * .55 * np.cos(t) - s * .42, cy + s * .55 * np.sin(t) - s * .42, cx + s * .55 * np.cos(t) + s * .42, cy + s * .55 * np.sin(t) + s * .42), fill=ink)
            q.ellipse((cx - s * .16, cy - s * .16, cx + s * .16, cy + s * .16), fill=GOLD)
    im.paste(layer.resize((128, 128), Image.LANCZOS), (x, y))
for k in range(4): pattern(1536 + k * 128, 1792, k, ['#25427a', RED, '#2a6a5e', '#3a2a78'][k], [WHITE, '#ffb39a', INK, '#ff9ac4'][k]); pattern(1536 + k * 128, 1920, k, ['#ffb765', CREAM, WHITE, WHITE][k], [RED, '#e0261c', RED, PINK][k])
os.makedirs(os.path.dirname(OUT), exist_ok=True); im.save(OUT, quality=86)
