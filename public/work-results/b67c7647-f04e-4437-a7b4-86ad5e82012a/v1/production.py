import os

os.makedirs('/home/runner/work/Zore-ai/Zore-ai/output/frames-src', exist_ok=True)

for i in range(720):
    # Calculate positions based on frames for animation flow
    # Scene 1: 0 - 168 (Aquarium, Betta fish swimming)
    # Scene 2: 169 - 432 (Jumping out, flying over city)
    # Scene 3: 433 - 600 (Morphing into Adidas shoe)
    # Scene 4: 601 - 719 (Final logo and water drops)
    
    fish_x = 640 + int(100 * __import__('math').sin(i * 0.1))
    fish_y = 360 + int(50 * __import__('math').cos(i * 0.1))
    
    if i > 168 and i <= 432:
        progress = (i - 168) / 264
        fish_x = 640 + int(progress * 400)
        fish_y = 360 - int(progress * 200)
    
    svg_content = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0b0f19" />
      <stop offset="100%" stop-color="#1a233a" />
    </linearGradient>
    <linearGradient id="water" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(255,255,255,0.1)" />
      <stop offset="100%" stop-color="rgba(0,150,255,0.2)" />
    </linearGradient>
  </defs>
  
  <!-- Background -->
  <rect width="1280" height="720" fill="url(#bg)" />
  
  <!-- City Skyline Silhouette -->
  <path d="M0 720 L0 500 L80 500 L80 420 L150 420 L150 720 L300 720 L300 350 L380 350 L380 720 L600 720 L600 280 L700 280 L700 720 L900 720 L900 380 L980 380 L980 720 L1280 720 Z" fill="#111625" />
  
  <!-- Neon lights in city -->
  <rect x="320" y="400" width="40" height="300" fill="rgba(0,255,200,0.05)" />
  <rect x="620" y="320" width="60" height="400" fill="rgba(255,0,100,0.05)" />
  
  <!-- Aquarium Frame (Scene 1) -->
  {'' if i > 168 else '<rect x="340" y="160" width="600" height="400" rx="20" fill="url(#water)" stroke="rgba(255,255,255,0.4)" stroke-width="8" />'}
  
  <!-- Adidas Betta Fish / Motion -->
  <g transform="translate({fish_x}, {fish_y})">
    <!-- Body -->
    <ellipse cx="0" cy="0" rx="60" ry="30" fill="#1a1a1a" />
    <!-- Adidas Three Stripes on Fin -->
    <rect x="-20" y="-15" width="6" height="30" fill="#ffffff" transform="rotate(15)" />
    <rect x="-10" y="-15" width="6" height="30" fill="#ffffff" transform="rotate(15)" />
    <rect x="0" y="-15" width="6" height="30" fill="#ffffff" transform="rotate(15)" />
    <!-- Flowing Fins -->
    <path d="M-60 0 C-100 -50 -120 50 -160 0 C-120 -30 -100 30 -60 0 Z" fill="rgba(25,25,25,0.8)" />
  </g>
  
  <!-- Scene 4 Logo Overlay -->
  {'<g transform="translate(640, 360)"><rect x="-150" y="-50" width="300" height="100" fill="none" /><path d="M-100 20 L-60 -30 L-50 -30 L-90 20 Z M-40 20 L0 -30 L10 -30 L-30 20 Z M20 20 L60 -30 L70 -30 L30 20 Z" fill="#ffffff" /></g>' if i > 600 else ''}
  
  <!-- Frame Counter Indicator -->
  <text x="30" y="690" fill="rgba(255,255,255,0.3)" font-family="sans-serif" font-size="20">FRAME: {i:04d} / 0719</text>
</svg>'''
    
    filename = f'/home/runner/work/Zore-ai/Zore-ai/output/frames-src/frame_{i:04d}.svg'
    with open(filename, 'w') as f:
        f.write(svg_content)