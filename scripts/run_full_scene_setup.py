#!/usr/bin/env python3
"""
ZORE AI — Full Blender scene setup
==================================

Prepare a complete, reusable Blender scene from an existing .blend or GLB asset.
The script is deliberately non-destructive: it never deletes source objects or
overwrites the input asset. It configures a real-time Eevee scene, world lighting,
a studio key/fill/rim light rig, a ground plane, an overview camera, output settings,
and optional GLB export.

Run from a terminal:
  blender --background --python scripts/run_full_scene_setup.py -- --input public/models/zore-office.glb
  blender --background --python scripts/run_full_scene_setup.py -- --input scene.blend --output build/zore-scene.blend
  blender --background --python scripts/run_full_scene_setup.py -- --input office.glb --render

Arguments after "--" are parsed by this script. Blender itself must be installed.
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from pathlib import Path
from typing import Iterable, Optional, Sequence, Tuple

try:
    import bpy
    from mathutils import Vector
except ImportError as exc:  # Makes accidental execution with system Python clear.
    raise SystemExit(
        "This script must run inside Blender's Python environment. "
        "Use: blender --background --python scripts/run_full_scene_setup.py -- --help"
    ) from exc


SCRIPT_VERSION = "1.0.0"
DEFAULT_RENDER_RESOLUTION = (1920, 1080)
DEFAULT_FPS = 24


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    """Parse arguments supplied after Blender's '--' separator."""
    raw = list(argv)
    if "--" in raw:
        raw = raw[raw.index("--") + 1:]
    parser = argparse.ArgumentParser(description="Build a polished ZORE AI Blender scene.")
    parser.add_argument("--input", required=True, help="Input .blend or .glb/.gltf scene asset.")
    parser.add_argument("--output", default="build/zore-full-scene.blend", help="Output .blend path.")
    parser.add_argument("--export-glb", default="", help="Optional destination for an exported GLB.")
    parser.add_argument("--render", action="store_true", help="Render one still image after setup.")
    parser.add_argument("--render-output", default="build/zore-scene-preview.png", help="Still render path.")
    parser.add_argument("--resolution-x", type=int, default=DEFAULT_RENDER_RESOLUTION[0])
    parser.add_argument("--resolution-y", type=int, default=DEFAULT_RENDER_RESOLUTION[1])
    parser.add_argument("--fps", type=int, default=DEFAULT_FPS)
    parser.add_argument("--samples", type=int, default=32, help="Eevee render samples.")
    parser.add_argument("--ground-size", type=float, default=80.0)
    parser.add_argument("--camera-margin", type=float, default=1.22)
    parser.add_argument("--no-ground", action="store_true", help="Do not add a ground plane.")
    parser.add_argument("--no-lights", action="store_true", help="Do not add the studio light rig.")
    parser.add_argument("--keep-camera", action="store_true", help="Keep an existing active camera.")
    parser.add_argument("--collection", default="ZORE Scene Setup", help="Collection for generated setup objects.")
    return parser.parse_args(raw)


def ensure_parent(path: Path) -> None:
    """Create the parent folder for an output path."""
    path.parent.mkdir(parents=True, exist_ok=True)


def get_or_create_collection(name: str) -> bpy.types.Collection:
    """Return a named scene collection, linking it to the active scene if needed."""
    collection = bpy.data.collections.get(name)
    if collection is None:
        collection = bpy.data.collections.new(name)
    if collection.name not in {item.name for item in bpy.context.scene.collection.children}:
        bpy.context.scene.collection.children.link(collection)
    return collection


def move_to_collection(obj: bpy.types.Object, collection: bpy.types.Collection) -> None:
    """Link generated object to the setup collection without removing other links."""
    if collection.objects.get(obj.name) is None:
        collection.objects.link(obj)


