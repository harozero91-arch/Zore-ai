import os
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Setup output directories
output_dir = os.environ.get("ZORE_OUTPUT_DIR", "output")
frames_dir = os.path.join(output_dir, "frames")
os.makedirs(frames_dir, exist_ok=True)
os.makedirs(output_dir, exist_ok=True)

# Save animation scene plan JSON
scene_plan = {
    "scenes": [
        {
            "start_frame": 0,
            "end_frame": 168,
            "action": "The Betta fish swims calmly inside the minimalist urban aquarium.",
            "subject": "Black Betta fish with white Adidas stripes on fins",
            "background": "Minimalist urban room with glowing window reflections",
            "camera": "Static close-up with gentle parallax",
            "transition": "Slow dissolve"
        },
        {
            "start_frame": 169,
            "end_frame": 432,
            "action": "Fish leaps through the glass into the rainy city night air.",
            "subject": "Betta fish mid-air with dynamic fin movement",
            "background": "City street with neon lights and rain streaks",
            "camera": "Whip pan tracking the fish upward",
            "transition": "Fast motion blur pan"
        },
        {
            "start_frame": 433,
            "end_frame": 600,
            "action": "Fish silhouette morphs into kinetic energy and an Adidas running shoe.",
            "subject": "Morphing energy and Adidas running shoe",
            "background": "Wet asphalt street reflecting city lights",
            "camera": "Dynamic push-in",
            "transition": "Fade to black"
        },
        {
            "start_frame": 601,
            "end_frame": 720,
            "action": "Clean Adidas three-stripe logo appears with subtle water ripples.",
            "subject": "Adidas logo",
            "background": "Dark minimalist canvas",
            "camera": "Static center frame",
            "transition": "End"
        }
    ],
    "metadata": {
        "character": "Aqua-Stripe Betta Fish",
        "background": "Urban Minimalist / Cyberpunk Rain",
        "motion": "Fluid swim, leap, morph",
        "sound_effects": "Water bubbling, splash, urban ambient, footsteps"
    }
}

with open(os.path.join(output_dir, "animation.json"), "w") as f:
    json.dump(scene_plan, f, indent=2)

# Parameters
width, height = 1280, 720
fps = 24
total_frames = 720

# Voice script cues
voice_script = os.environ.get("VOICE_SCRIPT", "Dalam sunyi batas ruang... denyut kehidupan menuntut arah. Setiap aliran adalah tekad. Setiap lompatan adalah keyakinan. Impossible is nothing.")
subtitles = [
    (0, 168, "Dalam sunyi batas ruang... denyut kehidupan menuntut arah."),
    (169, 432, "Setiap aliran adalah tekad. Setiap lompatan adalah keyakinan."),
    (433, 720, "Impossible is nothing.")
]

def get_subtitle(frame_idx):
    for start, end, text in subtitles:
        if start <= frame_idx <= end:
            return text
    return ""

# Try loading a font, fallback to default if not available
try:
    font = ImageFont.truetype("arial.ttf", 28)
except IOError:
    font = ImageFont.load_default()

