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

animation_data = {
    "scenes": [
        {"start": 0, "end": 225, "action": "Macro shot sepatu Adidas di trotoar basah dengan tetesan hujan dan pendaran cahaya cyan", "subject": "Adidas Ultraboost 3D", "background": "Trotoar kota futuristik", "camera": "Macro Close-up", "transition": "Fade In"},
        {"start": 226, "end": 675, "action": "Pelari urban melompat, gelombang cahaya neon terpancar dari tapak sepatu", "subject": "Pelari Urban & Sepatu", "background": "Gedung beton bergaris neon", "camera": "Tracking Shot Dinamis", "transition": "Match Cut"},
        {"start": 676, "end": 1350, "action": "Mural dinding mati menyala hidup merespons kecepatan lari", "subject": "Sepatu & Efek Mural", "background": "Galeri Cahaya Neon Kota", "camera": "Panning Samping", "transition": "Smooth Pan"},
        {"start": 1351, "end": 1800, "action": "Lompatan penutup melewati genangan air dan penutupan logo Adidas", "subject": "Siluet Sepatu & Logo", "background": "Malam Perkotaan Amber", "camera": "Wide Angle Dynamic", "transition": "Fade Out"}
    ],
    "metadata": {
        "character": "Urban Runner Silhouette",
        "background": "Cyberpunk Urban Wet Concrete",
        "motion": "Kinetic Energy Wave & Footstep Impact",
        "sound_effects": "Subtle rain ambience, heavy footstep bass, electronic pulse"
    }
}

with open(os.path.join(output_dir, "animation.json"), "w") as f:
    json.dump(animation_data, f, indent=4)

voice_script_str = os.environ.get("VOICE_SCRIPT", "The Urban Metamorphosis. Impossible is nothing.")
subtitles = [voice_script_str]

width, height = 1280, 720
total_frames = 1080
fps = 24

try:
    font = ImageFont.truetype("arial.ttf", 24)
except:
    font = ImageFont.load_default()

def draw_scene(frame_idx):
    img = Image.new("RGB", (width, height), color=(10, 15, 25))
    draw = ImageDraw.Draw(img)
    
    # Latar Belapis (Foreground / Midground / Background)
    if frame_idx < 225:
        scene_type = 1
    elif frame_idx < 675:
        scene_type = 2
    elif frame_idx < 1350:
        scene_type = 3
    else:
        scene_type = 4
        
    # Background: Gradasi langit malam
    for y in range(height // 2):
        c = int(10 + (y / (height / 2)) * 15)
        draw.line([(0, y), (width, y)], fill=(c, c, c + 10))
        
    # Midground: Bangunan / Dinding
    if scene_type >= 2:
        draw.rectangle([100, 100, 400, 600], fill=(25, 30, 45))
        draw.rectangle([880, 120, 1180, 600], fill=(20, 25, 40))
        # Neon windows / mural
        color_neon = (0, 255, 255) if scene_type == 2 else (255, 176, 0)
        for i in range(5):
            draw.rectangle([120 + i*50, 150, 150 + i*50, 200], fill=color_neon)
            
    # Foreground: Trotoar dan Genangan
    draw.rectangle([0, 600, width, height], fill=(15, 18, 22))
    draw.line([(0, 600), (width, 600)], fill=(0, 255, 255), width=2)
    
    # Subjek: Sepatu / Pelari
    progress = (frame_idx % 270) / 270.0
    shoe_x = int(200 + progress * 880)
    shoe_y = 580 + int(math.sin(progress * math.pi * 4) * -30)
    
    # Menggambar sepatu ilustratif (Adidas 3-Stripes style)
    draw.polygon([(shoe_x, shoe_y), (shoe_x + 120, shoe_y - 20), (shoe_x + 140, shoe_y + 40), (shoe_x - 20, shoe_y + 40)], fill=(200, 200, 200))
    # 3 Stripes
    draw.line([(shoe_x + 30, shoe_y + 10), (shoe_x + 50, shoe_y + 30)], fill=(255, 176, 0), width=4)
    draw.line([(shoe_x + 50, shoe_y + 10), (shoe_x + 70, shoe_y + 30)], fill=(255, 176, 0), width=4)
    draw.line([(shoe_x + 70, shoe_y + 10), (shoe_x + 90, shoe_y + 30)], fill=(255, 176, 0), width=4)
    
    # Pendaran Sol Cyan/Blue
    draw.ellipse([shoe_x - 10, shoe_y + 35, shoe_x + 130, shoe_y + 45], fill=(0, 255, 255))
    
    # Partikel / Rain / Energy waves
    for i in range(15):
        px = (frame_idx * 17 + i * 85) % width
        py = (frame_idx * 23 + i * 45) % height
        draw.ellipse([px, py, px + 3, py + 3], fill=(0, 150, 255))
        
    # Panel Kontras Subtitle di Bawah
    sub_text = subtitles[0]
    bbox = draw.textbbox((0, 0), sub_text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (width - tw) // 2
    ty = height - 60
    draw.rectangle([tx - 20, ty - 10, tx + tw + 20, ty + th + 10], fill=(0, 0, 0))
    draw.text((tx, ty), sub_text, fill=(255, 255, 255), font=font)
    
    return img

for i in range(total_frames):
    frame_img = draw_scene(i)
    frame_path = os.path.join(frames_dir, f"frame_{i:04d}.png")
    frame_img.save(frame_path)

# Pembuatan sound.wav ambience & efek procedural
sample_rate = 44100
duration_sec = 45
num_samples = sample_rate * duration_sec
wav_path = os.path.join(output_dir, "sound.wav")

with wave.open(wav_path, "w") as wav_file:
    wav_file.setnchannels(1)
    wav_file.setsampwidth(2)
    wav_file.setframerate(sample_rate)
    
    for s in range(num_samples):
        t = s / sample_rate
        # Ambient rain noise + synth bass pulse
        val = int(32767 * 0.1 * math.sin(2 * math.pi * 60 * t) * (0.5 + 0.5 * math.sin(2 * math.pi * 2 * t)))
        wav_file.writeframes(struct.pack("<h", val))