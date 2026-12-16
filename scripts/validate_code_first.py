#!/usr/bin/env python3
"""ZORE code-first validator for 2D/3D/web source deliverables."""
import ast, html.parser, json, struct, subprocess, sys, xml.etree.ElementTree as ET
from pathlib import Path
root=Path(sys.argv[1] if len(sys.argv)>1 else ".").resolve()
checks=[]; files=[]
class HTMLCheck(html.parser.HTMLParser): pass
for p in sorted(root.rglob("*")):
    if not p.is_file() or p.name in {"BUILD-INFO.txt","CODE-FIRST-TEST-REPORT.json"}: continue
    if any(x in {".git","node_modules"} for x in p.parts): continue
    rel=p.relative_to(root).as_posix(); files.append({"path":rel,"bytes":p.stat().st_size})
    try:
        ext=p.suffix.lower()
        if ext==".json": json.loads(p.read_text(encoding="utf-8")); checks.append({"file":rel,"test":"json-parse","status":"passed"})
        elif ext==".svg": ET.parse(p); checks.append({"file":rel,"test":"svg-xml-parse","status":"passed"})
        elif ext in {".html",".htm"}:
            h=HTMLCheck(); h.feed(p.read_text(encoding="utf-8")); h.close(); checks.append({"file":rel,"test":"html-parse","status":"passed"})
        elif ext in {".js",".mjs",".cjs"}:
            subprocess.run(["node","--check",str(p)],check=True,capture_output=True,text=True,timeout=30); checks.append({"file":rel,"test":"javascript-syntax","status":"passed"})
        elif ext==".py":
            ast.parse(p.read_text(encoding="utf-8"),filename=rel); checks.append({"file":rel,"test":"python-ast-parse","status":"passed"})
        elif ext==".glb":
            b=p.read_bytes()
            if len(b)<20: raise ValueError("GLB truncated")
            magic,ver,total=struct.unpack_from("<4sII",b,0)
            if magic!=b"glTF" or ver!=2 or total!=len(b): raise ValueError("Invalid GLB header")
            n,kind=struct.unpack_from("<II",b,12)
            if kind!=0x4E4F534A or 20+n>len(b): raise ValueError("Invalid GLB JSON chunk")
            doc=json.loads(b[20:20+n].decode("utf-8").rstrip(" \\t\\r\\n\\0"))
            if not doc.get("nodes") or not doc.get("meshes"): raise ValueError("GLB missing nodes/meshes")
            checks.append({"file":rel,"test":"glb-structure","status":"passed","meshes":len(doc["meshes"]),"nodes":len(doc["nodes"])})
    except Exception as e: checks.append({"file":rel,"test":"source-validation","status":"failed","error":str(e)[:1000]})
if not files: raise SystemExit("No source files found")
failed=[x for x in checks if x["status"]=="failed"]
report={"schema":"zore.code-first-test-report.v1","status":"failed" if failed else "passed","mode":"code-first","blender_required":False,"blender_status":"not_required","files":files,"checks":checks,"limitations":["Static syntax/structure validation is not a visual browser render.","Blender is optional unless a task explicitly requires it."]}
(root/"CODE-FIRST-TEST-REPORT.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\\n",encoding="utf-8")
print(json.dumps(report,indent=2,ensure_ascii=False))
if failed: raise SystemExit(1)
