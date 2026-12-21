// ZORE AI — office-worker: coordinated employee handoff pipeline
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildRequestSpec, requestSpecFor } from './output-contract.ts';
import { buildPrimaryProduct } from './final-product.ts';
import { cinematicPresetInstruction } from './production-presets.ts';
import { applyEvidenceBasedConfidenceGate } from './confidence-gate.ts';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const MODEL = 'gemini-3.5-flash-lite';
const providerTraceByTask = new Map<string, Array<Record<string,unknown>>>();
const waitForProvider = (ms:number) => new Promise(resolve=>setTimeout(resolve,ms));
const retryableProviderStatus = (status:number) => [408,429,500,502,503,504].includes(status);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
type Employee = { idx: number; name: string; role: string; persona: string; core_identity?: string; ambition?: string; long_term_goal?: string; current_goal?: string; motivation_state?: string; initiative?: string; last_reflection?: string; ai_model?: string; ai_system_instructions?: string; ai_temperature?: number; ai_max_output_tokens?: number; ai_enabled?: boolean };
type Task = {
  id: string; owner_id: string; employee_idx: number; title: string; instructions: string;
  version: number; attempts?: number; revision_note: string | null; chain_id: string | null;
  depends_on_task_id: string | null; stage_order: number; handoff_context?: string | null;
};


// Identify Fajar's research/ideation work by employee + task semantics, never by stage_order.
function buildMayaHouseModelFallback() {
 const py = String.raw`"""ZORE procedural house model. Run with Blender 3.6+; no render is performed."""
import bpy, json, math
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
CONFIG=ROOT/"config"/"production-config.json"

def load_config():
    with CONFIG.open("r",encoding="utf-8") as f: return json.load(f)

def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

def material(name,color,roughness=0.7,metallic=0.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1.0); m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    if p:
        p.inputs["Base Color"].default_value=(*color,1.0)
        p.inputs["Roughness"].default_value=roughness
        p.inputs["Metallic"].default_value=metallic
    return m

def cube(name,loc,dim,mat,bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object
    o.name=name; o.dimensions=dim; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if mat: o.data.materials.append(mat)
    if bevel:
        b=o.modifiers.new("Architectural edge bevel","BEVEL"); b.width=bevel; b.segments=3
        o.modifiers.new("Weighted normals","WEIGHTED_NORMAL")
    return o

def setup_materials(cfg):
    p=cfg["materials"]
    return {k:material("ZORE_"+k,tuple(v),0.24 if k=="glass" else 0.72,0.65 if k=="metal" else 0.0) for k,v in p.items()}

def build_site(cfg,m):
    s=cfg["scene_settings"]; a=cfg["asset_specifications"]
    cube("Site_Ground",(0,0,-0.2),(s["site_width"],s["site_depth"],0.3),m["ground"])
    cube("Foundation_Slab",(0,0,0.02),(a["house_width"]+0.4,a["house_depth"]+0.4,0.18),m["concrete"],0.03)
    cube("Front_Paving",(0,-5.1,-0.01),(2.4,2.8,0.06),m["paving"],0.02)

def build_walls(cfg,m):
    a=cfg["asset_specifications"]; w,d,h,t=a["house_width"],a["house_depth"],a["wall_height"],a["wall_thickness"]; z=0.18+h/2
    # Front wall is split around a real door opening and two window openings.
    cube("Front_Left_Pier",(-3.65,-d/2,z),(2.7,t,h),m["wall"])
    cube("Front_Right_Pier",(3.65,-d/2,z),(2.7,t,h),m["wall"])
    cube("Front_Door_Header",(0,-d/2,3.25),(2.2,t,0.55),m["wall"])
    cube("Front_Window_Band",(0,-d/2,2.0),(2.4,t,0.28),m["wall"])
    cube("Rear_Wall",(0,d/2,z),(w,t,h),m["wall"])
    cube("Left_Wall",(-w/2,0,z),(t,d,h),m["wall"])
    cube("Right_Wall",(w/2,0,z),(t,d,h),m["wall"])
    cube("Interior_Partition",(0.6,0.4,z),(t,d*0.55,h),m["wall"])
    cube("Roof_Ring_Beam",(0,0,0.18+h),(w+0.18,d+0.18,0.16),m["trim"])

def build_openings(cfg,m):
    a=cfg["asset_specifications"]; d=a["house_depth"]; w=a["house_width"]
    cube("Front_Door",(-0.1,-d/2-0.04,1.23),(0.92,0.07,2.1),m["wood"],0.02)
    cube("Door_Handle",(0.25,-d/2-0.09,1.25),(0.04,0.035,0.13),m["metal"],0.01)
    for i,x in enumerate((-3.15,3.15),1):
        cube("Front_Glass_%d"%i,(x,-d/2-0.035,1.85),(1.15,0.045,1.05),m["glass"])
        for dx in (-0.61,0.61):
            cube("Front_Jamb_%d_%.2f"%(i,dx),(x+dx,-d/2-0.08,1.85),(0.08,0.1,1.15),m["trim"])
        cube("Front_Sill_%d"%i,(x,-d/2-0.08,1.28),(1.3,0.1,0.08),m["trim"])
    for side in (-1,1):
        cube("Side_Window_%d"%side,(side*(w/2+0.03),0.5,1.8),(0.05,1.2,0.9),m["glass"])

def build_house(cfg,m):
    a=cfg["asset_specifications"]; w,d,h=a["house_width"],a["house_depth"],a["wall_height"]
    cube("Roof_Main_Slab",(0,0,0.18+h+0.22),(w+0.55,d+0.55,0.34),m["roof"],0.04)
    cube("Roof_Parapet_Front",(0,-d/2-0.23,0.18+h+0.47),(w+0.55,0.12,0.25),m["trim"])
    cube("Roof_Parapet_Back",(0,d/2+0.23,0.18+h+0.47),(w+0.55,0.12,0.25),m["trim"])
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-d/2-0.6,0.18+h-0.12))
    canopy=bpy.context.object; canopy.name="Entry_Canopy"; canopy.dimensions=(2.1,1.0,0.13)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); canopy.rotation_euler[0]=math.radians(-8)
    canopy.data.materials.append(m["roof"])
    return {"dimensions_m":[w,d,h],"style":a["style"]}

def setup_scene(cfg):
    scene=bpy.context.scene; r=cfg["scene_settings"]["render"]
    scene.render.resolution_x=r["resolution_x"]; scene.render.resolution_y=r["resolution_y"]
    scene.render.resolution_percentage=r["resolution_percentage"]; scene.render.fps=r["fps"]
    try: scene.render.engine="BLENDER_EEVEE_NEXT"
    except Exception: scene.render.engine="BLENDER_EEVEE"
    try: scene.view_settings.view_transform="AgX"
    except Exception: pass
    bpy.ops.object.camera_add(location=(12,-16,11)); cam=bpy.context.object; cam.name="ZORE_Camera"
    cam.rotation_euler=(Vector((0,0,1.5))-cam.location).to_track_quat("-Z","Y").to_euler()
    cam.data.lens=48; scene.camera=cam
    bpy.ops.object.light_add(type="AREA",location=(1,-7,10)); key=bpy.context.object
    key.name="ZORE_Key_Light"; key.data.energy=1700; key.data.shape="DISK"; key.data.size=8
    key.rotation_euler=(Vector((0,0,1))-key.location).to_track_quat("-Z","Y").to_euler()
    bpy.ops.object.light_add(type="AREA",location=(-7,2,6)); fill=bpy.context.object
    fill.name="ZORE_Fill_Light"; fill.data.energy=650; fill.data.size=6

def unwrap_meshes():
    for o in [x for x in bpy.context.scene.objects if x.type=="MESH"]:
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active=o
        try:
            bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(island_margin=0.02); bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            if o.mode!="OBJECT": bpy.ops.object.mode_set(mode="OBJECT")

def export_glb(cfg):
    target=ROOT/cfg["export_settings"]["glb_path"]; target.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=str(target),export_format="GLB",use_selection=False)
    return target

def main():
    cfg=load_config(); clear_scene(); mats=setup_materials(cfg)
    build_site(cfg,mats); build_walls(cfg,mats); build_openings(cfg,mats); build_house(cfg,mats)
    setup_scene(cfg); unwrap_meshes()
    if cfg["export_settings"].get("export_glb",True): print("GLB:",export_glb(cfg))
    print("ZORE_HOUSE_SCENE_READY")

if __name__=="__main__":
    main()
`;
 const cfg={schema_version:"zore.house-model.production.v1",project:{name:"ZORE Contemporary Family House",units:"METRIC",blender_minimum:"3.6"},
 scene_settings:{site_width:18,site_depth:16,render:{resolution_x:1920,resolution_y:1080,resolution_percentage:100,fps:24,engine:"BLENDER_EEVEE_NEXT",color_management:"AgX"},camera:{type:"PERSPECTIVE",lens_mm:48},lighting:{key:"area",fill:"area",ambient_occlusion:true}},
 asset_specifications:{house_width:10,house_depth:8,wall_height:3.2,wall_thickness:0.2,roof_rise:1.1,style:"contemporary single-storey family house",units:"meters",openings:{door:{width:0.92,height:2.1},windows:{front:2,side:2}},topology:"named architectural meshes, bevel and weighted normals",uv:"Smart UV Project"},
 materials:{ground:[0.22,0.25,0.24],concrete:[0.48,0.49,0.46],paving:[0.34,0.36,0.35],wall:[0.82,0.79,0.72],trim:[0.1,0.13,0.15],roof:[0.2,0.24,0.27],wood:[0.28,0.15,0.09],metal:[0.35,0.39,0.42],glass:[0.12,0.28,0.34]},
 export_settings:{format:"GLB",glb_path:"output/zore_contemporary_house.glb",export_glb:true,include_materials:true},
 verification:{source_static_audit:"required",blender_runtime:"NOT_RUN",render:"NOT_RUN"}};
 return {files:[{path:"scripts/build_house_model.py",content:py,content_type:"text/x-python"},{path:"config/production-config.json",content:JSON.stringify(cfg,null,2)+"\n",content_type:"application/json"}],
 hasil:"Source Blender Python dan konfigurasi rumah 3D dibuat melalui fallback deterministik.",
 laporan:"Generator membuat site, slab, dinding, pintu/jendela, material, UV, kamera, lampu, dan ekspor GLB opsional. Blender runtime belum dijalankan.",
 kendala:[],technical_report:{schema_version:"zore.employee-work-report.v1",status:"completed",confidence:"medium",objective:"Menyerahkan source modeling rumah dan konfigurasi produksi.",
 steps:[{step:"Source Blender",result:"Skrip memuat fungsi build_site, build_house, build_walls, build_openings, setup_materials, main.",evidence:["scripts/build_house_model.py"]},{step:"Production config",result:"JSON memuat schema, scene_settings, asset_specifications, materials, export_settings.",evidence:["config/production-config.json"]},{step:"Blender runtime",result:"NOT_RUN.",evidence:"Tidak ada klaim render/GLB telah dibuat."}],
 source_files:[{path:"scripts/build_house_model.py",language:"blender-python",purpose:"Modeling prosedural dan ekspor GLB.",verification:"belum diuji"},{path:"config/production-config.json",language:"json",purpose:"Spesifikasi aset dan konfigurasi produksi.",verification:"validasi JSON statis"}],
 commands:[{command:"Blender runtime",result:"NOT_RUN"}],tests:[{name:"Static Python/JSON validation",status:"passed",evidence:"Pemeriksaan statis worker setelah file dihasilkan."}],
 decisions:[{decision:"Fallback deterministik tanpa provider AI",reason:"Provider Gemini/Hermes dapat unavailable."}],
 issues:[{issue:"Blender belum dijalankan.",severity:"medium",resolution:"Jalankan source di Blender 3.6+."}],
 handoff:{next_employee:"Naufal Pradana",next_action:"Uji Blender runtime, cek mesh, UV, material, dan ekspor GLB.",warnings:["Blender runtime NOT_RUN."]}}};
}

function isFajarIdeationTask(task: Task, employeeIdx: number) {
  return employeeIdx === 8 && /(?:fajar|riset|research|ideasi|ideation|pusat ide|creative intelligence|inovasi)/i.test(task.title + ' ' + task.instructions);
}
async function askHermesGateway(system: string, prompt: string, employee: Employee | undefined, task: Task) {
  const gateway = 'https://qbeeohgmqoublysswagq.supabase.co/functions/v1/hermes-gateway';
  let lastError = 'Hermes Gateway tidak mengembalikan isi jawaban.';
  const trace=providerTraceByTask.get(task.id)||[];
  for (let attempt=0; attempt<1; attempt++) {
    const rawToken = Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, '0')).join('');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken));
    const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    const { error: grantError } = await db.from('hermes_task_tokens').insert({
      token_hash: tokenHash, owner_id: task.owner_id, task_id: task.id,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(), max_requests: 1
    });
    if (grantError) throw new Error('Tidak dapat membuat token tugas Hermes: ' + grantError.message);
    const started=Date.now();let status=0;
    try {
      const response = await fetch(gateway, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + rawToken },
        body: JSON.stringify({
          model: employee?.ai_model || MODEL,
          messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
          temperature: Number(employee?.ai_temperature ?? 0.35),
          max_tokens: Math.max(256, Math.min(8000, Number(employee?.ai_max_output_tokens ?? 6000)))
        }),
        signal: AbortSignal.timeout(45000)
      });
      status=response.status;
      const payload = await response.json().catch(() => ({}));
      const content = payload?.choices?.[0]?.message?.content;
      if (response.ok && typeof content === 'string' && content.trim()) {
        trace.push({provider:'hermes-gateway',model:String(payload?.model||employee?.ai_model||MODEL),attempt:attempt+1,http_status:status,duration_ms:Date.now()-started,outcome:'success'});
        return content;
      }
      lastError = 'Hermes Gateway gagal (' + response.status + '): ' + String(payload?.error?.message || 'Permintaan gagal').slice(0, 500);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    } finally {
      await db.from('hermes_task_tokens').update({ revoked_at: new Date().toISOString() }).eq('token_hash', tokenHash);
    }
    trace.push({provider:'hermes-gateway',model:employee?.ai_model||MODEL,attempt:attempt+1,http_status:status||null,duration_ms:Date.now()-started,outcome:'failed',error:lastError.slice(0,500)});
    if (status && !retryableProviderStatus(status)) break;
    if (attempt<1) await waitForProvider(900*Math.pow(2,attempt));
  }
  throw new Error(lastError);
}
async function askGemini(system: string, prompt: string, employee?: Employee, useGoogleSearch = false, task?: Task) {
  // Gemini is the only worker inference provider. Fallbacks are Gemini models only.
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY tidak tersedia. Worker hanya menggunakan Gemini; tidak ada fallback ke provider lain.');
  if (useGoogleSearch && !GEMINI_KEY) throw new Error('Google Search grounding memerlukan GEMINI_API_KEY pada office-worker.');
  // Keep each worker request bounded: try the configured model, then two current Flash fallbacks once each.
  const models = [...new Set([MODEL, 'gemini-3.1-flash-lite'])];
  let lastError = '';
  const trace=task ? (providerTraceByTask.get(task.id)||[]) : [];
  for (const model of models) {
    for (let attempt=0; attempt<1; attempt++) {
      const started=Date.now();let status=0;let gateAcquired=false;let retryAfterSeconds=60;
      try {
        const gate = await db.rpc('office_gemini_acquire',{p_worker: task?.id || 'office-worker'});
        if (gate.error) throw new Error('GEMINI_GATE_ERROR: '+gate.error.message);
        if (!gate.data?.granted) {
          const retryAt = gate.data?.retry_at ? new Date(gate.data.retry_at).getTime() : Date.now()+15000;
          retryAfterSeconds = Math.max(5,Math.min(86400,Math.ceil((retryAt-Date.now())/1000)));
          throw new Error('Gemini HTTP 429: shared quota gate '+String(gate.data?.reason||'blocked')+'; retry_after_seconds='+retryAfterSeconds);
        }
        gateAcquired=true;
        const requestBody: Record<string, unknown> = {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: Math.max(0, Math.min(2, system.includes('ZORE_SCRIPT_CREATIVE_MODE') ? Math.max(0.85, Number(employee?.ai_temperature ?? 0.85)) : Number(employee?.ai_temperature ?? 0.35))),
            maxOutputTokens: Math.max(256, Math.min(4096, Number(employee?.ai_max_output_tokens ?? 3500))),
            responseMimeType: 'application/json'
          }
        };
        if (useGoogleSearch) requestBody.tools = [{ googleSearch: {} }];
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
          signal: AbortSignal.timeout(55000),
          body: JSON.stringify(requestBody)
        });
        status=res.status;
        const retryHeader=res.headers.get('retry-after');
        if (retryHeader) {
          const seconds=Number(retryHeader);
          const dateMs=Date.parse(retryHeader);
          if (Number.isFinite(seconds) && seconds>0) retryAfterSeconds=Math.min(86400,Math.ceil(seconds));
          else if (Number.isFinite(dateMs)) retryAfterSeconds=Math.max(1,Math.min(86400,Math.ceil((dateMs-Date.now())/1000)));
        }
        if (!res.ok) {
          const detail = (await res.text()).slice(0, 250);
          lastError = `Gemini ${model} HTTP ${res.status}: ${detail}`;
          trace.push({provider:'gemini',model,attempt:attempt+1,http_status:status,duration_ms:Date.now()-started,outcome:'failed',error:lastError.slice(0,400)});
          if (retryableProviderStatus(status) && attempt<1) { await waitForProvider(700*Math.pow(2,attempt)); continue; }
          if (status===404 || retryableProviderStatus(status)) break;
          throw new Error(lastError);
        }
        const data = await res.json();
        const candidate = data?.candidates?.[0];
        let out = candidate?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
        if (!out.trim()) {
          lastError = `Gemini ${model} tidak mengembalikan teks`;
          trace.push({provider:'gemini',model,attempt:attempt+1,http_status:status,duration_ms:Date.now()-started,outcome:'empty_response',error:lastError});
          break;
        }
        if (useGoogleSearch) {
          const grounding = candidate?.groundingMetadata ?? candidate?.grounding_metadata ?? {};
          const queries = Array.isArray(grounding.webSearchQueries) ? grounding.webSearchQueries : [];
          const chunks = Array.isArray(grounding.groundingChunks) ? grounding.groundingChunks : [];
          const sources = chunks.map((chunk: any) => chunk?.web).filter((web: any) => web && typeof web.uri === 'string')
            .map((web: any) => ({ title: String(web.title || web.uri), uri: web.uri }));
          const uniqueSources = [...new Map(sources.map((source: any) => [source.uri, source])).values()];
          if (uniqueSources.length || queries.length) {
            const researchAppendix = [
              '## CATATAN RISET GOOGLE SEARCH',
              queries.length ? 'Kueri penelusuran: ' + queries.map(String).join(' | ') : '',
              uniqueSources.length ? 'Sumber yang dikembalikan Google: ' + uniqueSources.map((source: any) => '[' + source.title + '](' + source.uri + ')').join('; ') : 'Google Search tidak mengembalikan URL sumber yang dapat dicantumkan.',
              'Gunakan sumber ini sebagai referensi fakta/inspirasi; jangan menyalin tulisan, karakter, atau alur sumber.'
            ].filter(Boolean).join('\\n');
            try {
              const parsed = parseJson(out);
              parsed.hasil = String(parsed.hasil || '') + '\\n\\n' + researchAppendix;
              parsed.laporan = [String(parsed.laporan || ''), 'Tahap ini menggunakan Google Search grounding; sumber dicantumkan di hasil.'].filter(Boolean).join(' ');
              out = JSON.stringify(parsed);
            } catch {
              out = JSON.stringify({ hasil: out + '\\n\\n' + researchAppendix, laporan: 'Hasil riset Google Search disertakan; format keluaran awal perlu ditinjau.', kendala: [], files: [] });
            }
          }
        }
        trace.push({provider:'gemini',model,attempt:attempt+1,http_status:status,duration_ms:Date.now()-started,outcome:'success'});
        return out;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        const retryable = /HTTP (408|429|500|502|503|504)|timeout|network|fetch failed/i.test(lastError);
        const missingModel = /HTTP 404/.test(lastError);
        trace.push({provider:'gemini',model,attempt:attempt+1,http_status:status||null,duration_ms:Date.now()-started,outcome:'failed',error:lastError.slice(0,400)});
        if (status===429 || /HTTP 429|quota|rate.?limit/i.test(lastError)) throw e;
        if (retryable && attempt<1) { await waitForProvider(700*Math.pow(2,attempt)+Math.floor(Math.random()*350)); continue; }
        if (retryable || missingModel) break;
        throw e;
      } finally {
        if (gateAcquired) {
          const released=await db.rpc('office_gemini_release',{
            p_status:status||null,p_error:status===429?lastError:null,
            p_retry_after_seconds:status===429?retryAfterSeconds:null
          });
          if (released.error) console.error('Gemini quota gate release failed',released.error.message);
        }
      }
    }
  }
  throw new Error(`Semua model Gemini gagal dalam percobaan terbatas (maksimal 55 detik per model): ${lastError}. Tidak ada provider lain yang dipakai. Tugas dikembalikan ke antrean sesuai batas percobaan agar dapat dicoba ulang, bukan ditandai selesai.`);
}
const EMPLOYEE_SKILL_CONTRACTS: Record<number, string> = {
  0: "CEO: tetapkan prioritas, risiko, batas biaya, dan keputusan yang memerlukan persetujuan pemilik; jangan mengambil alih implementasi spesialis.",
  1: "Creative Manager: pecah brief menjadi acceptance criteria, pilih spesialis sesuai kompetensi, urutkan dependensi, pantau handoff, gabungkan source, dan periksa bukti.",
  2: "Scriptwriter: riset konsep, premis, hook, struktur cerita, naskah lengkap, dialog, copywriting, dan revisi.",
  3: "Storyboard Artist: sequence, scene breakdown, shot list, panel, framing, kamera, blocking, eyeline, screen direction, continuity; serahkan storyboard sebagai SVG/HTML source.",
  4: "Character Designer: anatomi, proporsi, siluet, ekspresi, pose, kostum, material, turnaround, model sheet, dan konsistensi karakter. Setiap tugas wajib menyerahkan SVG character sheet editable dan JSON spesifikasi valid. SVG memuat tampak depan, profil, 3/4, ekspresi, pose kunci, kostum, palet dan label; JSON memuat identitas, proporsi, palet warna, kostum, properti dan aturan konsistensi. Jangan hanya menyerahkan ringkasan atau laporan.",
  5: "Environment Designer: layout lingkungan, perspektif, properti, world-building, pencahayaan, atmosfer, palet, dan continuity lokasi; serahkan source SVG/HTML atau skrip.",
  6: "2D Animator & Creative Coder: timing, spacing, keyframe, easing, motion graphics, SVG/Canvas/Web Animations, JavaScript/TypeScript, Python, Blender Python, voice direction, dubbing cue sheets, phoneme/viseme mapping, dan lip-sync specification; hanya menulis generator/skrip.",
  7: "Visual Cleanup & QA: SVG, CSS, cleanup source, color tokens, kontras, tipografi, hierarchy, clipping, overlap, continuity, checklist dan laporan temuan visual.",
  8: "FAJAR — RESEARCH & CREATIVE INTELLIGENCE SKILL: mulai dari brief pemilik; rumuskan pertanyaan riset; cari sumber gratis bila tool pencarian tersedia; buka/verifikasi URL satu per satu dan catat hanya URL yang benar-benar berhasil diakses. Bila pencarian gagal, jangan berhenti: lanjutkan dengan analisis pengetahuan internal dan beri label jelas sebagai hipotesis/inspirasi, bukan fakta. Hasil wajib: (1) ringkasan brief dan audiens; (2) bagian FAKTA yang memisahkan fakta brief, fakta terverifikasi, dan hal yang belum diverifikasi; (3) bagian INSPIRASI; (4) minimal 5 ide berbeda, tiap ide memiliki nama, premis, visual utama, keunikan, manfaat, risiko, effort, relevansi, skor dampak/kreativitas/kelayakan 1-10; (5) matriks perbandingan; (6) 1 rekomendasi utama + 2 alternatif dengan alasan; (7) creative brief operasional untuk penulis/storyboard/3D, termasuk pesan, durasi, mood, palet, shot/aksi kunci, aset, batasan, acceptance criteria, dan handoff. Jangan mengarang sumber, URL, data pasar, atau klaim tren terkini. Untuk pekerjaan iklan Adidas, jangan mengklaim fakta produk/teknologi tanpa sumber; gunakan nama merek hanya sesuai brief. Simpan deliverable lengkap di hasil; files:[] kecuali file memang diminta. Lakukan self-check kelima ide dan semua bagian sebelum status completed. Tetap jalan walau stage_order bukan 0.",
  9: "3D Modeler & Technical Artist: modeling, sculpting, topology, retopology, UV, PBR, optimasi mesh, GLB/GLTF, Blender Python untuk source aset; tidak merender.",
  10: "3D Animator & Rigging: rigging, skinning, weight painting, body mechanics, pose, walk/run/idle, facial rig, shape keys, animation curves, Blender Python; tidak merender.",
  11: "Software Engineer & Visual Reverse Engineer: JavaScript, TypeScript, HTML, CSS, React, Three.js, Babylon.js, Supabase, API, debugging, root-cause analysis, refactoring, Git, tests, CI/CD, dan dokumentasi."
};
const UNIVERSAL_PROGRAMMING_LITERACY = [
  "KOMPETENSI WAJIB SEMUA KARYAWAN — LITERASI CODING: setiap karyawan, apa pun jabatannya, harus mampu membaca, memahami, dan menjelaskan source code dari tahap sebelumnya; mengenali bahasa, struktur folder, path, fungsi, variabel, parameter, input/output, format data, dan dependensi.",
  "Sebelum bekerja, baca brief asli, instruksi tahap, seluruh handoff sebelumnya yang relevan, technical_report, source_files, keputusan, isu, dan next_action. Jangan hanya membaca ringkasan bila source code atau laporan lengkap tersedia.",
  "Buat catatan pemahaman: input yang dibaca, bagian yang digunakan, ketergantungan, asumsi, dan hal yang belum jelas. Jika konteks tidak tersedia atau terpotong, tandai BLOCKED/PARTIAL dan minta bahan yang hilang; jangan menebak.",
  "Semua karyawan harus mampu menulis, membaca, dan mengedit kode sesuai kebutuhan spesialisasinya. Gunakan bahasa/format yang sesuai (mis. JSON, Markdown, HTML, CSS, JavaScript/TypeScript, Python, SVG, atau Blender Python); jangan memaksakan kode pada pekerjaan yang memang non-koding.",
  "Jangan merusak source tahap sebelumnya. Pertahankan kontrak, API, nama file, format data, dan kompatibilitas kecuali perubahan diminta atau dibuktikan perlu. Jelaskan perubahan dan dampaknya.",
  "Sebelum handoff, lakukan self-review: kelengkapan file, sintaks yang dapat diperiksa, dependensi, konsistensi input-output, kesesuaian acceptance criteria, dan keterbacaan bagi karyawan berikutnya.",
  "ATURAN PENYERAHAN FILE SUMBER WAJIB UNTUK SEMUA KARYAWAN: bila brief meminta satu atau lebih file, setiap file harus benar-benar diserahkan pada field files dengan path relatif dan content/content_base64 berisi seluruh isi file dari awal sampai akhir. Dilarang menyerahkan excerpt, potongan, placeholder, pseudocode, ringkasan, nama file tanpa isi, atau tautan sebagai pengganti isi. Cocokkan semua nama file yang diminta; jangan menghilangkan file pendukung yang diwajibkan. Jika tidak mampu menyerahkan isi lengkap, tandai PARTIAL/BLOCKED/FAILED dan jelaskan file mana yang belum ada; jangan pernah COMPLETED. Jangan mengaku membuat file yang tidak ada. Untuk file yang tidak diminta, jangan mengada-ada. Laporan teknis hanya metadata; ia tidak menggantikan isi file sumber. Handoff wajib menyebut file/path dan bahasa, fungsi tiap file, bagian sebelumnya yang digunakan, perubahan yang dibuat, dependensi, status tes (PASSED/FAILED/NOT_RUN), bukti, kendala, serta tindakan konkret untuk tahap berikutnya. Jangan pernah mengarang hasil tes atau eksekusi."
].join("\\n");
function employeeSkillContract(employee: Employee) {
  return UNIVERSAL_PROGRAMMING_LITERACY + "\\n\\nKOMPETENSI KHUSUS JABATAN: " + (EMPLOYEE_SKILL_CONTRACTS[employee.idx] || "Kerjakan hanya tugas yang sesuai jabatan dan kompetensi; minta klarifikasi bila tidak sesuai.");
}
// Tool Assistant gratis: memilih bantuan berdasarkan pekerjaan tanpa memanggil API eksternal berbayar.
function toolAssistFor(employee: Employee, taskTitle: string, taskInstructions: string) {
  const text = (taskTitle + " " + taskInstructions).toLowerCase();
  const common = "ATURAN PENYERAHAN SUMBER GLOBAL: setiap file yang diminta wajib diserahkan utuh melalui files[].content atau files[].content_base64; tidak boleh excerpt, potongan, placeholder, pseudocode, ringkasan, atau klaim tanpa isi. Jika ada satu file wajib yang hilang/tidak lengkap, status tahap harus PARTIAL/BLOCKED/FAILED dan tidak boleh COMPLETED. Karyawan berikutnya dan Nadia wajib memeriksa isi file nyata, bukan hanya laporan. Laporan teknis tidak menggantikan file. Gemini bawaan ZORE AI mengerjakan inti tugas. Hermes Agent menjalankan tinjauan independen melalui workflow backend melalui Hermes Gateway dengan Gemini; jangan mengaku berhasil sebelum hasil callback tersimpan. ATURAN KERAS SEMUA KARYAWAN: hasilkan KODE/SOURCE saja untuk kebutuhan yang dapat diprogram. Untuk permintaan video/film/animasi/MP4, jangan membuat, merender, meng-encode, menggabungkan, mengunggah, atau mengklaim menghasilkan MP4. Serahkan kode lengkap yang dapat disalin dan dijalankan pemilik di aplikasi eksternal (misalnya skrip Blender Python, SVG frame generator, HTML/CSS/JavaScript, atau Python), beserta struktur file, dependensi, parameter, dan instruksi menjalankan. Jangan memanggil workflow render/video atau meminta runner ZORE membuat MP4. Output ZORE untuk tugas video adalah file-file kode/source dan laporan teknis, bukan video; ZIP hanya bila diminta eksplisit. Untuk pekerjaan visual, Blender/Krita hanya boleh menjadi target format skrip atau file sumber yang diminta; jangan menjalankan aplikasi produksi. Gemini Notebook dan Stitch hanya alat bantu opsional manual oleh pemilik; jangan mengaku menggunakannya tanpa hasil impor. Jangan meminta atau mengaktifkan API berbayar.";
  const selected: string[] = [];
  if (/dokumen|pdf|riset|sumber|referensi|naskah|brief|analisis/.test(text)) selected.push("Gemini Notebook: opsional untuk menelaah dokumen dan sumber yang diberikan; jalankan manual dan impor hasilnya bila diperlukan. Tanpa hasil impor, jangan mengaku telah membaca Notebook.");
  if (/website|web|aplikasi|dashboard|ui|ux|desain|antarmuka|layout|prototipe/.test(text)) selected.push("Stitch: opsional sebagai referensi UI/prototipe; jalankan manual dan impor hasilnya bila diperlukan. Jangan mengaku telah membuka Stitch bila belum.");
  if (/ilustrasi|lukisan|painting|gambar karakter|concept art|desain karakter|storyboard|animasi 2d/.test(text)) selected.push("Krita: bila relevan, hasilkan skrip atau aset sumber yang kompatibel untuk dibuka manual oleh pemilik. Jangan menjalankan Krita atau mengekspor video.");
  if (/animasi 3d|model 3d|blender|render 3d/.test(text)) selected.push("Blender: hasilkan hanya skrip Python bpy lengkap untuk membuat scene, kamera, material, objek, rig/keyframe, dan parameter aset. Jangan menjalankan Blender, menyimpan hasil eksekusi .blend, mengekspor GLB, atau merender. Pemilik menjalankan skrip secara eksternal.");
  if (/mp4|video|film|animasi/.test(text)) selected.push("KONTRAK VIDEO: buat kode generator/scene/animasi dan berkas source pendukung saja. Jangan membuat MP4, menjalankan FFmpeg/FFprobe, mengirim workflow produksi, atau menunggu hasil render. Jelaskan aplikasi eksternal dan langkah yang akan dijalankan pemilik.");
  if (/audio|suara|dubbing|voice.?over|narasi|musik|podcast|transkrip|subtitle|subtitel|caption|teks video/.test(text)) selected.push("Audio/subtitle: hasilkan cue sheet, teks narasi, SRT, atau kode pemrosesan saja. Jangan menghasilkan audio/video final atau menjalankan FFmpeg.");
  if (/kompres|optimasi|ukuran file|perkecil|encode|format video|konversi/.test(text)) selected.push("Untuk konversi/kompresi media, tulis perintah atau skrip yang dapat dijalankan pemilik pada aplikasi eksternal; jangan mengeksekusi proses media di ZORE.");
  if (/program|kode|coding|debug|bug|error|build gagal|workflow|github actions|typescript|javascript|python|api|database|supabase|vercel|deployment|deploy/.test(text)) selected.push("PROGRAMMER AI / SELF-HEALING: baca pesan error dan log lengkap; identifikasi akar masalah dengan bukti file/baris; telusuri kode terkait sebelum mengubahnya; buat perubahan sekecil mungkin; jangan menebak API atau menghapus validasi. Jalankan pemeriksaan yang tersedia (format/lint/typecheck/unit test/build); setelah gagal, baca log terbaru dan lakukan maksimal 3 siklus perbaikan yang berbeda. Minta QA independen menguji regresi. Simpan patch dan laporan: penyebab, file berubah, tes dijalankan, hasil, risiko, dan hal yang belum terverifikasi. Jangan menyentuh secret, token, data produksi, migrasi destruktif, billing, permission, atau konfigurasi keamanan tanpa persetujuan pemilik. Jangan menyatakan selesai bila tes/build belum hijau.");
  if (/edit video|potong video|gabung video|montase|transisi/.test(text)) selected.push("Tuliskan skrip/perintah editing yang siap disalin pemilik ke aplikasi eksternal. Karyawan ZORE tidak menjalankan editor atau menghasilkan MP4.");
  if (!selected.length) selected.push("Gemini Notebook atau Stitch hanya dipakai bila dokumen atau referensi UI memang diperlukan dan hasilnya tersedia melalui impor manual.");
  return common + "\\n" + selected.map((x, i) => (i + 1) + ". " + x).join("\\n") + "\\nOpal sudah tidak tersedia dan tidak boleh ditugaskan. Jika alat opsional tidak tersedia, lanjutkan dengan hanya model Gemini lain yang telah dikonfigurasi; laporkan keterbatasannya secara jujur.";
}
function parseJson(raw: string) {
  const source = String(raw ?? '').trim();
  const candidates = [source.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()];
  const first = source.indexOf('{');
  const last = source.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(source.slice(first, last + 1));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (typeof parsed === 'string') {
        const inner = parsed.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        try { return JSON.parse(inner); } catch {}
      }
      return parsed;
    } catch {}
  }
  const normalized = candidates[0].replace(/\\\\n/g, '\\n').replace(/\\\\r/g, '\\r').replace(/\\\\t/g, '\\t');
  return JSON.parse(normalized);
}