def set_active_object(obj: bpy.types.Object) -> None:
    """Set an object active safely in background mode."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def import_asset(input_path: Path) -> None:
    """Import GLB/glTF assets; .blend files are already loaded by Blender."""
    suffix = input_path.suffix.lower()
    if suffix in {".glb", ".gltf"}:
        before = set(bpy.data.objects.keys())
        bpy.ops.import_scene.gltf(filepath=str(input_path))
        after = set(bpy.data.objects.keys())
        imported = sorted(after - before)
        print(f"[ZORE] Imported {len(imported)} objects from {input_path.name}")
    elif suffix == ".blend":
        print(f"[ZORE] Using currently opened Blender project for {input_path.name}")
    else:
        raise ValueError(f"Unsupported input format: {suffix}. Use .blend, .glb, or .gltf.")


def scene_bounds(objects: Iterable[bpy.types.Object]) -> Tuple[Vector, Vector]:
    """Calculate world-space bounds for visible mesh/empty objects."""
    points = []
    for obj in objects:
        if obj.type not in {"MESH", "EMPTY", "CURVE", "FONT", "SURFACE"}:
            continue
        try:
            points.extend(obj.matrix_world @ Vector(corner) for corner in obj.bound_box)
        except Exception:
            continue
    if not points:
        return Vector((-5.0, -2.0, -5.0)), Vector((5.0, 8.0, 5.0))
    minimum = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    maximum = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    return minimum, maximum


def aim_at(obj: bpy.types.Object, target: Vector) -> None:
    """Point an object local -Z axis toward target with Y as up."""
    direction = target - obj.location
    if direction.length > 0:
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def make_material(name: str, color: Tuple[float, float, float, float], roughness: float = 0.82) -> bpy.types.Material:
    """Create or update a simple Principled BSDF material."""
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    material.diffuse_color = color
    material.use_nodes = True
    principled = material.node_tree.nodes.get("Principled BSDF")
    if principled:
        principled.inputs["Base Color"].default_value = color
        principled.inputs["Roughness"].default_value = roughness
    return material


def add_ground(collection: bpy.types.Collection, center: Vector, size: float) -> bpy.types.Object:
    """Add a neutral matte floor below the imported scene."""
    floor_z = center.z
    bpy.ops.mesh.primitive_plane_add(size=size, location=(center.x, center.y, floor_z))
    floor = bpy.context.object
    floor.name = "ZORE_Ground_Plane"
    floor.data.materials.append(make_material("ZORE_Matte_Warm_Grey", (0.19, 0.205, 0.22, 1.0)))
    move_to_collection(floor, collection)
    return floor


def add_area_light(
    collection: bpy.types.Collection,
    name: str,
    location: Vector,
    target: Vector,
    energy: float,
    size: float,
    color: Tuple[float, float, float],
) -> bpy.types.Object:
    """Create a soft area light and point it at the scene center."""
    data = bpy.data.lights.new(name=name, type="AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    light = bpy.data.objects.new(name, data)
    collection.objects.link(light)
    light.location = location
    aim_at(light, target)
    return light


def add_studio_lighting(collection: bpy.types.Collection, center: Vector, radius: float) -> None:
    """Build key, fill, and rim lights for clear, non-flat scene presentation."""
    scale = max(radius, 5.0)
    add_area_light(
        collection, "ZORE_Key_Light",
        center + Vector((0.0, -1.6 * scale, 2.0 * scale)), center,
        2600.0, 1.1 * scale, (1.0, 0.82, 0.66),
    )
    add_area_light(
        collection, "ZORE_Fill_Light",
        center + Vector((-1.8 * scale, 0.6 * scale, 1.2 * scale)), center,
        1500.0, 1.3 * scale, (0.62, 0.78, 1.0),
    )
    add_area_light(
        collection, "ZORE_Rim_Light",
        center + Vector((1.5 * scale, 1.8 * scale, 1.7 * scale)), center,
        2100.0, 1.0 * scale, (1.0, 0.91, 0.76),
    )


def add_overview_camera(
    collection: bpy.types.Collection,
    center: Vector,
    radius: float,
    margin: float,
) -> bpy.types.Object:
    """Create an elevated three-quarter overview camera."""
    data = bpy.data.cameras.new("ZORE_Overview_Camera")
    camera = bpy.data.objects.new("ZORE_Overview_Camera", data)
    collection.objects.link(camera)
    distance = max(radius * 2.5 * margin, 12.0)
    camera.location = center + Vector((distance, -distance * 1.25, distance * 0.88))
    camera.data.lens = 42
    camera.data.clip_start = 0.1
    camera.data.clip_end = max(1000.0, distance * 20.0)
    aim_at(camera, center)
    return camera


def configure_world(scene: bpy.types.Scene) -> None:
    """Set a soft neutral world background with moderate ambient strength."""
    world = scene.world or bpy.data.worlds.new("ZORE_World")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    if background:
        background.inputs["Color"].default_value = (0.22, 0.25, 0.30, 1.0)
        background.inputs["Strength"].default_value = 0.45
    world.color = (0.22, 0.25, 0.30)


def configure_render(scene: bpy.types.Scene, args: argparse.Namespace) -> None:
    """Configure deterministic Eevee render settings suitable for CPU machines."""
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except Exception:
        scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = max(320, args.resolution_x)
    scene.render.resolution_y = max(240, args.resolution_y)
    scene.render.resolution_percentage = 100
    scene.render.fps = max(1, args.fps)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = False
    scene.render.filepath = str(Path(args.render_output).resolve())
    scene.render.use_file_extension = True
    if hasattr(scene, "eevee"):
        try:
            scene.eevee.taa_render_samples = max(8, args.samples)
        except Exception:
            pass
    scene.view_settings.view_transform = "AgX"
    scene.render.image_settings.color_depth = "8"


def export_glb(destination: Path) -> None:
    """Export the complete current scene to GLB when requested."""
    ensure_parent(destination)
    bpy.ops.export_scene.gltf(
        filepath=str(destination),
        export_format="GLB",
        use_selection=False,
        export_apply=False,
        export_animations=True,
    )
    print(f"[ZORE] GLB exported: {destination}")


def main() -> int:
    args = parse_args(sys.argv)
    input_path = Path(args.input).expanduser().resolve()
    if not input_path.exists():
        print(f"[ZORE][ERROR] Input asset not found: {input_path}", file=sys.stderr)
        return 2

    print(f"[ZORE] Full scene setup v{SCRIPT_VERSION}")
    print(f"[ZORE] Blender version: {bpy.app.version_string}")
    import_asset(input_path)

    scene = bpy.context.scene
    setup_collection = get_or_create_collection(args.collection)
    scene_objects = list(scene.objects)
    minimum, maximum = scene_bounds(scene_objects)
    center = Vector(((minimum.x + maximum.x) * 0.5, (minimum.y + maximum.y) * 0.5, minimum.z))
    extent = maximum - minimum
    radius = max(extent.x, extent.y, extent.z, 5.0)

    if not args.no_ground:
        add_ground(setup_collection, center, args.ground_size)

    if not args.no_lights:
        add_studio_lighting(setup_collection, center, radius)

    if not (args.keep_camera and scene.camera):
        scene.camera = add_overview_camera(setup_collection, center, radius, args.camera_margin)

    configure_world(scene)
    configure_render(scene, args)

    # Keep animation data intact; this script only prepares the presentation scene.
    scene.frame_start = 1
    scene.frame_end = max(scene.frame_end, 24)
    scene.render.fps = max(1, args.fps)
    scene["zore_scene_setup_version"] = SCRIPT_VERSION
    scene["zore_scene_setup_source"] = str(input_path)

    output_path = Path(args.output).expanduser().resolve()
    ensure_parent(output_path)
    bpy.ops.wm.save_as_mainfile(filepath=str(output_path))
    print(f"[ZORE] Blender scene saved: {output_path}")

    if args.export_glb:
        export_glb(Path(args.export_glb).expanduser().resolve())

    if args.render:
        render_path = Path(args.render_output).expanduser().resolve()
        ensure_parent(render_path)
        scene.render.filepath = str(render_path)
        bpy.ops.render.render(write_still=True)
        print(f"[ZORE] Preview rendered: {render_path}")

    print(
        "[ZORE] SETUP_COMPLETE "
        f"objects={len(scene.objects)} "
        f"camera={scene.camera.name if scene.camera else 'none'} "
        f"engine={scene.render.engine}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
