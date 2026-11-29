import os
import json
import math
from PIL import Image, ImageDraw, ImageFont

output_dir = os.environ.get('ZORE_OUTPUT_DIR', 'output')
frames_dir = os.path.join(output_dir, 'frames')
os.makedirs(frames_dir, exist_ok=True)

scene_plan_path = os.path.join(output_dir, 'animation.json')

width, height = 1280, 720
fps = 24
total_duration = 30
total_frames = fps * total_duration

scenes = [
    {
        "start": 0,
        "end": 216,
        "action": "Close-up ekstrem sol sepatu menyentuh aspal retak; rumput digital neon tumbuh menjalar.",
        "subject": "Sepatu Adidas Urban Genesis",
        "background": "Aspal Kota Futuristik",
        "camera": "Zoom In & Pan",
        "transition": "Fade In"
    },
    {
        "start": 217,
        "end": 432,
        "action": "Aksi pelari melompati arsitektur brutalist, menunjukkan fleksibilitas dan bantalan.",
        "subject": "Pelari Urban",
        "background": "Gedung Brutalist",
        "camera": "Tracking Shot",
        "transition": "Quick Cut"
    },
    {
        "start": 433,
        "end": 648,
        "action": "Pendaratan sempurna di atas gedung pencakar langit saat matahari terbit.",
        "subject": "Sepatu Adidas & Pelari",
        "background": "Pencakar Langit Sunrise",
        "camera": "Orbit Shot",
        "transition": "Smooth Pan"
    },
    {
        "start": 649,
        "end": 720,
        "action": "Tagline Impossible is Nothing menyala terang di langit malam.",
        "subject": "Logo Adidas & Sepatu",
        "background": "Langit Kota Neon",
        "camera": "Static Epic",
        "transition": "Fade Out"
    }
]

animation_data = {
    "scenes": scenes,
    "metadata": {
        "character": "Urban Runner & Adidas Sneaker",
        "background": "Cyberpunk Cityscape",
        "motion": "Dynamic 3D Simulation",
        "sound_effects": "Synthwave Ambient & Footsteps"
    }
}

with open(scene_plan_path, 'w') as f:
    json.dump(animation_data, f, indent=4)

voice_script = os.environ.get('VOICE_SCRIPT', 'Impossible is Nothing. Rasakan denyut kota dalam setiap langkah.')
subtitles = voice_script.split('.')

try:
    font = ImageFont.truetype("DejaVuSans-Bold.ttf", 28)
except:
    font = ImageFont.load_default()

for frame_idx in range(total_frames):
    img = Image.new('RGB', (width, height), color=(15, 15, 25))
    draw = ImageDraw.Draw(img)
    
    current_scene = scenes[0]
    for s in scenes:
        if s['start'] <= frame_idx <= s['end']:
            current_scene = s
            break

    # Background drawing (Gradient & Grid)
    progress = frame_idx / total_frames
    bg_color_top = (int(10 + 20 * math.sin(progress * math.pi)), 15, int(30 + 40 * math.cos(progress)))
    bg_color_bottom = (5, 5, 10)
    
    for y in range(0, height, 4):
        r = int(bg_color_top[0] + (bg_color_bottom[0] - bg_color_top[0]) * (y / height))
        g = int(bg_color_top[1] + (bg_color_bottom[1] - bg_color_top[1]) * (y / height))
        b = int(bg_color_top[2] + (bg_color_bottom[2] - bg_color_top[2]) * (y / height))
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    # Neon Grid Floor
    for x in range(0, width, 60):
        offset = (frame_idx * 2) % 60
        draw.line([(x, height // 2), (x - 200 + (x * 0.3), height)], fill=(0, 255, 200), width=1)
    
    # Dynamic Subject Animation (Adidas Shoe representation)
    shoe_x = width // 2 + int(50 * math.sin(frame_idx * 0.1))
    shoe_y = height // 2 + int(20 * math.cos(frame_idx * 0.1))
    
    # Shoe body
    draw.polygon([
        (shoe_x - 120, shoe_y + 40),
        (shoe_x + 120, shoe_y + 40),
        (shoe_x + 140, shoe_y - 20),
        (shoe_x - 80, shoe_y - 40)
    ], fill=(240, 240, 250), outline=(0, 255, 200))
    
    # Adidas Stripes
    for i in range(3):
        sx = shoe_x - 30 + (i * 25)
        draw.line([(sx, shoe_y - 20), (sx - 10, shoe_y + 30)], fill=(0, 0, 0), width=6)

    # Neon Particles
    for i in range(15):
        px = (frame_idx * (i + 5) * 7) % width
        py = (height - ((frame_idx * (i + 3) * 5) % height))
        draw.ellipse([px, py, px + 4, py + 4], fill=(0, 255, 150))

    # Subtitle rendering
    sub_index = (frame_idx // (total_frames // max(len(subtitles), 1))) % len(subtitles)
    current_text = subtitles[sub_index].strip()
    
    if current_text:
        bbox = font.getbbox(current_text)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        tx = (width - tw) // 2
        ty = height - 80
        
        draw.rectangle([tx - 20, ty - 10, tx + tw + 20, ty + th + 10], fill=(0, 0, 0))
        draw.text((tx, ty), current_text, font=font, fill=(255, 255, 255))

    frame_filename = f"frame_{frame_idx:04d}.png"
    img.save(os.path.join(frames_dir, frame_filename))