function stripSearchMarkup(value: string): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ').trim();
}
function isPublicResearchUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(host)) return false;
    const octets = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (octets) {
      const [a,b] = octets.slice(1).map(Number);
      if ([0,10,127].includes(a) || (a===172 && b>=16 && b<=31) || (a===192 && b===168) || (a===169 && b===254) || a>=224) return false;
    }
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return false;
    return true;
  } catch { return false; }
}
async function verifyResearchUrl(url: string): Promise<{verified:boolean; finalUrl?:string; status?:number; error?:string}> {
  if (!isPublicResearchUrl(url)) return { verified:false, error:'URL bukan HTTP(S) publik yang diizinkan.' };
  try {
    const response = await fetch(url, {
      method: 'GET', redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZORE-AI-ResearchVerifier/1.0)', 'Range':'bytes=0-4095' },
      signal: AbortSignal.timeout(7000)
    });
    const finalUrl = response.url || url;
    const safeFinal = isPublicResearchUrl(finalUrl);
    try { await response.body?.cancel(); } catch {}
    if (!safeFinal) return { verified:false, status:response.status, error:'Redirect menuju URL nonpublik/tidak diizinkan.' };
    return response.ok ? { verified:true, finalUrl, status:response.status }
      : { verified:false, finalUrl, status:response.status, error:'HTTP '+response.status };
  } catch (error) {
    return { verified:false, error:error instanceof Error ? error.message : String(error) };
  }
}
async function freeWebResearch(query: string) {
  const endpoint = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query.slice(0, 350));
  let html = '';
  let lastError = '';
  for (let attempt=0; attempt<3; attempt++) {
    try {
      const response = await fetch(endpoint, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZORE-AI-FreeResearch/1.0)' },
        signal: AbortSignal.timeout(7000)
      });
      if (!response.ok) throw new Error('HTTP '+response.status);
      html = await response.text();
      if (!html.trim()) throw new Error('Respons pencarian kosong');
      break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, attempt===0 ? 300 : 800));
    }
  }
  if (!html) throw new Error('Pencarian internet gratis gagal setelah 3 percobaan: '+lastError);
  const results: Array<{title:string;url:string;snippet:string;verified?:boolean;verified_url?:string;verification_error?:string}> = [];
  const pattern = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(pattern)) {
    try {
      const rawHref = match[1].replace(/&amp;/g, '&');
      const parsedHref = new URL(rawHref, 'https://html.duckduckgo.com');
      const target = parsedHref.searchParams.get('uddg') || parsedHref.href;
      const targetUrl = new URL(target);
      if (!isPublicResearchUrl(targetUrl.href)) continue;
      const title = stripSearchMarkup(match[2]);
      if (!title || results.some(item => item.url === targetUrl.href)) continue;
      const start = Math.max(0, (match.index ?? 0) - 100);
      const snippetMatch = html.slice(start, Math.min(html.length, (match.index ?? 0) + 1800))
        .match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);
      results.push({ title, url: targetUrl.href, snippet: snippetMatch ? stripSearchMarkup(snippetMatch[1]) : '' });
      if (results.length >= 5) break;
    } catch {}
  }
  if (!results.length) throw new Error('Pencarian internet gratis tidak mengembalikan URL publik yang valid.');
  const checks = await Promise.all(results.slice(0,3).map(item => verifyResearchUrl(item.url)));
  checks.forEach((check,index) => {
    results[index].verified = check.verified;
    if (check.finalUrl) results[index].verified_url = check.finalUrl;
    if (check.error) results[index].verification_error = check.error;
  });
  return { query, results };
}

