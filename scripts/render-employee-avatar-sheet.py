import bpy, math, os
from pathlib import Path
from mathutils import Vector

root = Path(os.environ.get("ZORE_MODEL_DIR", "public/models/employees"))
out = Path(os.environ.get("ZORE_PREVIEW_DIR", "output/avatar-previews"))
out.mkdir(parents=True, exist_ok=True)

def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

def add_area_light(name, location, energy, size):
    bpy.ops.object.light_add(type="AREA", location=location)
    light=bpy.context.object
    light.name=name
    light.data.energy=energy
    light.data.shape="DISK"
    light.data.size=size
    return light

for index in range(1,13):
    clear_scene()
    path=root / f"employee-{index:02d}.glb"
    if not path.exists():
        raise RuntimeError(f"Missing GLB: {path}")
    bpy.ops.import_scene.gltf(filepath=str(path))
    meshes=[obj for obj in bpy.context.scene.objects if obj.type=="MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh imported from {path.name}")
    corners=[obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    minimum=Vector((min(v.x for v in corners),min(v.y for v in corners),min(v.z for v in corners)))
    maximum=Vector((max(v.x for v in corners),max(v.y for v in corners),max(v.z for v in corners)))
    center=(minimum+maximum)*0.5
    dims=maximum-minimum
    bpy.context.scene.frame_set(1)
    bpy.ops.object.camera_add(location=(center.x+dims.x*1.25+0.1,center.y-dims.y*2.8-0.2,center.z+dims.z*0.55))
    camera=bpy.context.object
    camera.name="ZORE_AUDIT_CAMERA"
    camera.rotation_euler=(center-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.type="ORTHO"
    camera.data.ortho_scale=max(dims.x,dims.z)*1.55
    bpy.context.scene.camera=camera
    add_area_light("ZORE_KEY",center+Vector((2.5,-3.5,3.5)),650,4.0)
    add_area_light("ZORE_FILL",center+Vector((-3.0,-1.0,1.8)),320,3.5)
    add_area_light("ZORE_RIM",center+Vector((0.5,2.5,2.8)),450,3.0)
    scene=bpy.context.scene
    engine_ids={item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items}\n    scene.render.engine="BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engine_ids else ("BLENDER_EEVEE" if "BLENDER_EEVEE" in engine_ids else "CYCLES")
    scene.render.resolution_x=512
    scene.render.resolution_y=512
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="PNG"
    scene.render.film_transparent=False
    if scene.world is None:
        scene.world=bpy.data.worlds.new("ZORE_AUDIT_WORLD")
    scene.world.use_nodes=True
    background=scene.world.node_tree.nodes.get("Background")
    if background:
        background.inputs["Color"].default_value=(0.035,0.055,0.085,1)
        background.inputs["Strength"].default_value=0.7
    scene.view_settings.view_transform="Standard"
    scene.view_settings.look="Medium High Contrast"
    scene.render.filepath=str(out/f"employee-{index:02d}.png")
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED employee-{index:02d}.glb meshes={len(meshes)} dimensions={tuple(round(v,3) for v in dims)}")
