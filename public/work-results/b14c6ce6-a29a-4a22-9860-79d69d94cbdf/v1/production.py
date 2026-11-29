import os
import json
import math
from PIL import Image, ImageDraw, ImageFont

output_dir = os.environ.get('ZORE_OUTPUT_DIR', 'output')
frames_dir = os.path.join(output_dir, 'frames')
os.makedirs(frames_dir, exist_ok=True)
os.makedirs(output_dir, exist_ok=True)

# Scene Plan Configuration
scene_plan = {
    "scenes": [
        {
            "start_frame": 0,
            "end_frame": 179,
            "action": "Urban Genesis Intro: Asphalt cracks and neon digital grass grows following heartbeat",
            "subject": "Adidas Sneaker floating over cracked concrete",
            "background": "Brutalist dark city alley with neon pulse",
            "camera": "Extreme close-up panning up",
            "transition": "Fade in"
        },
        {
            "start_frame": 180,
            "end_frame": 359,
            "action": "Parkour leap across brutalist architecture",
            "subject": "Runner silhouette with glowing Adidas shoes",
            "background": "Concrete skyscrapers with parallax motion",
            "camera": "Tracking shot following motion",
            "transition": "Whip pan"
        },
        {
            "start_frame": 360,
            "end_frame": 539,
            "action": "High speed dash through digital city grid",
            "subject": "Dynamic shoe close-up showing mesh flexibility",
            "background": "Neon light streams and glowing particles",
            "camera": "Fast dolly zoom",
            "transition": "Zoom blur"
        },
        {
            "start_frame": 540,
            "end_frame": 719,
            "action": "Rooftop landing at sunrise with tagline ignition",
            "subject": "Adidas sneaker resting on skyscraper edge",
            "background": "Golden sunrise over skyline with 'Impossible is Nothing' text",
            "camera": "Slow pull back and rise",
            "transition": "Fade out"
        }
    ],
    "metadata": {
        "character": "Adidas Urban Genesis Sneaker & Runner",
        "background": "Brutalist Cyberpunk City",
        "motion": "Anticipation, Action, Follow-through, Easing",
        "sound_effects": "Sub-bass pulse, synthetic whoosh, environmental wind"
    }
}

with open(os.path.join(output_dir, 'animation.json'), 'w') as f:
    json.dump(scene_plan, f, indent=4)

voice_script = os.environ.get('VOICE_SCRIPT', 'Urban Genesis. Feel the concrete pulse. Impossible is Nothing.')

# Fallback Font
try:
    font = ImageFont.truetype("arial.ttf", 24)
except:
    font = ImageFont.load_default()

width, height = 1280, 720
total_frames = 720

for i in range(total_frames):
    img = Image.new('RGB', (width, height), color=(15, 15, 25))
    draw = ImageDraw.Draw(img)
    
    # Determine scene
    scene_idx = i // 180
    if scene_idx > 3:
        scene_idx = 3
    progress = (i % 180) / 180.0
    
    # Render Background Layers (Parallax)
    bg_shift = int(i * 0.5) % width
    for x in range(-bg_shift, width, 120):
        draw.rectangle([x, 200, x + 80, height], fill=(25, 25, 40))
        draw.rectangle([x + 20, 150, x + 60, 200], fill=(35, 35, 55))
        
    # Scene Specific Graphics
    if scene_idx == 0:
        # Asphalt and neon grass
        draw.line([(0, 600), (width, 600)], fill=(50, 50, 50), width=10)
        for gx in range(0, width, 40):
            gh = int(20 * math.sin(gx + i * 0.2))
            draw.line([(gx, 600), (gx + 5, 580 - gh)], fill=(0, 255, 150), width=3)
            
        # Floating Sneaker
        s_y = int(400 + 15 * math.sin(i * 0.1))
        draw.polygon([(540, s_y), (740, s_y - 20), (780, s_y + 60), (520, s_y + 80)], fill=(200, 200, 210))
        draw.rectangle([580, s_y + 20, 700, s_y + 50], fill=(255, 50, 100)) # Stripe
        
    elif scene_idx == 1:
        # Parkour leap
        runner_x = int(100 + i * 2.5) % (width + 200) - 100
        runner_y = int(400 - 50 * math.sin(progress * math.pi))
        draw.ellipse([runner_x, runner_y, runner_x + 60, runner_y + 120], fill=(250, 250, 250))
        draw.rectangle([runner_x + 10, runner_y + 100, runner_x + 30, runner_y + 130], fill=(0, 255, 200))
        
    elif scene_idx == 2:
        # High speed dash / particle grid
        for p in range(20):
            px = (i * (p + 5)) % width
            py = (p * 35) % height
            draw.line([(px, py), (px + 50, py)], fill=(0, 200, 255), width=2)
            
        # Central shoe closeup
        draw.polygon([((width/2)-150, 300), ((width/2)+150, 250), ((width/2)+180, 450), ((width/2)-120, 480)], fill=(220, 220, 230))
        draw.rectangle([(width/2)-50, 350, (width/2)+50, 400], fill=(255, 255, 0))
        
    elif scene_idx == 3:
        # Sunrise rooftop
        sun_y = int(350 - progress * 100)
        draw.ellipse([500, sun_y - 100, 780, sun_y + 180], fill=(255, 120, 50))
        draw.rectangle([0, 550, width, height], fill=(10, 10, 20))
        
        # Sneaker resting
        draw.polygon([(560, 520), (720, 500), (750, 580), (540, 590)], fill=(240, 240, 250))
        
        # Tagline
        draw.text((width/2 - 180, 100), "IMPOSSIBLE IS NOTHING", fill=(255, 255, 255), font=font)

    # Subtitle Panel at Bottom
    draw.rectangle([100, 640, 1180, 700], fill=(0, 0, 0))
    draw.rectangle([100, 640, 1180, 700], outline=(0, 255, 200), width=2)
    
    # Simple text centering approximation
    text_x = 140
    text_y = 658
    draw.text((text_x, text_y), voice_script, fill=(255, 255, 255), font=font)
    
    # Save Frame
    frame_filename = os.path.join(frames_dir, f"frame_{i:04d}.png")
    img.save(frame_filename)