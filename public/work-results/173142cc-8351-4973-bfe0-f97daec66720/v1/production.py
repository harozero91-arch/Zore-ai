import os
from PIL import Image, ImageDraw

def render_frames():
    output_dir = os.environ.get("ZORE_OUTPUT_DIR", ".")
    frames_dir = os.path.join(output_dir, "frames")
    os.makedirs(frames_dir, exist_ok=True)
    
    width, height = 1280, 720
    total_frames = 720  # 30 seconds at 24 fps
    
    for i in range(total_frames):
        img = Image.new("RGB", (width, height), color=(30, 30, 40))
        draw = ImageDraw.Draw(img)
        
        # Scene breakdown (4 scenes over 720 frames: 180 frames each)
        scene_idx = i // 180
        local_frame = i % 180
        progress = local_frame / 180.0
        
        if scene_idx == 0:
            # Scene 1: Dark, gloomy office, long queue (0-7.5s)
            img.paste((40, 45, 60), [0, 0, width, height])
            # Draw queue line
            for q in range(5):
                qx = 200 + q * 100 + int(progress * 10)
                qy = 450 - q * 30
                draw.rectangle([qx, qy, qx + 60, qy + 180], fill=(80, 80, 100))
            # Pak Budi tired
            bx = 150 + int(progress * 20)
            by = 400
            draw.rectangle([bx, by, bx + 80, by + 200], fill=(120, 100, 80)) # body
            draw.ellipse([bx + 15, by - 50, bx + 65, by], fill=(220, 190, 170)) # head
            # Folder
            draw.rectangle([bx + 50, by + 80, bx + 110, by + 130], fill=(150, 90, 40))
            # Text info
            draw.text((50, 50), f"Adegan 1: Antrean Pagi (Frame {i})", fill=(255, 255, 255))
            
        elif scene_idx == 1:
            # Scene 2: Bright transition, modern window, tablet (7.5-15s)
            img.paste((240, 240, 250), [0, 0, width, height])
            # Modern counter
            draw.rectangle([0, 500, width, height], fill=(70, 130, 180))
            # Siti smiling
            sx, sy = 800, 350
            draw.rectangle([sx, sy, sx + 90, sy + 250], fill=(50, 150, 150))
            draw.ellipse([sx + 20, sy - 60, sx + 70, sy], fill=(240, 200, 180))
            # Tablet
            tx = 750 + int(progress * 10)
            ty = 520
            draw.rectangle([tx, ty, tx + 80, ty + 60], fill=(20, 20, 20))
            # Pak Budi surprised
            bx = 300 - int(progress * 15)
            by = 380
            draw.rectangle([bx, by, bx + 80, by + 220], fill=(100, 120, 140))
            draw.ellipse([bx + 15, by - 50, bx + 65, by], fill=(220, 190, 170))
            draw.text((50, 50), f"Adegan 2: Layanan Digital Cepat (Frame {i})", fill=(0, 0, 0))
            
        elif scene_idx == 2:
            # Scene 3: Happy exit, holding smartphone (15-22.5s)
            img.paste((220, 245, 255), [0, 0, width, height])
            # Building pillar & nice background
            draw.rectangle([100, 100, 300, 720], fill=(200, 200, 210))
            # Pak Budi smiling & holding phone
            bx = 500 + int(progress * 50)
            by = 350
            draw.rectangle([bx, by, bx + 80, by + 250], fill=(60, 140, 80))
            draw.ellipse([bx + 15, by - 50, bx + 65, by], fill=(220, 190, 170))
            # Smartphone
            draw.rectangle([bx + 70, by + 100, bx + 100, by + 150], fill=(10, 10, 10))
            draw.text((50, 50), f"Adegan 3: Warga Puas & Pulang (Frame {i})", fill=(0, 0, 0))
            
        else:
            # Scene 4: Final government branding & summary (22.5-30s)
            img.paste((20, 50, 100), [0, 0, width, height])
            # Big sleek UI panel in center
            cx, cy = width // 2, height // 2
            scale_box = int(400 + progress * 50)
            draw.rectangle([cx - scale_box, cy - 200, cx + scale_box, cy + 200], fill=(255, 255, 255))
            # Text on screen
            draw.text((cx - 250, cy - 50), "PEMERINTAH HADIR", fill=(20, 50, 100))
            draw.text((cx - 280, cy + 20), "Cepat, Transparan, Membahagiakan", fill=(50, 50, 50))
            draw.text((50, 50), f"Adegan 4: Penutup & Kompilasi (Frame {i})", fill=(255, 255, 255))

        filename = os.path.join(frames_dir, f"frame_{i:04d}.png")
        img.save(filename)

if __name__ == "__main__":
    render_frames()