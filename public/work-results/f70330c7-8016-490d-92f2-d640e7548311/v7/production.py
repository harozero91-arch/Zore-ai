import os, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

out = Path(os.environ["ZORE_OUTPUT_DIR"]) / "frames"
out.mkdir(parents=True, exist_ok=True)
W, H, FPS, DURATION = 1280, 720, 24, 4
RADIUS, FLOOR = 62, 570
background = Image.new("RGB", (W, H))
pixels = background.load()
for y in range(H):
    shade = int(14 + 30 * (y / H))
    for x in range(W):
        glow = max(0, 1 - math.sqrt(((x-640)/900)**2 + ((y-280)/650)**2))
        pixels[x,y] = (int(5+9*glow), int(17+30*glow), min(90, shade+int(55*glow)))
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font = ImageFont.truetype(font_path, 64)
small_font = ImageFont.truetype(font_path, 24)
ball = Image.new("RGBA", (RADIUS*2+8, RADIUS*2+8), (0,0,0,0))
bd = ImageDraw.Draw(ball)
bd.ellipse((4,4,RADIUS*2+4,RADIUS*2+4), fill=(20,125,255,255), outline=(160,220,255,255), width=4)
bd.ellipse((18,13,75,55), fill=(255,255,255,170))
bd.ellipse((26,22,57,42), fill=(255,255,255,90))
for frame in range(FPS*DURATION):
    t = frame / FPS
    phase = (frame % (FPS*DURATION//3)) / (FPS*DURATION//3)
    bounce = max(0, math.sin(math.pi*phase)) ** 0.85
    x = int(640 + math.sin(t*1.1)*110)
    y = int(FLOOR - RADIUS - 260*bounce)
    image = background.copy().convert("RGBA")
    draw = ImageDraw.Draw(image)
    shadow_w = int(125 - 55*bounce)
    shadow = Image.new("RGBA", (W,H), (0,0,0,0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse((x-shadow_w, FLOOR-12, x+shadow_w, FLOOR+12), fill=(0,0,0,int(110-55*bounce)))
    image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(12)))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0,FLOOR+12,W,H), fill=(9,20,42,255))
    draw.line((0,FLOOR+10,W,FLOOR+10), fill=(100,165,225,255), width=3)
    image.alpha_composite(ball, (x-RADIUS-4, y-RADIUS-4))
    if frame >= FPS*3:
        alpha = min(255, int((frame-FPS*3)/(FPS-1)*255))
        label = Image.new("RGBA", (W,H), (0,0,0,0))
        ld = ImageDraw.Draw(label)
        ld.text((640, 150), "ZORE AI", font=font, anchor="mm", fill=(255,255,255,alpha), stroke_width=2, stroke_fill=(50,140,255,alpha))
        image.alpha_composite(label)
    draw = ImageDraw.Draw(image)
    draw.text((38,34), "ZORE AI  |  2D MOTION TEST", font=small_font, fill=(185,215,255,235))
    image.convert("RGB").save(out / f"frame_{frame:04d}.png", optimize=True)
print("Rendered", FPS*DURATION, "frames")