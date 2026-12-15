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

def create_material(name, color, roughness=0.5):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    
    node_principled = nodes.new(type='ShaderNodeBsdfPrincipled')
    node_principled.inputs["Base Color"].default_value = color
    node_principled.inputs["Roughness"].default_value = roughness
    
    node_output = nodes.new(type='ShaderNodeOutputMaterial')
    links.new(node_principled.outputs["BSDF"], node_output.inputs["Surface"])
    return mat

def build_terrain_and_site():
    # Site 1000m2 (e.g., 25m x 40m)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    site = bpy.context.active_object
    site.name = "ZORE_Site_1000m2"
    mat_site = create_material("Mat_Grass", (0.1, 0.35, 0.15, 1.0), roughness=0.8)
    site.data.materials.append(mat_site)
    
    # Foundation
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.1))
    found = bpy.context.active_object
    found.name = "ZORE_Foundation"
    found.scale = (14, 10, 0.2)
    mat_found = create_material("Mat_Concrete", (0.7, 0.7, 0.7, 1.0), roughness=0.4)
    found.data.materials.append(mat_found)

def build_walls_and_rooms():
    # Exterior and Interior Walls for 3 Bedrooms Tropical House
    wall_mat = create_material("Mat_Wall_White", (0.92, 0.92, 0.88, 1.0), roughness=0.6)
    
    # Main perimeter walls
    walls_data = [
        (0, -5, 1.5, 14, 0.3, 3),
        (0, 5, 1.5, 14, 0.3, 3),
        (-7, 0, 1.5, 0.3, 10, 3),
        (7, 0, 1.5, 0.3, 10, 3),
        # Internal partitions
        (0, 1, 1.5, 0.2, 8, 3),
        (-3.5, 0, 1.5, 7, 0.2, 3)
    ]
    
    for i, (x, y, z, sx, sy, sz) in enumerate(walls_data):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
        wall = bpy.context.active_object
        wall.name = f"ZORE_Wall_{i+1}"
        wall.scale = (sx, sy, sz)
        wall.data.materials.append(wall_mat)

def setup_camera_and_lighting():
    # Sun Light
    bpy.ops.object.light_add(type='SUN', location=(15, -20, 25))
    sun = bpy.context.active_object
    sun.name = "ZORE_Architectural_Sun"
    sun.data.energy = 5.0
    
    # Isometric Camera
    bpy.ops.object.camera_add(location=(25, -25, 22))
    cam = bpy.context.active_object
    cam.name = "ZORE_Isometric_Camera"
    cam.rotation_euler = (math.radians(50), math.radians(0), math.radians(45))
    bpy.context.scene.camera = cam

def main():
    clear_scene()
    build_terrain_and_site()
    build_walls_and_rooms()
    setup_camera_and_lighting()
    print("ZORE AI: Blender Procedural Generation for Tropical House 1000m2 completed successfully.")

if __name__ == "__main__":
    main()
