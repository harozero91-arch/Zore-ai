import os
import json
import math
import wave
import struct
from PIL import Image, ImageDraw, ImageFont

output_dir = os.environ.get("ZORE_OUTPUT_DIR", "output")
frames_dir = os.path.join(output_dir, "frames")
os.makedirs(frames_dir, exist_ok=True)
os.makedirs(output_dir, exist_ok=True)

# Save animation.json scene plan
scene_plan = {
    "scenes": [
        {"start": 0.0, "end": 2.0, "action": "Extreme Close-Up of wet asphalt and shoe splashing", "subject": "Adidas shoe sole", "background": "Wet city street with neon reflections", "camera": "Low Angle ECU", "transition": "Fade In"},
        {"start": 2.0, "end": 5.0, "action": "Medium Close-Up of running rhythm", "subject": "Legs and shoes moving", "background": "Subway tunnel corridor", "camera": "Whip Pan", "transition": "Whip Pan"},
        {"start": 5.0, "end": 10.0, "action": "Close-Up detail of shoe stitching and 3 stripes", "subject": "Adidas shoe side detail", "background": "Street lamp glow", "camera": "High Angle CU", "transition": "Cut To"},
        {"start": 10.0, "end": 15.0, "action": "Medium Shot turning sharp corner", "subject": "Running runner", "background": "Neon city night", "camera": "Dutch Angle, Fast Zoom Out", "transition": "Fast Zoom Out"},
        {"start": 15.0, "end": 22.0, "action": "Wide Shot jumping over puddle with splash", "subject": "Jumping runner silhouette", "background": "Skyscrapers and city lights", "camera": "Side Tracking Shot", "transition": "Smooth Dissolve"},
        {"start": 22.0, "end": 25.0, "action": "Landing on rooftop overlooking skyline", "subject": "Runner standing", "background": "Rooftop city horizon", "camera": "Low Angle MCU", "transition": "Hard Cut"},
        {"start": 25.0, "end": 30.0, "action": "Product shot and logo reveal", "subject": "Adidas shoe & logo", "background": "Dark cinematic gradient", "camera": "Centered Static", "transition": "Fade Out"}
    ],
    "metadata": {
        "character": "Urban runner wearing Adidas",
        "background": "Cyberpunk/Urban Night",
        "motion": "Smooth cinematic easing, anticipation, follow-through",
        "sound_effects": "Rain, bass hits, foot steps, wind, synth chord"
    }
}

with open(os.path.join(output_dir, "animation.json"), "w") as f:
    json.dump(scene_plan, f, indent=4)

# Voice script cues
voice_script = os.environ.get("VOICE_SCRIPT", "Di antara riuh bising kota, ada satu ritme yang tak pernah berdusta. Langkah demi langkah, kita menempa takdir di atas aspal dingin. Bukan tentang seberapa cepat kau berlari... tapi seberapa dalam kau meninggalkan jejak. Adidas. Temukan duniamu.")

cues = [
    (0.0, 2.0, "Di antara riuh bising kota..."),
    (2.0, 5.0, "...ada satu ritme yang tak pernah berdusta."),
    (5.0, 10.0, "Langkah demi langkah..."),
    (10.0, 15.0, "...kita menempa takdir di atas aspal dingin."),
    (15.0, 22.0, "Bukan tentang seberapa cepat kau berlari..."),
    (22.0, 25.0, "...tapi seberapa dalam kau meninggalkan jejak."),
    (25.0, 30.0, "Adidas. Temukan duniamu.")
]

# Generate procedural sound.wav
sample_rate = 44100
duration_sec = 30
num_samples = sample_rate * duration_sec
wav_path = os.path.join(output_dir, "sound.wav")

with wave.open(wav_path, 'w') as wav_file:
    wav_file.setnchannels(1)
    wav_file.setsampwidth(2)
    wav_file.setframerate(sample_rate)
    
    audio_data = bytearray()
    for i in range(num_samples):
        t = i / sample_rate
        # Ambient rain & deep synth heartbeat
        val = int(3000 * math.sin(2 * math.pi * 60 * t) * math.exp(- (t % 1.5))) + int(1000 * math.sin(2 * math.pi * 220 * t))
        val = max(-32768, min(32767, val))
        audio_data.extend(struct.pack('<h', val))
    wav_file.writeframes(audio_data)

# Render 720 frames (24 fps * 30 sec)
width, height = 1280, 720
fps = 24
total_frames = 720

try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 26)
except:
    font = ImageFont.load_default()