# Generate exactly 720 frames
for i in range(total_frames):
    img = Image.new("RGB", (width, height), color=(15, 20, 30))
    draw = ImageDraw.Draw(img)
    
    # Scene 1: Aquarium (Frames 0 - 168)
    if i <= 168:
        # Background gradient and aquarium box
        for y in range(height):
            c = int(20 + 30 * (y / height))
            draw.line([(0, y), (width, y)], fill=(c, c + 10, c + 30))
        
        # Draw aquarium glass box
        draw.rectangle([200, 100, 1080, 620], outline=(100, 180, 220), width=6)
        
        # Animated fish position (swimming back and forth)
        fish_x = 400 + int(150 * np.sin(i * 0.05))
        fish_y = 360 + int(30 * np.cos(i * 0.08))
        
        # Fish body
        draw.ellipse([fish_x - 50, fish_y - 25, fish_x + 50, fish_y + 25], fill=(20, 20, 25))
        # Adidas stripes on side
        draw.line([(fish_x - 10, fish_y - 15), (fish_x - 10, fish_y + 15)], fill=(255, 255, 255), width=4)
        draw.line([(fish_x, fish_y - 15), (fish_x, fish_y + 15)], fill=(255, 255, 255), width=4)
        draw.line([(fish_x + 10, fish_y - 15), (fish_x + 10, fish_y + 15)], fill=(255, 255, 255), width=4)
        
        # Flowing fins
        fin_wave = int(10 * np.sin(i * 0.2))
        draw.polygon([(fish_x - 50, fish_y), (fish_x - 90, fish_y - 30 + fin_wave), (fish_x - 80, fish_y + 30 + fin_wave)], fill=(40, 40, 50))

    # Scene 2: Leap and City Rain (Frames 169 - 432)
    elif i <= 432:
        progress = (i - 169) / (432 - 169)
        # Background cyberpunk city streak
        for y in range(height):
            c = int(10 + 20 * np.sin(y * 0.01))
            draw.line([(0, y), (width, y)], fill=(c, c, c + 20))
            
        # Rain streaks
        np.random.seed(i)
        for _ in range(50):
            rx = np.random.randint(0, width)
            ry = np.random.randint(0, height)
            draw.line([(rx, ry), (rx - 5, ry + 20)], fill=(150, 180, 220), width=1)
            
        # Leaping fish trajectory
        fish_x = int(200 + progress * 800)
        fish_y = int(550 - 400 * np.sin(progress * np.pi))
        
        # Fish body
        draw.ellipse([fish_x - 60, fish_y - 30, fish_x + 60, fish_y + 30], fill=(30, 30, 40))
        # Adidas stripes
        draw.line([(fish_x - 15, fish_y - 20), (fish_x - 15, fish_y + 20)], fill=(255, 255, 255), width=5)
        draw.line([(fish_x, fish_y - 20), (fish_x, fish_y + 20)], fill=(255, 255, 255), width=5)
        draw.line([(fish_x + 15, fish_y - 20), (fish_x + 15, fish_y + 20)], fill=(255, 255, 255), width=5)

    # Scene 3: Morph to Shoe (Frames 433 - 600)
    elif i <= 600:
        progress = (i - 433) / (600 - 433)
        # Dark asphalt background
        draw.rectangle([0, 0, width, height], fill=(20, 20, 25))
        
        # Wet road reflection gradient
        for y in range(400, height):
            c = int(30 * ((y - 400) / 320))
            draw.line([(0, y), (width, y)], fill=(c, c + 10, c + 20))
            
        # Morphing shape (Shoe outline representation)
        shoe_x = width // 2
        shoe_y = 450
        
        # Draw stylized running shoe with 3 stripes
        draw.polygon([
            (shoe_x - 150, shoe_y + 50),
            (shoe_x + 180, shoe_y + 50),
            (shoe_x + 150, shoe_y - 30),
            (shoe_x - 100, shoe_y - 50)
        ], fill=(240, 240, 245))
        
        # Three iconic stripes on shoe
        draw.line([(shoe_x - 20, shoe_y - 30), (shoe_x - 40, shoe_y + 30)], fill=(10, 10, 10), width=10)
        draw.line([(shoe_x + 10, shoe_y - 30), (shoe_x - 10, shoe_y + 30)], fill=(10, 10, 10), width=10)
        draw.line([(shoe_x + 40, shoe_y - 30), (shoe_x + 20, shoe_y + 30)], fill=(10, 10, 10), width=10)

    # Scene 4: Logo Outro (Frames 601 - 720)
    else:
        draw.rectangle([0, 0, width, height], fill=(10, 10, 10))
        
        # Draw Adidas Logo Bars cleanly
        cx, cy = width // 2, height // 2 - 30
        draw.polygon([(cx - 120, cy + 60), (cx - 80, cy + 60), (cx - 40, cy - 60), (cx - 80, cy - 60)], fill=(255, 255, 255))
        draw.polygon([(cx - 40, cy + 60), (cx, cy + 60), (cx + 40, cy - 60), (cx, cy - 60)], fill=(255, 255, 255))
        draw.polygon([(cx + 40, cy + 60), (cx + 80, cy + 60), (cx + 120, cy - 60), (cx + 80, cy - 60)], fill=(255, 255, 255))
        
        # Subtext
        draw.text((cx - 130, cy + 100), "IMPOSSIBLE IS NOTHING", fill=(200, 200, 200), font=font)

    # Render Subtitle Overlay
    sub_text = get_subtitle(i)
    if sub_text:
        bbox = font.getbbox(sub_text)
        text_w = bbox[2] - bbox[0]
        text_h = bbox[3] - bbox[1]
        text_x = (width - text_w) // 2
        text_y = height - 80
        
        # Contrast background panel for subtitle
        draw.rectangle([text_x - 20, text_y - 10, text_x + text_w + 20, text_y + text_h + 10], fill=(0, 0, 0))
        draw.text((text_x, text_y), sub_text, fill=(255, 255, 255), font=font)

    # Save frame
    frame_filename = os.path.join(frames_dir, f"frame_{i:04d}.png")
    img.save(frame_filename)

# Procedural sound.wav generation (Simple sine wave tone ambience)
sample_rate = 22050
duration_sec = 30
t = np.linspace(0, duration_sec, sample_rate * duration_sec, endpoint=False)
audio_data = 0.3 * np.sin(2 * np.pi * 220 * t) + 0.1 * np.sin(2 * np.pi * 440 * t)
audio_int16 = (audio_data * 32767).astype(np.int16)

sound_path = os.path.join(output_dir, "sound.wav")
import wave
with wave.open(sound_path, 'w') as wf:
    wf.setnchannels(1)
    wf.setsampwidth(2)
    wf.setframerate(sample_rate)
    wf.writeframes(audio_int16.tobytes())