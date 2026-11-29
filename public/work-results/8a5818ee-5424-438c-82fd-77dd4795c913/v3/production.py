import os
import math
from PIL import Image, ImageDraw, ImageFont

output_dir = os.path.join(os.environ.get("ZORE_OUTPUT_DIR", "."), "frames")
os.makedirs(output_dir, exist_ok=True)

width, height = 1280, 720
fps = 24
duration = 4
total_frames = fps * duration

for i in range(total_frames):
    t = i / fps
    img = Image.new("RGB", (width, height), color=(10, 20, 40))
    draw = ImageDraw.Draw(img)
    
    for y in range(height):
        r = int(10 + (20 - 10) * (y / height))
        g = int(20 + (40 - 20) * (y / height))
        b = int(40 + (80 - 40) * (y / height))
        draw.line([(0, y), (width, y)], fill=(r, g, b))
        
    draw.rectangle([0, 560, width, height], fill=(15, 25, 50))
    draw.line([0, 560, width, 560], fill=(50, 100, 180), width=3)
    
    bounce_t = t % 1.33
    if bounce_t > 1.33: 
        bounce_t = 1.33
    normalized_bounce = abs(math.sin(bounce_t * math.pi * 1.5)) * 260
    ball_y = 560 - 40 - int(normalized_bounce)
    ball_x = 200 + int(t * 220)
    
    shadow_width = int(60 + normalized_bounce * 0.2)
    shadow_x = ball_x
    shadow_y = 560
    draw.ellipse([shadow_x - shadow_width, shadow_y - 10, shadow_x + shadow_width, shadow_y + 10], fill=(5, 10, 20))
    
    r_ball, g_ball, b_ball = 30, 144, 255
    draw.ellipse([ball_x - 40, ball_y - 40, ball_x + 40, ball_y + 40], fill=(r_ball, g_ball, b_ball))
    draw.ellipse([ball_x - 20, ball_y - 25, ball_x - 10, ball_y - 15], fill=(200, 230, 255))
    
    if t >= 2.5:
        alpha_t = min(1.0, (t - 2.5) * 2)
        text = "ZORE AI"
        try:
            font = ImageFont.truetype("arial.ttf", 72)
        except:
            font = ImageFont.load_default()
        draw.text((width // 2 - 150, height // 2 - 50), text, fill=(255, 255, 255), font=font)
        
    filename = f"frame_{i:04d}.png"
    img.save(os.path.join(output_dir, filename))