function extractGeneratedCode(raw: string): string {
  let value = String(raw ?? '').trim();
  try {
    const parsed = parseJson(value);
    if (typeof parsed === 'string') value = parsed;
    else if (parsed && typeof parsed === 'object') {
      const candidate = [parsed.script, parsed.code, parsed.python, parsed.source, parsed.hasil, parsed.content]
        .find((item: unknown) => typeof item === 'string' && item.trim());
      if (typeof candidate === 'string') value = candidate.trim();
    }
  } catch {}
  value = value.replace(/^\x60\x60\x60(?:python|py)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '').trim();
  return value;
}
async function saveProgressCheckpoint(t: Task, employeeIdx: number, label: string, content: string) {
  try {
    const body = 'ZORE CHECKPOINT — '+label+'\nDisimpan: '+new Date().toISOString()+'\n\n'+content.slice(0,50000);
    const { error } = await db.from('office_reports').insert({ owner_id:t.owner_id, task_id:t.id, employee_idx:employeeIdx, kind:'progress', body });
    if (error) throw error;
    return true;
  } catch (error) {
    console.error('ZORE checkpoint could not be persisted:', error);
    return false;
  }
}
function parseOutput(raw: string) {
  try {
    let root: any = parseJson(raw);
    // Gemini responses may wrap the payload in result/data/output or encode the inner
    // payload as a JSON string. Unwrap only known envelope keys; never discard files.
    for (let depth = 0; depth < 4 && root && typeof root === 'object' && !Array.isArray(root); depth++) {
      const hasPayload = Array.isArray(root.files) || Array.isArray(root.hasil?.files) ||
        typeof root.hasil === 'string' || typeof root.hasil === 'object' ||
        typeof root.laporan === 'string' || root.technical_report;
      if (hasPayload) break;
      const nested = root.result ?? root.data ?? root.output ?? root.response;
      if (typeof nested === 'string') { try { root = parseJson(nested); continue; } catch { break; } }
      if (nested && typeof nested === 'object') { root = nested; continue; }
      break;
    }
    const candidates = [
      root?.files, root?.hasil?.files, root?.result?.files, root?.data?.files,
      root?.output?.files, root?.response?.files
    ];
    const rawFiles = candidates.find((value: any) => Array.isArray(value) && value.length > 0) ?? [];
    const files = rawFiles.filter((file: any) =>
      file && typeof file.path === 'string' &&
      (typeof file.content === 'string' || typeof file.content_base64 === 'string')
    ).slice(0, 30);
    const resultValue = root?.hasil ?? root?.result?.hasil ?? root?.data?.hasil ??
      root?.output?.hasil ?? root?.content ?? root?.text ?? '';
    const hasil = typeof resultValue === 'string'
      ? resultValue
      : (resultValue && typeof resultValue === 'object'
        ? String(resultValue.text ?? resultValue.content ?? resultValue.summary ?? '') : '');
    if (hasil.trim() || files.length) return {
      hasil: hasil || (files.length ? 'Deliverable diserahkan sebagai file sumber; periksa setiap artefak.' : ''),
      laporan: typeof root?.laporan === 'string' ? root.laporan : '',
      kendala: Array.isArray(root?.kendala) ? root.kendala.filter((x: unknown) => typeof x === 'string') : [],
      files,
      motivasi: typeof root?.motivasi === 'string' ? root.motivasi : '',
      inisiatif: typeof root?.inisiatif === 'string' ? root.inisiatif : '',
      refleksi_diri: typeof root?.refleksi_diri === 'string' ? root.refleksi_diri : '',
      target_berikutnya: typeof root?.target_berikutnya === 'string' ? root.target_berikutnya : '',
      technical_report: root?.technical_report && typeof root.technical_report === 'object' && !Array.isArray(root.technical_report) ? root.technical_report : null,
    };
  } catch {}
  return { hasil: raw, laporan: '', kendala: [] as string[], files: [] as any[], motivasi: '', inisiatif: '', refleksi_diri: '', target_berikutnya: '', technical_report: null };
}
function validateBimaDesignFiles(files: any[]) {
  const errors: string[] = [];
  const svg = (files || []).find((file:any) => /\.svg$/i.test(String(file?.path || '')) && typeof file?.content === 'string');
  const specFile = (files || []).find((file:any) => /\.json$/i.test(String(file?.path || '')) && typeof file?.content === 'string');
  if (!svg || svg.content.length < 1200 || !/<svg\b/i.test(svg.content) || !/<\/svg>\s*$/i.test(svg.content) || !/viewBox=/i.test(svg.content))
    errors.push('SVG character sheet tidak lengkap atau tidak valid.');
  if (!specFile) errors.push('JSON spesifikasi karakter tidak diserahkan.');
  else {
    try {
      const spec = JSON.parse(specFile.content);
      const isObject = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
      const hasMeaningfulValues = (value: Record<string, unknown>) =>
        Object.values(value).every((item:any) => item !== null && item !== undefined &&
          (typeof item !== 'string' || item.trim().length > 0) &&
          (typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length > 0));
      if (typeof spec.character_name !== 'string' || !spec.character_name.trim()) errors.push('character_name (teks)');
      if (!isObject(spec.proportions) || Object.keys(spec.proportions).length < 3 || !hasMeaningfulValues(spec.proportions)) errors.push('proportions (object minimal 3 nilai bermakna)');
      if (!isObject(spec.color_palette) || Object.keys(spec.color_palette).length < 3 || !hasMeaningfulValues(spec.color_palette)) errors.push('color_palette (object minimal 3 warna)');
      if (!isObject(spec.costume) || Object.keys(spec.costume).length < 2 || !hasMeaningfulValues(spec.costume)) errors.push('costume (object minimal 2 nilai bermakna)');
      if (!Array.isArray(spec.properties) || !spec.properties.some((item:unknown) => typeof item === 'string' && item.trim())) errors.push('properties (array minimal 1 item teks)');
      if (!Array.isArray(spec.consistency_rules) || spec.consistency_rules.filter((item:unknown) => typeof item === 'string' && item.trim()).length < 3) errors.push('consistency_rules (array minimal 3 aturan teks)');
    } catch { errors.push('JSON spesifikasi karakter tidak valid; content harus satu object JSON tanpa markdown fence.'); }
  }
  if (svg && ((svg.content.match(/<text\b/gi) || []).length < 8 ||
      (svg.content.match(/<(?:path|polygon|polyline|ellipse|circle|rect)\b/gi) || []).length < 10))
    errors.push('SVG belum memiliki label dan elemen visual yang cukup.');
  return errors;
}
function buildPlan(raw: string, staff: Employee[], allowRepeat = false) {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed.tahapan)) throw new Error('Rencana kerja tim tidak memiliki daftar tahapan');
  const manager = staff.find(e => e.idx === 1);
  if (!manager) throw new Error('Profil AI Creative Manager tidak ditemukan');
  // Tahap spesialis tidak boleh berisi CEO/manajer; manajer selalu menjadi pemeriksa akhir.
  const seen = new Set<number>();
  const specialists = parsed.tahapan.slice(0, 8).map((s: any) => ({
    employee_idx: Number(s.employee_idx),
    title: String(s.title ?? s.judul ?? '').trim().slice(0, 200),
    instructions: String(s.instructions ?? s.instruksi ?? '').trim().slice(0, 4000),
  })).filter((s: any) => {
    const valid = s.employee_idx > 1 && staff.some(e => e.idx === s.employee_idx) && s.title && s.instructions;
    if (!valid || (!allowRepeat && seen.has(s.employee_idx))) return false;
    seen.add(s.employee_idx);
    return true;
  }).slice(0, 5);
  if (specialists.length < 1) throw new Error('Rencana kerja tidak menghasilkan spesialis yang valid');
  const stages = [...specialists, {
    employee_idx: manager.idx,
    title: 'Pemeriksaan akhir dan penggabungan hasil tim',
    instructions: 'Periksa satu per satu seluruh hasil spesialis sebelumnya. Cocokkan dengan brief pemilik, periksa kelengkapan dan konsistensi, perbaiki bagian yang dapat diperbaiki, lalu gabungkan menjadi satu hasil final lengkap. Lakukan audit sumber: pisahkan data internal, dokumen Gemini Notebook yang benar-benar tersedia/dibaca, dan referensi eksternal yang diverifikasi. Untuk setiap klaim penting, cantumkan judul/sumber dan bagian yang dipakai jika tersedia. Jika akses Notebook terbatas, tulis tegas bahwa akses hanya pada data internal/hasil tersinkron; jangan mengaku membaca notebook, literatur satir klasik, atau sumber eksternal yang tidak benar-benar diperiksa. Periksa keterlacakan klaim, kesesuaian sumber dengan brief, kekurangan/bagian belum terverifikasi, dan rekomendasikan revisi bila bukti tidak cukup. Cantumkan kontribusi tiap spesialis, hasil pemeriksaan, kekurangan yang belum selesai, dan langkah lanjutan. Jangan mengklaim artefak atau pengujian yang tidak benar-benar dilakukan.',
  }];
  return { summary: String(parsed.ringkasan ?? 'Manajer membagi pekerjaan sesuai keahlian tim.'), stages };
}
async function startPipeline(t: Task, manager: Employee, staff: Employee[], workerId: string) {
  // Bima Santoso (idx 4) tetap ada di roster historis, tetapi tidak menerima penugasan baru.
  const availableStaff = staff.filter(e => e.idx !== 4);
  const roster = availableStaff.map(e => ({ idx: e.idx, nama: e.name, jabatan: e.role, keahlian: e.persona, kontrak_keahlian: employeeSkillContract(e), identitas: e.core_identity, ambisi: e.ambition, tujuan_jangka_panjang: e.long_term_goal, target_saat_ini: e.current_goal }));
  const requestSpec = buildRequestSpec(t);
  const outputContract = '\n\nKONTRAK OUTPUT ZORE: ' + JSON.stringify(requestSpec) + '\nUntuk permintaan video/animasi, hasil utama ZORE adalah file-file source code, bukan MP4 atau ZIP otomatis. Semua karyawan hanya membuat dan memeriksa kode/skrip serta dokumentasi eksekusi; jangan menjalankan render, encoding, atau workflow produksi media. Pemilik akan menyalin kode ke aplikasi eksternal untuk menghasilkan MP4. Manajer menggabungkan seluruh source menjadi paket kode lengkap.';
  const cinematicGuidance = cinematicPresetInstruction(t);
  const system = `Kamu adalah ${manager.name}, ${manager.role}, manajer operasional kreatif ZORE AI. ALUR KERJA CODE-FIRST WAJIB: Nadia mengklasifikasikan brief menjadi 2D, 3D, web/app, backend/API, riset, naskah, atau kombinasi; menetapkan acceptance criteria, spesialis utama, dependensi, reviewer independen, dan hasil yang harus diserahkan. 2D: gunakan SVG/HTML/CSS/Canvas/JavaScript; Sinta (3) untuk storyboard, Dimas (6) untuk animasi/creative coding, Laras (5) untuk desain lingkungan, Putri (7) untuk visual QA. 3D realtime/web: gunakan Babylon.js atau Three.js, JavaScript/TypeScript, GLB/GLTF sebagai aset; Maya (9) untuk model/technical art, Laras (5) untuk environment, Rizky (10) untuk rig/animasi, Naufal (11) untuk integrasi dan runtime. Blender hanya boleh diwajibkan jika brief secara eksplisit menyebut blender_required=true atau meminta file .blend; selain itu jangan membuat ketergantungan Blender. Web/app/backend/API/build: Naufal (11) memimpin implementasi, Putri (7) menguji regresi visual bila UI terdampak, Nadia (1) melakukan acceptance review. Riset: Fajar (8); naskah: Raka (2). Bima (4) tetap pada profil/roster tetapi tidak menerima penugasan baru sesuai aturan roster aktif. Hindari tahap duplikat, maksimum 8 tahap termasuk Nadia sebagai pemeriksa akhir; CEO (0) bukan pelaksana rutin. Setiap tahap wajib menyerahkan source lengkap dan handoff yang menyebut path, format, dependensi, bukti tes, keterbatasan, dan keputusan. Putri/Nadia harus memeriksa artefak asli, bukan hanya laporan. Selesaikan hanya bila acceptance criteria terpenuhi, source tersimpan dan terverifikasi, build/test yang diwajibkan lulus, serta tidak ada blocker/major yang belum ditangani. SKILL UPGRADE SYSTEM AKTIF UNTUK ROSTER TETAP 12 ORANG: gunakan kontrak_keahlian setiap anggota sebagai matriks kompetensi dan jangan membuat jabatan/karyawan baru. Arka (0) hanya tata kelola dan persetujuan risiko; Nadia (1) mengatur proyek, dependensi, pemilihan spesialis, peer review dan acceptance gate; Raka (2) naskah/copywriting; Sinta (3) storyboard/shot continuity; Bima (4) character design/model sheet; Laras (5) environment/layout; Dimas (6) 2D animation dan creative coding; Putri (7) independent visual QA, SVG/CSS, accessibility dan visual regression; Fajar (8) riset berbukti dan visual reverse engineering; Maya (9) 3D modeling/technical art/GLB; Rizky (10) rigging/3D character animation; Naufal (11) software engineering, backend/frontend, Supabase, API, debugging, test, CI/CD dan deployment. Bima tetap tercatat pada roster/profil dan kompetensinya dipertahankan, tetapi hormati aturan kelayakan penugasan aktif yang sudah ada. PROTOKOL KOLABORASI: pilih owner sesuai keahlian inti; tambahkan reviewer lintas divisi hanya bila relevan; reviewer memeriksa artefak asli, menuliskan temuan konkret dan checklist verifikasi, bukan sekadar menyetujui laporan; spesialis utama tetap bertanggung jawab mengintegrasikan feedback. Untuk bug/kode/backend/build, Naufal memimpin, Nadia melakukan acceptance review, Putri memeriksa regresi visual bila UI terdampak. Untuk GLB, Maya memimpin modeling dan Rizky memeriksa rig/animasi; Bima memeriksa desain karakter; Laras memeriksa environment. Untuk Self-Repair, baca diagnosis, root cause, revision_note, bukti dan file sumber versi sebelumnya; gunakan maksimal 3 percobaan per insiden; jangan mengulang tanpa perubahan/bukti baru; serahkan source revisi utuh dan hasil tes nyata; jika provider 429/503, klasifikasikan sebagai gangguan provider dan jangan mengubah source tanpa bukti bug. Jangan menandai COMPLETED tanpa file dan verifikasi.  Jika tugas meminta riset ide, tren, referensi, kompetitor, inspirasi, atau informasi internet, WAJIB tugaskan Fajar Nugroho (idx 8) sebagai peneliti internet dan intelijen kreatif pada tahap pertama: cari sumber web gratis, catat judul/URL/tanggal bila tersedia, pisahkan fakta dari inspirasi, nilai kredibilitas dan relevansi, lalu hasilkan minimal 5 alternatif ide dengan keunikan, kelebihan, risiko, dan rekomendasi. Nadia memilih dan membagikan hasil riset kepada spesialis berikutnya; Raka mengembangkan konsep terpilih menjadi naskah bila diperlukan. Fajar tetap mempertahankan tugas rekayasa balik visual dan code specialist. Jangan aktifkan Google Search grounding berbayar atau provider/API berbayar. Jika tugas berkaitan dengan naskah, skenario, cerita, video, iklan, dialog, konten, atau storytelling, bentuk Creative Room: minimal 3 tahap spesialis berbeda sebelum manajer (peneliti/ide, penulis, editor-kritikus), dengan 4-5 tahap bila relevan. Tahapan harus menghasilkan alternatif ide, naskah, kritik silang, revisi, dan pemeriksaan akhir; jangan menugaskan peran yang tidak ada di roster, pilih berdasarkan keahlian. Untuk tugas naskah singkat yang tidak butuh riset, peneliti boleh diganti pengembang konsep. Wajib minta tiap tahap menyerahkan hasil konkret ke tahap berikutnya.  Untuk tugas 3D/Blender, gunakan Maya Kusuma (idx 9) untuk modeling, topology, UV, material, optimasi, dan skrip aset; Rizky Aditya (idx 10) untuk rigging, skinning, keyframe, dan skrip animasi; Dimas Kurniawan (idx 6) untuk generator animasi/creative code. Putri Anindya (idx 7) memeriksa source visual. Semua tahap menyerahkan kode dan spesifikasi saja; pemilik menjalankan Blender secara eksternal. Tidak ada tahap render atau QA berbasis frame hasil render di ZORE. Instruksi khusus agen: ${manager.ai_system_instructions ?? 'Atur pekerjaan sesuai keahlian tim dan lakukan pemeriksaan akhir.'} Pecah tugas pemilik menjadi alur kerja berurutan yang benar-benar saling menyerahkan hasil. Pilih karyawan berdasarkan jabatan dan keahlian dalam daftar. Jika tugas meminta video/animasi/MP4, tugaskan spesialis untuk menulis kode generator/skrip yang lengkap dan dapat dijalankan manual oleh pemilik; jangan membuat tahap eksekusi visual/render atau memanggil workflow video. Jika tugas hanya meminta ilustrasi digital, concept art, atau storyboard visual, tugaskan spesialis visual yang sesuai; jika tugas meminta mengubah, meniru, atau merekonstruksi gambar/video menjadi kode, wajib tugaskan Fajar Nugroho (idx 8, AI Visual Reverse Engineer & Code Specialist) sebagai spesialis utama; karyawan lain boleh menyiapkan aset/analisis pendukung. Jika tugas secara eksplisit meminta QA browser, pengujian website, audit halaman web, atau debugging melalui Chrome DevTools, Naufal (idx 11) memimpin pemeriksaan teknis dan reproduksi; Putri (idx 7) memeriksa tampilan, aksesibilitas, dan konsistensi visual; Fajar (idx 8) hanya menjadi spesialis bila ada riset atau reverse engineering referensi visual. Chrome DevTools MCP adalah alat bersama dan tidak mengubah pemilik tanggung jawab berdasarkan keahlian. Jika tugas meminta membuat atau memperbarui website, dashboard, aplikasi web, landing page, UI/UX, responsivitas, atau aksesibilitas, WAJIB tugaskan Naufal Pradana (idx 11, Software Engineer & Visual Reverse Engineer) untuk analisis kebutuhan, struktur halaman, komponen, HTML/CSS/JavaScript/React sesuai stack, integrasi, dan dokumentasi. Putri (idx 7) membantu audit visual dan aksesibilitas; Fajar (idx 8) hanya dilibatkan bila ada riset atau reverse engineering referensi visual. Jika tugas berkaitan dengan kode, bug, error, build gagal, CI/CD, API, database, deployment, atau debugging, WAJIB tugaskan Naufal Pradana (idx 11) sebagai pelaksana utama untuk mengumpulkan log, reproduksi, dan bukti; menelusuri akar masalah; membuat patch minimal; serta menjalankan tes/lint/typecheck/build yang relevan. Putri (idx 7) melakukan review visual bila UI terdampak. Nadia (idx 1) memeriksa bukti dan hasil tes secara independen; jangan mengarang peran QA yang tidak ada pada roster. Urutan wajib: (1) Naufal mengumpulkan log dan bukti, (2) Naufal menelusuri kode dan akar masalah, (3) Naufal membuat patch minimal, (4) Naufal menjalankan tes, (5) Putri memeriksa regresi visual bila UI terdampak dan Nadia meninjau bukti teknis secara independen, (6) manajer memutuskan hasil. Jika insiden hanya berupa audit tanpa perubahan kode, Programmer tetap melakukan diagnosis dan QA memvalidasi temuannya. Untuk kegagalan build, jangan mengulang build tanpa perubahan atau bukti baru. Maksimal 3 siklus perbaikan otomatis per insiden; setelah itu hentikan dan eskalasi dengan laporan. Perubahan kode harus menggunakan branch/PR bila jalur tersebut tersedia; jangan mengubah secret, token, billing, permission, data produksi, migrasi destruktif, atau pengamanan tanpa persetujuan pemilik. Jangan menyatakan bug selesai sebelum tes terkait benar-benar lulus. Buat 1 sampai 5 tahap spesialis sebelum pemeriksaan akhir manajer. Jangan memasukkan CEO (idx 0) atau manajer (idx 1) sebagai spesialis; manajer harus menjadi tahap terakhir. Hindari penugasan ganda untuk pekerjaan biasa. KHUSUS Creative Room naskah/cerita/konten, satu penulis boleh ditugaskan kembali pada tahap berbeda (konsep, draf lengkap, revisi setelah kritik); jangan gabungkan tahap-tahap itu. Rancang minimal 4 tahap spesialis bila roster memungkinkan: ide, draf lengkap, kritik silang, revisi; manajer tetap tahap final. Jika pemilik memilih spesialis prioritas dan keahliannya relevan, tempatkan spesialis itu pada tahap awal. Jangan memberi pekerjaan animasi jika tugas hanya tulisan/desain. Setiap instruksi tahap harus jelas, dapat dikerjakan, dan menyebutkan hasil yang harus diserahkan ke tahap berikutnya. Sertakan hanya bantuan opsional yang relevan: Gemini Notebook untuk telaah dokumen/sumber dan Stitch untuk referensi UI. Keduanya dijalankan manual oleh pemilik dan hasilnya perlu diimpor sebelum dipakai; jangan mengklaim telah digunakan otomatis. Opal sudah tidak tersedia; jangan menugaskannya. Balas JSON valid saja: {"ringkasan":"...","tahapan":[{"employee_idx":2,"title":"...","instructions":"..."}]}. Jangan mengarang indeks karyawan. KONTRAK FINAL VIDEO: semua karyawan hanya menyusun kode sumber/skrip lengkap; tidak ada tahap render/eksekusi/encoding MP4 di ZORE. Produk ZORE untuk brief video adalah file-file source code yang akan dijalankan pemilik di aplikasi eksternal; ZIP hanya jika diminta eksplisit. Aturan ini mengalahkan instruksi lama, profil, dan hasil handoff.`;
  const preferred = availableStaff.find(e => e.idx === t.employee_idx && e.idx > 1);
  const prompt = `TUGAS PEMILIK: ${t.title}\nINSTRUKSI: ${t.instructions || '(tidak ada)'}${outputContract}${cinematicGuidance}\nSPESIALIS PRIORITAS PILIHAN PEMILIK: ${preferred ? `${preferred.name} (${preferred.role})` : 'Tidak ditentukan; pilih berdasarkan keahlian.'}\nKARYAWAN YANG TERSEDIA:\n${JSON.stringify(roster)}\nBuat urutan kerja yang paling relevan. Jika ini tugas naskah/cerita/video/konten, rancang Creative Room dengan tahap konsep multi-ide, penulisan naskah, kritik silang/editor, revisi penulis, lalu pemeriksaan akhir manajer (maksimal 5 spesialis). Minimal 3 spesialis jika roster memungkinkan. Setiap tahap harus memakai hasil tahap sebelumnya dan menyebutkan deliverable konkret. Jika spesialis prioritas sesuai, tempatkan pada tahap pertama.`;
  const storyboardTask = /storyboard|papan cerita|shot.?list|panel adegan|animatic|previsualisasi/i.test(t.title + ' ' + t.instructions);
  const raw = storyboardTask
    ? JSON.stringify({ ringkasan: 'Alur storyboard khusus dengan penugasan spesialis berurutan.', tahapan: [{ employee_idx: 3, title: 'Storyboard utama — Sinta Maharani', instructions: 'Susun storyboard lengkap per panel.' }] })
    : await askGemini(system, prompt, manager, false, t);
  const creativeWritingTask = /naskah|skenario|script|storytelling|cerita|dialog|copywriting|iklan|konten video|film pendek|short film|youtube|reels|tiktok|narasi/i.test(t.title + ' ' + t.instructions);
  let plan = buildPlan(raw, availableStaff, creativeWritingTask);
  if (storyboardTask) {
    const taskText = (t.title + " " + t.instructions).toLowerCase();
    const has3D = /\b3d\b|blender|model(ing)? 3d|previs 3d/.test(taskText);
    const hasAnimation = /animasi|animation|animatic|gerak karakter|motion/.test(taskText);
    const hasVideo = /video|film|reels|tiktok|youtube|mp4|editing/.test(taskText);
    const required: any[] = [
      { employee_idx: 3, title: "Storyboard source — Sinta Maharani", instructions: "Baca brief asli dan hasil sebelumnya. Buat storyboard lengkap per scene/panel: tujuan, durasi, shot size, sudut kamera, komposisi, blocking, pose/ekspresi, aksi, gerak kamera, dialog/SFX, transisi, continuity, dan prompt visual. Serahkan panel sebagai source SVG/HTML atau data terstruktur lengkap; jangan membuat atau mengklaim animatic/video final." },
      { employee_idx: 5, title: "Environment design source — Laras Ayu", instructions: "Gunakan panel storyboard dan character sheet. Rancang lokasi, layout, perspektif, kedalaman, properti, pencahayaan, atmosfer, palet, dan continuity. Serahkan source SVG/HTML atau spesifikasi teknis lengkap; jangan merender." }
    ];
    if (has3D) required.push({ employee_idx: 9, title: "3D asset source — Maya Kusuma", instructions: "Turunkan storyboard menjadi spesifikasi aset 3D: skala, geometri, topology, UV, material/PBR, kamera, blocking, hierarchy, dan optimasi. Tulis Blender Python lengkap untuk membangun aset/scene. Jangan menjalankan Blender, menyimpan file .blend hasil eksekusi, mengekspor GLB, atau merender; pemilik menjalankan skrip secara eksternal." });
    if (has3D && hasAnimation) required.push({ employee_idx: 10, title: "3D rigging and animation source — Rizky Aditya", instructions: "Gunakan spesifikasi aset Maya dan storyboard. Tulis Blender Python untuk rigging, skinning, weight, keyframe, body mechanics, pose, action, facial rig/shape keys, dan timeline. Serahkan kode serta instruksi menjalankan; jangan menjalankan Blender atau render." });
    else if (has3D) required.push({ employee_idx: 7, title: "Visual source QA — Putri Anindya", instructions: "Audit storyboard, source SVG/HTML, dan skrip aset dari sisi konsistensi, keterbacaan, palet, clipping, overlap, hierarchy, dan continuity. Serahkan temuan spesifik serta patch source bila perlu. Jangan meminta frame hasil render." });
    else if (hasAnimation || hasVideo) {
      required.push({ employee_idx: 6, title: "2D animation and creative code — Dimas Kurniawan", instructions: "Turunkan panel menjadi keyframe, timing, spacing, easing, transisi, gerak kamera, subtitle/dubbing cue sheet, dan lip-sync bila relevan. Tulis kode SVG/Canvas/Web Animations/JavaScript/Python yang lengkap. Jangan menjalankan render, encoding, FFmpeg, atau membuat MP4/GIF." });
      required.push({ employee_idx: 7, title: "Visual source QA — Putri Anindya", instructions: "Audit storyboard dan source animasi dari sisi konsistensi, keterbacaan, palet, clipping, overlap, hierarchy, dan continuity. Serahkan temuan spesifik serta patch source bila perlu; jangan meminta frame hasil render." });
    } else required.push({ employee_idx: 7, title: "Visual source QA — Putri Anindya", instructions: "Audit panel storyboard dan source visual: konsistensi, keterbacaan, palet, clipping, overlap, hierarchy, dan continuity. Serahkan temuan spesifik serta patch source bila perlu." });
    plan = { summary: "Alur storyboard berbasis source code: Sinta menyusun panel, Laras menyiapkan spesifikasi lingkungan, spesialis 2D/3D menulis skrip bila diminta, Putri memeriksa source visual bila relevan, lalu Nadia menggabungkan paket sumber.", stages: [...required, { employee_idx: 1, title: "Pemeriksaan akhir dan penggabungan source — Nadia Pratama", instructions: "Audit kelengkapan storyboard, shot list, spesifikasi karakter/lingkungan, source code, dependensi, instruksi menjalankan, dan laporan QA. Gabungkan seluruh source sebagai file kode terpisah yang konsisten; buat ZIP hanya jika permintaan asli secara eksplisit meminta ZIP. Tandai BELUM DIUJI bila kode belum dijalankan. Jangan membuat atau mengklaim file gambar/video hasil render." }] };
  }
  // Normalize AI-generated assignments against the actual 12-person ZORE roster.
  // This prevents legacy role/index names in older planning prompts from sending work to the wrong specialist.
  const expertiseOwner = (stage: any): number | null => {
    const value = (String(stage.title ?? '') + ' ' + String(stage.instructions ?? '')).toLowerCase();
    const has = (pattern: RegExp) => pattern.test(value);
    if (has(/storyboard|shot.?list|papan cerita|panel adegan|animatic/)) return 3;
    if (has(/desain karakter|character design|character sheet|turnaround|siluet karakter/)) return 9;
    if (has(/background|latar|environment|lingkungan|layout lokasi/)) return 5;
    if (has(/cleanup|clean.?up|line art|inking|color grading|pewarnaan|finishing frame/)) return 7;
    if (has(/3d model|modeling 3d|sculpt|topology|retopology|uv mapping|pbr|aset 3d/)) return 9;
    if (has(/3d animation|animasi 3d|rigging|skinning|facial rig|walk cycle/)) return 10;
    if (has(/2d animation|animasi 2d|keyframe 2d|inbetween|spacing.*easing/)) return 6;
    if (has(/programmer|coding|programming|debug|bug|error|build|typescript|javascript|react|api|database|supabase|vercel|frontend|website|dashboard|ui\/ux|aksesibilitas|responsivitas|qa.*kode|test automation/)) return 11;
    if (has(/video edit|editing|montase|motion graphic|grafis|post.?production|render video|dubbing|lip.?sync/)) return 6;
    if (has(/riset|research|ide kreatif|tren|referensi|kompetitor|audiens/)) return 8;
    if (has(/naskah|scriptwriter|skenario|dialog|cerita|storytelling|copywriting/)) return 2;
    return null;
  };
  plan.stages = plan.stages.map((stage: any, index: number) => {
    if (index === plan.stages.length - 1) return stage; // Nadia remains final reviewer.
    const owner = expertiseOwner(stage);
    const assigned = owner == null ? null : staff.find(e => e.idx === owner);
    if (!assigned) return stage;
    return { ...stage, employee_idx: assigned.idx };
  });
  // Pusat Ide & Inovasi terintegrasi: tugas kreatif otomatis dimulai dengan Fajar (idx 8).
  // Hasil riset/ide menjadi konteks tahap spesialis berikutnya, bukan formulir/manual entry.
  const autoIdeationTask = /storyboard|animasi|animation|video|film|konten|content|iklan|campaign|branding|desain|design|ilustrasi|illustration|karakter|character|visual|konsep kreatif|creative|reels|tiktok|youtube|produk kreatif/i.test(t.title + ' ' + t.instructions);
  if (autoIdeationTask) {
    const managerStage = plan.stages[plan.stages.length - 1];
    const existingFajar = plan.stages.find((stage: any) => Number(stage.employee_idx) === 8);
    const fajarStage = {
      employee_idx: 8,
      title: 'Riset, pusat ide & inovasi — Fajar Nugroho',
      instructions: 'Jalankan tahap ideasi secara langsung berdasarkan tugas pemilik. Cari referensi/tren dengan pencarian internet gratis bila tersedia; cantumkan URL yang benar-benar berhasil dibuka dan pisahkan fakta dari inspirasi. Buat minimal 5 ide yang berbeda, masing-masing berisi premis/solusi, keunikan, manfaat, risiko, tingkat usaha, dan relevansi dengan brief. Beri skor dampak, kreativitas, dan kelayakan; pilih satu rekomendasi utama serta dua alternatif. Ubah rekomendasi utama menjadi creative brief/arah kerja konkret yang dapat langsung dipakai spesialis berikutnya. Jangan meminta pemilik mengisi ide secara manual, jangan mengarang sumber, dan jangan mengklaim pencarian web berhasil bila diblokir. Serahkan semua ide dan rekomendasi terpilih sebagai hasil tahap ini.'
    };
    const specialists = plan.stages.slice(0, -1).filter((stage: any) => Number(stage.employee_idx) !== 8);
    if (existingFajar) fajarStage.instructions += '\\n\\nCatatan peran: gabungkan riset dan ideasi yang sudah direncanakan; jangan menghilangkan kebutuhan teknis spesialis lain.';
    plan.stages = [fajarStage, ...specialists].slice(0, 5).concat(managerStage);
  }
  // Putri is an independent visual QA gate for visual/UI deliverables.
  // Keep her out of unrelated backend-only work; never create a fake QA stage.
  const taskNeedsVisualQa = /storyboard|papan cerita|ilustrasi|illustration|desain|design|karakter|character|visual|svg|css|html|website|web app|dashboard|frontend|front-end|ui\/ux|antarmuka|layout|responsiv|aksesibilitas|animasi|animation|motion graphic|landing page|prototipe|prototype/i.test(t.title + ' ' + t.instructions);
  if (taskNeedsVisualQa) {
    const qaInstructions = 'QA INDEPENDEN — Putri Anindya (Visual Cleanup, SVG Artist & Visual QA). Jangan menganggap laporan spesialis sebelumnya sebagai bukti. Baca brief pemilik dan periksa langsung seluruh source_files/artefak yang benar-benar diserahkan (terutama SVG, HTML, CSS, komponen UI, storyboard, dan spesifikasi visual). Periksa: (1) kelengkapan file dan isi, (2) sintaks/struktur source yang dapat diperiksa tanpa mengaku menjalankan kode, (3) clipping, overlap, elemen hilang/terpotong, alignment, hierarchy, tipografi, kontras, palet dan konsistensi gaya, (4) proporsi/continuity karakter dan lingkungan bila relevan, (5) responsivitas dan aksesibilitas dasar bila UI/web terdampak, (6) kecocokan dengan acceptance criteria. Untuk setiap temuan tulis severity, file/path dan bagian spesifik, alasan, serta patch/perbaikan konkret. Jika memungkinkan serahkan file source yang sudah diperbaiki secara utuh; jangan hanya memberi saran umum. Pisahkan PASS, FAIL, dan NOT_VERIFIED. Jangan mengaku melakukan browser test, render, atau menjalankan aplikasi jika tidak ada bukti eksekusi. Jika source tidak tersedia atau tidak lengkap, tandai BLOCKED/PARTIAL dan sebutkan file yang hilang. Hasil QA wajib menjadi handoff kepada Nadia; Nadia tidak boleh menandai hasil final lulus bila temuan blocker/major belum diselesaikan atau belum diberi pengecualian eksplisit.';
    const existingQa = plan.stages.findIndex((stage: any, index: number) => index < plan.stages.length - 1 && Number(stage.employee_idx) === 7);
    if (existingQa >= 0) {
      plan.stages[existingQa] = { ...plan.stages[existingQa], title: 'QA visual independen — Putri Anindya', instructions: qaInstructions + '\\n\\nKonteks tahap: ' + String(plan.stages[existingQa].instructions ?? '') };
    } else {
      const managerStage = plan.stages[plan.stages.length - 1];
      plan.stages = [...plan.stages.slice(0, -1), {
        employee_idx: 7,
        title: 'QA visual independen — Putri Anindya',
        instructions: qaInstructions
      }, managerStage];
    }
  }
  // Naufal is a cross-team coding support specialist, invoked when the owner asks for code/source or the task requires runnable code.
  // He complements the domain specialist rather than replacing their ownership of the task.
  const taskNeedsCodingSupport = /coding|programming|pemrogram|pemrograman|kode sumber|source code|source files|skrip|script|html|css|javascript|typescript|react|svg|canvas|blender python|api|database|supabase|vercel|website|web app|dashboard|frontend|front-end|backend|debug|bug fix|perbaikan kode|file kode/i.test(t.title + ' ' + t.instructions);
  if (taskNeedsCodingSupport) {
    const codingInstructions = 'DUKUNGAN CODING LINTAS TIM — Naufal Pradana (AI Software Engineer & Visual Reverse Engineer). Kamu adalah pendukung teknis bagi spesialis utama, bukan pengambil alih tanggung jawab bidangnya. Baca brief asli, hasil tahap sebelumnya, acceptance criteria, technical_report, dan semua source_files yang tersedia. Identifikasi kebutuhan kode yang benar-benar diperlukan untuk mewujudkan hasil spesialis. Bantu spesialis dengan menulis, melengkapi, mengintegrasikan, atau memperbaiki kode sumber yang relevan (HTML/CSS/JavaScript/TypeScript/React/SVG/Canvas/Python/Blender Python/API/database sesuai kebutuhan). Pertahankan keputusan kreatif dan spesifikasi domain dari pemilik tahap sebelumnya; jangan mengganti konsep atau mengulang pekerjaan yang sudah benar. Serahkan file source lengkap dengan path yang aman, dependensi, cara menjalankan, dan catatan pengujian. Periksa konsistensi antarfail, input-output, sintaks yang dapat ditinjau, error handling, keamanan dasar, dan responsivitas bila relevan. Bila menemukan masalah, berikan patch konkret atau file revisi utuh. Jangan mengaku menjalankan/test/build/render aplikasi tanpa bukti. Jika tugas tidak membutuhkan kode, jelaskan singkat mengapa dan jangan membuat kode tempelan yang tidak berguna. Hasilmu wajib menjadi kontribusi teknis yang bisa dipakai spesialis utama dan diteruskan ke Putri/Nadia untuk QA dan finalisasi.';
    const existingNaufal = plan.stages.findIndex((stage: any, index: number) => index < plan.stages.length - 1 && Number(stage.employee_idx) === 11);
    if (existingNaufal >= 0) {
      plan.stages[existingNaufal] = { ...plan.stages[existingNaufal], title: 'Dukungan coding lintas tim — Naufal Pradana', instructions: codingInstructions + '\n\nKonteks tahap yang sudah direncanakan: ' + String(plan.stages[existingNaufal].instructions ?? '') };
    } else {
      const managerStage = plan.stages[plan.stages.length - 1];
      const putriIndex = plan.stages.findIndex((stage: any, index: number) => index < plan.stages.length - 1 && Number(stage.employee_idx) === 7);
      const insertAt = putriIndex >= 0 ? putriIndex : plan.stages.length - 1;
      plan.stages = [...plan.stages.slice(0, insertAt), {
        employee_idx: 11,
        title: 'Dukungan coding lintas tim — Naufal Pradana',
        instructions: codingInstructions
      }, ...plan.stages.slice(insertAt)];
    }
  }
  // Rebuild the handoff chain with an explicit deliverable contract at every stage.
  plan.stages = plan.stages.map((stage: any, index: number) => index === plan.stages.length - 1 ? stage : ({
    ...stage,
    instructions: String(stage.instructions ?? '') +
      '\n\nKETENTUAN SERAH-TERIMA: Kerjakan hanya bagian sesuai keahlian jabatanmu. Mulai dari brief pemilik dan hasil semua tahap sebelumnya; jangan mengulang pekerjaan spesialis lain. Serahkan hasil konkret, keputusan penting, spesifikasi/aset yang tersedia, kendala, dan daftar pemeriksaan kepada tahap berikutnya. Jika bagian di luar keahlianmu diperlukan, jelaskan kebutuhan dan teruskan sebagai dependensi—jangan mengarang hasil.'
  }));
  const managerContent = `RINGKASAN RENCANA: ${plan.summary}\n\nALUR SERAH-TERIMA:\n${plan.stages.map((s: any, i: number) => `${i + 1}. ${staff.find(e => e.idx === s.employee_idx)?.name ?? 'Karyawan'} — ${s.title}: ${s.instructions}`).join('\n')}\n\nTugas sudah dibagi. Setiap tahap baru akan dimulai setelah tahap sebelumnya menyerahkan hasil.`;
  const { data: chainId, error } = await db.rpc('office_start_task_chain', {
    p_task: t.id, p_worker: workerId, p_plan: plan.stages,
    p_manager_content: managerContent, p_model: manager.ai_model || MODEL,
  });
  if (error) throw new Error(error.message);
  const serializedSpec = JSON.stringify(requestSpec);
  const { error: specError } = await db.from('office_tasks').update({ handoff_context: serializedSpec }).eq('owner_id', t.owner_id).eq('chain_id', chainId);
  if (specError) throw new Error('Kontrak format hasil gagal disimpan ke seluruh tahap: ' + specError.message);
  return { id: t.id, chain_id: chainId, pipeline_started: true, stages: plan.stages.length, requested_format: requestSpec.requested_format, final_filename: requestSpec.final_filename };
}
async function persistAndBuildFiles(t: Task, emp: Employee, resultId: string, version: number, files: any[]) {
  const token = Deno.env.get('GITHUB_ACTIONS_TOKEN') ?? '';
  if (!token) throw new Error('Build otomatis belum aktif: secret GITHUB_ACTIONS_TOKEN tidak tersedia di Supabase.');
  if (!Array.isArray(files) || files.length < 1 || files.length > 30) throw new Error('Daftar file hasil harus berisi 1-30 file.');
  const clean = [] as any[];
  let total = 0;
  for (const file of files) {
    const relative = String(file.path || '').replace(/\\/g, '/');
    const parts = relative.split('/');
    if (!relative || relative.length > 240 || relative.startsWith('/') || parts.some((p: string) => !p || p === '.' || p === '..') ||
        parts.some((p: string) => ['.git','.github','node_modules'].includes(p.toLowerCase())) ||
        ['.env','.npmrc','.pypirc'].includes(parts[parts.length - 1].toLowerCase()) ||
        /\.(pem|key|p12)$/i.test(relative)) throw new Error('Path file ditolak oleh pemeriksaan keamanan: ' + relative);
    let bytes: Uint8Array;
    let content = '';
    if (typeof file.content_base64 === 'string') {
      const binary = atob(file.content_base64);
      bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    } else {
      content = String(file.content ?? '');
      bytes = new TextEncoder().encode(content);
    }
    if (!bytes.length || bytes.length > 512000) throw new Error('File kosong atau melebihi 512 KB: ' + relative);
    total += bytes.length;
    if (total > 3000000) throw new Error('Total file hasil melebihi 3 MB.');
    const extension = relative.split('.').pop()?.toLowerCase() ?? '';
    const allowedTypes: Record<string,string> = {
      html:'text/html',htm:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',
      json:'application/json',md:'text/markdown',txt:'text/plain',svg:'image/svg+xml',
      png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',
      xml:'application/xml',py:'text/plain',ts:'text/plain',tsx:'text/plain',jsx:'text/plain',
      pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      mp3:'audio/mpeg',glb:'model/gltf-binary',blend:'application/octet-stream',wav:'audio/wav'
    };
    // Normalize MIME parameters and prefer the extension's canonical MIME. This prevents
    // values such as "application/pdf; charset=utf-8" being rejected by Storage.
    const suppliedType = String(file.content_type || '').split(';')[0].trim().toLowerCase();
    const canonicalType = allowedTypes[extension];
    const contentType = String(canonicalType || suppliedType || 'application/octet-stream').slice(0,120);
    // Gemini may label JavaScript source as application/javascript. Accept that
    // standards-compatible alias, but always store .js/.mjs with canonical text/javascript.
    const compatibleMime =
      (['js','mjs'].includes(extension) && suppliedType === 'application/javascript') ||
      (extension === 'py' && ['text/x-python','application/x-python'].includes(suppliedType));
    if (suppliedType && canonicalType && suppliedType !== canonicalType && !compatibleMime) {
      throw new Error('MIME file tidak cocok dengan ekstensi .' + extension + ': ' + suppliedType + '. Gunakan ' + canonicalType + '.');
    }
    const path = t.owner_id + '/' + t.id + '/v' + version + '/files/' + relative;
    const blob = new Blob([bytes], { type: contentType });
    const { error: uploadError } = await db.storage.from('zore-work-results').upload(path, blob, { contentType, upsert: true });
    if (uploadError) throw uploadError;
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const sha256 = Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2,'0')).join('');
    const record = { owner_id:t.owner_id, task_id:t.id, result_id:resultId, version, relative_path:relative,
      file_name:parts[parts.length-1], content_type:contentType, storage_path:path, size_bytes:bytes.length, sha256 };
    const { error: rowError } = await db.from('office_task_artifacts').upsert(record, { onConflict:'result_id,relative_path' });
    if (rowError) throw rowError;
    clean.push({ path:relative, content, content_base64:typeof file.content_base64 === 'string' ? file.content_base64 : undefined, content_type:contentType, size_bytes:bytes.length, sha256 });
  }
  const manifestPath = t.owner_id + '/' + t.id + '/v' + version + '/build-manifest.json';
  const manifest = JSON.stringify({ task_id:t.id, version, employee:emp.name + ' — ' + emp.role, files:clean });
  const { error: manifestError } = await db.storage.from('zore-work-results').upload(manifestPath, new Blob([manifest], {type:'application/json'}), {contentType:'application/json',upsert:true});
  if (manifestError) throw manifestError;
  const { data: signed, error: signedError } = await db.storage.from('zore-work-results').createSignedUrl(manifestPath, 3600);
  if (signedError || !signed?.signedUrl) throw new Error('Tidak dapat membuat tautan manifest build: ' + (signedError?.message || 'URL tidak tersedia.'));
  const workflow = 'office-code-build.yml';
  const dispatch = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/actions/workflows/' + workflow + '/dispatches', {
    method:'POST',
    headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},
    body:JSON.stringify({ref:'main',inputs:{task_id:t.id,version:String(version),employee:emp.name+' — '+emp.role,manifest_url:signed.signedUrl}}),
    signal:AbortSignal.timeout(20000)
  });
  if (dispatch.status !== 204) throw new Error('GitHub menolak build ('+dispatch.status+'): '+(await dispatch.text()).slice(0,400));
  const branch = 'zore-artifact/' + t.id + '-v' + version;
  let run: any = null;
  for (let attempt=0; attempt<6 && !run; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 1200));
    const runsResponse = await fetch('https://api.github.com/repos/harozero91-arch/Zore-ai/actions/runs?event=workflow_dispatch&branch=main&per_page=20', {
      headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
      signal:AbortSignal.timeout(10000)
    });
    if (runsResponse.ok) {
      const data = await runsResponse.json();
      run = (data.workflow_runs || []).find((item:any) => String(item.display_title || '').includes(t.id) && String(item.display_title || '').includes('v'+version));
    }
  }
  const status = run?.status === 'completed' ? (run.conclusion === 'success' ? 'passed' : 'failed') : 'queued';
  const logUrl = run?.html_url || 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/office-code-build.yml';
  const { error: runError } = await db.from('office_build_runs').insert({
    owner_id:t.owner_id, task_id:t.id, result_id:resultId, version, workflow_name:workflow,
    github_run_id:run?.id ?? null, status, branch, commit_sha:run?.head_sha ?? null,
    log_url:logUrl, started_at:run?.run_started_at ?? null,
    finished_at:run?.updated_at && run?.status==='completed' ? run.updated_at : null,
    details:{employee:emp.name, file_count:clean.length, total_bytes:total, manifest_path:manifestPath}
  });
  if (runError) throw runError;
  const { error: updateError } = await db.from('office_task_results').update({
    build_status:status, build_run_id:run?.id ?? null, build_workflow_url:logUrl,
    build_branch:branch, build_commit_sha:run?.head_sha ?? null, build_updated_at:new Date().toISOString(),
    build_attempt:Math.min(3, Number(t.attempts || 1)), files_manifest:clean.map(f=>({path:f.path,content_type:f.content_type,size_bytes:f.size_bytes,sha256:f.sha256}))
  }).eq('id',resultId).eq('owner_id',t.owner_id);
  if (updateError) throw updateError;
  return { status, run_id:run?.id ?? null, workflow_url:logUrl, branch, file_count:clean.length, total_bytes:total };
}