for frame_idx in range(total_frames):
    t = frame_idx / fps
    img = Image.new("RGB", (width, height), (10, 12, 22))
    draw = ImageDraw.Draw(img)
    
    # Background layers (Parallax / gradient)
    for y in range(height):
        r = int(10 + (y / height) * 15)
        g = int(12 + (y / height) * 20)
        b = int(22 + (y / height) * 50)
        draw.line([(0, y), (width, y)], fill=(r, g, b))
        
    # City Skyline silhouettes
    for x in range(0, width, 60):
        h_bldg = 150 + int(50 * math.sin(x))
        draw.rectangle([x, height - 200 - h_bldg, x + 50, height - 200], fill=(15, 20, 35))

    # Scene Specific Render Logic
    if t < 2.0:
        # Scene 1: Asphalt & Shoe splash
        draw.rectangle([0, height - 200, width, height], fill=(30, 35, 45))
        # Neon puddle reflection
        draw.ellipse([width//2 - 200, height - 150, width//2 + 200, height - 80], outline=(255, 230, 0), width=3)
        # Shoe graphic
        sx = width//2 - 100 + int(t * 50)
        draw.polygon([(sx, height - 140), (sx + 120, height - 150), (sx + 140, height - 100), (sx - 20, height - 90)], fill=(240, 240, 240))
        # 3 stripes
        draw.line([(sx + 40, height - 135), (sx + 50, height - 105)], fill=(0, 0, 0), width=4)
        draw.line([(sx + 60, height - 137), (sx + 70, height - 107)], fill=(0, 0, 0), width=4)
        draw.line([(sx + 80, height - 139), (sx + 90, height - 109)], fill=(0, 0, 0), width=4)
        
    elif t < 5.0:
        # Scene 2: Subway tunnel rhythm
        for i in range(-5, 6):
            offset = int((t * 200 + i * 150) % width)
            draw.rectangle([offset, 100, offset + 40, height - 150], outline=(0, 180, 255), width=2)
        # Runner silhouette
        rx = int(width * 0.5 + 50 * math.sin(t * 10))
        draw.ellipse([rx - 25, 300, rx + 25, 350], fill=(250, 250, 250))
        draw.rectangle([rx - 15, 350, rx + 15, 480], fill=(250, 250, 250))
        
    elif t < 10.0:
        # Scene 3: Close-Up Product Detail
        cx, cy = width // 2, height // 2
        draw.rectangle([cx - 200, cy - 100, cx + 200, cy + 100], fill=(240, 240, 240))
        # Adidas Stripes glowing neon
        draw.line([cx - 50, cy - 80, cx - 30, cy + 80], fill=(255, 230, 0), width=8)
        draw.line([cx, cy - 80, cx + 20, cy + 80], fill=(255, 230, 0), width=8)
        draw.line([cx + 50, cy - 80, cx + 70, cy + 80], fill=(255, 230, 0), width=8)
        
    elif t < 15.0:
        # Scene 4: Fast Cornering
        ax = int(width * 0.5 + 200 * math.cos(t))
        ay = int(height * 0.5 + 100 * math.sin(t))
        draw.ellipse([ax - 40, ay - 40, ax + 40, ay + 40], fill=(255, 255, 255))
        # Pop-art graphic lines
        draw.line([0, 0, width, height], fill=(255, 0, 100), width=5)
        draw.line([0, height, width, 0], fill=(0, 255, 255), width=5)
        
    elif t < 22.0:
        # Scene 5: Wide Shot Jump over puddle
        jx = int((t - 15) * 150)
        jy = int(height * 0.6 - 100 * abs(math.sin((t - 15) * math.pi)))
        draw.ellipse([jx, jy, jx + 60, jy + 60], fill=(255, 255, 255))
        # Splash particles
        for p in range(5):
            draw.ellipse([jx + 30 + p*15, jy + 50 + (p%2)*20, jx + 40 + p*15, jy + 60 + (p%2)*20], fill=(0, 180, 255))
            
    elif t < 25.0:
        # Scene 6: Rooftop View
        rx, ry = width // 2, height // 2 + 50
        draw.rectangle([0, height - 150, width, height], fill=(20, 25, 35))
        draw.rectangle([rx - 30, ry - 100, rx + 30, ry + 100], fill=(240, 240, 240))
        # Head
        draw.ellipse([rx - 20, ry - 140, rx + 20, ry - 100], fill=(240, 240, 240))
        
    else:
        # Scene 7: Logo & Endplate
        cx, cy = width // 2, height // 2
        draw.rectangle([cx - 150, cy - 60, cx + 150, cy + 60], fill=(255, 255, 255))
        draw.text((cx - 100, cy - 20), "ADIDAS", fill=(10, 12, 22), font=font)
        
    # Subtitle rendering from cues
    current_text = ""
    for start, end, text in cues:
        if start <= t < end:
            current_text = text
            break
            
    if current_text:
        bbox = font.getbbox(current_text)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        tx = (width - tw) // 2
        ty = height - 80
        # Contrast panel background
        draw.rectangle([tx - 20, ty - 10, tx + tw + 20, ty + th + 10], fill=(0, 0, 0))
        draw.text((tx, ty), current_text, fill=(255, 255, 255), font=font)
        
    frame_filename = os.path.join(frames_dir, f"frame_{frame_idx:04d}.png")
    img.save(frame_filename)