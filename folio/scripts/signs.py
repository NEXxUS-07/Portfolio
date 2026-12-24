"""Signs of Neon City in one picture: world/city/signs.webp

    python3 folio/scripts/signs.py DelaGothicOne-Regular.ttf ReggaeOne-Regular.ttf

Both fonts are from Google Fonts (SIL Open Font License). Only the picture is part of the site.
Left half: 16 tall signs of 128 x 512. Right half: 8 wide signs of 512 x 128 above two boards of 512 x 512.
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

DELA, REGGAE = sys.argv[1:3]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/city/signs.webp')
im = Image.new('RGBA', (2048, 1024)); d = ImageDraw.Draw(im)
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

tall = [('ラーメン', RED, WHITE), ('居酒屋', INK, GOLD), ('カラオケ', PINK, WHITE), ('寿司', WHITE, RED), ('電気街', BLUE, WHITE), ('焼肉', GOLD, INK), ('ドリフト', INK, PINK), ('東京', RED, GOLD),
        ('ゲーム', VIOLET, WHITE), ('薬局', WHITE, '#12935a'), ('喫茶', INK, '#5fd0ff'), ('牛丼', '#ff7a1c', WHITE), ('ネオン', PINK, INK), ('酒場', RED, WHITE), ('麻雀', '#12935a', WHITE), ('祭', RED, WHITE)]
for i, (word, back, ink) in enumerate(tall):
    x, y = i % 8 * 128, i // 8 * 512; panel(x, y, 128, 512, back, ink); each = min(140, 452 / len(word))
    for j, letter in enumerate(word):
        cy = y + 256 + (j - len(word) / 2) * each
        if letter == 'ー':       # Stands up in vertical writing
            d.rounded_rectangle((x + 57, cy + each * .12, x + 71, cy + each * .88), 6, fill=ink)
        else: centred(letter, DELA, x + 18, cy + 4, 92, each - 8, ink)
wide = [('NEXXUS29', INK, PINK), ('PYTHON パイソン', BLUE, WHITE), ('REACT リアクト', INK, '#5fd0ff'), ('PYTORCH AI', '#ff5a1c', WHITE), ('CYBER 警備', INK, '#53f0a0'), ('HIRE ME 採用', RED, WHITE), ('ネオン NEON CITY', INK, GOLD), ('KAUSHIK DB', PINK, WHITE)]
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
os.makedirs(os.path.dirname(OUT), exist_ok=True); im.save(OUT, quality=88)
