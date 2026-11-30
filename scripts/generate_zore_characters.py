import bpy, math, os
from mathutils import Vector

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "models", "employees"))
os.makedirs(OUT, exist_ok=True)

PALETTES = [
    ("#277DA1", "#E8B65D", "#28212B", "#EFC4A2"),
    ("#8C5BB4", "#F0C5D5", "#4A3026", "#DCA98B"),
    ("#D17B45", "#F3D9B5", "#332A25", "#B97858"),
    ("#3C927E", "#A9E5D7", "#B8BDC8", "#EFC6A4"),
    ("#B34F69", "#F2C5A7", "#7B4B38", "#C58B6D"),
    ("#6579BD", "#D9E3FF", "#252B3A", "#E5B99A"),
    ("#B29A45", "#F5E7B5", "#29212D", "#F1C7A7"),
    ("#4D899C", "#C7EDF2", "#4A3026", "#DBA889"),
    ("#956A54", "#E8CFB4", "#332A25", "#B97858"),
    ("#5A9B68", "#D7F0D8", "#252B3A", "#EFC6A4"),
    ("#9A668E", "#F2D3EA", "#7B4B38", "#C58B6D"),
    ("#567CAA", "#D2E8F8", "#29212D", "#E5B99A"),
]
def hexcol(value):
    value=value.lstrip("#")
    return tuple(int(value[i:i+2],16)/255 for i in (0,2,4))+(1,)

def material(name, color, metallic=0.0, rough=0.42):
    m=bpy.data.materials.new(name); m.diffuse_color=hexcol(color)
    m.use_nodes=True; bs=m.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value=hexcol(color)
    bs.inputs["Metallic"].default_value=metallic
    bs.inputs["Roughness"].default_value=rough
    return m

def add_bone(arm, name, head, tail, parent=None):
    b=arm.data.edit_bones.new(name); b.head=head; b.tail=tail
    if parent: b.parent=arm.data.edit_bones[parent]
    return b

def bind(obj, arm, bone):
    obj.parent=arm
    group=obj.vertex_groups.new(name=bone)
    group.add(list(range(len(obj.data.vertices))),1.0,"REPLACE")
    mod=obj.modifiers.new("ZORE Character Rig","ARMATURE"); mod.object=arm
    obj.matrix_parent_inverse=arm.matrix_world.inverted()

