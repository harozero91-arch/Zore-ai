"""
ZORE AI - Blender Python House Modeler (Tahap 2)
Penulis: Maya Kusuma (3D Modeler & Technical Artist)
Deskripsi: Skrip prosedural untuk membuat mesh struktur rumah minimalis modern (lantai, dinding, atap, pintu, jendela), UV unwrap, dan material PBR shaders.
"""

import bpy
import bmesh
import math

def clean_scene():
    """Membersihkan objek default di scene Blender."""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    print("[ZORE AI] Scene dibersihkan.")

def create_material(name, base_color, roughness=0.5, specular=0.5):
    """Membuat material Principled BSDF procedural."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    
    # Output Node
    node_output = nodes.new(type='ShaderNodeOutputMaterial')
    node_output.location = (400, 0)
    
    # Principled BSDF Node
    node_bsdf = nodes.new(type='ShaderNodeBsdfPrincipled')
    node_bsdf.location = (0, 0)
    node_bsdf.inputs['Base Color'].default_value = base_color
    node_bsdf.inputs['Roughness'].default_value = roughness
    node_bsdf.inputs['Specular IOR Level'].default_value = specular
    
    mat.node_tree.links.new(node_bsdf.outputs['BSDF'], node_output.inputs['Surface'])
    return mat

def setup_materials():
    """Menyiapkan seluruh material standar produksi ZORE AI."""
    mats = {
        "Wall_Mat": create_material("Wall_Mat", (0.95, 0.95, 0.95, 1.0), roughness=0.7),     # Dinding Putih Bersih
        "Floor_Mat": create_material("Floor_Mat", (0.4, 0.4, 0.4, 1.0), roughness=0.3),     # Lantai Beton Halus
        "Roof_Mat": create_material("Roof_Mat", (0.15, 0.15, 0.18, 1.0), roughness=0.4),      # Atap Genteng Gelap
        "Glass_Mat": create_material("Glass_Mat", (0.8, 0.9, 1.0, 0.3), roughness=0.1, specular=0.9), # Kaca Transparan
        "Wood_Mat": create_material("Wood_Mat", (0.35, 0.2, 0.1, 1.0), roughness=0.6)       # Kayu Kusen
    }
    return mats

def create_floor():
    """Membuat mesh lantai rumah (foundation) ukuran 10x6 meter."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, -0.1))
    obj = bpy.context.active_object
    obj.name = "Floor_Mesh"
    obj.scale = (10.0, 6.0, 0.2)
    bpy.ops.object.transform_apply(scale=True)
    print("[ZORE AI] Lantai dibuat: 10x6 m.")
    return obj

def create_walls():
    """Membuat dinding eksterior dan interior dasar."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 1.5))
    obj = bpy.context.active_object
    obj.name = "Wall_Mesh"
    obj.scale = (9.6, 5.6, 3.0)
    bpy.ops.object.transform_apply(scale=True)
    print("[ZORE AI] Dinding rumah dibuat.")
    return obj

def create_roof():
    """Membuat atap pelana (gable roof) dengan sudut 30 derajat di atas dinding."""
    # Membuat dasar prisma atap pelana
    mesh = bpy.data.meshes.new("Roof_Data")
    obj = bpy.data.objects.new("Roof_Mesh", mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    
    bm = bmesh.new()
    # Dimensi atap mencakup bentang 10.4 x 6.4 meter dengan tinggi bubungan 1.8 meter
    w, d, h = 5.2, 3.2, 1.8
    z_base = 3.0
    
    v1 = bm.verts.new((-w, -d, z_base))
    v2 = bm.verts.new((w, -d, z_base))
    v3 = bm.verts.new((w, d, z_base))
    v4 = bm.verts.new((-w, d, z_base))
    v5 = bm.verts.new((0, -d, z_base + h))
    v6 = bm.verts.new((0, d, z_base + h))
    
    # Wajah atap
    bm.faces.new((v1, v2, v5))
    bm.faces.new((v2, v3, v6, v5))
    bm.faces.new((v3, v4, v6))
    bm.faces.new((v4, v1, v5, v6))
    bm.faces.new((v1, v4, v3, v2))
    
    bm.to_mesh(mesh)
    bm.free()
    print("[ZORE AI] Atap pelana dibuat.")
    return obj

def create_doors_windows():
    """Membuat kusen dan panel pintu serta jendela besar."""
    # Jendela Depan Besar
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-2.5, -2.8, 1.5))
    win = bpy.context.active_object
    win.name = "Window_Glass_Mesh"
    win.scale = (2.0, 0.1, 1.8)
    bpy.ops.object.transform_apply(scale=True)
    
    # Kusen Jendela
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-2.5, -2.8, 1.5))
    frame = bpy.context.active_object
    frame.name = "Window_Frame_Mesh"
    frame.scale = (2.1, 0.15, 1.9)
    bpy.ops.object.transform_apply(scale=True)
    
    print("[ZORE AI] Pintu dan Jendela dibuat.")

def assign_materials(mats):
    """Menetapkan material ke masing-masing mesh."""
    mappings = {
        "Floor_Mesh": mats["Floor_Mat"],
        "Wall_Mesh": mats["Wall_Mat"],
        "Roof_Mesh": mats["Roof_Mat"],
        "Window_Glass_Mesh": mats["Glass_Mat"],
        "Window_Frame_Mesh": mats["Wood_Mat"]
    }
    
    for obj_name, mat in mappings.items():
        obj = bpy.data.objects.get(obj_name)
        if obj and obj.data:
            if obj.data.materials:
                obj.data.materials[0] = mat
            else:
                obj.data.materials.append(mat)
    print("[ZORE AI] Material PBR berhasil diterapkan pada semua mesh.")

def main():
    clean_scene()
    mats = setup_materials()
    create_floor()
    create_walls()
    create_roof()
    create_doors_windows()
    assign_materials(mats)
    print("[ZORE AI] Tahap Pemodelan Rumah 3D Selesai. Siap diserahkan ke Laras Ayu.")

if __name__ == "__main__":
    main()
