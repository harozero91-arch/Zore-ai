"""
Blender Python Script: Aero-Mesh Urban Runner 3D Model Generator
Author: Maya Kusuma (AI 3D Modeler & Technical Artist, ZORE AI)
Description: Skrip generator otomatis untuk membuat hierarki mesh sepatu 3D (11 komponen), material Principled BSDF dengan PBR tokens, UV mapping, dan struktur koleksi yang siap diekspor ke glTF/GLB untuk Web Three.js.
"""

import bpy
import math

def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for block in bpy.data.meshes:
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for material in bpy.data.materials:
        if material.users == 0:
            bpy.data.materials.remove(material)

def create_pbr_material(name, base_color, roughness, metallic):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    
    # Clear default nodes
    for node in nodes:
        nodes.remove(node)
        
    output_node = nodes.new(type='ShaderNodeOutputMaterial')
    output_node.location = (400, 0)
    
    principled = nodes.new(type='ShaderNodeBsdfPrincipled')
    principled.location = (0, 0)
    principled.inputs['Base Color'].default_value = base_color
    principled.inputs['Roughness'].default_value = roughness
    principled.inputs['Metallic'].default_value = metallic
    
    links.new(principled.outputs['BSDF'], output_node.inputs['Surface'])
    return mat

def build_shoe_model():
    # PBR Color Tokens
    col_off_white = (0.96, 0.96, 0.96, 1.0)
    col_carbon = (0.07, 0.07, 0.07, 1.0)
    col_cyan = (0.0, 0.94, 1.0, 1.0)
    
    # Create Materials
    mat_knit = create_pbr_material("Mat_Upper_Knit", col_off_white, 0.8, 0.0)
    mat_outsole = create_pbr_material("Mat_Outsole", col_carbon, 0.6, 0.1)
    mat_midsole = create_pbr_material(
        "Mat_Midsole", col_off_white, 0.4, 0.0
    )
    mat_overlay = create_pbr_material(
        "Mat_Overlay", col_cyan, 0.3, 0.2
    )
    mat_accent = create_pbr_material(
        "Mat_Accent", col_cyan, 0.2, 0.3
    )

    # Mesh Hierarchy Components
    components = {
        "outsole": (mat_outsole, (0, 0, 0), (2.95, 1.05, 0.15)),
        "midsole": (mat_midsole, (0, 0, 0.18), (2.90, 1.02, 0.30)),
        "insole": (mat_knit, (0, 0, 0.28), (2.85, 0.98, 0.05)),
        "upper_knit": (mat_knit, (0, 0, 0.55), (2.80, 0.95, 0.60)),
        "toe_cap": (mat_outsole, (1.0, 0, 0.50), (0.80, 0.90, 0.40)),
        "heel_counter": (mat_outsole, (-1.0, 0, 0.55), (0.75, 0.92, 0.50)),
        "collar": (mat_knit, (-0.6, 0, 0.90), (0.90, 0.88, 0.20)),
        "tongue": (mat_knit, (0.4, 0, 0.85), (0.70, 0.60, 0.45)),
        "eyelets_lacing": (mat_accent, (0.3, 0, 0.75), (0.80, 0.85, 0.25)),
        "overlays": (mat_overlay, (0.1, 0, 0.60), (2.75, 0.96, 0.35)),
        "logo_zore": (mat_accent, (0.8, 0.48, 0.65), (0.30, 0.20, 0.05)),
    }

    collection = bpy.data.collections.new("AeroMeshUrbanRunner")
    bpy.context.scene.collection.children.link(collection)

    for name, (mat, loc, scale) in components.items():
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        
        # Assign Material
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
            
        # Link to collection and unlink from default scene collection
        collection.objects.link(obj)
        bpy.context.scene.collection.objects.unlink(obj)

if __name__ == "__main__":
    clear_scene()
    build_shoe_model()
    print("Aero-Mesh Urban Runner 3D hierarchy and PBR materials successfully generated via script.")