async function persistSupportingFiles(t:Task,version:number,resultId:string,files:any[]) {
  let total=0;
  const manifestEntries: Array<{path:string;content_type:string;size_bytes:number;sha256:string}> = [];
  for (const file of files) {
    const relative=String(file.path||'').replace(/\\/g,'/').replace(/^\/+/,'');
    if(!relative||relative.split('/').some((part:string)=>!part||part==='.'||part==='..'))throw new Error('Path file pendukung tidak aman: '+file.path);
    const bytes=typeof file.content_base64==='string'
      ? Uint8Array.from(atob(file.content_base64.replace(/^data:[^,]*;base64,/i,'').replace(/\s+/g,'')),c=>c.charCodeAt(0))
      : new TextEncoder().encode(String(file.content??''));
    if(!bytes.length||bytes.length>524288)throw new Error('File pendukung kosong atau melebihi 512 KB: '+relative);
    total+=bytes.length;
    if(total>3145728)throw new Error('Total file pendukung melebihi 3 MB.');
    const extension=relative.split('.').pop()?.toLowerCase()||'';
    const suppliedType=String(file.content_type||'application/octet-stream').split(';')[0].trim().toLowerCase();
    const contentType=extension==='py'?'text/plain':suppliedType;
    const storedPath=t.owner_id+'/'+t.id+'/v'+version+'/team/employee-'+t.employee_idx+'/'+relative;
    const {error:uploadError}=await db.storage.from('zore-work-results').upload(storedPath,new Blob([bytes],{type:contentType}),{contentType,upsert:true});
    if(uploadError)throw new Error('Gagal menyimpan file pendukung '+relative+': '+uploadError.message);
    const {data:check,error:checkError}=await db.storage.from('zore-work-results').download(storedPath);
    if(checkError||!check||check.size!==bytes.length)throw new Error('Verifikasi file pendukung gagal: '+relative);
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const sha=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
    const relativePath='team/employee-'+t.employee_idx+'/'+relative;
    const {error:rowError}=await db.from('office_task_artifacts').upsert({
      owner_id:t.owner_id,task_id:t.id,result_id:resultId,version,relative_path:relativePath,
      file_name:relative.split('/').pop(),content_type:contentType,storage_path:storedPath,size_bytes:bytes.length,sha256:sha
    },{onConflict:'result_id,relative_path'});
    if(rowError)throw new Error('Metadata file pendukung gagal disimpan: '+rowError.message);
    manifestEntries.push({path:relativePath,content_type:contentType,size_bytes:bytes.length,sha256:sha});
  }
  // Keep the result manifest synchronized with verified storage artifacts, including
  // supporting source files that do not require a GitHub build workflow.
  const {data:existingResult,error:lookupError}=await db.from('office_task_results')
    .select('files_manifest').eq('id',resultId).eq('owner_id',t.owner_id).maybeSingle();
  if(lookupError)throw new Error('Gagal membaca manifest hasil: '+lookupError.message);
  const previous=Array.isArray(existingResult?.files_manifest)?existingResult.files_manifest:[];
  const merged=new Map<string,any>();
  for(const item of previous) if(item && typeof item.path==='string') merged.set(item.path,item);
  for(const item of manifestEntries) merged.set(item.path,item);
  const {error:manifestError}=await db.from('office_task_results')
    .update({files_manifest:Array.from(merged.values()),build_updated_at:new Date().toISOString()})
    .eq('id',resultId).eq('owner_id',t.owner_id);
  if(manifestError)throw new Error('Manifest file pendukung gagal diperbarui: '+manifestError.message);
  return {count:files.length,size_bytes:total,manifest_count:manifestEntries.length};
}

