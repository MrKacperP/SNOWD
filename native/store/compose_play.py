"""Composes the Google Play listing graphics from the captures in raw/ and the app's brand assets.

Play wants phone screenshots no longer than 2:1, so these are 1080x2160 with the iOS status bar
cropped off and a plain phone frame (no Dynamic Island). Also writes the 512x512 icon and the
1024x500 feature graphic. The captures show only made-up people (see compose_customer.py).
Usage: python3 compose_play.py <output folder>
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(S, "..", "assets")
OUT = sys.argv[1] if len(sys.argv) > 1 else f"{S}/play"
os.makedirs(OUT, exist_ok=True)

FONT = "/System/Library/Fonts/SFNS.ttf"
TOP = (12, 26, 110)
BOT = (38, 84, 255)
STATUS_BAR = 150  # rows of the 1206x2622 simulator capture taken by the iOS status bar


def font(size, weight):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_axes([100, 28 if size < 60 else 80, 400, weight])
    except Exception:
        pass
    return f


def gradient(w, h, horizontal=False):
    line = Image.new("RGB", (w if horizontal else 1, 1 if horizontal else h))
    n = (w if horizontal else h) - 1
    for i in range(n + 1):
        c = tuple(int(TOP[k] + (BOT[k] - TOP[k]) * i / n) for k in range(3))
        line.putpixel((i, 0) if horizontal else (0, i), c)
    return line.resize((w, h))


# The work order and progress captures are left out: their maps carry the Apple Maps logo,
# while Android shows Google Maps.
SHOTS = [
    ("dashboard", "Snow day, sorted", "Your shoveler and your order,\nright on the home screen"),
    ("driveway", "Set up in a minute", "Tell us about your driveway once"),
    ("request", "Book a local shoveler", "See the full price before you send"),
    ("messages", "Chat with your shoveler", "Share gate codes and extra requests"),
]

W, H = 1080, 2160
bg = gradient(W, H)
for i, (name, title, sub) in enumerate(SHOTS, 1):
    img = bg.copy()
    d = ImageDraw.Draw(img)
    tf, sf = font(84, 800), font(42, 500)
    y = 110
    for line in title.split("\n"):
        d.text(((W - d.textlength(line, font=tf)) / 2, y), line, font=tf, fill="white")
        y += 100
    y += 16
    for line in sub.split("\n"):
        d.text(((W - d.textlength(line, font=sf)) / 2, y), line, font=sf, fill=(214, 225, 255))
        y += 54

    shot = Image.open(f"{S}/raw/{name}.png").convert("RGB")
    shot = shot.crop((0, STATUS_BAR, shot.width, shot.height))
    sw = 820
    sh = round(shot.height * sw / shot.width)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    top = max(y + 60, H - sh - 60)
    x = (W - sw) // 2
    r, bezel = 64, 14

    shadow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((x - 6, top + 20, x + sw + 6, top + sh + 26), r, fill=150)
    img.paste(Image.new("RGB", (W, H), (5, 10, 50)), (0, 0), shadow.filter(ImageFilter.GaussianBlur(34)))
    ImageDraw.Draw(img).rounded_rectangle((x - bezel, top - bezel, x + sw + bezel, top + sh + bezel), r + bezel, fill=(16, 18, 28))
    mask = Image.new("L", (sw, sh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, sh - 1), r, fill=255)
    img.paste(shot, (x, top), mask)
    img.save(f"{OUT}/phone-{i:02d}-{name}.png")
    print("wrote", f"phone-{i:02d}-{name}.png")

# 512x512 app icon (32-bit PNG, as Play asks).
Image.open(f"{ASSETS}/icon.png").convert("RGBA").resize((512, 512), Image.LANCZOS).save(f"{OUT}/icon-512.png")
print("wrote icon-512.png")

# 1024x500 feature graphic: penguin, wordmark and the tagline on the brand gradient.
FW, FH = 1024, 500
fg = gradient(FW, FH, horizontal=True)
d = ImageDraw.Draw(fg)
penguin = Image.open(f"{ASSETS}/penguin.png").convert("RGBA")
penguin = penguin.resize((round(penguin.width * 200 / penguin.height), 200), Image.LANCZOS)
fg.paste(penguin, (110, (FH - 200) // 2), penguin)
mark = Image.open(f"{ASSETS}/wordmark.png").convert("RGBA")
mark = mark.resize((420, round(mark.height * 420 / mark.width)), Image.LANCZOS)
white = Image.new("RGBA", mark.size, (255, 255, 255, 255))
white.putalpha(mark.getchannel("A"))
fg.paste(white, (370, 170), white)
d.text((372, 170 + mark.height + 34), "Local snow removal on demand", font=font(40, 600), fill=(214, 225, 255))
fg.save(f"{OUT}/feature-graphic.png")
print("wrote feature-graphic.png")
