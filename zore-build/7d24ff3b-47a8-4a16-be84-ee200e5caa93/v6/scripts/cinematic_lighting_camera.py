# ==============================================================================
# ZORE AI | CINEMATIC LIGHTING & CAMERA SETUP
# Author: Laras Ayu (AI Environment & Background Designer)
# Project: Sketsa Rumah 3D (Minimalis Modern Fungsional)
# ==============================================================================

import bpy
import math

def setup_cinematic_lighting():
    """Mengatur pencahayaan lingkungan luar (Sun light golden hour) dan lampu interior."""
    print("Mengatur pencahayaan sinematik...")

    # 1. Hapus lampu default jika ada
    for light in bpy.data.lights:
        bpy.data.lights.remove(light)

    # 2. Buat Sun Light (Eksterior - Golden Hour)
    sun_data = bpy.data.lights.new(name="Cinematic_Sun_Data", type='SUN')
    sun_data.energy = 5.0
    sun_data.color = (1.0, 0.9, 0.75) # Warm sunlight
    sun_obj = bpy.data.objects.new(name="Cinematic_Sun", object_data=sun_data)
    bpy.context.collection.objects.link(sun_obj)
    
    # Rotasi matahari untuk bayangan sudut miring yang dramatis
    sun_obj.rotation_euler = (math.radians(45), math.radians(15), math.radians(-30))
    sun_obj.location = (0, 0, 15)

    # 3. Buat Indoor Warm Area Lights (Pencahayaan Interior)
    area_data = bpy.data.lights.new(name="Indoor_Living_Light_Data", type='AREA')
    area_data.energy = 150.0
    area_data.color = (1.0, 0.95, 0.85)
    area_data.size = 2.0
    area_obj = bpy.data.objects.new(name="Indoor_Living_Light", object_data=area_data)
    bpy.context.collection.objects.link(area_obj)
    area_obj.location = (0, 0, 2.2)

    # 4. Atur World Background (Environment Sky)
    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("Cinematic_World")
        bpy.context.scene.world = world
    
    world.use_nodes = True
    bg_node = world.node_tree.nodes.get('Background')
    if bg_node:
        bg_node.inputs['Color'].default_value = (0.05, 0.08, 0.12, 1.0) # Soft twilight sky
        bg_node.inputs['Strength'].default_value = 0.5

    print("Pencahayaan sinematik berhasil dikonfigurasi.")

def setup_cinematic_camera():
    """Mengatur kamera sinematik dengan focal length 35mm dan kedalaman bidang (DoF)."""
    print("Mengatur kamera sinematik...")

    # Buat Kamera Baru
    cam_data = bpy.data.cameras.new(name="Cinematic_Camera_Data")
    cam_data.lens = 35 # Lensa arsitektural / wide natural
    cam_data.sensor_width = 36.0
    
    # Aktifkan Depth of Field (DoF) untuk kesan sinematik
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = 2.8

    cam_obj = bpy.data.objects.new(name="Cinematic_Camera", object_data=cam_data)
    bpy.context.collection.objects.link(cam_obj)

    # Posisi dan orientasi kamera (sudut pandang mata arsitektural / eye-level perspective)
    cam_obj.location = (7.0, -9.0, 3.5)
    cam_obj.rotation_euler = (math.radians(65.0), math.radians(0.0), math.radians(38.0))

    # Jadikan kamera aktif di scene
    bpy.context.scene.camera = cam_obj
    print("Kamera sinematik berhasil diatur dan diaktifkan.")

if __name__ == "__main__":
    setup_cinematic_lighting()
    setup_cinematic_camera()