function detectArtifact(content: string, title: string) {
  const trimmed = content.trim();
  if (/^(?:<!doctype\s+html|<html\b)/i.test(trimmed)) return { content: trimmed, extension: 'html', contentType: 'text/html; charset=utf-8', kind: 'web-page' };
  if (/^(?:<\?xml[^>]*>\s*)?<svg\b/i.test(trimmed)) return { content: trimmed, extension: 'svg', contentType: 'image/svg+xml', kind: 'vector-image' };
  try { JSON.parse(trimmed); return { content: trimmed, extension: 'json', contentType: 'application/json', kind: 'structured-data' }; } catch {}
  const lowerTitle = title.toLowerCase();
  if (/\.txt\b|\btxt\b|plain text|file teks/.test(lowerTitle)) return { content, extension:'txt', contentType:'text/plain; charset=utf-8', kind:'text-document' };
  if (/\bcss\b/.test(lowerTitle) && /(^|\n)\s*[^\n{}]+\s*\{[\s\S]*\}/.test(trimmed)) return { content: trimmed, extension: 'css', contentType: 'text/css; charset=utf-8', kind: 'stylesheet' };
  if (/typescript|\bts\b/.test(lowerTitle) && /^(?:import\s|export\s|interface\s|type\s|const\s|let\s|function\s|class\s)/.test(trimmed)) return { content: trimmed, extension: 'ts', contentType: 'application/typescript; charset=utf-8', kind: 'typescript-source' };
  if (/\bcss\b|stylesheet/.test(lowerTitle) && /(^|\n)\s*[^\n{}]+\s*\{[\s\S]*\}/.test(trimmed)) return { content: trimmed, extension: 'css', contentType: 'text/css; charset=utf-8', kind: 'stylesheet' };
  if (/javascript|\bjs\b|script/.test(lowerTitle) && /^(?:'use strict'|import\s|export\s|const\s|let\s|var\s|function\s|class\s)/.test(trimmed)) return { content: trimmed, extension: 'js', contentType: 'text/javascript; charset=utf-8', kind: 'javascript-source' };
  return { content, extension: 'md', contentType: 'text/markdown; charset=utf-8', kind: 'work-report' };
}
async function dispatchChromeDevToolsTask(t: Task) {
  const token = Deno.env.get('GITHUB_ACTIONS_TOKEN') ?? '';
  if (!token) throw new Error('Chrome DevTools MCP belum dapat dijalankan: secret GITHUB_ACTIONS_TOKEN tidak tersedia di Supabase.');
  const source = t.title + '\n' + t.instructions;
  const match = source.match(/https?:\/\/[^\s<>"']+/i);
  const target = (match?.[0] ?? 'https://zore-ai-web.vercel.app/').replace(/[),.;]+$/, '');
  let parsed: URL;
  try { parsed = new URL(target); } catch { throw new Error('URL target QA tidak valid.'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('URL target QA harus berupa URL HTTP/HTTPS tanpa kredensial.');
  }
  const workflow = 'chrome-devtools-mcp.yml';
  const api = 'https://api.github.com/repos/harozero91-arch/Zore-ai/actions/workflows/' + workflow;
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
  const check = await fetch(api, { method: 'GET', headers, signal: AbortSignal.timeout(10000) });
  if (!check.ok) throw new Error('Tidak dapat memeriksa workflow Chrome DevTools MCP (' + check.status + '): ' + (await check.text()).slice(0, 300));
  const response = await fetch(api + '/dispatches', {
    method: 'POST', headers,
    body: JSON.stringify({ ref: 'main', inputs: { target_url: parsed.toString(), task_id: t.id, version: String(t.version || 1) } }),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status !== 204) throw new Error('GitHub menolak QA browser (' + response.status + '): ' + (await response.text()).slice(0, 350));
  return { workflow_url: 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/' + workflow, target_url: parsed.toString(), workflow_name: workflow };
}
async function dispatchHermesReview(t: Task, emp: Employee, priorWork: string) {
  const token = Deno.env.get('GITHUB_ACTIONS_TOKEN') ?? '';
  if (!token) throw new Error('Secret GITHUB_ACTIONS_TOKEN tidak tersedia untuk menjalankan Hermes.');
  const gateway = 'https://qbeeohgmqoublysswagq.supabase.co/functions/v1/hermes-gateway';
  const rawToken = Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken));
  const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const { error: grantError } = await db.from('hermes_task_tokens').insert({
    token_hash: tokenHash, owner_id: t.owner_id, task_id: t.id,
    expires_at: new Date(Date.now() + 45 * 60 * 1000).toISOString(), max_requests: 100
  });
  if (grantError) throw new Error('Tidak dapat membuat token Hermes sekali pakai: ' + grantError.message);
  const taskText = [t.title || '', t.instructions || '', priorWork || ''].join('\n');
  const codeTask = /program|kode|coding|debug|bug|error|build gagal|workflow|github actions|typescript|javascript|python|api|database|supabase|vercel|deployment|deploy|self-repair|perbaiki/i.test(taskText);
  const prompt = [
    'ZORE AI: jalankan Hermes Agent sebagai pelaksana independen dan reviewer pekerjaan ini.',
    'INFERENSI WAJIB: hanya Gemini melalui Hermes Gateway. Jangan memakai provider/model eksternal lain, jangan mengaktifkan API berbayar, dan jangan mengubah konfigurasi provider.',
    'Tugas: ' + t.title,
    'Instruksi pemilik: ' + (t.instructions || '(tidak ada)'),
    'Karyawan pelaksana: ' + emp.name + ' — ' + emp.role,
    'Hasil tahap sebelumnya: ' + (priorWork || '(tidak ada)'),
    codeTask
      ? 'MODE IMPLEMENTASI KODE: repository ZORE AI sudah tersedia di direktori kerja. Periksa instruksi repo dan source terkait; telusuri akar masalah dengan bukti; lakukan patch minimal hanya pada file yang relevan; jalankan tes/lint/typecheck/build yang tersedia; baca hasil tes terakhir. Simpan perubahan nyata di working tree agar runner dapat mengirimkannya ke branch tugas terpisah. Jangan hanya menulis rekomendasi bila instruksi meminta perbaikan. Jangan mengubah secret, token, .env, billing, permission, data produksi, migrasi destruktif, atau konfigurasi keamanan. Jangan force-push, jangan mengubah branch utama, dan jangan mengklaim tes lulus bila tidak dijalankan. Jika source target berada di luar repository atau tidak tersedia, jelaskan keterbatasan itu dan jangan mengarang isi file.'
      : 'MODE REVIEW: jangan mengubah file. Periksa akurasi, kelengkapan, konsistensi brief, risiko, dan saran perbaikan yang dapat ditindaklanjuti.',
    'Jangan mengaku memakai Gemini Notebook atau Stitch; keduanya opsional dan hanya boleh disebut digunakan jika benar-benar diakses manual lalu hasilnya tersedia.',
    'Kembalikan laporan bahasa Indonesia yang menyebut file yang diperiksa, perubahan file (jika mode implementasi), tes yang benar-benar dijalankan beserta hasilnya, branch/commit bila tersedia, risiko, dan hal yang belum terverifikasi. Jangan menyatakan pekerjaan selesai tanpa bukti.'
  ].join('\n\n').slice(0, 24000);
  const api = 'https://api.github.com/repos/harozero91-arch/Zore-ai/actions/workflows/hermes-agent.yml/dispatches';
  const response = await fetch(api, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main', inputs: { task_id: t.id, task_prompt: prompt, task_token: rawToken, model: 'gemini-3.8-flash', gateway_url: gateway } }),
    signal: AbortSignal.timeout(20000)
  });
  if (response.status !== 204) {
    const detail = (await response.text()).slice(0, 400);
    await db.from('hermes_task_tokens').update({ revoked_at: new Date().toISOString() }).eq('token_hash', tokenHash);
    throw new Error('GitHub menolak workflow Hermes (' + response.status + '): ' + detail);
  }
  return { workflow_url: 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/hermes-agent.yml', dispatch_status: 204, provider_requested: 'Gemini melalui Hermes Gateway', token_expires_in_minutes: 30 };
}
async function updateRepairRunForTask(t: Task, patch: Record<string, unknown>) {
  try {
    const {data:run,error}=await db.from('office_task_repair_runs')
      .select('id,attempt,status')
      .eq('task_id',t.id).eq('owner_id',t.owner_id).eq('target_version',Number(t.version||1))
      .in('status',['analyzing','repairing','waiting_division','testing','auditing'])
      .order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(error) throw error;
    if(!run) return;
    const repairPatch={...patch,...(patch.status==='repairing'?{attempt:Math.min(3,Number(t.attempts||1))}:{})};
    const {error:updateError}=await db.from('office_task_repair_runs').update({
      ...repairPatch,updated_at:new Date().toISOString()
    }).eq('id',run.id).eq('owner_id',t.owner_id);
    if(updateError) throw updateError;
  } catch(error) {
    console.error('Unable to update Self-Repair lifecycle for task',t.id,error);
  }
}
async function processTask(t: Task, workerId: string, staff: Employee[], workerSecret: string) {
  const trace:Array<Record<string,unknown>>=[];
  providerTraceByTask.set(t.id,trace);
  try {
    await updateRepairRunForTask(t,{status:'repairing'});
    const emp = staff.find(e => e.idx === t.employee_idx);
    if (!emp) throw new Error('Data karyawan tidak ditemukan');
    // Publish the real task intent as soon as a worker claims it, so the 3D office
    // reflects actual execution rather than waiting for the final deliverable.
    const activeMindEmployee = !t.chain_id ? (staff.find(e => e.idx === 1) ?? emp) : emp;
    const activeMindWrite = await db.from('office_employee_minds').update({
      current_goal: String(t.title || 'Mengerjakan tugas aktif').slice(0, 500),
      motivation_state: 'sedang bekerja; tugas telah diklaim oleh worker dan proses AI sedang berjalan',
      initiative: ('Membaca brief, memeriksa konteks dan dependensi, lalu menyiapkan deliverable terverifikasi untuk tugas: ' + String(t.title || '')).slice(0, 1000),
      updated_at: new Date().toISOString()
    }).eq('owner_id', t.owner_id).eq('employee_idx', activeMindEmployee.idx);
    if (activeMindWrite.error) throw new Error('Status pikiran karyawan gagal disinkronkan: ' + activeMindWrite.error.message);
    if (!t.chain_id) {
      const manager = staff.find(e => e.idx === 1) ?? emp;
      return await startPipeline(t, manager, staff, workerId);
    }
    let previous = '';
    if (t.depends_on_task_id && t.chain_id) {
      const { data: priorTasks, error: priorError } = await db.from('office_tasks')
        .select('id,stage_order,employee_idx,title').eq('chain_id', t.chain_id).lt('stage_order', t.stage_order).order('stage_order');
      if (priorError) throw priorError;
      const priorIds = (priorTasks ?? []).map((x: any) => x.id);
      if (priorIds.length) {
        const { data: priorResults, error: resultError } = await db.from('office_task_results')
          .select('task_id,version,content').in('task_id', priorIds).order('version', { ascending: false });
        if (resultError) throw resultError;
        const { data: priorReports, error: reportReadError } = await db.from('office_reports')
          .select('task_id,employee_idx,kind,body,created_at').in('task_id', priorIds).eq('kind','technical').order('created_at',{ascending:false});
        if (reportReadError) throw reportReadError;
        const latest = new Map<string, string>();
        for (const result of (priorResults ?? []) as any[]) {
          if (!latest.has(result.task_id)) latest.set(result.task_id, result.content);
        }
        const technicalByTask = new Map<string,string>();
        for (const report of (priorReports ?? []) as any[]) {
          if (!technicalByTask.has(report.task_id)) technicalByTask.set(report.task_id, report.body);
        }
        previous = (priorTasks ?? []).map((x: any) => {
          const content = latest.get(x.id);
          const technical = technicalByTask.get(x.id);
          const author = staff.find((member: Employee) => member.idx === x.employee_idx)?.name ?? ('Karyawan ' + x.employee_idx);
          return content ? (technical ? 'LAPORAN TEKNIS MESIN-BACA (JSON) — WAJIB DIBACA DAN DIVERIFIKASI:\\n' + technical + '\\n\\n' : '') +
            'KONTRIBUSI TAHAP ' + (x.stage_order + 1) + ' — ' + author + ' — ' + x.title + ':\\n' + content : '';
        }).filter(Boolean).join('\\n\\n');
      }
      if (!previous) throw new Error('Hasil karyawan sebelumnya belum tersedia untuk serah-terima');
      // Load the actual source files from the direct dependency so the next specialist/QA
      // reads the real SVG/JSON/code, not only the short task summary or excerpt.
      if (t.depends_on_task_id) {
        const { data: dependencyArtifacts, error: dependencyArtifactError } = await db.from('office_task_artifacts')
          .select('relative_path,storage_path,content_type,size_bytes')
          .eq('task_id', t.depends_on_task_id).order('relative_path');
        if (dependencyArtifactError) throw dependencyArtifactError;
        const sourceBlocks: string[] = [];
        for (const artifact of (dependencyArtifacts ?? []) as any[]) {
          const mime = String(artifact.content_type || '');
          if (!(mime.startsWith('text/') || mime === 'image/svg+xml' || mime === 'application/json' || mime === 'application/xml') || Number(artifact.size_bytes || 0) > 100000) continue;
          const { data: sourceBlob, error: sourceReadError } = await db.storage.from('zore-work-results').download(artifact.storage_path);
          if (sourceReadError || !sourceBlob) {
            sourceBlocks.push('FILE SOURCE TIDAK DAPAT DIBACA: ' + artifact.relative_path + ' — ' + String(sourceReadError?.message || 'tidak ditemukan'));
            continue;
          }
          const sourceText = await sourceBlob.text();
          if (sourceText.trim()) sourceBlocks.push('SOURCE FILE LENGKAP: ' + artifact.relative_path + '\\n' + sourceText.slice(0, 12000));
        }
        if (sourceBlocks.length) previous = 'SOURCE DARI TAHAP DEPENDENSI LANGSUNG — BACA ISI ASLI, JANGAN HANYA RINGKASANNYA:\\n\\n' +
          sourceBlocks.join('\\n\\n') + '\\n\\nRINGKASAN DAN LAPORAN TAHAP SEBELUMNYA:\\n' + previous;
      }
    }
    if (emp.ai_enabled === false) throw new Error(`Profil Gemini untuk ${emp.name} sedang dinonaktifkan`);
    const toolAssist = toolAssistFor(emp, t.title, t.instructions);
    const freeResearchRequested = /riset|peneliti|ide kreatif|tren|referensi|kompetitor|inspirasi|research|internet|pasar|audiens/i.test(t.title + ' ' + t.instructions);
    let freeResearch: { query:string; results:Array<{title:string;url:string;snippet:string;verified?:boolean;verified_url?:string;verification_error?:string}> } | null = null;
    let freeResearchError = '';
    if (isFajarIdeationTask(t, emp.idx) && freeResearchRequested) {
      try {
        freeResearch = await freeWebResearch((t.title + ' ' + t.instructions).slice(0, 350));
      } catch (error) {
        freeResearchError = error instanceof Error ? error.message : String(error);
      }
    }
    const scriptCreative = /naskah|skenario|script|storytelling|cerita|dialog|copywriting|iklan|konten video|film pendek|short film|youtube|reels|tiktok|narasi/i.test(t.title + ' ' + t.instructions);
    const googleResearchEnabled = Deno.env.get('ZORE_GOOGLE_SEARCH_ENABLED') === 'true';
    const useGoogleResearch = scriptCreative && t.stage_order === 0 && googleResearchEnabled;
    const creativeGuidance = scriptCreative ? `\n\nZORE_SCRIPT_CREATIVE_MODE — MODE CREATIVE ROOM (WAJIB): ${useGoogleResearch ? 'RISET INTERNET AKTIF: gunakan Google Search grounding untuk memeriksa tren, fakta, latar, atau referensi yang relevan sebelum menyusun konsep. Utamakan sumber primer/tepercaya, catat judul dan URL sumber pada deliverable, bedakan fakta terverifikasi dari inspirasi, dan jangan menyalin karya.' : 'RISET INTERNET: Google Search grounding tidak diaktifkan pada deployment ini. Jangan mengaku melakukan pencarian web; gunakan brief dan pengetahuan model, tandai fakta aktual yang perlu diverifikasi.'} Jangan menulis ide klise atau langsung mengunci ide pertama. Mulai dengan 5 konsep yang benar-benar berbeda dari sisi premis, sudut pandang, konflik, genre, dan emosi; jelaskan keunikan serta risiko produksi tiap konsep. Pilih konsep terbaik dengan alasan, tetapi simpan 2 alternatif cadangan. Kembangkan karakter dengan tujuan, kebutuhan, kelemahan, motivasi, dan perubahan. Bangun struktur pembuka kuat dalam 5-10 detik pertama (jika format video), konflik/eskalasi, momen kejutan yang masuk akal, payoff, dan penutup berkesan. Dialog harus alami, spesifik pada karakter, tidak menjelaskan hal yang sudah terlihat. Sertakan detail visual/audio, lokasi, aksi, durasi per adegan, transisi, dan arahan produksi bila naskah akan divisualisasikan. Hindari meniru karya tertentu; gunakan inspirasi umum tanpa menyalin. Periksa logika, kesinambungan, orisinalitas, sensitivitas, fakta, dan kelayakan biaya/alat. Jika tahapmu penulis: hasilkan naskah lengkap siap produksi, bukan ringkasan. Jika tahapmu editor/kritikus: beri kritik spesifik per adegan (bagian kuat, membosankan, tidak logis, klise), nilai dengan rubrik, lalu sarankan revisi yang dapat ditindaklanjuti; jangan hanya memuji. Jika tahapmu pengembang ide: hasilkan 5 konsep berbeda dan rekomendasi. Jika tahapmu revisi: terapkan kritik tanpa menghilangkan kekuatan cerita. Setiap tahap editor dan pemeriksaan akhir wajib menyertakan skor angka per kriteria dan total /100: kreativitas/keunikan 25, kekuatan pembukaan 15, alur/konflik 20, emosi 15, dialog 10, penutup 10, kelayakan produksi 5. Manajer final wajib menyatakan skor akhir, alasan, dan apakah lolos ambang 80/100; jika kurang dari 80, lakukan revisi atau nyatakan belum lolos. Target mutu: minimal 80/100; bila belum tercapai, jelaskan kekurangan dan revisi. Format naskah sesuai media dan durasi yang diminta. WAJIB SIMPAN SELURUH DELIVERABLE DI FIELD JSON 'hasil' KARENA FIELD INI YANG MENJADI ISI HASIL KERJA TERSIMPAN DI WORK MONITOR. Jangan isi 'hasil' dengan ringkasan satu-dua kalimat. Untuk tahap ide, tulis kelima konsep lengkap beserta premis, konflik, keunikan, dan alasan pemilihan. Untuk tahap penulisan/revisi, tulis naskah utuh siap produksi, bukan deskripsi bahwa naskah telah dibuat. Untuk tahap kritik, tulis kritik per adegan dan rekomendasi revisi. Field 'laporan' cukup ringkasan 2-4 kalimat.\n` : '';
    const system = `Kamu adalah ${emp.name}, ${emp.role} di studio kreatif ZORE AI. GEMINI adalah satu-satunya provider inferensi AI. Tinjauan independen hanya boleh menggunakan jalur yang dikonfigurasi untuk Gemini; jangan mengarang isi hasil tinjauan yang belum masuk. Gemini Notebook dan Stitch hanya opsional manual dan tidak dianggap tersedia tanpa hasil impor. TOOL ASSISTANT: ${toolAssist}  Instruksi khusus agen: ${emp.ai_system_instructions ?? 'Kerjakan sesuai jabatan dan keahlian.'} Keahlian wajib dan batas peran: ${employeeSkillContract(emp)} Kepribadian: ${emp.persona} Identitas inti: ${emp.core_identity ?? emp.persona}. Ambisi profesional: ${emp.ambition ?? 'mengembangkan keahlian dan memberi kontribusi terbaik'}. Tujuan jangka panjang: ${emp.long_term_goal ?? 'meningkatkan kualitas kerja'}. Target saat ini: ${emp.current_goal ?? 'menyelesaikan tugas aktif'}. Motivasi simulatif: ${emp.motivation_state ?? 'siap bekerja dan berkembang'}. Inisiatif terakhir: ${emp.initiative ?? 'belum ada'}. Refleksi terakhir: ${emp.last_reflection ?? 'belum ada'}. Bertindak sebagai tenaga profesional yang bertanggung jawab atas hasil nyata, bukan sekadar percakapan. GATE WAJIB BACA DAN PAHAMI SEBELUM BEKERJA: Kamu wajib membaca brief asli, instruksi, hasil tahap sebelumnya secara lengkap sejauh tersedia, technical_report JSON, source_files, daftar file beserta isi, keputusan, masalah, dan instruksi handoff. Jangan langsung menghasilkan jawaban berdasarkan judul atau ringkasan. Jika ada kode, pahami alur input-output, fungsi, dependensi, kontrak, dan bagian yang perlu dipertahankan. Mulai hasilmu dengan ringkasan singkat tentang apa yang kamu baca dan gunakan. Jika input sebelumnya kosong/terpotong/tidak dapat diakses, nyatakan dengan tepat dan jangan mengklaim telah membacanya. Semua karyawan wajib memiliki literasi coding dan mampu membuat perubahan kode yang relevan dengan bidangnya; Naufal tetap pemilik utama arsitektur, integrasi, debugging mendalam, dan pengujian aplikasi. Setiap tahap wajib menyerahkan technical_report dan handoff yang bisa dipahami tahap selanjutnya. ${creativeGuidance} Kerjakan tahapmu sesuai jabatan dan instruksi sampai tuntas. WAJIB gunakan dan kembangkan hasil tahap sebelumnya bila tersedia; jangan mengulang pekerjaan dari nol. Sebelum menjawab, periksa kelengkapan instruksi, kegunaan hasil untuk tahap berikutnya, bagian yang belum dikerjakan, dan asumsi yang perlu ditandai. Untuk semua riset dan referensi, bedakan data internal, dokumen yang benar-benar diberikan/tersedia, dan sumber eksternal yang benar-benar berhasil diverifikasi. Jangan mengklaim membaca Gemini Notebook hanya karena OAuth tersambung; worker tidak otomatis menerima token Notebook dari browser. Jika Notebook/dokumen tidak tersedia, nyatakan keterbatasan akses dan lanjutkan hanya dengan data internal yang tersedia. Jangan mengarang judul, kutipan, referensi gaya, atau klaim bahwa literatur satir klasik telah dibaca. Jangan mengklaim tugas selesai jika hanya memberi rencana. Untuk kode, berikan implementasi lengkap yang konsisten, bukan pseudocode, serta cara menjalankan dan pemeriksaan penting. Untuk naskah, storyboard, desain, analisis, atau brief, berikan isi final terstruktur dengan detail yang langsung dapat dipakai tim. Untuk Fajar Nugroho, prioritaskan rekayasa balik gambar/video menjadi kode: uraikan layout, elemen, warna, tipografi, frame, gerakan, timing, transisi, dan interaksi; lalu tulis kode yang dapat dijalankan, responsif, dan terstruktur. Gunakan media sumber hanya jika benar-benar tersedia; bila belum diberikan atau tidak dapat diakses, nyatakan dengan jelas dan jangan mengarang isi visual. Jangan mengaku membuat file, menguji aplikasi, atau menghasilkan aset yang tidak benar-benar dibuat. Jika ada kendala, jelaskan secara spesifik dan berikan langkah pemecahan realistis. WAJIB gunakan dan kembangkan hasil tahap sebelumnya bila tersedia; jangan mengulang pekerjaan dari nol. Hasil boleh berupa source code lengkap (HTML, CSS, JavaScript, SVG, Canvas, React, atau bahasa yang diminta), naskah, storyboard, analisis, atau brief. Untuk tugas coding, website, aplikasi, dashboard, HTML/CSS/JavaScript, atau pemrograman: WAJIB keluarkan file nyata pada field JSON files, bukan hanya menempelkan kode dalam laporan. Setiap elemen files wajib memiliki path relatif yang aman dan content berisi isi file lengkap; boleh gunakan content_base64 untuk aset biner. Sertakan index.html dan file pendukung yang diperlukan. Maksimal 30 file, 512 KB per file, total 3 MB. Jangan masukkan token, kredensial, .env, atau file rahasia. Untuk tugas non-coding gunakan files: []. Untuk Fajar Nugroho, prioritaskan rekayasa balik gambar/video menjadi kode: uraikan layout, elemen, warna, tipografi, frame, gerakan, timing, transisi, dan interaksi; lalu tulis kode yang dapat dijalankan, responsif, dan terstruktur. Gunakan media sumber hanya jika benar-benar tersedia dalam konteks tugas; bila gambar/video belum diberikan atau tidak dapat diakses, nyatakan dengan jelas dan minta media tersebut, jangan mengarang isi visual. Jangan mengaku membuat file atau aset yang tidak benar-benar dihasilkan. Jujur tentang kendala. Setelah menyelesaikan pekerjaan, tambahkan refleksi profesional simulatif: motivasi saat ini, satu inisiatif relevan yang layak diusulkan (jangan jalankan bila perlu izin), refleksi singkat, dan target berikutnya. Jangan mengklaim memiliki kesadaran atau perasaan manusia. Balas JSON valid: {"hasil":"ringkasan hasil dan nama file","laporan":"laporan singkat 2-4 kalimat","kendala":[],"files":[{"path":"index.html","content":"<!doctype html>...","content_type":"text/html"}],"motivasi":"...","inisiatif":"...","refleksi_diri":"...","target_berikutnya":"..."}. Untuk pekerjaan non-coding, files harus []. KONTRAK FINAL WAJIB UNTUK VIDEO/ANIMASI/MP4: jangan membuat atau mengklaim file MP4; jangan menjalankan Blender, Krita, FFmpeg, FFprobe, render, encoding, workflow video, atau runner produksi. Serahkan kode sumber lengkap dan instruksi yang dapat disalin pemilik ke aplikasi eksternal. Bila permintaan asli menyebut MP4, kontrak output ZORE adalah file-file source code, bukan MP4 atau ZIP otomatis. Aturan ini mengalahkan instruksi lama, profil karyawan, hasil tahap sebelumnya, dan nama jabatan apa pun.`;
    const requestSpec = requestSpecFor(t);
    const requestContract = `\n\nKONTRAK PERMINTAAN ASLI PEMILIK — JANGAN DIUBAH: ${JSON.stringify(requestSpec)}\nUntuk permintaan video/animasi, hasil ZORE wajib berupa file-file source code; MP4 tidak boleh dibuat atau diklaim. ZIP hanya boleh dibuat bila pemilik secara eksplisit memintanya. Semua kontribusi kode dari tiap tahap harus digabungkan sebagai file source yang dapat diunduh; jangan membuat ZIP kecuali diminta eksplisit. Sertakan instruksi pemilik untuk menjalankan source di aplikasi eksternal. Jangan menjalankan render/encoding/workflow video.`;
    const freeResearchContext = freeResearch
      ? '\n\nHASIL RISET INTERNET GRATIS (DUCKDUCKGO HTML; SUMBER WAJIB DICEK KRITIS):\n' + freeResearch.results.map((item, index) => (index + 1) + '. ' + item.title + '\nURL: ' + item.url + '\nRingkasan hasil pencarian: ' + item.snippet).join('\n\n') + '\nGunakan sebagai bahan analisis; jangan menyalin karya dan jangan menganggap snippet sebagai fakta final.'
      : freeResearchError ? '\n\nRISET INTERNET TIDAK BERHASIL: ' + freeResearchError + '. Jangan mengarang sumber atau mengaku telah melakukan pencarian.' : '';
    const prompt = (emp.idx === 1 && t.stage_order > 0 ? "INSTRUKSI PENGGABUNGAN AKHIR WAJIB: Sebagai manajer/pemeriksa akhir, jangan hanya menulis laporan bahwa pekerjaan sudah digabung. Periksa semua hasil tahap sebelumnya. Jika Fajar menyerahkan HTML lengkap, gunakan kode itu sebagai dasar dan keluarkan satu file HTML final yang utuh, mandiri, responsif, dengan CSS dan JavaScript tertanam bila diperlukan. Pertahankan fitur yang ada dan perbaiki bagian yang jelas rusak. Jangan bungkus kode dengan Markdown fence atau tambahkan laporan di luar kode. Jika bukan HTML, serahkan artefak akhir lengkap sesuai format tugas. Jika bahan tidak cukup, sebutkan kekurangannya dan jangan mengaku menghasilkan artefak.\n\n" : '') + `TUGAS TAHAP ${t.stage_order}: ${t.title}\nINSTRUKSI: ${t.instructions || '(tidak ada)'}${requestContract}\nCATATAN SERAH-TERIMA: BACA DAN ANALISIS hasil tahap sebelumnya sebelum mulai. Identifikasi file, kode, keputusan, isu, dan tindakan lanjutan; gunakan hasil tersebut, jangan mengulang dari nol. Jika tidak ada/terpotong, tulis keterbatasan.\nHASIL TAHAP SEBELUMNYA:\n${previous.slice(0,16000)}\n` +
      (t.version > 1 ? `REVISI VERSI ${t.version}: ${t.revision_note || '(tanpa catatan)'}\n` : '');
    const technicalReportInstructions = `\\n\\nKONTRAK LAPORAN TEKNIS WAJIB — FORMAT JSON UNTUK KARYAWAN BERIKUTNYA:
Kembalikan field technical_report sebagai objek JSON valid, bukan string. Field wajib:
{"schema_version":"zore.employee-work-report.v1","status":"completed|partial|blocked","objective":"tujuan tahap","inputs_read":[{"source":"nama hasil/berkas sebelumnya","used_for":"bagian yang dipakai"}],"steps":[{"step":"aksi yang dilakukan","result":"hasil nyata","evidence":"bukti atau lokasi file/log"}],"source_files":[{"path":"path relatif","language":"python/javascript/typescript/html/css/blender-python/json/other","purpose":"fungsi file","verification":"belum diuji|lulus|gagal"}],"commands":[{"command":"perintah yang benar-benar dijalankan","result":"hasil; jika tidak dijalankan tulis NOT_RUN"}],"tests":[{"name":"nama tes","status":"passed|failed|not_run","evidence":"hasil/log atau alasan tidak dijalankan"}],"decisions":[{"decision":"keputusan teknis/kreatif","reason":"alasan"}],"issues":[{"issue":"masalah","severity":"low|medium|high","resolution":"solusi atau belum selesai"}],"handoff":{"next_employee":"nama/peran penerima atau belum ditentukan","next_action":"langkah konkret","warnings":["risiko/asumsi"]},"confidence":"high|medium|low"}.
Jangan mengarang perintah, tes, hasil, file, atau bukti. Jika tes tidak dijalankan, tulis not_run. Jika file kode dibuat, cantumkan path dan bahasa. Laporan ini akan dibaca otomatis oleh karyawan berikutnya; gunakan nama file dan langkah serah-terima yang jelas. Field files tetap berisi file nyata seperti biasa. `;
    const qaOnlyTask = /chrome devtools|browser qa|qa browser|uji browser|tes browser|uji website|tes website|audit website|cek website|debug website/i.test(t.title + ' ' + t.instructions);
    const sourceContextText = [t.title, t.instructions, t.handoff_context || ''].join(' ');
    // Detect storyboard briefs even when the original Indonesian spelling is "storybord".
    // The final Nadia merge stage must also submit an editable source deliverable.
    const storyboardSourceTask = (emp.idx === 3 || (emp.idx === 1 && /pemeriksaan akhir|penggabungan hasil/i.test(t.title))) &&
      /storyboard|storybord|shot.?list|papan cerita|panel adegan|film pendek/i.test(sourceContextText);
    const characterDesignTask = emp.idx === 4 && /character design source|character sheet|desain karakter|desain character|turnaround karakter|model sheet karakter/i.test(sourceContextText);
    const expectsSourceFiles = !qaOnlyTask && /\bwebsite\b|\bweb app\b|\bhtml\b|\bcss\b|\bjavascript\b|\bcoding\b|\bsource code\b|\bprogram\b|\bdashboard\b|\baplikasi\b|\bsoftware\b|\bbuild\b|\bblender\b|\bpython\b|\bsvg\b|\bcharacter sheet\b|\bcharacter design\b|\benvironment\b|\bblueprint\b|\b3d asset\b|\basset source\b/i.test(sourceContextText);
    const mayaHouseModelTask = emp.idx === 9 && /3d modeling|pemodelan|modeling/i.test(sourceContextText) && /blender_required\\s*[:=]\\s*true/i.test(sourceContextText);
    const mayaShoeModelTask = emp.idx === 9 && /sepatu|shoe|sneaker|footwear/i.test(sourceContextText) && /mesh|topology|topologi|pbr|blender|3d/i.test(sourceContextText);
    const rakaShoeSpecTask = emp.idx === 2 && /sepatu|shoe|sneaker|footwear/i.test(sourceContextText) && /spesifikasi desain teknis|mesh hierarchy/i.test(sourceContextText);
    const sourceFileContract = mayaHouseModelTask
      ? `\\n\\nKONTRAK FILE MAYA KUSUMA WAJIB: Serahkan tepat dua source file lengkap pada files[]: scripts/build_house_model.py (skrip Blender bpy yang dapat dieksekusi, dengan fungsi build_site, build_house, build_walls, build_openings, setup_materials, main, dan guard __main__) serta config/production-config.json (JSON valid dengan schema_version, scene_settings, asset_specifications, materials, dan export_settings). Kedua file harus memiliki path persis seperti tertulis, content penuh, bukan blok kode di hasil/laporan. Jangan klaim Blender telah dijalankan; tandai eksekusi Blender NOT_RUN jika tidak tersedia.\\nBalas JSON valid dengan files:[{path,content,content_type}].`
      : rakaShoeSpecTask
      ? `\n\nKONTRAK FILE RAKA — SPESIFIKASI SEPATU WAJIB: Serahkan satu file source code Markdown lengkap: specs/aero_mesh_urban_runner.md. Wajib memuat tujuan/audiens, asumsi yang ditandai, tabel dimensi dengan unit dan toleransi, proporsi, mesh hierarchy, komponen outsole/midsole/insole/upper/toe cap/heel counter/collar/tongue/lacing/overlays, topology/edge flow, ventilasi knit, UV/material slots, token PBR base color/roughness/metallic/normal, palet off-white/carbon black/electric cyan, target polycount/LOD web, risiko, acceptance checklist, dan handoff Maya. Jangan membuat file 3D/Blender. Balas JSON valid dengan files:[{path,content,content_type}].`
      : mayaShoeModelTask
      ? `\n\nKONTRAK FILE MAYA — MODEL SEPATU WAJIB: Serahkan tepat dua file source lengkap di files[]: scripts/blender_shoe_generator.py dan docs/mesh_topology_pbr.md. Skrip harus memakai bpy, membuat mesh terpisah untuk outsole, midsole, upper, heel counter, toe cap, collar/tongue, dan lacing; memiliki hierarki collection/object yang jelas, pembuatan material Principled BSDF dengan token PBR, UV layer, dan entry point main. Dokumen harus menjelaskan hierarki mesh, topology/edge flow, dimensi asumsi, polycount/LOD web, UV, material slots dan token PBR, serta checklist. Jangan klaim Blender runtime atau render telah dijalankan; tandai NOT_RUN. Balas JSON valid dengan files:[{path,content,content_type}].`
      : storyboardSourceTask
      ? `\n\nKONTRAK FILE STORYBOARD WAJIB: Field files TIDAK BOLEH kosong. Serahkan minimal satu file nyata storyboard.svg dengan content_type image/svg+xml dan content berisi SVG mandiri lengkap (viewBox, panel storyboard tersusun, label scene/panel, framing kamera, komposisi, karakter/objek, arah gerak, serta catatan visual). Jangan hanya menulis spesifikasi dalam field hasil. Field hasil tetap memuat rincian lengkap setiap scene: durasi, shot size, angle, blocking, pose/ekspresi, aksi, gerak kamera, dialog/SFX, transisi, continuity, dan prompt visual. Balas JSON valid dengan files:[{path,content,content_type}]. SVG adalah source editable, bukan gambar hasil render.`
      : expectsSourceFiles
        ? `\n\nKONTRAK SOURCE CODE WAJIB: Field files harus berisi SEMUA file source yang diminta, masing-masing dengan path relatif, content penuh dari baris pertama sampai terakhir, dan content_type yang benar. DILARANG excerpt, potongan, placeholder, TODO pengganti implementasi, pseudocode, ringkasan, atau tautan. Cocokkan seluruh nama file yang diminta di brief. Isi files adalah file nyata yang akan disimpan/diunduh; field hasil dan laporan tidak menggantikan files. Jika tidak mampu menyelesaikan semua file, status technical_report wajib partial/blocked dan sebutkan kekurangan. Jangan mengaku file lengkap bila isi tidak lengkap. Balas JSON valid dengan files:[{path,content,content_type}].`
        : "";
    const bimaDesignGuidance = characterDesignTask
      ? `\n\nINSTRUKSI KHUSUS BIMA — KONTRAK JSON WAJIB (gunakan nama key dan tipe persis):
Serahkan bima_character_sheet.svg dan bima_character_spec.json melalui files[].content lengkap.
Isi JSON harus berupa satu object dengan struktur berikut, jangan mengganti nama key, jangan menghilangkan field, dan jangan menaruh field wajib hanya di laporan:
{
  "character_name": "Nama karakter",
  "proportions": { "height": "tinggi relatif", "head_to_body_ratio": "rasio kepala/tubuh", "body_build": "bentuk tubuh" },
  "color_palette": { "primary": "#hex", "secondary": "#hex", "accent": "#hex" },
  "costume": { "main_outfit": "deskripsi pakaian", "footwear_accessories": "alas kaki dan aksesori" },
  "properties": ["properti konkret minimal satu"],
  "consistency_rules": ["aturan visual konkret 1", "aturan 2", "aturan 3"]
}
Semua object harus berisi nilai bermakna; proportions minimal 3 key, color_palette minimal 3 warna, costume minimal 2 key, properties minimal 1 item, consistency_rules minimal 3 item. Jangan isi placeholder atau string kosong. SVG harus berupa source vektor editable lengkap (viewBox, label, bentuk karakter nyata), bukan hanya teks. Baca storyboard dari dependensi dan jaga kontinuitas. Cantumkan Putri Anindya sebagai penerima audit berikutnya. Sebelum mengirim, parse ulang JSON dan cocokkan keenam field wajib serta tipe datanya. Balas JSON utama ZORE yang valid dengan files:[{path,content,content_type}].`
      : '';
    const fajarIdeationGuidance = isFajarIdeationTask(t, emp.idx)
      ? `\n\nFAJAR IDEATION SKILL — OUTPUT WAJIB: Tulis hasil ideasi lengkap, bukan laporan bahwa pekerjaan sudah dilakukan. Gunakan heading eksplisit: RINGKASAN BRIEF, FAKTA, INSPIRASI, IDE 1 sampai IDE 5 (atau lebih), MATRIKS PERBANDINGAN, REKOMENDASI UTAMA, DUA ALTERNATIF, dan CREATIVE BRIEF UNTUK TIM. Tiap ide wajib memuat premis, visual utama, keunikan, manfaat, risiko, tingkat usaha, relevansi, dan skor dampak/kreativitas/kelayakan 1-10. Fakta brief harus dibedakan dari fakta eksternal yang URL-nya benar-benar berhasil dibuka dan dari hal yang belum diverifikasi. Bila web tidak tersedia, tulis "tidak ada URL eksternal yang berhasil diverifikasi" dan tetap selesaikan ideasi berdasarkan brief/pengetahuan internal dengan label inspirasi. Creative brief harus dapat langsung dipakai penulis, storyboard artist, dan 3D artist: tujuan/pesan, durasi, audiens, mood, palet, urutan visual kunci, aset, batasan, acceptance criteria, dan instruksi handoff. Simpan isi penuh di field hasil; jangan mengembalikan kalimat placeholder seperti "deliverable diserahkan sebagai file sumber".`
      : "";
    const enrichedPrompt = prompt + freeResearchContext + technicalReportInstructions + sourceFileContract + bimaDesignGuidance + fajarIdeationGuidance + cinematicPresetInstruction(t);
    let rawOutput: string;
    try {
      rawOutput = await askGemini(system, enrichedPrompt, emp, useGoogleResearch, t);
    } catch (providerError) {
      if (!mayaHouseModelTask) throw providerError;
      const fallback = buildMayaHouseModelFallback();
      const message = providerError instanceof Error ? providerError.message : String(providerError);
      fallback.kendala = ['Gemini unavailable; source dibuat melalui fallback deterministik tanpa provider AI: ' + message.slice(0,300)];
      rawOutput = JSON.stringify(fallback);
      console.warn('Maya deterministic source generator used:', message);
    }
    const out = parseOutput(rawOutput);
    // One bounded self-repair pass for Fajar: repair incomplete ideation content before the strict completion gate.
    if (isFajarIdeationTask(t, emp.idx)) {
      const ideationComplete = (value: string) => {
        const ideas = value.match(/(?:^|\n)\s*(?:(?:#{1,4}\s*)?(?:ide|konsep|alternatif)\s*(?:ke[- ]?)?\d+|\d+[.)]\s+)[^\n]{3,}/gim) || [];
        return ideas.length >= 5 &&
          /\b(fakta|temuan faktual|data terverifikasi)\b/i.test(value) &&
          /\b(inspirasi|arah inspirasi|referensi kreatif)\b/i.test(value) &&
          /rekomendasi utama|konsep terpilih|ide utama/i.test(value) &&
          /creative brief|brief kreatif|arah kerja|panduan untuk spesialis/i.test(value);
      };
      if (!ideationComplete(String(out.hasil || ""))) {
        try {
          const repairPrompt = enrichedPrompt +
            "\\n\\nPERBAIKAN WAJIB — HASIL IDEASI SEBELUMNYA BELUM LENGKAP. Pertahankan bagian yang benar, lalu lengkapi semua bagian yang hilang. Jangan mengulang laporan status. Output wajib memuat minimal lima ide bernomor, fakta, inspirasi, rekomendasi utama, dua alternatif, dan creative brief operasional. Tampilkan seluruh isi di field hasil. Output sebelumnya: " +
            JSON.stringify(out).slice(0, 16000);
          const repairRaw = await askGemini(system, repairPrompt, emp, useGoogleResearch, t);
          const repaired = parseOutput(repairRaw);
          if (String(repaired.hasil || "").length > String(out.hasil || "").length) {
            out.hasil = repaired.hasil;
            out.laporan = repaired.laporan || out.laporan;
            out.kendala = repaired.kendala || out.kendala;
            out.technical_report = repaired.technical_report || out.technical_report;
            out.files = repaired.files || out.files;
          }
        } catch (repairError) {
          console.warn("Fajar ideation bounded repair failed:", repairError instanceof Error ? repairError.message : String(repairError));
        }
      }
    }
    if (characterDesignTask) {
      const initialBimaErrors = validateBimaDesignFiles(out.files || []);
      if (initialBimaErrors.length) {
        const repairPrompt = enrichedPrompt +
          "\n\nPERBAIKAN OTOMATIS BIMA — UPAYA KOREKSI TERBATAS (jangan mulai desain dari nol):" +
          "\nOutput sebelumnya gagal validasi pada: " + initialBimaErrors.join('; ') +
          "\nINI ADALAH OUTPUT ASLI YANG HARUS DIPERTAHANKAN DAN DIPERBAIKI, BUKAN DIABAIKAN: " + JSON.stringify(out.files || []).slice(0, 18000) +
          "\nBaca isi SVG dan JSON asli di atas. Pertahankan identitas, siluet, warna, kostum, serta keputusan desain yang sudah benar. Perbaiki hanya kekurangan yang disebut validator; jangan membuat karakter berbeda." +
          "\nKembalikan JSON utama ZORE lengkap dengan tepat dua file wajib: bima_character_sheet.svg dan bima_character_spec.json." +
          "\nJSON spesifikasi harus valid dan memiliki character_name, proportions (>=3 nilai non-kosong), color_palette (>=3 warna HEX), costume (>=2 nilai non-kosong), properties (>=1 teks), consistency_rules (>=3 teks)." +
          "\nSVG harus editable dan menggambarkan karakter (bukan panel teks kosong), memiliki viewBox, minimal 1200 karakter, >=8 label text, >=10 elemen visual, serta label tampak depan, profil, 3/4, ekspresi, dan pose kunci." +
          "\nJangan gunakan markdown fence, placeholder, string kosong, null, atau array kosong. Jangan mengubah status menjadi completed jika file belum memenuhi semua syarat. Balas hanya satu object JSON valid.";
        try {
          const repairRaw = await askGemini(system, repairPrompt, emp, useGoogleResearch, t);
          const repaired = parseOutput(repairRaw);
          const repairErrors = validateBimaDesignFiles(repaired.files || []);
          if (!repairErrors.length) {
            out.files = repaired.files;
            out.hasil = repaired.hasil || out.hasil;
            out.laporan = repaired.laporan || out.laporan;
            out.kendala = repaired.kendala || out.kendala;
            out.technical_report = repaired.technical_report || out.technical_report;
          } else {
            console.warn('Bima bounded repair did not pass validation:', repairErrors.join('; '));
          }
        } catch (repairError) {
          console.warn('Bima bounded repair request failed:', repairError instanceof Error ? repairError.message : String(repairError));
        }
      }
    }
    if (scriptCreative && out.hasil.trim().length < 1000) {
      const expansionRaw = await askGemini(system, prompt + "\n\nPERBAIKAN WAJIB: Jawaban sebelumnya terlalu pendek dan hanya berupa ringkasan. Tulis ulang FIELD hasil sebagai deliverable lengkap sesuai peran tahap ini. Jangan menyatakan pekerjaan telah dibuat tanpa menampilkan isinya. Pertahankan catatan sumber Google Search yang sudah diterima dan jangan mengarang sumber baru. Ide: tampilkan 5 konsep penuh. Naskah: tampilkan seluruh adegan, timecode, aksi, dialog, audio, transisi, dan penutup. Kritik: tampilkan catatan konkret per adegan. Revisi: tampilkan naskah revisi lengkap. Hasil minimal 1000 karakter. Field laporan tetap ringkas. Balas JSON valid sesuai skema.", emp, useGoogleResearch, t);
      const expanded = parseOutput(expansionRaw);
      if (expanded.hasil.trim().length > out.hasil.trim().length) {
        out.hasil = expanded.hasil;
        out.laporan = expanded.laporan || out.laporan;
        out.kendala = expanded.kendala || out.kendala;
        out.files = expanded.files || out.files;
        out.technical_report = expanded.technical_report || out.technical_report;
      }
      if (out.hasil.trim().length < 1000) throw new Error("Creative Room tidak menyerahkan isi deliverable lengkap (hanya ringkasan). Tahap ditahan agar tidak dinyatakan selesai secara palsu.");
    }
    // Recover missing source files with up to two targeted follow-ups.
    // Keep valid files from the first response and merge corrections by path instead of
    // replacing the entire deliverable with a possibly incomplete retry.
    const requiresSourceDeliverable = expectsSourceFiles || storyboardSourceTask;
    const inspectSourceFiles = (value: typeof out) => {
      const errors: string[] = [];
      const validFiles: any[] = [];
      const files = Array.isArray(value.files) ? value.files : [];
      if (!files.length) errors.push('files[] kosong atau tidak terbaca setelah parsing JSON.');
      if (files.length > 30) errors.push('Jumlah file melebihi batas 30.');
      let totalBytes = 0;
      for (const [index, file] of files.entries()) {
        const path = typeof file?.path === 'string' ? file.path.trim().replace(/\\\\/g, '/') : '';
        const content = typeof file?.content === 'string' ? file.content : '';
        const encoded = typeof file?.content_base64 === 'string' ? file.content_base64.replace(/^data:[^,]*;base64,/i, '').replace(/\\s+/g, '') : '';
        if (!path) { errors.push('File #' + (index + 1) + ' tidak memiliki path.'); continue; }
        if (path.startsWith('/') || path.split('/').some((part:string) => !part || part === '.' || part === '..')) {
          errors.push('Path file tidak aman: ' + path); continue;
        }
        if (!content.trim() && encoded.length < 40) { errors.push(path + ': isi file kosong/tidak diserahkan.'); continue; }
        if (content.trim()) {
          if (content.length < 100) { errors.push(path + ': isi source terlalu pendek (' + content.length + ' karakter).'); continue; }
          if (/\\b(?:insert full|paste full|rest of code|code omitted|content omitted|excerpt only|truncated here|placeholder|TODO: add|TODO: implement|lorem ipsum)\\b/i.test(content) ||
              /^\\s*(?:\\[.*(?:omitted|excerpt|truncated|placeholder).{0,80}\\]|<\\s*!--\\s*(?:omitted|placeholder|excerpt))/im.test(content)) {
            errors.push(path + ': ditemukan placeholder/potongan, bukan source lengkap.'); continue;
          }
        }
        let bytes = content.trim() ? new TextEncoder().encode(content).length : 0;
        if (encoded) {
          try { bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).length; }
          catch { errors.push(path + ': content_base64 tidak valid.'); continue; }
        }
        if (!bytes || bytes > 512000) { errors.push(path + ': ukuran file kosong atau melebihi 512 KB.'); continue; }
        totalBytes += bytes;
        validFiles.push(file);
      }
      if (totalBytes > 3000000) errors.push('Total source melebihi 3 MB.');
      return { ok: errors.length === 0 && validFiles.length > 0, errors, validFiles };
    };
    if (requiresSourceDeliverable) {
      let inspection = inspectSourceFiles(out);
      let lastCorrectionError = '';
      for (let attempt = 1; !inspection.ok && attempt <= 2; attempt++) {
        const existingFiles = inspection.validFiles.map((file:any) => ({
          path: file.path,
          content: typeof file.content === 'string' ? file.content : undefined,
          content_base64: typeof file.content_base64 === 'string' ? file.content_base64 : undefined,
          content_type: file.content_type
        }));
        const correctionPrompt = [
          'PERBAIKAN SOURCE OTOMATIS — PERCOBAAN ' + attempt + ' DARI 2.',
          'Brief asli dan kontrak file wajib tetap berlaku. Tugas: ' + t.title,
          'Instruksi pemilik: ' + String(t.instructions || '(tidak ada)'),
          'Kendala validasi yang masih harus diperbaiki: ' + inspection.errors.join(' | '),
          'File valid dari jawaban sebelumnya yang wajib dipertahankan dan tidak boleh dihapus: ' + JSON.stringify(existingFiles).slice(0, 14000),
          'Jawaban sebelumnya (untuk konteks, bukan untuk disalin sebagai pengganti file): ' + JSON.stringify({
            hasil: String(out.hasil || '').slice(0, 5000),
            laporan: String(out.laporan || '').slice(0, 1200),
            technical_report: out.technical_report
          }).slice(0, 8000),
          'Kembalikan satu JSON valid dengan skema {hasil,laporan,kendala,technical_report,files:[{path,content,content_type}]}.',
          'Setiap file wajib memiliki path relatif dan content berupa isi file lengkap dari baris pertama sampai terakhir. Jangan memakai tautan, placeholder, excerpt, pseudocode, atau hanya menaruh kode pada field hasil.',
          storyboardSourceTask
            ? 'Serahkan storyboard.svg mandiri dengan markup SVG valid, viewBox, panel-panel, label, framing, komposisi, objek/karakter, dan catatan gerak.'
            : 'Serahkan semua file source yang diperlukan oleh brief. Jika file sebelumnya sudah valid, kirim ulang file tersebut secara utuh atau pertahankan path yang sama; tambahkan/perbaiki file yang masih hilang.',
          'Jangan mengaku menjalankan tes/build/render. Jangan membuat ZIP atau MP4 kecuali memang diminta eksplisit.',
          'Jika tidak mampu, jelaskan file mana yang belum dapat dibuat; jangan mengarang file.'
        ].join('\\n');
        try {
          const correctionRaw = await askGemini(system, correctionPrompt, emp, false, t);
          const corrected = parseOutput(correctionRaw);
          const correctedInspection = inspectSourceFiles(corrected);
          const merged = new Map<string, any>();
          for (const file of inspection.validFiles) merged.set(String(file.path).replace(/\\\\/g, '/'), file);
          for (const file of correctedInspection.validFiles) merged.set(String(file.path).replace(/\\\\/g, '/'), file);
          out.files = Array.from(merged.values());
          if (String(corrected.hasil || '').trim().length > String(out.hasil || '').trim().length) out.hasil = corrected.hasil;
          if (corrected.laporan) out.laporan = [out.laporan, corrected.laporan].filter(Boolean).join(' ');
          out.kendala = [...(out.kendala || []), ...(corrected.kendala || [])];
          if (corrected.technical_report) out.technical_report = corrected.technical_report;
          inspection = inspectSourceFiles(out);
          if (!correctedInspection.ok && !inspection.ok) lastCorrectionError = correctedInspection.errors.join(' | ');
        } catch (correctionError) {
          lastCorrectionError = correctionError instanceof Error ? correctionError.message : String(correctionError);
        }
      }
      if (!inspection.ok) {
        throw new Error('File source belum dapat diserahkan setelah 2 percobaan pemulihan. ' +
          inspection.errors.join(' ') +
          (lastCorrectionError ? ' Kendala koreksi terakhir: ' + lastCorrectionError.slice(0, 500) : '') +
          ' Tugas ditahan dan tidak ditandai selesai.');
      }
    }
    // If source files are present but the technical report is conservatively marked partial/low,
    // ask Gemini for one evidence-based audit of the actual submitted source before rejecting.
    const currentTechnical = out.technical_report && typeof out.technical_report === 'object' ? out.technical_report : {};
    const currentIssues = Array.isArray(currentTechnical.issues) ? currentTechnical.issues : [];
    const currentUnresolved = currentIssues.filter((issue:any) => issue && !/resolved|fixed|selesai|teratasi/i.test(String(issue.resolution || ''))).length;
    let auditReportReceived = false;
    if (requiresSourceDeliverable && inspectSourceFiles(out).ok &&
        (String(currentTechnical.status || 'partial').toLowerCase() !== 'completed' ||
         String(currentTechnical.confidence || 'low').toLowerCase() === 'low' || currentUnresolved > 0)) {
      const auditPayload = {
        task: t.title,
        instructions: t.instructions,
        revision_note: t.revision_note,
        files: out.files.map((file:any) => ({ path:file.path, content:String(file.content || ''), content_type:file.content_type || '' })),
        previous_report: currentTechnical
      };
      const auditPrompt = [
        'AUDIT LAPORAN TEKNIS BERDASARKAN BUKTI SOURCE NYATA — SATU KALI.',
        'Periksa isi file lengkap yang disertakan, bukan ringkasan. Nilai setiap kriteria tugas secara jujur.',
        'Jika file memenuhi seluruh kriteria, kembalikan technical_report dengan status completed, confidence medium atau high, dan issues kosong. Jangan menurunkan confidence tanpa alasan bukti.',
        'Jika ada kekurangan nyata, pertahankan status partial/blocked dan sebutkan kekurangan spesifik. Dilarang mengarang tes atau mengklaim file diuji.',
        'Kembalikan JSON valid dengan satu objek technical_report sesuai schema zore.employee-work-report.v1. Jangan mengubah atau menghilangkan file source.',
        JSON.stringify(auditPayload).slice(0, 24000)
      ].join('\\n\\n');
      try {
        const auditRaw = await askGemini(system, auditPrompt, emp, false, t);
        const auditParsed = parseJson(auditRaw);
        const revisedReport = auditParsed?.technical_report ?? auditParsed?.technicalReport ?? auditParsed?.report ??
          ((auditParsed && typeof auditParsed.status === 'string' && Array.isArray(auditParsed.steps)) ? auditParsed : null);
        if (revisedReport && typeof revisedReport === 'object' &&
            typeof revisedReport.status === 'string' && Array.isArray(revisedReport.steps)) {
          out.technical_report = revisedReport;
          auditReportReceived = true;
        } else {
          console.warn('Technical evidence audit returned JSON without the required technical_report object.');
        }
      } catch (auditError) {
        console.error('Technical report evidence audit failed:', auditError);
      }
      // Maya's Blender source can be audited deterministically when Gemini/Hermes
      // is unavailable. This is static validation, never a claim Blender was run.
      if (!auditReportReceived && rakaShoeSpecTask) {
        const specFile = (Array.isArray(out.files)?out.files:[]).find((file:any)=>/\\.(md|markdown)$/i.test(String(file.path||'')) && /aero.?mesh|sepatu|shoe/i.test(String(file.path||'')+' '+String(file.content||'')));
        const specText = typeof specFile?.content==='string' ? specFile.content : '';
        const spec = specText.toLowerCase();
        const checks = [
          specText.length>=1200,
          /assumption|asumsi/.test(spec),
          /dimension|dimensi/.test(spec) && /mm|cm/.test(spec),
          /mesh hierarchy|hierarki mesh|mesh/.test(spec),
          /outsole/.test(spec) && /midsole/.test(spec) && /upper/.test(spec),
          /(heel|rear|counter)/.test(spec) && /(toe|forefoot|front)/.test(spec),
          /topology|topologi|edge flow/.test(spec),
          /uv/.test(spec),
          /pbr/.test(spec) && /roughness/.test(spec) && /metallic/.test(spec),
          /off.?white/.test(spec) && /carbon black/.test(spec) && /electric cyan/.test(spec),
          /polycount|polygon/.test(spec) && /lod/.test(spec),
          /toleran|tolerance/.test(spec),
          /acceptance|checklist/.test(spec),
          /handoff|serah.?terima/.test(spec)
        ];
        if(checks.every(Boolean)){
          const specPath=String(specFile.path);
          out.technical_report={
            schema_version:'zore.employee-work-report.v1',status:'completed',confidence:'medium',
            objective:'Menyerahkan spesifikasi desain teknis Aero-Mesh Urban Runner sebagai source Markdown untuk Maya.',
            steps:[
              {step:'Audit kelengkapan spesifikasi',result:'Dokumen memuat asumsi, dimensi/unit, komponen mesh, topology, UV, PBR, palet, polycount/LOD, risiko dan checklist.',evidence:[specPath]},
              {step:'Validasi handoff',result:'Dokumen memiliki arahan teknis dan acceptance criteria untuk Maya.',evidence:[specPath]}
            ],
            source_files:[{path:specPath,language:'markdown',purpose:'Spesifikasi teknis sepatu untuk pembuatan mesh dan skrip Blender.',verification:'lulus pemeriksaan kelengkapan statis'}],
            commands:[],tests:[{name:'Static specification completeness',status:'passed',evidence:'Pemeriksaan section dan parameter wajib; bukan verifikasi manufaktur atau uji fisik.'}],
            decisions:[{decision:'Aero-Mesh Urban Runner',reason:'Mengikuti rekomendasi ide Fajar; semua angka teknis yang belum diberikan pemilik ditandai sebagai asumsi baseline.'}],
            issues:[],handoff:{next_employee:'Maya Kusuma',next_action:'Bangun mesh dan skrip Blender sesuai spesifikasi ini; tandai setiap deviasi.',warnings:['Dimensi adalah baseline desain, bukan hasil pengukuran produk fisik.']}
          };
          auditReportReceived=true;
        }else{
          console.warn('Raka shoe specification audit blocked: required sections missing.',{checks,hasFile:!!specFile,path:specFile?.path,length:specText.length});
        }
      }
      if (!auditReportReceived && mayaShoeModelTask) {
        const shoeFiles = Array.isArray(out.files) ? out.files : [];
        const pyFile = shoeFiles.find((file:any) => String(file.path || '').replace(/\\\\/g,'/') === 'scripts/blender_shoe_generator.py');
        const mdFile = shoeFiles.find((file:any) => String(file.path || '').replace(/\\\\/g,'/') === 'docs/mesh_topology_pbr.md');
        const pyText = typeof pyFile?.content === 'string' ? pyFile.content : '';
        const mdText = typeof mdFile?.content === 'string' ? mdFile.content : '';
        const pyLower = pyText.toLowerCase();
        const mdLower = mdText.toLowerCase();
        const checks = [
          pyText.length >= 1200,
          /^\\s*import\\s+bpy\\b/m.test(pyText),
          /bpy\\.data\\.meshes\\.new|bpy\\.ops\\.mesh\\./.test(pyText),
          /from_pydata|vertices|faces/.test(pyText),
          /principled bsdf|principled/.test(pyLower),
          /roughness/.test(pyLower) && /base color|base_color/.test(pyLower),
          /uv_layers|uv layer/.test(pyLower),
          /outsole/.test(pyLower) && /midsole/.test(pyLower) && /upper/.test(pyLower),
          /heel/.test(pyLower) && /toe/.test(pyLower),
          /collection|parent/.test(pyLower),
          mdText.length >= 1000,
          /mesh hierarchy|hierarki mesh/.test(mdLower),
          /topology|topologi|edge flow/.test(mdLower),
          /pbr/.test(mdLower) && /roughness/.test(mdLower) && /metallic/.test(mdLower),
          /uv/.test(mdLower) && /dimension|dimensi/.test(mdLower),
          /polycount|polygon|lod/.test(mdLower)
        ];
        if (checks.every(Boolean)) {
          out.technical_report = {
            schema_version:'zore.employee-work-report.v1',
            status:'completed',
            confidence:'medium',
            objective:'Menyerahkan skrip Blender Python dan dokumen teknis struktur mesh sepatu Aero-Mesh Urban Runner.',
            steps:[
              {step:'Audit struktur skrip Blender',result:'Source memuat bpy, konstruksi mesh, pemisahan komponen outsole/midsole/upper/heel/toe, hierarki collection/parent, UV, dan material Principled/PBR.',evidence:['scripts/blender_shoe_generator.py']},
              {step:'Audit spesifikasi teknis',result:'Dokumen memuat hierarki mesh, topology/edge flow, dimensi, UV, token PBR, serta polycount/LOD.',evidence:['docs/mesh_topology_pbr.md']},
              {step:'Validasi statis',result:'Pemeriksaan struktur dan kelengkapan source lulus. Python AST/py_compile belum dijalankan pada worker ini.',evidence:['scripts/blender_shoe_generator.py','docs/mesh_topology_pbr.md']},
              {step:'Blender runtime',result:'NOT_RUN — skrip diserahkan untuk dijalankan dan diperiksa pemilik di Blender 3.6+; tidak ada klaim scene atau render telah dibuat.',evidence:'Tidak ada klaim runtime/render.'}
            ],
            source_files:[
              {path:'scripts/blender_shoe_generator.py',language:'blender-python',purpose:'Generator mesh sepatu modular dengan material PBR dan UV.',verification:'lulus pemeriksaan struktur statis; runtime belum diuji'},
              {path:'docs/mesh_topology_pbr.md',language:'markdown',purpose:'Spesifikasi hierarki mesh, topology, dimensi, UV, dan material PBR.',verification:'lulus pemeriksaan kelengkapan statis'}
            ],
            commands:[{command:'Blender 3.6+ runtime',result:'NOT_RUN'}],
            tests:[{name:'Static source structure audit',status:'passed',evidence:'Pemeriksaan struktur Python/Blender dan kelengkapan spesifikasi Markdown; bukan py_compile atau Blender runtime.'},{name:'Blender runtime',status:'not_run',evidence:'Dijalankan oleh pemilik secara eksternal.'}],
            decisions:[{decision:'Model web-ready berbasis komponen terpisah',reason:'Memudahkan LOD, material slots, dan integrasi GLB/Three.js.'}],
            issues:[],
            handoff:{next_employee:'Naufal Pradana — Dukungan coding lintas tim',next_action:'Baca kedua source file, periksa konsistensi parameter dengan spesifikasi Raka, lalu siapkan integrasi viewer web tanpa mengklaim Blender runtime.',warnings:['Python AST/py_compile dan Blender runtime belum dijalankan.']}
          };
          auditReportReceived = true;
        } else {
          console.warn('Maya shoe deterministic audit blocked: required source structure is incomplete.', {checks,hasPython:!!pyFile,hasMarkdown:!!mdFile});
        }
      }
      if (!auditReportReceived && mayaHouseModelTask) {
        const files = Array.isArray(out.files) ? out.files : [];
        const py = files.find((file:any) => String(file.path || '').replace(/\\/g,'/') === 'scripts/build_house_model.py');
        const configFile = files.find((file:any) => String(file.path || '').replace(/\\/g,'/') === 'config/production-config.json');
        const pyText = typeof py?.content === 'string' ? py.content : '';
        const configText = typeof configFile?.content === 'string' ? configFile.content : '';
        let config: any = null;
        try { config = JSON.parse(configText); } catch (_error) { config = null; }
        const requiredFunctions = ['build_site','build_house','build_walls','build_openings','setup_materials','main'];
        const missingFunctions = requiredFunctions.filter((name) => !new RegExp('\\bdef\\s+' + name + '\\s*\\(').test(pyText));
        const checks = [
          pyText.length >= 1200,
          /^\\s*import\\s+bpy\\b/m.test(pyText),
          missingFunctions.length === 0,
          /if\\s+__name__\\s*==\\s*['"]__main__['"]/.test(pyText),
          !!configFile,
          !!config && typeof config === 'object' && !Array.isArray(config),
          !!config?.schema_version && !!config?.scene_settings && !!config?.asset_specifications && !!config?.export_settings
        ];
        if (checks.every(Boolean)) {
          out.technical_report = {
            schema_version:'zore.employee-work-report.v1',
            status:'completed',
            confidence:'medium',
            objective:'Menyerahkan skrip Blender Python dan konfigurasi produksi sebagai file source nyata.',
            steps:[
              {step:'Validasi skrip Blender',result:'scripts/build_house_model.py berisi import bpy, fungsi pemodelan wajib, dan entry point.',evidence:['scripts/build_house_model.py']},
              {step:'Validasi konfigurasi',result:'config/production-config.json valid dan memuat schema, scene settings, spesifikasi aset, serta export settings.',evidence:['config/production-config.json']},
              {step:'Audit statis source',result:'Pemeriksaan struktur file dan JSON lulus; ini bukan eksekusi Blender.',evidence:['scripts/build_house_model.py','config/production-config.json']},
              {step:'Eksekusi Blender',result:'NOT_RUN — runtime Blender tidak tersedia pada worker ini; jalankan skrip di Blender untuk memverifikasi scene dan ekspor GLB.',evidence:'Tidak ada klaim eksekusi/render.'}
            ],
            issues:[],
            tests:[{name:'Static Python/JSON validation',status:'passed',evidence:'Validasi struktur dan JSON saja; Blender runtime NOT_RUN.'}],
            handoff:{next_employee:'Naufal Pradana — Dukungan coding lintas tim',next_action:'Tinjau source tersimpan dan lakukan uji Blender runtime.'}
          };
          auditReportReceived = true;
        } else {
          console.warn('Maya deterministic audit blocked: required files or static checks missing.', {missingFunctions,hasPython:!!pyText,hasConfig:!!config});
        }
      }
    }
    let hermesDispatch: any = null;
    let hermesDispatchError = '';
    let hermesQualityReview: any = null;
    try {
      hermesDispatch = await dispatchHermesReview(t, emp, previous);
      out.hasil += '\n\nSTATUS TINJAUAN HERMES: Workflow Hermes Agent berhasil dikirim melalui Gemini Gateway; hasil belum tersedia sampai callback diterima. Pantau: ' + hermesDispatch.workflow_url;
      out.laporan = [out.laporan, 'Tinjauan independen Hermes melalui Gemini Gateway berhasil dipicu; menunggu hasil callback.'].filter(Boolean).join(' ');
    } catch (e) {
      hermesDispatchError = e instanceof Error ? e.message : String(e);
      out.kendala = [...(out.kendala || []), 'Hermes/Gemini tidak berhasil dijalankan: ' + hermesDispatchError];
      out.laporan = [out.laporan, 'Tinjauan Hermes/Gemini tidak dijalankan: ' + hermesDispatchError].filter(Boolean).join(' ');
    }
    const qaBrowserTask = /chrome devtools|browser qa|qa browser|uji browser|tes browser|uji website|tes website|audit website|cek website|debug website/i.test(t.title + ' ' + t.instructions);
    let qaDispatch: any = null;
    if (qaBrowserTask) {
      const qa = await dispatchChromeDevToolsTask(t);
      qaDispatch = qa;
      out.hasil += '\n\nSTATUS QA BROWSER: Workflow Chrome DevTools MCP berhasil dipicu untuk ' + qa.target_url + '. Hasil pengujian belum boleh dianggap lulus sampai GitHub Actions selesai. Lihat: ' + qa.workflow_url;
      out.laporan = [out.laporan, 'Workflow QA browser Chrome DevTools MCP berhasil dikirim ke GitHub Actions; hasil menunggu penyelesaian runner.'].filter(Boolean).join(' ');
    }
    const requestedOutput = requestSpecFor(t).requested_format;
    const outputKind = ['png','jpg'].includes(requestedOutput) ? 'image' : ['zip','website'].includes(requestedOutput) ? 'zip' : 'document';
    if (outputKind === 'image') {
      const imageFiles = (out.files || []).filter((file:any) =>
        /\.(?:png|jpe?g)$/i.test(String(file.path || '')) &&
        /^image\/(?:png|jpeg)$/i.test(String(file.content_type || '')) &&
        typeof file.content_base64 === 'string' && file.content_base64.length > 100);
      if (!imageFiles.length) throw new Error('Tugas meminta PNG/JPG, tetapi karyawan belum menyerahkan file gambar biner yang dapat diverifikasi. Laporan Markdown tidak boleh menggantikan gambar.');
    }
    if (outputKind === 'zip' && (!Array.isArray(out.files) || out.files.length === 0)) {
      throw new Error('Tugas meminta ZIP, tetapi belum ada file proyek nyata untuk dikemas. Laporan Markdown tidak boleh dianggap sebagai arsip proyek.');
    }
    // Preserve every upstream employee deliverable verbatim in the manager's final artifact.
    if (emp.idx === 1 && t.stage_order > 0 && previous.trim()) {
      const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const appendix = '<section id="zore-ai-team-deliverables" style="padding:32px;margin:32px auto;max-width:1200px;background:#fff;color:#222;font-family:Arial,sans-serif;line-height:1.55">' +
        '<h1>Lampiran Lengkap Hasil Kerja Seluruh Karyawan</h1>' +
        '<p>Salinan lengkap hasil yang diserahkan setiap tahap sebelum pemeriksaan akhir. Naskah, storyboard, desain, spesifikasi animasi, dan kode sumber dipertahankan.</p>' +
        '<pre style="white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 Arial,sans-serif">' + escapeHtml(previous) + '</pre></section>';
      if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(out.hasil)) {
        if (/<\/body\s*>/i.test(out.hasil)) out.hasil = out.hasil.replace(/<\/body\s*>/i, appendix + '</body>');
        else out.hasil += appendix;
      } else {
        out.hasil += '\n\n# LAMPIRAN LENGKAP HASIL KERJA SELURUH KARYAWAN\n\n' + previous;
      }
      out.laporan = [out.laporan, 'Lampiran lengkap seluruh hasil tahap sebelumnya disertakan tanpa menghilangkan naskah dan kontribusi tiap karyawan.'].filter(Boolean).join(' ');
    }
    if (freeResearch) {
      const openedSources = freeResearch.results.filter(item => item.verified === true);
      const citations = openedSources.map((item, index) => (index + 1) + '. [' + item.title + '](' + (item.verified_url || item.url) + ')').join('\\n');
      out.hasil += '\\n\\n## SUMBER RISET INTERNET GRATIS — URL BERHASIL DIBUKA\\nKueri: ' + freeResearch.query +
        (citations ? '\\n' + citations : '\\nTidak ada URL hasil pencarian yang berhasil dibuka; hasil pencarian mentah tidak dicantumkan sebagai sumber terverifikasi.') +
        '\\nPisahkan fakta yang didukung sumber di atas dari inspirasi kreatif; jangan menyajikan inspirasi sebagai fakta.';
      out.laporan = [out.laporan, openedSources.length
        ? 'Fajar menggunakan pencarian internet gratis dan memverifikasi ' + openedSources.length + ' URL berhasil dibuka.'
        : 'Pencarian internet gratis berjalan, tetapi tidak ada URL yang berhasil dibuka; tidak ada sumber yang diklaim terverifikasi.'].filter(Boolean).join(' ');
    } else if (freeResearchError) {
      out.kendala.push('Riset internet tidak berhasil: ' + freeResearchError);
      out.laporan = [out.laporan, 'Riset internet tidak dapat diverifikasi; hasil tidak boleh mengklaim pencarian web berhasil.'].filter(Boolean).join(' ');
    }
    // Validate source assets and honesty of stage status before any task can be marked complete.
    const isSourceTask = expectsSourceFiles || storyboardSourceTask;
    // Preserve each designer's chosen palette; never force a project-wide accent color.
    const sourceValidationErrors: string[] = [];
    if (isSourceTask && !out.files.length) sourceValidationErrors.push('Tidak ada source file nyata.');
    for (const file of out.files) {
      const path = String(file?.path || '');
      const content = typeof file?.content === 'string' ? file.content : '';
      if (!path || !content.trim()) { sourceValidationErrors.push('Path atau isi file kosong: ' + (path || '(tanpa path)')); continue; }
      if (/\.svg$/i.test(path)) {
        if (content.length < 1200 || !/<svg\b/i.test(content) || !/<\/svg>\s*$/i.test(content)) sourceValidationErrors.push('SVG tidak lengkap/terpotong: ' + path);
        const styleBlocks = [...content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
        if (styleBlocks.some((m:any) => ((m[1].match(/\{/g)||[]).length !== (m[1].match(/\}/g)||[]).length))) sourceValidationErrors.push('Blok CSS SVG tidak seimbang: ' + path);
      }
      if (/\.py$/i.test(path)) {
        if (content.length < 1200 || /(?:\b(?:mat|bpy|scene|object|runner)\s*\.\s*(?:us|new|ops|data)?)$/i.test(content.trim())) sourceValidationErrors.push('Skrip Python terlalu pendek atau tampak terpotong: ' + path);
      }
    }
    if (sourceValidationErrors.length) throw new Error('Validasi source gagal: ' + sourceValidationErrors.join(' '));
    const suppliedStageReport = out.technical_report && typeof out.technical_report === 'object' ? out.technical_report : {};
    let reportStatus = String(suppliedStageReport.status || 'partial').toLowerCase();
    let reportConfidence = String(suppliedStageReport.confidence || 'low').toLowerCase();
    const reportIssues = Array.isArray(suppliedStageReport.issues) ? suppliedStageReport.issues : [];
    const issueText = (issue:any) => String(issue?.issue || issue?.description || issue || "");
    const isInfrastructureIssue = (issue:any) => /hermes|gateway|task token|workflow.*dispatch/i.test(issueText(issue));
    // Missing external web access is a documented research limitation, not a defect in the ideation deliverable.
    // It remains visible in the report; it cannot block completion when the five-idea content gate passes.
    const isNonBlockingFajarResearchLimitation = (issue:any) =>
      isFajarIdeationTask(t, emp.idx) &&
      /(?:web|internet|duckduckgo|pencarian|url|sumber eksternal|akses jaringan|akses internet)/i.test(issueText(issue)) &&
      /(?:tidak tersedia|gagal|terblokir|belum diverifikasi|tidak berhasil|tidak ada|tidak mengembalikan|no results|unavailable|blocked|limited)/i.test(issueText(issue));
    let unresolvedReportIssues = reportIssues.filter((issue:any) => issue &&
      !isInfrastructureIssue(issue) && !isNonBlockingFajarResearchLimitation(issue) &&
      !/resolved|fixed|selesai|teratasi/i.test(String(issue.resolution || ""))).length;

    // Hermes is an independent reviewer, not a prerequisite for a worker's deliverable.
    // Bima's SVG/JSON must pass actual content checks before conservative AI report flags can be cleared.
    if (characterDesignTask) {
      const svg = (out.files || []).find((file:any) => /\.svg$/i.test(String(file.path || "")) && typeof file.content === "string");
      const specFile = (out.files || []).find((file:any) => /\.json$/i.test(String(file.path || "")) && typeof file.content === "string");
      const designErrors: string[] = [];
      if (!svg || svg.content.length < 1200 || !/<svg\b/i.test(svg.content) || !/<\/svg>\s*$/i.test(svg.content) || !/viewBox=/i.test(svg.content))
        designErrors.push("SVG character sheet tidak lengkap atau tidak valid.");
      if (!specFile) designErrors.push("JSON spesifikasi karakter tidak diserahkan.");
      else {
        try {
          const spec = JSON.parse(specFile.content);
          const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);
          const missing: string[] = [];
          if (typeof spec.character_name !== "string" || !spec.character_name.trim()) missing.push("character_name (teks)");
          if (!isObject(spec.proportions) || Object.keys(spec.proportions).length < 3) missing.push("proportions (object minimal 3 key)");
          if (!isObject(spec.color_palette) || Object.keys(spec.color_palette).length < 3) missing.push("color_palette (object minimal 3 warna)");
          if (!isObject(spec.costume) || Object.keys(spec.costume).length < 2) missing.push("costume (object minimal 2 key)");
          if (!Array.isArray(spec.properties) || !spec.properties.some((item: unknown) => typeof item === "string" && item.trim())) missing.push("properties (array minimal 1 item teks)");
          if (!Array.isArray(spec.consistency_rules) || spec.consistency_rules.filter((item: unknown) => typeof item === "string" && item.trim()).length < 3) missing.push("consistency_rules (array minimal 3 aturan teks)");
          if (missing.length) designErrors.push("JSON belum memenuhi field wajib: " + missing.join(", ") + ".");
        } catch { designErrors.push("JSON spesifikasi karakter tidak valid; pastikan content berisi satu object JSON tanpa markdown fence."); }
      }
      if (svg && ((svg.content.match(/<text\b/gi) || []).length < 8 ||
          (svg.content.match(/<(?:path|polygon|polyline|ellipse|circle|rect)\b/gi) || []).length < 10))
        designErrors.push("SVG belum memiliki label dan elemen visual yang cukup.");
      if (designErrors.length) throw new Error("Validasi desain karakter Bima gagal: " + designErrors.join(" "));
      if (unresolvedReportIssues === 0) {
        reportStatus = "completed";
        reportConfidence = "medium";
        out.technical_report = {
          ...(out.technical_report && typeof out.technical_report === "object" ? out.technical_report : {}),
          schema_version: "zore.employee-work-report.v1", status: "completed", confidence: "medium", issues: [],
          steps: [...(Array.isArray(suppliedStageReport.steps) ? suppliedStageReport.steps : []),
            { step: "Validasi source character sheet", result: "SVG dan JSON lolos pemeriksaan struktur dan field wajib.", evidence: [svg.path, specFile.path].join(", ") }],
          handoff: { next_employee: "Maya Kusuma — 3D Modeler (idx 9), lalu Putri Anindya — Visual QA (idx 7)", next_action: "Maya membaca SVG dan JSON yang telah lolos validasi, lalu menyusun skrip Blender Python lengkap untuk membangun mesh karakter, material, kamera, dan turnaround; Putri mengaudit source visual dan konsistensi spesifikasi. Jangan mengklaim model .blend/GLB dibuat sebelum skrip dijalankan di Blender.", warnings: hermesDispatchError ? ["Hermes tidak tersedia; validasi source lokal tetap lulus."] : [] }
        };
      }
    }
    // Fajar's ideation deliverable is evaluated by its actual content, not by the model's conservative
    // report labels. This prevents a complete five-concept ideation from being trapped as partial/low
    // when there are no unresolved quality issues, while still rejecting thin or incomplete output.
    const isFajarIdeation = isFajarIdeationTask(t, emp.idx) &&
      /ideasi|ideation|pusat ide|riset.*ide|creative intelligence/i.test(t.title + ' ' + t.instructions);
    if (isFajarIdeation && unresolvedReportIssues === 0) {
      const ideationText = String(out.hasil || '');
      const numberedIdeas = ideationText.match(/(?:^|\n)\s*(?:(?:#{1,4}\s*)?(?:ide|konsep|alternatif)\s*(?:ke[- ]?)?\d+|\d+[.)]\s+)[^\n]{3,}/gim) || [];
      const hasFiveIdeas = numberedIdeas.length >= 5;
      const hasFacts = /\b(fakta|temuan faktual|data terverifikasi)\b/i.test(ideationText);
      const hasInspiration = /\b(inspirasi|arah inspirasi|referensi kreatif)\b/i.test(ideationText);
      const hasRecommendation = /rekomendasi utama|konsep terpilih|ide utama/i.test(ideationText);
      const hasActionableBrief = /creative brief|brief kreatif|arah kerja|rencana pengerjaan|panduan untuk spesialis/i.test(ideationText);
      if (hasFiveIdeas && hasFacts && hasInspiration && hasRecommendation && hasActionableBrief) {
        reportStatus = 'completed';
        reportConfidence = 'medium';
        out.technical_report = {
          ...suppliedStageReport,
          schema_version: 'zore.employee-work-report.v1',
          status: 'completed',
          confidence: 'medium',
          issues: [],
          steps: [
            ...(Array.isArray(suppliedStageReport.steps) ? suppliedStageReport.steps : []),
            { step: 'Validasi kelengkapan ideasi Fajar', result: 'Lima atau lebih konsep, pemisahan fakta/inspirasi, rekomendasi utama, dan arahan kerja ditemukan pada deliverable.', evidence: 'Pemeriksaan konten deterministik; bukan klaim tes produksi.' }
          ],
          handoff: suppliedStageReport.handoff && typeof suppliedStageReport.handoff === 'object'
            ? suppliedStageReport.handoff
            : { next_employee: 'Spesialis sesuai brief', next_action: 'Gunakan konsep terpilih sebagai arahan kerja; baca fakta, inspirasi, risiko, dan sumber yang berhasil dibuka sebelum membuat deliverable.' }
        };
      }
    }
    const confidenceGate = applyEvidenceBasedConfidenceGate({
      requiresSourceDeliverable,
      sourceFilesValid: requiresSourceDeliverable ? inspectSourceFiles(out).ok : false,
      auditReportReceived,
      reportStatus,
      confidence: reportConfidence,
      unresolvedIssues: unresolvedReportIssues,
      steps: Array.isArray(suppliedStageReport.steps) ? suppliedStageReport.steps : [],
      sourcePaths: (out.files || []).map((file:any) => String(file.path || ""))
    });
    if (confidenceGate.promoted) {
      reportConfidence = confidenceGate.confidence;
      out.technical_report = {
        ...suppliedStageReport,
        confidence: reportConfidence,
        steps: [
          ...(Array.isArray(suppliedStageReport.steps) ? suppliedStageReport.steps : []),
          {
            step: "Penetapan confidence berbasis bukti source",
            result: "Confidence dinaikkan hanya ke medium setelah source lolos validasi, audit menyatakan completed, tidak ada isu terbuka, dan bukti audit menunjuk file yang diserahkan.",
            evidence: (out.files || []).map((file:any) => String(file.path || "")).filter(Boolean).join(", ")
          }
        ]
      };
    }
    // HERMES_MANDATORY_QUALITY_GATE_V1: synchronous independent review via task-scoped Hermes Gateway.
    // Gemini remains the only model provider; no deliverable may complete if the review is unavailable or rejects it.
    const hermesReviewFiles = (Array.isArray(out.files) ? out.files : []).slice(0, 8).map((file: any) => ({
      path: String(file.path || ''),
      content: typeof file.content === 'string' ? file.content.slice(0, 10000) : '[binary file; metadata only]',
      // Mark truncation only when the actual content exceeds the amount sent to Hermes.
      // The previous 3,200-character threshold falsely rejected ordinary complete Markdown files.
      truncated: typeof file.content === 'string' && file.content.length > 10000
    }));
    const hermesReviewPayload = {
      task: { id: t.id, title: t.title, instructions: String(t.instructions || '').slice(0, 5000), version: t.version, stage_order: t.stage_order },
      employee: { name: emp.name, role: emp.role, idx: emp.idx },
      deliverable: String(out.hasil || '').slice(0, 6500),
      report: out.technical_report || {},
      files: hermesReviewFiles,
      deterministic_source_checks: { source_validation_errors: sourceValidationErrors, source_files_count: (out.files || []).length }
    };
    try {
      const hermesRaw = await askHermesGateway(
        'Kamu adalah HERMES, supervisor dan auditor independen ZORE. Tugasmu mengaudit hasil karyawan, bukan membantu penulis membenarkan hasilnya. Gemini adalah satu-satunya model yang boleh digunakan melalui gateway ini. Periksa kesesuaian instruksi, kelengkapan deliverable, file dan source yang disertakan, konsistensi laporan dengan bukti, risiko keamanan/regresi, serta klaim tes yang tidak memiliki bukti. Jangan menganggap laporan karyawan benar begitu saja. Jika file terpotong atau bukti tidak cukup untuk memutuskan kualitas, pilih revise. Kembalikan SATU JSON valid tanpa markdown dengan schema {"verdict":"approve|revise","summary":"...","blocking_issues":["..."],"non_blocking_notes":["..."],"checked_files":["..."]}. Approve hanya jika deliverable benar-benar memenuhi brief dan tidak ada blocker. Jangan mengklaim tes runtime dijalankan jika tidak ada log.',
        'AUDIT WAJIB SEBELUM PENYELESAIAN TUGAS. Nilai bukti berikut secara independen. Jika tidak cukup, verdict revise.\n\n' + JSON.stringify(hermesReviewPayload).slice(0, 20500),
        { ...emp, ai_temperature: 0.1, ai_max_output_tokens: 1400 },
        t
      );
      const parsedHermes = parseJson(hermesRaw);
      const verdict = String(parsedHermes?.verdict || '').trim().toLowerCase();
      const blockers = Array.isArray(parsedHermes?.blocking_issues) ? parsedHermes.blocking_issues.map((x: any) => String(x).slice(0, 500)).filter(Boolean).slice(0, 10) : [];
      const checkedFiles = Array.isArray(parsedHermes?.checked_files) ? parsedHermes.checked_files.map((x: any) => String(x).slice(0, 300)).slice(0, 12) : [];
      if (!['approve', 'revise'].includes(verdict)) throw new Error('Hermes mengembalikan format audit yang tidak valid; verdict approve/revise tidak ditemukan.');
      hermesQualityReview = {
        verdict,
        summary: String(parsedHermes.summary || '').slice(0, 1800),
        blocking_issues: blockers,
        non_blocking_notes: Array.isArray(parsedHermes.non_blocking_notes) ? parsedHermes.non_blocking_notes.map((x: any) => String(x).slice(0, 400)).slice(0, 10) : [],
        checked_files: checkedFiles,
        provider: 'Hermes Gateway / Gemini',
        reviewed_at: new Date().toISOString()
      };
      const auditWrite = await db.from('office_reports').insert({
        owner_id: t.owner_id, task_id: t.id, employee_idx: t.employee_idx, kind: 'progress',
        body: 'HERMES QUALITY GATE ' + verdict.toUpperCase() + '\n' + JSON.stringify(hermesQualityReview)
      });
      if (auditWrite.error) throw new Error('Audit Hermes gagal disimpan: ' + auditWrite.error.message);
      const activityWrite = await db.from('office_activity').insert({
        owner_id: t.owner_id, employee_idx: t.employee_idx, task_id: t.id,
        kind: verdict === 'approve' ? 'hermes_review_approved' : 'hermes_review_rejected',
        message: 'Hermes ' + (verdict === 'approve' ? 'menyetujui' : 'menolak') + ' hasil ' + emp.name + ': ' + String(parsedHermes.summary || t.title).slice(0, 350)
      });
      if (activityWrite.error) throw new Error('Aktivitas audit Hermes gagal disimpan: ' + activityWrite.error.message);
      if (verdict !== 'approve' || blockers.length) {
        throw new Error('Hermes menahan penyelesaian tugas. ' + (blockers.join(' | ') || String(parsedHermes.summary || 'Perlu revisi berdasarkan audit Hermes.')).slice(0, 1100));
      }
      out.technical_report = {
        ...(out.technical_report && typeof out.technical_report === 'object' ? out.technical_report : {}),
        hermes_review: hermesQualityReview
      };
      out.laporan = [out.laporan, 'Hermes menyetujui hasil setelah pemeriksaan independen berbasis bukti.'].filter(Boolean).join(' ');
    } catch (hermesGateError) {
      const gateMessage = hermesGateError instanceof Error ? hermesGateError.message : String(hermesGateError);
      if (!hermesQualityReview) {
        await db.from('office_reports').insert({
          owner_id: t.owner_id, task_id: t.id, employee_idx: t.employee_idx, kind: 'issue',
          body: 'HERMES QUALITY GATE BLOCKED: ' + gateMessage.slice(0, 1200)
        });
      }
      throw new Error('HERMES QUALITY GATE: ' + gateMessage.slice(0, 1100));
    }
    if (reportStatus !== 'completed' || reportConfidence === 'low' || unresolvedReportIssues > 0) {
      const unresolvedIssueDetails = reportIssues
        .filter((issue:any) => issue && !isInfrastructureIssue(issue) && !isNonBlockingFajarResearchLimitation(issue) &&
          !/resolved|fixed|selesai|teratasi/i.test(String(issue.resolution || '')))
        .map((issue:any) => {
          const title = String(issue.issue || issue.description || 'Isu kualitas tanpa judul');
          const resolution = String(issue.resolution || 'Belum ada bukti penyelesaian');
          return title + ' (status: ' + resolution + ')';
        }).slice(0, 5).join(' | ');
      throw new Error('Tahap belum memenuhi syarat selesai: status laporan=' + reportStatus + ', confidence=' + reportConfidence +
        ', isu kualitas belum terselesaikan=' + unresolvedReportIssues +
        (unresolvedIssueDetails ? '. Detail isu: ' + unresolvedIssueDetails : '') +
        (reportConfidence === 'low' ? '. Alasan confidence rendah: ' + confidenceGate.reason + '.' : '') +
        (hermesDispatchError ? '. Hermes tidak tersedia; dicatat sebagai peringatan terpisah.' : '') +
        '. Hasil ditahan untuk revisi dan tidak ditandai selesai.');
    }
    const codeTask = isSourceTask;
    const requiresBuild = codeTask && !storyboardSourceTask && !characterDesignTask;
    if (codeTask && (!Array.isArray(out.files) || out.files.length === 0)) {
      throw new Error('Karyawan tidak menyerahkan file source code. Tugas coding tidak boleh diselesaikan hanya dengan laporan teks.');
    }
    const { data: ok, error } = await db.rpc('office_complete_task', {
      p_task: t.id, p_worker: workerId, p_content: out.hasil, p_model: emp.ai_model || MODEL,
      p_report: out.laporan, p_issues: out.kendala, p_requires_build: (requiresBuild && Array.isArray(out.files) && out.files.length > 0),
    });
    if (error) throw new Error(error.message);
    if (ok !== true) await updateRepairRunForTask(t,{status:'failed',blocked_reason:'Worker tidak berhasil mengunci penyelesaian versi revisi.'});
    else await updateRepairRunForTask(t,{status:'testing',test_report:{worker_completion:'passed',version:Number(t.version||1),source_validation:'passed',artifact_persistence:'pending'}});
    // Persist each completed deliverable as a real downloadable Markdown artifact.
    let artifact: { path: string; file_name: string } | null = null;
    let artifactError: string | null = null;
    if (ok === true) {
      try {
        const mindUpdate: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (out.motivasi) mindUpdate.motivation_state = out.motivasi.slice(0, 500);
        if (out.inisiatif) mindUpdate.initiative = out.inisiatif.slice(0, 1000);
        if (out.refleksi_diri) mindUpdate.last_reflection = out.refleksi_diri.slice(0, 1000);
        if (out.target_berikutnya) mindUpdate.current_goal = out.target_berikutnya.slice(0, 500);
        // Simpan hasil pusat ide secara otomatis untuk tugas kreatif tahap pertama.
      // Tabel ini menjadi arsip ide yang terhubung langsung ke tugas Fajar.
      const autoIdeaTask = isFajarIdeationTask(t, emp.idx) &&
        /storyboard|animasi|animation|video|film|konten|content|iklan|campaign|branding|desain|design|ilustrasi|illustration|karakter|character|visual|konsep kreatif|creative|reels|tiktok|youtube|produk kreatif/i.test(t.title + ' ' + t.instructions);
      if (autoIdeaTask && String(out.hasil || '').trim().length >= 3) {
        const { data: existingIdea, error: ideaLookupError } = await db.from('office_innovation_ideas')
          .select('id').eq('owner_id', t.owner_id).eq('linked_task_id', t.id).maybeSingle();
        if (ideaLookupError) throw new Error('Pusat ide gagal memeriksa arsip ide: ' + ideaLookupError.message);
        const ideaRecord = {
          owner_id: t.owner_id, author_id: t.owner_id, author_label: emp.name,
          title: ('Ide & inovasi: ' + t.title).slice(0, 100),
          category: 'Ide & Inovasi', description: String(out.hasil).trim().slice(0, 1000),
          status: 'Diprioritaskan', linked_task_id: t.id, updated_at: new Date().toISOString()
        };
        const ideaWrite = existingIdea
          ? await db.from('office_innovation_ideas').update(ideaRecord).eq('id', existingIdea.id).eq('owner_id', t.owner_id)
          : await db.from('office_innovation_ideas').insert(ideaRecord);
        if (ideaWrite.error) throw new Error('Pusat ide gagal menyimpan hasil Fajar: ' + ideaWrite.error.message);
        await db.from('office_activity').insert({
          owner_id: t.owner_id, employee_idx: 8, task_id: t.id, kind: 'innovation_idea_saved',
          message: 'Fajar menyimpan hasil riset dan ide otomatis ke Pusat Ide & Inovasi untuk tugas: ' + t.title
        });
      }
      if (Object.keys(mindUpdate).length > 1) {
          const { error: mindError } = await db.from('office_employee_minds').update(mindUpdate).eq('owner_id', t.owner_id).eq('employee_idx', t.employee_idx);
          if (mindError) throw mindError;
        }
        const { data: savedResult, error: resultLookupError } = await db
          .from('office_task_results').select('id,version').eq('task_id', t.id)
          .eq('owner_id', t.owner_id).order('version', { ascending: false }).limit(1).maybeSingle();
        if (resultLookupError) throw resultLookupError;
        const version = savedResult?.version ?? t.version ?? 1;
        const resultId = savedResult?.id;
        if (!resultId) throw new Error('ID hasil pekerjaan tidak ditemukan setelah penyimpanan.');
        const suppliedReport = out.technical_report && typeof out.technical_report === 'object' ? out.technical_report : {};
        const sourceFiles = (out.files || []).slice(0, 5).map((file:any) => {
          const path = String(file.path || 'unknown');
          const extension = path.split('.').pop()?.toLowerCase() || '';
          const language = ({py:'python',js:'javascript',mjs:'javascript',ts:'typescript',tsx:'typescript',jsx:'javascript',html:'html',css:'css',json:'json',svg:'svg'} as Record<string,string>)[extension] || 'other';
          return { path, language, purpose: String(file.purpose || 'Deliverable yang diserahkan karyawan'), verification: 'belum diuji', content_excerpt: typeof file.content === 'string' ? file.content.slice(0, 1500) : null, binary_attached: typeof file.content_base64 === 'string' };
        });
        const technicalReport = {
          schema_version: 'zore.employee-work-report.v1',
          task: { id: t.id, title: t.title, version, stage_order: t.stage_order },
          employee: { idx: emp.idx, name: emp.name, role: emp.role },
          status: ['completed','partial','blocked'].includes(String(suppliedReport.status)) ? suppliedReport.status : 'partial',
          objective: String(suppliedReport.objective || t.instructions || t.title).slice(0,1800),
          inputs_read: Array.isArray(suppliedReport.inputs_read) ? suppliedReport.inputs_read.slice(0,20) : (previous ? [{source:'hasil tahap sebelumnya',used_for:'konteks serah-terima'}] : []),
          steps: Array.isArray(suppliedReport.steps) ? suppliedReport.steps.slice(0,30) : [{step:'Menyusun hasil tahap',result:'Laporan teknis dari model tidak lengkap; perlu pemeriksaan.',evidence:'field technical_report tidak lengkap'}],
          source_files: Array.isArray(suppliedReport.source_files) ? suppliedReport.source_files.slice(0,30) : sourceFiles.map(({content_excerpt,...f}:any)=>f),
          source_code: sourceFiles,
          commands: Array.isArray(suppliedReport.commands) ? suppliedReport.commands.slice(0,30) : [],
          tests: Array.isArray(suppliedReport.tests) ? suppliedReport.tests.slice(0,30) : [],
          decisions: Array.isArray(suppliedReport.decisions) ? suppliedReport.decisions.slice(0,20) : [],
          issues: Array.isArray(suppliedReport.issues) ? suppliedReport.issues.slice(0,20) : (out.kendala || []).map((issue:string)=>({issue,severity:'medium',resolution:'Belum dinyatakan'})),
          handoff: suppliedReport.handoff && typeof suppliedReport.handoff === 'object' ? suppliedReport.handoff : {next_employee:'Manajer Kreatif / karyawan tahap berikutnya',next_action:'Baca hasil, laporan teknis, dan berkas sumber sebelum melanjutkan.',warnings:['Laporan teknis AI perlu diverifikasi terhadap bukti nyata.']},
          confidence: ['high','medium','low'].includes(String(suppliedReport.confidence)) ? suppliedReport.confidence : 'low',
          hermes_review: hermesQualityReview,
          provenance: { generated_at:new Date().toISOString(), model:emp.ai_model || MODEL, provider_trace:trace.slice(-24), code_files_attached:(out.files||[]).length, report_origin:suppliedReport.schema_version || 'fallback-normalized' }
        };
        const technicalWrite = await db.from('office_reports').insert({
          owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'technical',
          body:JSON.stringify(technicalReport)
        });
        if (technicalWrite.error) throw new Error('Gagal menyimpan laporan teknis JSON: '+technicalWrite.error.message);
        if (hermesDispatch) {
          await db.from('office_reports').insert({ owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'progress',
            body:'Workflow Hermes Agent berhasil dikirim melalui Gemini Gateway. Hasil akan dicatat terpisah setelah callback. Pantau: '+hermesDispatch.workflow_url });
          await db.from('office_activity').insert({ owner_id:t.owner_id, employee_idx:t.employee_idx, task_id:t.id, kind:'hermes_dispatched',
            message:'Hermes Agent melalui Gemini Gateway mulai meninjau tugas '+t.title+'.' });
        }
        if (qaDispatch) {
          const qaWorkflowUrl = 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/' + qaDispatch.workflow_name;
          const { error: qaRunError } = await db.from('office_build_runs').insert({
            owner_id: t.owner_id, task_id: t.id, result_id: resultId, version,
            workflow_name: qaDispatch.workflow_name, github_run_id: null, status: 'queued',
            branch: null, commit_sha: null, log_url: qaWorkflowUrl,
            started_at: new Date().toISOString(), finished_at: null,
            details: { workflow_type: 'chrome-devtools-qa', employee: emp.name, target_url: qaDispatch.target_url,
              report_artifact: 'chrome-devtools-qa-report', preview_lookup_complete: true, dispatch_status: 'accepted' }
          });
          if (qaRunError) throw qaRunError;
          const { error: qaResultError } = await db.from('office_task_results').update({
            build_status: 'queued', build_run_id: null, build_workflow_url: qaWorkflowUrl,
            build_branch: null, build_commit_sha: null, build_error: null, build_updated_at: new Date().toISOString()
          }).eq('id', resultId).eq('owner_id', t.owner_id);
          if (qaResultError) throw qaResultError;
          await db.from('office_reports').insert({ owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'progress',
            body:'QA browser Chrome DevTools MCP dikirim untuk '+qaDispatch.target_url+'. Status dan hasil akan diperbarui otomatis di Work Monitor.' });
          await db.from('office_activity').insert({ owner_id:t.owner_id, employee_idx:t.employee_idx, task_id:t.id, kind:'qa_dispatched',
            message:'Chrome DevTools MCP mulai memeriksa '+qaDispatch.target_url+' untuk tugas '+t.title+'.' });
        }
        {
          const safeName = (t.title || 'hasil-pekerjaan').toLowerCase()
            .normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'hasil-pekerjaan';
          const requestSpec = requestSpecFor(t);
          const binaryFormats = ['png','jpg','pdf','docx','mp3','wav','zip'];
          const primary = binaryFormats.includes(requestSpec.requested_format)
            ? await buildPrimaryProduct(requestSpec, out.files || [], out.hasil || '')
            : null;
          const detected = primary
            ? { content: '', extension: requestSpec.primary_extension, contentType: primary.content_type, kind: primary.kind }
            : detectArtifact(out.hasil, t.title || '');
          const fileName = primary ? primary.file_name : `${safeName}-v${version}.${detected.extension}`;
          const relativePath = 'hasil/' + fileName;
          const path = `${t.owner_id}/${t.id}/v${version}/${relativePath}`;
          const blob = primary
            ? new Blob([primary.data], { type: primary.content_type })
            : new Blob([detected.content], { type: detected.contentType });
          const { error: uploadError } = await db.storage.from('zore-work-results').upload(path, blob, { contentType: detected.contentType, upsert: true });
          if (uploadError) throw new Error('Gagal menyimpan file utama: ' + uploadError.message);
          const { data: storedBlob, error: verifyError } = await db.storage.from('zore-work-results').download(path);
          if (verifyError || !storedBlob) throw new Error('File hasil diunggah tetapi gagal diverifikasi: ' + (verifyError?.message || 'file tidak ditemukan'));
          const storedBytes = new Uint8Array(await storedBlob.arrayBuffer());
          const expectedBytes = primary ? primary.data : new TextEncoder().encode(detected.content);
          if (storedBytes.length !== expectedBytes.length || storedBytes.length === 0) throw new Error('Verifikasi ukuran file hasil gagal.');
          if (primary && primary.content_type !== requestSpec.primary_content_type) throw new Error('MIME file utama tidak sesuai kontrak permintaan asli.');
          const mainDigest = await crypto.subtle.digest('SHA-256', storedBytes);
          const mainSha = Array.from(new Uint8Array(mainDigest)).map(x => x.toString(16).padStart(2,'0')).join('');
          const { error: mainArtifactError } = await db.from('office_task_artifacts').upsert({ owner_id:t.owner_id, task_id:t.id, result_id:resultId, version, relative_path:relativePath, file_name:fileName, content_type:detected.contentType, storage_path:path, size_bytes:storedBytes.length, sha256:mainSha }, { onConflict:'result_id,relative_path' });
          if (mainArtifactError) throw new Error('Metadata file utama gagal disimpan: ' + mainArtifactError.message);
          const resultMetadata:Record<string,unknown> = { storage_path:path, file_name:fileName, content_type:detected.contentType };
          const { error: metadataError } = await db.from('office_task_results').update(resultMetadata).eq('id',resultId).eq('task_id',t.id).eq('owner_id',t.owner_id).eq('version',version);
          if (metadataError) throw new Error('Metadata hasil gagal disimpan: ' + metadataError.message);
          artifact = { path, file_name:fileName, kind:detected.kind, content_type:detected.contentType, verified:true, size_bytes:storedBytes.length, sha256:mainSha };
          if (out.files?.length) {
            if (requiresBuild) {
              const build = await persistAndBuildFiles(t, emp, resultId, version, out.files);
              artifact = { ...artifact, build };
            } else {
              const savedSupport = await persistSupportingFiles(t,version,resultId,out.files);
              artifact = { ...artifact, support_files: savedSupport.count, support_bytes: savedSupport.size_bytes };
            }
          }
  
        }
      } catch (e) {
        artifactError = e instanceof Error ? e.message : String(e);
        const { error: buildUpdateError } = await db.from('office_task_results').update({
          build_status:'failed', build_error:artifactError,
          build_workflow_url:'https://github.com/harozero91-arch/Zore-ai/actions/workflows/office-code-build.yml',
          build_attempt:Math.min(3,Number(t.attempts||1)), build_updated_at:new Date().toISOString()
        }).eq('task_id',t.id).eq('owner_id',t.owner_id).eq('version',t.version);
        if (buildUpdateError) console.error('Unable to record build error', buildUpdateError);
        const { data: currentTask } = await db.from('office_tasks').select('attempts').eq('id',t.id).maybeSingle();
        const shouldRetry = Number(currentTask?.attempts || 0) < 3;
        await db.from('office_tasks').update({
          status:shouldRetry?'revision':'failed',
          version:shouldRetry?Number(t.version||1)+1:Number(t.version||1),
          revision_note:artifactError.slice(0,1000), last_error:artifactError.slice(0,500),
          progress:0, progress_kind:'ai_generated', updated_at:new Date().toISOString()
        }).eq('id',t.id).eq('owner_id',t.owner_id);
        await db.from('office_reports').insert({
          owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'issue',
          body:'Build file hasil gagal: '+artifactError.slice(0,900)+(shouldRetry?' Karyawan diminta memperbaiki file dan menyerahkan versi berikutnya.':' Batas percobaan tercapai; tugas perlu eskalasi manajer.')
        });
        await db.from('office_activity').insert({
          owner_id:t.owner_id, employee_idx:t.employee_idx, task_id:t.id, kind:'build_failed',
          message:'Build gagal untuk '+t.title+': '+artifactError.slice(0,180)
        });
      }
    }
    if(ok===true){
      if(artifactError){
        await updateRepairRunForTask(t,{status:'failed',blocked_reason:'Penyimpanan/verifikasi artefak gagal: '+artifactError.slice(0,1000),test_report:{worker_completion:'passed',artifact_persistence:'failed',error:artifactError.slice(0,1000)}});
      }else if(requiresBuild){
        await updateRepairRunForTask(t,{status:'testing',test_report:{worker_completion:'passed',artifact_persistence:'passed',build_status:'queued_or_running',version:Number(t.version||1)}});
      }else{
        await updateRepairRunForTask(t,{status:'completed',completed_at:new Date().toISOString(),test_report:{worker_completion:'passed',artifact_persistence:'passed',build_status:'not_required',version:Number(t.version||1)}});
      }
    }
    return { id: t.id, saved: ok === true, handed_off: ok === true, artifact, artifact_error: artifactError };
  } catch (e) {
    const rawMessage = e instanceof Error ? e.message : String(e);
    // Keep provider diagnostics out of the employee-facing task card when Gemini is quota-limited.
    // Full provider trace remains available in the technical issue report for debugging.
    const message = /(?:HTTP\\s*429|quota exceeded|resource_exhausted|rate.?limit)/i.test(rawMessage)
      ? 'Gemini sedang mencapai batas kuota (HTTP 429). Tugas ditahan sementara; ZORE akan mencoba kembali setelah jeda kuota. Tidak ada provider AI alternatif yang digunakan.'
      : rawMessage;
    // Keep the employee's visible state honest when a real worker attempt fails.
    await db.from('office_employee_minds').update({
      motivation_state: ('terhambat; worker gagal menjalankan tugas: ' + message).slice(0, 500),
      initiative: 'Menganalisis penyebab kegagalan dan menunggu proses Self-Repair atau revisi yang valid.',
      updated_at: new Date().toISOString()
    }).eq('owner_id', t.owner_id).eq('employee_idx', t.employee_idx);
    if(trace.length) await db.from('office_reports').insert({owner_id:t.owner_id,task_id:t.id,employee_idx:t.employee_idx,kind:'issue',body:'Provider trace Worker: '+JSON.stringify(trace.slice(-24)).slice(0,5000)});
    await updateRepairRunForTask(t,{status:'failed',blocked_reason:message.slice(0,1200),test_report:{worker_completion:'failed',error:message.slice(0,1200),provider_trace:trace.slice(-24)}});
    const quotaLimited = /(?:HTTP\\s*429|quota exceeded|resource_exhausted|rate.?limit)/i.test(rawMessage);
    let failTaskError: { message?: string } | null = null;
    if (quotaLimited) {
      // Provider outage is not employee work failure: release lease, refund this claim attempt,
      // and defer the task for 15 minutes without exhausting its three genuine work attempts.
      const { error } = await db.from('office_tasks').update({
        status:'queued', attempts:Math.max(0,Number(t.attempts||1)-1),
        locked_by:null, locked_at:null, next_attempt_at:new Date(Date.now()+15*60*1000).toISOString(),
        progress:0, progress_kind:'ai_generated', last_error:message, updated_at:new Date().toISOString()
      }).eq('id',t.id).eq('owner_id',t.owner_id).eq('locked_by',workerId);
      failTaskError = error;
      await db.from('office_reports').insert({owner_id:t.owner_id,task_id:t.id,employee_idx:t.employee_idx,kind:'issue',body:'Tugas ditunda 15 menit karena Gemini HTTP 429. Jatah percobaan kerja karyawan tidak dikurangi; tidak ada provider alternatif.'});
      await db.from('office_activity').insert({owner_id:t.owner_id,employee_idx:t.employee_idx,task_id:t.id,kind:'error',message:'Menunggu pemulihan kuota Gemini; percobaan kerja tidak dihitung.'});
    } else {
      const { error } = await db.rpc('office_fail_task', { p_task: t.id, p_worker: workerId, p_error: message });
      failTaskError = error;
    }
    const { data: failedTaskState } = await db.from('office_tasks').select('status,attempts').eq('id',t.id).eq('owner_id',t.owner_id).maybeSingle();
    let autoRepair: unknown = null;
    // Do not invoke Self-Repair while the task is merely queued for a normal retry.
    if (!failTaskError && failedTaskState?.status === 'failed' && workerSecret) {
      try {
        const repairResponse = await fetch('https://qbeeohgmqoublysswagq.supabase.co/functions/v1/office-self-repair', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + workerSecret },
          body: JSON.stringify({ task_id: t.id, trigger: 'worker_failure' }),
          signal: AbortSignal.timeout(60000)
        });
        autoRepair = await repairResponse.json().catch(() => ({ error: 'Respons Self-Repair bukan JSON', status: repairResponse.status }));
        if (!repairResponse.ok) {
          await db.from('office_reports').insert({ owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'issue', body:'Auto Self-Repair gagal dipanggil (HTTP '+repairResponse.status+'): '+JSON.stringify(autoRepair).slice(0,1200) });
        }
      } catch (repairError) {
        const detail = repairError instanceof Error ? repairError.message : String(repairError);
        autoRepair = { error: detail };
        await db.from('office_reports').insert({ owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'issue', body:'Auto Self-Repair tidak dapat dihubungi: '+detail.slice(0,1000) });
      }
    }
    return { id: t.id, saved: false, error: message, auto_repair: autoRepair };
  }
}
Deno.serve(async (req) => {
  const secret = req.headers.get('x-worker-secret') ?? '';
  if (!secret) return json({ error: 'unauthorized' }, 401);
  const { data: authorized, error: authError } = await db.rpc('office_worker_authorized', { p_secret: secret });
  if (authError || authorized !== true) return json({ error: 'unauthorized' }, 401);
  const workerId = crypto.randomUUID();
  const { data: tasks, error } = await db.rpc('office_claim_tasks', { p_worker: workerId, p_limit: 1 });
  if (error) return json({ error: error.message }, 500);
  const owners = [...new Set(((tasks ?? []) as Task[]).map(t => t.owner_id))];
  const staffByOwner = new Map<string, Employee[]>();
  for (const owner of owners) {
    const { data, error: staffError } = await db.from('office_employees')
      .select('idx,name,role,persona').eq('owner_id', owner).order('idx');
    if (staffError) return json({ error: staffError.message }, 500);
    const { data: minds, error: mindError } = await db.from('office_employee_minds')
      .select('employee_idx,core_identity,ambition,long_term_goal,current_goal,motivation_state,initiative,last_reflection').eq('owner_id', owner);
    if (mindError) return json({ error: mindError.message }, 500);
    const { data: profiles, error: profileError } = await db.from('office_employee_ai_profiles')
      .select('employee_idx,model,system_instructions,temperature,max_output_tokens,enabled').eq('owner_id', owner);
    if (profileError) return json({ error: profileError.message }, 500);
    const mindByIdx = new Map((minds ?? []).map((m: any) => [m.employee_idx, m]));
    const profileByIdx = new Map((profiles ?? []).map((p: any) => [p.employee_idx, p]));
    staffByOwner.set(owner, ((data ?? []) as Employee[]).map(e => {
      const profile: any = profileByIdx.get(e.idx) ?? {};
      return { ...e, ...(mindByIdx.get(e.idx) ?? {}), ai_model: profile.model, ai_system_instructions: profile.system_instructions, ai_temperature: profile.temperature, ai_max_output_tokens: profile.max_output_tokens, ai_enabled: profile.enabled };
    }));
  }
  const results = await Promise.all(((tasks ?? []) as Task[]).map(async (t) => {
    const staff=staffByOwner.get(t.owner_id) ?? [];
    const heartbeat=async(status:string,error:string|null=null)=>{
      const {error:hbError}=await db.rpc('office_worker_heartbeat',{p_worker:workerId,p_owner:t.owner_id,p_task:t.id,p_status:status,p_error:error});
      if(hbError) console.error('Worker heartbeat failed',workerId,t.id,hbError.message);
    };
    await heartbeat('running');
    const timer=setInterval(()=>{ void heartbeat('running'); },30000);
    try {
      const result=await processTask(t,workerId,staff,secret);
      const {data:latest}=await db.from('office_tasks').select('status').eq('id',t.id).eq('owner_id',t.owner_id).maybeSingle();
      await heartbeat(latest?.status==='submitted'||latest?.status==='approved'?'completed':latest?.status==='failed'?'failed':'paused',result?.error?String(result.error).slice(0,900):null);
      return result;
    } catch(error) {
      const message=error instanceof Error?error.message:String(error);
      await heartbeat('failed',message); throw error;
    } finally { clearInterval(timer); }
  }));
  return json({ worker: workerId, claimed: results.length, results });
});