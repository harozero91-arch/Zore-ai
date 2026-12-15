# =====================================================================
# ZORE AI | BLENDER PYTHON MODELING SCRIPT
# Proyek: Denah Rumah 3D (3 Kamar, Lahan 1000 m2)
# Konsep: Modern Tropis Terintegrasi Alam (The Tropical Pavilion)
# Spesialis: Maya Kusuma — 3D Modeler & Technical Artist
# =====================================================================

import bpy
import math

def clear_scene():
    """Membersihkan objek default di scene Blender."""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in bpy.data.meshes:
        if block.users == 0:
            bpy.data.meshes.remove(block)

def create_material(name, color, roughness=0.5):
    """Membuat material PBR sederhana untuk aset arsitektur."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    
    # Output Node
    node_out = nodes.new(type='ShaderNodeOutputMaterial')
    node_out.location = (400, 0)
    
    # Principled BSDF Node
    node_bsdf = nodes.new(type='ShaderNodeBsdfPrincipled')
    node_bsdf.location = (0, 0)
    node_bsdf.inputs['Base Color'].default_value = color
    node_bsdf.inputs['Roughness'].default_value = roughness
    
    mat.node_tree.links.new(node_bsdf.outputs['BSDF'], node_out.inputs['Surface'])
    return mat

def build_house_layout():
    """Membangun geometri dasar denah rumah 3 kamar secara prosedural."""
    clear_scene()
    
    # Buat Koleksi Utama
    collection_name = "ZORE_Tropical_House_Collection"
    my_collection = bpy.data.collections.get(collection_name)
    if not my_collection:
        my_collection = bpy.data.collections.new(collection_name)
        bpy.context.scene.collection.children.link(my_collection)
        
    # 1. Buat Material
    mat_floor = create_material("Mat_Floor_Concrete", (0.8, 0.8, 0.78, 1.0), 0.3)
    mat_wall = create_material("Mat_Wall_White", (0.95, 0.95, 0.95, 1.0), 0.8)
    mat_wood = create_material("Mat_Wood_Accent", (0.45, 0.28, 0.15, 1.0), 0.5)
    
    # 2. Lantai Utama (Tapak 14m x 20m)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "Floor_Base"
    floor.scale = (14.0, 20.0, 1.0)
    floor.data.materials.append(mat_floor)
    
    # Pindahkan ke koleksi
    for coll in floor.users_collection:
        coll.objects.unlink(floor)
    my_collection.objects.link(floor)
    
    # 3. Dinding Eksterior (Keliling 14m x 20m, Tinggi 3.2m, Tebal 0.2m)
    wall_height = 3.2
    wall_thickness = 0.2
    
    # Dinding Depan
    bpy.ops.mesh.primitive_cube_add(location=(0, -10.0 + (wall_thickness/2), wall_height/2))
    wall_front = bpy.context.active_object
    wall_front.name = "Wall_Front"
    wall_front.scale = (14.0, wall_thickness, wall_height)
    wall_front.data.materials.append(mat_wall)
    
    # Dinding Belakang
    bpy.ops.mesh.primitive_cube_add(location=(0, 10.0 - (wall_thickness/2), wall_height/2))
    wall_back = bpy.context.active_object
    wall_back.name = "Wall_Back"
    wall_back.scale = (14.0, wall_thickness, wall_height)
    wall_back.data.materials.append(mat_wall)
    
    # Dinding Kiri
    bpy.ops.mesh.primitive_cube_add(location=(-7.0 + (wall_thickness/2), 0, wall_height/2))
    wall_left = bpy.context.active_object
    wall_left.name = "Wall_Left"
    wall_left.scale = (wall_thickness, 20.0, wall_height)
    wall_left.data.materials.append(mat_wall)
    
    # Dinding Kanan
    bpy.ops.mesh.primitive_cube_add(location=(7.0 - (wall_thickness/2), 0, wall_height/2))
    wall_right = bpy.context.active_object
    wall_right.name = "Wall_Right"
    wall_right.scale = (wall_thickness, 20.0, wall_height)
    wall_right.data.materials.append(mat_wall)
    
    # 4. Sekat Kamar Tidur & Ruangan (3 Kamar, Living, Kitchen)
    # Sekat Melintang 1
    bpy.ops.mesh.primitive_cube_add(location=(0, 2.0, wall_height/2))
    wall_div1 = bpy.context.active_object
    wall_div1.name = "Wall_Interior_1"
    wall_div1.scale = (10.0, wall_thickness, wall_height)
    wall_div1.data.materials.append(mat_wall)
    
    # Sekat Membujur 1
    bpy.ops.mesh.primitive_cube_add(location=(-3.5, -3.0, wall_height/2))
    wall_div2 = bpy.context.active_object
    wall_div2.name = "Wall_Interior_2"
    wall_div2.scale = (wall_thickness, 6.0, wall_height)
    wall_div2.data.materials.append(mat_wall)
    
    # Pindahkan semua dinding ke koleksi
    walls = [wall_front, wall_back, wall_left, wall_right, wall_div1, wall_div2]
    for w in walls:
        for coll in w.users_collection:
            coll.objects.unlink(w)
        my_collection.objects.link(w)
        
    print("ZORE AI: Skrip pemodelan denah rumah berhasil dijalankan tanpa render.")

if __name__ == "__main__":
    build_house_layout()
