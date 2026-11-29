import os
import json
import math
from PIL import Image, ImageDraw, ImageFont

output_dir = os.environ.get('ZORE_OUTPUT_DIR', 'output')
frames_dir = os.path.join(output_dir, 'frames')
os.makedirs(frames_dir, exist_ok=True)

json_path = os.path.join(output_dir, 'animation.json')
scene_plan = {
    "scenes": [
        {"start": 0, "end": 48, "action": "Extreme Close-Up aspal basah, refleksi neon, sepatu melangkah", "subject": "Sepatu Adidas", "background": "Jalanan aspal malam", "camera": "Low Angle", "transition": "Fade In"},
        {"start": 49, "end": 120, "action": "Medium Close-Up ritme lari di stasiun", "subject": "Kaki pelari", "background": "Lorong stasiun", "camera": "Whip Pan", "transition": "Whip Pan"},
        {"start": 121, "end": 240, "action": "Close-Up detail jahitan & garis ikonik", "subject": "Adidas Close-Up", "background": "Lampu jalan", "camera": "High Angle", "transition": "Cut To"},
        {"start": 241, "end": 360, "action": "Medium Shot berbelok tajam di sudut kota", "subject": "Pelari Urban", "background": "Kota neon", "camera": "Fast Zoom Out", "transition": "Fast Zoom"},
        {"start": 361, "end": 528, "action": "Wide Shot melompat melewati genangan besar", "subject": "Pelari Lompat", "background": "Gedung pencakar langit", "camera": "Side Tracking", "transition": "Smooth Dissolve"},
        {"start": 529, "end": 600, "action": "Medium Close-Up mendarat di rooftop", "subject": "Pelari & Rooftop", "background": "Cakrawala kota", "camera": "Low Angle Megah", "transition": "Hard Cut"},
        {"start": 601, "end": 720, "action": "Centered Close-Up sepatu dan logo", "subject": "Logo Adidas", "background": "Background gelap", "camera": "Static", "transition": "Fade Out"}
    ],
    "metadata": {
        "character": "Urban Runner",
        "background": "Cyberpunk City",
        "motion": "Smooth Easing & Parallax",
        "sound_effects": "Urban ambience & footsteps"
    }
}
with open(json_path, 'w') as f:
    json.dump(scene_plan, f, indent=4)

voice_script_env = os.environ.get('VOICE_SCRIPT', '')
subtitles = [
    (0, 48, "Di antara riuh bising kota..."),
    (49, 120, "...ada satu ritme yang tak pernah berdusta."),
    (121, 240, "Langkah demi langkah..."),
    (241, 360, "...kita menempa takdir di atas aspal dingin."),
    (361, 528, "Bukan tentang seberapa cepat kau berlari..."),
    (529, 600, "...tapi seberapa dalam kau meninggalkan jejak."),
    (601, 720, "Adidas. Temukan duniamu.")
]
if voice_script_env:
    pass

try:
    font = ImageFont.truetype("arial.ttf", 28)
except:
    font = ImageFont.load_default()

for i in range(720):
    img = Image.new('RGB', (1280, 720), color=(15, 23, 42))
    draw = ImageDraw.Draw(img)
    
    # Dynamic background per scene
    if i < 48:
        # Scene 1: Aspal & Refleksi
        draw.rectangle([0, 400, 1280, 720], fill=(10, 15, 30))
        for j in range(5):
            x_pos = (i * 20 + j * 250) % 1280
            draw.ellipse([x_pos, 500, x_pos + 120, 530], fill=(250, 204, 21))
        draw.rectangle([400 + i * 2, 450, 650 + i * 2, 550], fill=(255, 255, 255))
    elif i < 120:
        # Scene 2: Stasiun
        draw.rectangle([0, 0, 1280, 720], fill=(30, 41, 59))
        for p in range(0, 1280, 160):
            draw.rectangle([(p - i * 5) % 1280, 100, (p - i * 5) % 1280 + 40, 720], fill=(15, 23, 42))
        draw.rectangle([540, 500, 740, 620], fill=(255, 255, 255))
    elif i < 240:
        # Scene 3: Detail Produk
        draw.rectangle([0, 0, 1280, 720], fill=(15, 23, 42))
        draw.ellipse([440, 200, 840, 520], fill=(241, 245, 249))
        draw.rectangle([560, 320, 720, 350], fill=(15, 23, 42))
        draw.rectangle([580, 380, 700, 400], fill=(250, 204, 21))
    elif i < 360:
        # Scene 4: Sudut Kota
        draw.rectangle([0, 0, 1280, 720], fill=(2, 6, 23))
        offset = (i - 241) * 3
        draw.polygon([(640 - offset, 360), (840 - offset, 600), (440 - offset, 600)], fill=(250, 204, 21))
    elif i < 528:
        # Scene 5: Genangan & Lompatan
        draw.rectangle([0, 0, 1280, 720], fill=(3, 7, 18))
        draw.rectangle([0, 550, 1280, 720], fill=(30, 41, 59))
        jump_y = int(450 - 100 * math.sin((i - 361) / 25.0))
        draw.ellipse([580, jump_y, 700, jump_y + 80], fill=(255, 255, 255))
    elif i < 600:
        # Scene 6: Rooftop
        draw.rectangle([0, 0, 1280, 720], fill=(15, 23, 42))
        draw.rectangle([0, 500, 1280, 720], fill=(51, 65, 85))
        draw.rectangle([540, 380, 620, 520], fill=(255, 255, 255))
    else:
        # Scene 7: Logo
        draw.rectangle([0, 0, 1280, 720], fill=(0, 0, 0))
        draw.text((500, 340), "ADIDAS", fill=(255, 255, 255), font=font)

    # Subtitle rendering
    current_text = ""
    for start, end, text in subtitles:
        if start <= i <= end:
            current_text = text
            break

    if current_text:
        bbox = draw.textbbox((0, 0), current_text, font=font)
        text_w = bbox[2] - bbox[0]
        text_h = bbox[3] - bbox[1]
        x = (1280 - text_w) // 2
        y = 640
        draw.rectangle([x - 20, y - 10, x + text_w + 20, y + text_h + 10], fill=(0, 0, 0))
        draw.text((x, y), current_text, fill=(255, 255, 255), font=font)

    frame_filename = os.path.join(frames_dir, f"frame_{i:04d}.png")
    img.save(frame_filename)