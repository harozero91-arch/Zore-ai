"""Build an auditable Blender structural shell for ZORE Premium Campus.

Run:
  blender --background --factory-startup --python scripts/blender_build_zore_premium_campus.py -- --out artifacts/zore-premium-campus

This is an authoring/audit artifact. It does not replace the live Babylon.js scene.
"""
import argparse
import json
import os
import sys

import bpy
import bmesh
from mathutils import Vector


def arguments():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="artifacts/zore-premium-campus")
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)


def material(name, color, roughness=0.72, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    principled = mat.node_tree.nodes.get("Principled BSDF")
    principled.inputs["Base Color"].default_value = (*color, 1.0)
    principled.inputs["Roughness"].default_value = roughness
    principled.inputs["Metallic"].default_value = metallic
    return mat


def cube(name, dimensions, location, mat, collection):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for col in list(obj.users_collection):
        col.objects.unlink(obj)
    collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def boolean_opening(wall, opening_id, dimensions, location, cutter_collection):
    cutter = cube(opening_id + "__CUTTER", dimensions, location, None, cutter_collection)
    cutter.display_type = "WIRE"
    cutter.hide_render = True
    modifier = wall.modifiers.new("Boolean_" + opening_id, "BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.solver = "EXACT"
    modifier.object = cutter
    bpy.context.view_layer.objects.active = wall
    wall.select_set(True)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def mesh_audit(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    non_manifold = sum(1 for edge in bm.edges if not edge.is_manifold)
    loose = sum(1 for vertex in bm.verts if not vertex.link_edges)
    bm.free()
    return {
        "object": obj.name,
        "vertices": len(obj.data.vertices),
        "polygons": len(obj.data.polygons),
        "nonManifoldEdges": non_manifold,
        "looseVertices": loose,
        "passed": non_manifold == 0 and loose == 0,
    }



def build_wing_interiors(shell, concrete, oak, glass_frame, brass):
    """Build four enclosed, connected work wings around the central hub."""
    wing_specs = [
        ("Studio_2D", -23, -15, -1, -1),
        ("Studio_3D", 23, -15, 1, -1),
        ("Engineering", 23, 15, 1, 1),
        ("Research_QA", -23, 15, -1, 1),
    ]
    # Low internal partitions define each wing while preserving its central-hub door.
    for wing_name, cx, cz, sx, sz in wing_specs:
        boundary_z = -5 if sz < 0 else 5
        partition = cube(wing_name + "_Hub_Partition", (26.0, 3.5, 0.28),
                         (cx, 1.75, boundary_z), concrete, shell)
        boolean_opening(partition, wing_name + "_Hub_Door",
                        (3.2, 3.0, 0.8), (cx, 1.5, boundary_z),
                        bpy.data.collections.get("ZORE_Campus_Boolean_Cutters"))
        # A translucent upper band makes the partition legible without closing sightlines.
        cube(wing_name + "_Glazed_Transom", (26.0, 1.0, 0.12),
             (cx, 4.0, boundary_z), glass_frame, shell)
        cube(wing_name + "_Ceiling_Panel", (23.0, 0.24, 18.0),
             (cx, 8.55, cz), concrete, shell)
        # Warm perimeter lighting and a restrained central ceiling fixture.
        bpy.ops.object.light_add(type="AREA", location=(cx, 7.95, cz))
        light = bpy.context.object
        light.name = wing_name + "_Ceiling_Light"
        light.data.energy = 1800
        light.data.shape = "RECTANGLE"
        light.data.size = 8
        light.data.size_y = 5
        light.rotation_euler = (0, 0, 0)
        for col in list(light.users_collection):
            col.objects.unlink(light)
        bpy.data.collections["ZORE_Campus_Review_Setup"].objects.link(light)

        # Three functional workstations per wing, with a chair and monitor at each desk.
        for index, offset in enumerate((-6.0, 0.0, 6.0), start=1):
            desk_x = cx + offset
            desk_z = cz + (4.0 if sz < 0 else -4.0)
            cube(f"{wing_name}_Desk_{index}_Top", (2.0, 0.14, 0.9),
                 (desk_x, 1.05, desk_z), oak, shell)
            for leg_x in (-0.82, 0.82):
                for leg_z in (-0.32, 0.32):
                    cube(f"{wing_name}_Desk_{index}_Leg",
                         (0.10, 0.95, 0.10),
                         (desk_x + leg_x, 0.52, desk_z + leg_z),
                         glass_frame, shell)
            cube(f"{wing_name}_Desk_{index}_Monitor", (0.95, 0.58, 0.10),
                 (desk_x, 1.55, desk_z - (0.30 if sz < 0 else -0.30)),
                 glass_frame, shell)
            cube(f"{wing_name}_Desk_{index}_Screen", (0.82, 0.44, 0.025),
                 (desk_x, 1.56, desk_z - (0.245 if sz < 0 else -0.245)),
                 brass, shell)
            chair_z = desk_z + (1.25 if sz < 0 else -1.25)
            cube(f"{wing_name}_Chair_{index}_Seat", (0.58, 0.16, 0.58),
                 (desk_x, 0.78, chair_z), glass_frame, shell)
            cube(f"{wing_name}_Chair_{index}_Back", (0.58, 0.72, 0.14),
                 (desk_x, 1.16, chair_z + (0.22 if sz < 0 else -0.22)),
                 glass_frame, shell)
            cube(f"{wing_name}_Chair_{index}_Pedestal", (0.12, 0.62, 0.12),
                 (desk_x, 0.40, chair_z), brass, shell)

        # A shared discussion table and four seats near the outer side of each wing.
        meeting_z = cz + (-7.0 if sz < 0 else 7.0)
        cube(wing_name + "_Collaboration_Table", (3.2, 0.14, 1.4),
             (cx, 0.92, meeting_z), oak, shell)
        for seat_offset in (-1.0, 1.0):
            cube(wing_name + "_Collaboration_Seat", (0.62, 0.16, 0.62),
                 (cx + seat_offset, 0.48, meeting_z + (1.25 if sz < 0 else -1.25)),
                 glass_frame, shell)


def add_camera_and_lights(scene, collection):
    bpy.ops.object.camera_add(location=(94, 78, 92))
    camera = bpy.context.object
    camera.name = "ZORE_Campus_Audit_Camera"
    direction = Vector((0, 1.5, 0)) - camera.location
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 42
    scene.camera = camera
    for col in list(camera.users_collection):
        col.objects.unlink(camera)
    collection.objects.link(camera)

    # Broad architectural lights aimed at the campus; avoid the former dark, mis-aimed setup.
    bpy.ops.object.light_add(type="AREA", location=(-12, 78, 18))
    key = bpy.context.object
    key.name = "ZORE_Campus_Soft_Key"
    key.data.energy = 26000
    key.data.shape = "DISK"
    key.data.size = 62
    key.rotation_euler = (Vector((0, 0, 0)) - key.location).to_track_quat("-Z", "Y").to_euler()
    for col in list(key.users_collection):
        col.objects.unlink(key)
    collection.objects.link(key)

    bpy.ops.object.light_add(type="AREA", location=(52, 42, -38))
    fill = bpy.context.object
    fill.name = "ZORE_Campus_Interior_Fill"
    fill.data.energy = 14500
    fill.data.shape = "DISK"
    fill.data.size = 48
    fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).to_track_quat("-Z", "Y").to_euler()
    for col in list(fill.users_collection):
        col.objects.unlink(fill)
    collection.objects.link(fill)

    world = bpy.data.worlds.new("ZORE_Campus_Review_World") if not bpy.data.worlds else bpy.data.worlds[0]
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.32, 0.36, 0.42, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.65
    scene.view_settings.view_transform = "AgX"


def render_review_views(scene, camera, out_dir):
    views = [
        ("corner-northwest", (-88, 76, -88), (0, 1.0, 0)),
        ("corner-northeast", (88, 76, -88), (0, 1.0, 0)),
        ("corner-southeast", (88, 76, 88), (0, 1.0, 0)),
        ("corner-southwest", (-88, 76, 88), (0, 1.0, 0)),
        # Ceiling views are captured from inside the Studio 2D wing, looking at
        # the actual underside. The previous high-altitude cameras looked down.
        ("center-up", (-23, 1.2, -15), (-23, 12.0, -15)),
        ("ceiling-oblique-west", (-31, 2.0, -15), (-23, 8.55, -15)),
        ("ceiling-oblique-east", (-15, 2.0, -15), (-23, 8.55, -15)),
    ]
    original_path = scene.render.filepath
    original_resolution = (scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage)
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    camera.data.lens = 30
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 118
    for name, position, target in views:
        camera.location = position
        direction = Vector(target) - camera.location
        camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.camera = camera
        scene.render.filepath = os.path.join(out_dir, name + ".png")
        bpy.ops.render.render(write_still=True)
    scene.render.filepath = original_path
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = original_resolution


def main():
    args = arguments()
    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    available_engines = {item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items}
    scene.render.engine = next((name for name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH") if name in available_engines), "BLENDER_WORKBENCH")
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100

    shell = bpy.data.collections.new("ZORE_Campus_Structural_Shell")
    cutters = bpy.data.collections.new("ZORE_Campus_Boolean_Cutters")
    review = bpy.data.collections.new("ZORE_Campus_Review_Setup")
    scene.collection.children.link(shell)
    scene.collection.children.link(cutters)
    scene.collection.children.link(review)

    concrete = material("Warm limestone substrate", (0.72, 0.69, 0.62), 0.86)
    oak = material("Natural oak floor", (0.38, 0.23, 0.12), 0.62)
    glass_frame = material("Dark architectural frame", (0.045, 0.055, 0.055), 0.38, 0.42)
    brass = material("Champagne brass detail", (0.48, 0.34, 0.16), 0.32, 0.68)

    cube("HQ_Foundation_78x60", (78, 0.55, 60), (0, -0.62, 0), concrete, shell)
    cube("HQ_Floor_74x56", (74, 0.16, 56), (0, -0.27, 0), oak, shell)

    # Exterior perimeter. D-01 is subtracted from the continuous south wall.
    north = cube("HQ_North_Exterior_Wall", (76, 9, 0.8), (0, 4.25, -27.6), concrete, shell)
    south = cube("HQ_South_Exterior_Wall__D01", (76, 9, 0.8), (0, 4.25, 27.6), concrete, shell)
    west = cube("HQ_West_Exterior_Wall", (0.8, 9, 56), (-37.6, 4.25, 0), concrete, shell)
    east = cube("HQ_East_Exterior_Wall", (0.8, 9, 56), (37.6, 4.25, 0), concrete, shell)
    boolean_opening(south, "D-01-main-south-arrival", (4.8, 3.2, 1.4), (0, 1.6, 27.6), cutters)

    # Four inward-facing wing interfaces. These are real 3D apertures, not trim overlays.
    wing_walls = [
        ("D-02-northwest-wing", -11, -8, -24.5, -5.5),
        ("D-03-northeast-wing", 11, -8, -24.5, -5.5),
        ("D-04-southeast-wing", 11, 8, 5.5, 24.5),
        ("D-05-southwest-wing", -11, 8, 5.5, 24.5),
    ]
    for opening_id, x, center_z, z_start, z_end in wing_walls:
        wall = cube(opening_id + "__WALL", (0.28, 3.5, z_end - z_start), (x, 1.75, (z_start + z_end) / 2), concrete, shell)
        boolean_opening(wall, opening_id, (0.8, 3.0, 3.2), (x, 1.5, center_z), cutters)

    # Light architectural surrounds are additive dressing after structural cuts.
    cube("D01_South_Entrance_Threshold", (4.8, 0.08, 1.1), (0, -0.23, 27.6), brass, shell)
    for opening_id, x, center_z, _, _ in wing_walls:
        for z in (center_z - 1.6, center_z + 1.6):
            cube(opening_id + "_Jamb", (0.16, 3.0, 0.16), (x, 1.5, z), glass_frame, shell)
        cube(opening_id + "_Header", (0.16, 0.16, 3.36), (x, 3.08, center_z), brass, shell)

    build_wing_interiors(shell, concrete, oak, glass_frame, brass)

    add_camera_and_lights(scene, review)
    camera = next(obj for obj in review.objects if obj.type == "CAMERA")
    bpy.context.view_layer.update()

    structural = [
        obj for obj in shell.objects
        if obj.type == "MESH"
        and ("wall" in obj.name.lower() or "partition" in obj.name.lower())
    ]
    audits = [mesh_audit(obj) for obj in structural]
    report = {
        "schema": "zore.premium-campus.blender-audit.v1",
        "roomId": "zore-premium-campus-hq",
        "units": "meters",
        "openings": [
            {"id": "D-01-main-south-arrival", "width": 4.8, "height": 3.2, "wall": "south exterior"},
            {"id": "D-02-northwest-wing", "width": 3.2, "height": 3.0, "wall": "x=-11"},
            {"id": "D-03-northeast-wing", "width": 3.2, "height": 3.0, "wall": "x=11"},
            {"id": "D-04-southeast-wing", "width": 3.2, "height": 3.0, "wall": "x=11"},
            {"id": "D-05-southwest-wing", "width": 3.2, "height": 3.0, "wall": "x=-11"},
        ],
        "meshAudit": audits,
        "allStructuralWallsManifold": all(item["passed"] for item in audits),
        "auditCoverage": {
            "exteriorAndWingWalls": sum("wall" in item["object"].lower() for item in audits),
            "hubPartitions": sum("partition" in item["object"].lower() for item in audits),
            "note": "Includes all four Boolean-cut hub partitions as well as perimeter and wing-interface walls."
        },
        "wingInteriors": {"count": 4, "workstations": 12, "collaborationTables": 4, "ceilings": 4},
        "limitations": [
            "This deliverable includes the four wing interiors and basic workstations, but is not yet a fully dressed final campus.",
            "It is not yet integrated into Babylon.js and does not prove employee navigation or Android runtime behavior.",
            "Human Form approval remains required after visual and runtime review."
        ]
    }
    with open(os.path.join(out_dir, "geometry-audit.json"), "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)

    render_review_views(scene, camera, out_dir)

    blend_path = os.path.join(out_dir, "zore-premium-campus-structural.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in shell.objects:
        if obj.type == "MESH":
            obj.select_set(True)
    bpy.context.view_layer.objects.active = next((o for o in shell.objects if o.type == "MESH"), None)
    glb_path = os.path.join(out_dir, "zore-premium-campus-structural.glb")
    # Fail loudly if Blender's bundled Python cannot load the exporter dependency.
    system_packages = "/usr/lib/python3/dist-packages"
    if os.path.isdir(system_packages) and system_packages not in sys.path:
        sys.path.append(system_packages)
    import numpy  # noqa: F401
    bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", use_selection=True)
    if not os.path.isfile(glb_path) or os.path.getsize(glb_path) < 1024:
        raise RuntimeError("GLB export did not produce a valid non-empty file")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
