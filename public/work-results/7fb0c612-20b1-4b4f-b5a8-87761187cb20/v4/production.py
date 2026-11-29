import os
import math
from PIL import Image, ImageDraw, ImageFont

output_dir = os.path.join(os.environ.get("ZORE_OUTPUT_DIR", "."), "frames")
os.makedirs(output_dir, exist_ok=True)

width, height = 1280, 720
fps = 24
duration = 4
total_frames = fps * duration

for frame_num in range(total_frames):
    t = frame_num / fps
    img = Image.new("RGB", (width, height), color=(15, 23, 42))
    draw = ImageDraw.Draw(img)

    for y in range(height):
        r = int(15 + (30 - 15) * (y / height))
        g = int(23 + (50 - 23) * (y / height))
        b = int(42 + (90 - 42) * (y / height))
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    draw.rectangle([0, 600, width, height], fill=(30, 41, 59))

    bounce_height = 300
    period = 1.2
    fall_progress = (t % period) / period
    y_pos = 600 - abs(math.cos(fall_progress * math.pi * 2)) * bounce_height
    x_pos = 200 + (width - 400) * (t / duration)

    shadow_width = int(60 * (1 - (600 - y_pos) / (bounce_height + 100)))
    draw.ellipse([x_pos - shadow_width, 595, x_pos + shadow_width, 605], fill=(5, 10, 20))

    ball_radius = 45
    bx, by = int(x_pos), int(y_pos)
    
    for i in range(ball_radius, 0, -1):
        factor = i / ball_radius
        color = (
            int(30 + 50 * factor),
            int(144 + 50 * factor),
            int(255 * factor)
        )
        draw.ellipse([bx - i, by - i, bx + i, by + i], fill=color)

    draw.ellipse([bx - 20, by - 25, bx - 10, by - 15], fill=(255, 255, 255))

    if t >= 3.0:
        try:
            font = ImageFont.load_default()
        except Exception:
            font = None
        draw.text((width // 2 - 120, height // 2 - 30), "ZORE AI", fill=(255, 255, 255), font=font)

    filename = f"frame_{frame_num:04d}.png"
    img.save(os.path.join(output_dir, filename))