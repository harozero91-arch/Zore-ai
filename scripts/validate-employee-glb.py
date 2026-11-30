#!/usr/bin/env python3
"""Inspect GLB container and glTF scene metadata for ZORE AI employee avatars."""
import json, pathlib, struct, sys

ROOT = pathlib.Path("public/models/employees")
files = sorted(ROOT.glob("employee-*.glb"))
if len(files) != 12:
    print(f"ERROR: expected 12 employee GLBs, found {len(files)}")
    sys.exit(1)

rows=[]
errors=[]
for path in files:
    data=path.read_bytes()
    if len(data)<20:
        errors.append(f"{path.name}: file too small")
        continue
    magic, version, total_length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or total_length != len(data):
        errors.append(f"{path.name}: invalid GLB header/version/length")
        continue
    offset=12
    document=None
    while offset+8 <= len(data):
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        chunk=data[offset:offset+chunk_len]
        if len(chunk)!=chunk_len:
            errors.append(f"{path.name}: truncated GLB chunk")
            break
        if chunk_type == 0x4E4F534A:
            try: document=json.loads(chunk.decode("utf-8").rstrip(" \\0"))
            except Exception as exc: errors.append(f"{path.name}: invalid glTF JSON: {exc}")
            break
        offset += chunk_len
    if document is None:
        errors.append(f"{path.name}: missing JSON chunk")
        continue
    meshes=document.get("meshes",[])
    primitives=sum(len(mesh.get("primitives",[])) for mesh in meshes)
    morph_targets=sum(len(primitive.get("targets",[])) for mesh in meshes for primitive in mesh.get("primitives",[]))
    skins=document.get("skins",[])
    skin_joints=sum(len(skin.get("joints",[])) for skin in skins)
    animations=document.get("animations",[])
    nodes=document.get("nodes",[])
    if not meshes or primitives==0:
        errors.append(f"{path.name}: no renderable mesh primitives")
    animation_names=[item.get('name',f'animation-{i+1}') for i,item in enumerate(animations)]
    channel_count=sum(len(item.get('channels',[])) for item in animations)
    joint_names=sorted({nodes[j].get("name",f"node-{j}") for skin in skins for j in skin.get("joints",[]) if j < len(nodes)})
    animated_nodes=sorted({channel.get("target",{}).get("node") for item in animations for channel in item.get("channels",[]) if isinstance(channel.get("target",{}).get("node"),int)})
    animated_node_names=sorted({nodes[j].get("name",f"node-{j}") for j in animated_nodes if j < len(nodes)})
    rows.append((path.name,len(data),len(nodes),len(meshes),primitives,len(skins),skin_joints,morph_targets,len(animations),channel_count,', '.join(animation_names),', '.join(joint_names),', '.join(animated_node_names)))
print("| Employee GLB | Size (bytes) | Nodes | Meshes | Primitives | Skins | Joints | Morph targets | Animations | Channels | Clip names | Joint names | Animated node names |")
print("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|")
for row in rows:
    print("| "+" | ".join(map(str,row))+" |")
print()
print(f"VALID={len(rows)} / 12")
print(f"RIGGED={sum(r[5]>0 for r in rows)} / 12")
print(f"ANIMATED={sum(r[8]>0 for r in rows)} / 12")
for row in rows:
    if row[5]==0 or row[8]==0:
        print(f"WARNING: {row[0]} skins={row[5]} animations={row[8]} morph_targets={row[7]}")
for error in errors: print("ERROR:",error)
if errors: sys.exit(1)