def make_mesh(name, kind, location, scale, mat, arm, bone, bevel=0.0):
    if kind=="UV":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, location=location)
    elif kind=="CYL":
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=1, depth=1, location=location)
    elif kind=="CUBE":
        bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    elif kind=="CONE":
        bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=1, radius2=0.35, depth=1, location=location)
    obj=bpy.context.object; obj.name=name; obj.scale=scale; obj.data.materials.append(mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel and kind=="CUBE":
        mod=obj.modifiers.new("Soft premium edges","BEVEL"); mod.width=bevel; mod.segments=3
        obj.modifiers.new("Weighted corner normals","WEIGHTED_NORMAL")
    bind(obj,arm,bone); return obj

def create_character(idx):
    for obj in list(bpy.data.objects): bpy.data.objects.remove(obj, do_unlink=True)
    shirt,accent,hair,skin=PALETTES[idx]
    cloth=material("Uniform",shirt,0.05,0.48); trim=material("Signature",accent,0.15,0.32)
    hairmat=material("Hair",hair,0,0.55); skinmat=material("Skin",skin,0,0.5)
    dark=material("Shoes and details","#202A39",0.08,0.38)
    eye=material("Eyes","#F8F4EA"); iris=material("Iris",["#405C78","#65415D","#48654A"][idx%3])
    bpy.ops.object.armature_add(enter_editmode=True, location=(0,0,0))
    arm=bpy.context.object; arm.name="ZORE_Rig_%02d"%(idx+1); arm.data.name=arm.name+"_Data"
    eb=arm.data.edit_bones; eb.remove(eb[0])
    add_bone(arm,"root",(0,0,0),(0,0,0.8))
    add_bone(arm,"spine",(0,0,0.65),(0,0,1.32),"root")
    add_bone(arm,"head",(0,0,1.28),(0,0,1.95),"spine")
    for side,sign in (("L",-1),("R",1)):
        add_bone(arm,"upper_arm."+side,(sign*.28,0,1.2),(sign*.48,0,.83),"spine")
        add_bone(arm,"forearm."+side,(sign*.48,0,.83),(sign*.52,0,.56),"upper_arm."+side)
        add_bone(arm,"thigh."+side,(sign*.14,0,.62),(sign*.15,0,.32),"root")
        add_bone(arm,"shin."+side,(sign*.15,0,.32),(sign*.15,0,.08),"thigh."+side)
    # Give the head bone a deterministic local frame: its local Z axis points
    # toward the face (-Y). This avoids Blender's default bone roll differing
    # from the face/animation axes when the rig is exported to glTF.
    eb["head"].align_roll(Vector((0,-1,0)))
    bpy.ops.object.mode_set(mode="OBJECT")
    # front of face is -Y; all shapes are weighted to their corresponding bones.
    make_mesh("Torso","UV",(0,0,.96),(.34,.23,.48),cloth,arm,"spine")
    make_mesh("Neck","CYL",(0,0,1.34),(.095,.095,.15),skinmat,arm,"head")
    make_mesh("Head","UV",(0,-.015,1.62),(.29,.27,.34),skinmat,arm,"head")
    make_mesh("Hair cap","UV",(0,.005,1.86),(.305,.28,.17),hairmat,arm,"head")
    style=idx%6
    if style in (0,2,4):
        for j in range(3 if style==2 else 1):
            make_mesh("Hair lock","UV",(-.12+j*.12,-.245,1.77),(.13,.07,.13),hairmat,arm,"head")
    elif style==1:
        make_mesh("Side hair","UV",(.27,0,1.64),(.09,.24,.27),hairmat,arm,"head")
    elif style==3:
        make_mesh("Hair bun","UV",(0,.22,1.98),(.14,.14,.15),hairmat,arm,"head")
    else:
        make_mesh("Hair crest","CUBE",(0,0,2.0),(.38,.23,.10),hairmat,arm,"head",.045)
    for side,sign in (("L",-1),("R",1)):
        make_mesh("Eye white","UV",(sign*.115,-.252,1.66),(.055,.025,.065),eye,arm,"head")
        make_mesh("Iris","UV",(sign*.115,-.276,1.66),(.026,.014,.035),iris,arm,"head")
        make_mesh("Brow","CUBE",(sign*.115,-.255,1.755),(.11,.025,.025),hairmat,arm,"head",.01)
        make_mesh("Arm","UV",(sign*.39,-.005,.99),(.13,.14,.34),cloth,arm,"upper_arm."+side)
        make_mesh("Hand","UV",(sign*.52,-.01,.56),(.09,.09,.10),skinmat,arm,"forearm."+side)
        make_mesh("Leg","UV",(sign*.15,0,.32),(.14,.16,.34),dark,arm,"thigh."+side)
        make_mesh("Shoe","CUBE",(sign*.15,-.07,.075),(.19,.32,.13),dark,arm,"shin."+side,.04)
    make_mesh("Mouth","UV",(0,-.274,1.52),(.07,.018,.018),dark,arm,"head")
    make_mesh("Collar","CUBE",(0,-.205,1.28),(.25,.055,.09),trim,arm,"spine",.025)
    make_mesh("Badge","CUBE",(.20,-.245,1.08),(.085,.025,.12),trim,arm,"spine",.012)
    if idx%3==0:
        make_mesh("Tie","CONE",(0,-.25,1.06),(.07,.035,.23),trim,arm,"spine")
    elif idx%3==1:
        make_mesh("Scarf","CUBE",(0,-.24,1.24),(.32,.07,.07),trim,arm,"spine",.025)
    if idx%4==0:
        for side,sign in (("L",-1),("R",1)):
            make_mesh("Glasses rim","CYL",(sign*.115,-.285,1.66),(.078,.022,.075),trim,arm,"head")
    # Rig actions: simple loopable idle, walk and expressive talking gestures.
    arm.animation_data_create()
    def action(name, frames):
        act=bpy.data.actions.new(name); arm.animation_data.action=act
        for bone_name,rotations in frames.items():
            pb=arm.pose.bones[bone_name]
            for frame,xyz in rotations:
                pb.rotation_mode="XYZ"; pb.rotation_euler=xyz
                pb.keyframe_insert(data_path="rotation_euler",frame=frame,group=bone_name)
        # Blender 5.x uses layered/slotted Actions; avoid legacy Action.fcurves.
        # Keyframes retain Blender's default smooth interpolation.
        act.use_fake_user=True
        return act
    action("Idle",{
      "spine":[(1,(0,0,0)),(16,(.025,0,0)),(32,(0,0,0))],
      "head":[(1,(0,0,0)),(16,(0,.035,0)),(32,(0,0,0))]})
    action("Walk",{
      "thigh.L":[(1,(-.48,0,0)),(9,(.48,0,0)),(17,(-.48,0,0))],
      "thigh.R":[(1,(.48,0,0)),(9,(-.48,0,0)),(17,(.48,0,0))],
      "upper_arm.L":[(1,(.30,0,0)),(9,(-.30,0,0)),(17,(.30,0,0))],
      "upper_arm.R":[(1,(-.30,0,0)),(9,(.30,0,0)),(17,(-.30,0,0))]})
    action("Talk",{
      "spine":[(1,(0,0,0)),(8,(0,0,.045)),(16,(0,0,0))],
      "head":[(1,(0,0,0)),(8,(.06,0,0)),(16,(0,0,0))],
      "upper_arm.R":[(1,(0,0,0)),(8,(0,0,-.42)),(16,(0,0,0))]})
    # Export each employee as a self-contained GLB with rig and actions.
    bpy.ops.object.select_all(action="SELECT")
    path=os.path.join(OUT,"employee-%02d.glb"%(idx+1))
    bpy.ops.export_scene.gltf(filepath=path,export_format="GLB",use_selection=True,
        export_animations=True,export_skins=True,export_apply=False,
        export_yup=True,export_materials="EXPORT")
    print("EXPORTED",path)

for i in range(12): create_character(i)
print("ZORE_CHARACTER_EXPORT_COMPLETE",OUT)
