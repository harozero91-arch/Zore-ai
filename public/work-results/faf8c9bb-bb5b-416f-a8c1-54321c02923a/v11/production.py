import os

output_dir = '/home/runner/work/Zore-ai/Zore-ai/output/frames-src'
os.makedirs(output_dir, exist_ok=True)

for i in range(720):
    frame_name = f'frame_{i:04d}.svg'
    filepath = os.path.join(output_dir, frame_name)
    
    # Dynamic animation logic for 30 seconds at 24 fps (720 frames)
    # Scene 1: 0 - 168 (Aquarium, Betta fish with 3 Adidas stripes)
    # Scene 2: 169 - 432 (Jump, glass breaking, flying over neon city)
    # Scene 3: 433 - 600 (Morphing into Adidas shoe silhouette and energy lines)
    # Scene 4: 601 - 719 (Final Logo reveal with water droplets)
    
    # Calculate fish position based on frame
    if i < 169:
        # Swimming gently inside aquarium
        fish_x = 640 + int(50 * (__import__('math').sin(i * 0.1)))
        fish_y = 360 + int(20 * (__import__('math').cos(i * 0.15)))
        scale = 1.0
    elif i < 433:
        # Jumping out and flying
        progress = (i - 169) / 264.0
        fish_x = int(640 + progress * 400)
        fish_y = int(360 - progress * 200 + 50 * (__import__('math').sin(progress * 10)))
        scale = 1.0 - (progress * 0.2)
    elif i < 601:
        # Morphing stage
        progress = (i - 433) / 167.0
        fish_x = 1040
        fish_y = 160
        scale = 0.8
    else:
        # Final logo display
        fish_x, fish_y, scale = 640, 360, 1.0

    svg_content = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
    <defs>
        <linearGradient id="bg_grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#050814" />
            <stop offset="100%" stop-color="#1a2b4c" />
        </linearGradient>
        <linearGradient id="water_grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#112233" stop-opacity="0.6" />
            <stop offset="100%" stop-color="#004466" stop-opacity="0.8" />
        </linearGradient>
    </defs>
    
    <!-- Background -->
    <rect width="1280" height="720" fill="url(#bg_grad)" />
    
    <!-- City lights reflection for urban atmosphere -->
    <circle cx="200" cy="600" r="150" fill="#ff0055" opacity="0.15" filter="blur(40px)" />
    <circle cx="1000" cy="550" r="200" fill="#00ffff" opacity="0.15" filter="blur(50px)" />

    <!-- Scene Elements based on timeline -->
    '''
    
    if i < 169:
        # Draw Aquarium Box
        svg_content += '''
        <!-- Aquarium Glass Box -->
        <rect x="340" y="160" width="600" height="400" fill="url(#water_grad)" stroke="#ffffff" stroke-width="4" stroke-opacity="0.4" rx="10" />
        <path d="M 340 180 Q 640 200 940 180" stroke="#ffffff" stroke-width="2" fill="none" opacity="0.3" />
        '''
    
    # Draw Betta Fish with 3 Adidas stripes on fins
    svg_content += f'''
    <g transform="translate({fish_x}, {fish_y}) scale({scale})">
        <!-- Fish Body -->
        <ellipse cx="0" cy="0" rx="60" ry="30" fill="#111111" stroke="#333333" stroke-width="2" />
        <!-- 3 Adidas Stripes on Fin -->
        <g transform="translate(-20, -15) rotate(-15)">
            <rect x="0" y="0" width="4" height="30" fill="#ffffff" rx="2" />
            <rect x="8" y="-3" width="4" height="33" fill="#ffffff" rx="2" />
            <rect x="16" y="-6" width="4" height="36" fill="#ffffff" rx="2" />
        </g>
        <!-- Flowing Tail -->
        <path d="M 60 0 C 100 -40, 120 -20, 140 0 C 120 20, 100 40, 60 0 Z" fill="#222222" opacity="0.9" />
        <path d="M 60 0 C 90 -20, 110 -10, 130 0 C 110 10, 90 20, 60 0 Z" fill="#ffffff" opacity="0.8" />
    </g>
    '''

    if i >= 601:
        # Final Adidas Logo and Text
        svg_content += '''
        <g transform="translate(540, 320)">
            <rect x="0" y="40" width="30" height="80" fill="#ffffff" transform="skewX(-20)" />
            <rect x="45" y="20" width="30" height="100" fill="#ffffff" transform="skewX(-20)" />
            <rect x="90" y="0" width="30" height="120" fill="#ffffff" transform="skewX(-20)" />
            <text x="-20" y="170" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#ffffff" letter-spacing="8">adidas</text>
        </g>
        '''

    svg_content += '''
</svg>
'''
    
    with open(filepath, 'w') as f:
        f.write(svg_content)