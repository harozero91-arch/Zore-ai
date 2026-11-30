// ZORE AI — office-worker: coordinated employee handoff pipeline
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildRequestSpec, requestSpecFor, classifyRequestedOutput } from './output-contract.ts';
import { buildPrimaryProduct } from './final-product.ts';
import { requireAiProfile } from './employee-profile.ts';
import { assertArtifactSize, assertArtifactBatchSize, assertBuildManifestBatchSize, assertStorageObjectSize, estimateBase64Bytes } from '../_shared/file-limits.ts';
const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() ?? '';
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Konfigurasi worker tidak lengkap: SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib tersedia.');
}
let parsedSupabaseUrl: URL;
try {
  parsedSupabaseUrl = new URL(supabaseUrl);
} catch {
  throw new Error('SUPABASE_URL harus berupa URL yang valid.');
}
if (!['https:', 'http:'].includes(parsedSupabaseUrl.protocol) || !parsedSupabaseUrl.hostname) {
  throw new Error('SUPABASE_URL harus menggunakan HTTP(S) dan host yang valid.');
}
const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY')?.trim() ?? '';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
type Employee = { idx: number; name: string; role: string; persona: string; core_identity?: string; ambition?: string; long_term_goal?: string; current_goal?: string; motivation_state?: string; initiative?: string; last_reflection?: string; ai_provider?: string; ai_model?: string; ai_system_instructions?: string; ai_temperature?: number; ai_max_output_tokens?: number; ai_enabled?: boolean };
type Task = {
  id: string; owner_id: string; employee_idx: number; title: string; instructions: string;
  version: number; attempts?: number; revision_note: string | null; chain_id: string | null;
  depends_on_task_id: string | null; stage_order: number; handoff_context?: string | null;
};
async function askGemini(system: string, prompt: string, employee: Employee, useGoogleSearch = false) {
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY belum dikonfigurasi pada worker.');
  // The employee profile selects the primary model. Only explicitly supported Gemini models are accepted;
  // never silently switch a profile configured for another provider/model to Gemini.
  const configuredModel = requireAiProfile({ enabled: employee.ai_enabled, provider: employee.ai_provider, model: employee.ai_model }, employee.name);
  const models = [configuredModel];
  let lastError = '';
  for (const model of models) {
    try {
      const rawTemperature = Number(employee.ai_temperature ?? 0.35);
      const fallbackTemperature = system.includes('ZORE_SCRIPT_CREATIVE_MODE') ? 0.85 : 0.35;
      const temperature = Number.isFinite(rawTemperature)
        ? Math.max(system.includes('ZORE_SCRIPT_CREATIVE_MODE') ? 0.85 : 0, Math.min(2, rawTemperature))
        : fallbackTemperature;
      const rawMaxOutputTokens = Number(employee.ai_max_output_tokens ?? 6000);
      const maxOutputTokens = Number.isFinite(rawMaxOutputTokens)
        ? Math.max(256, Math.min(8000, Math.floor(rawMaxOutputTokens)))
        : 6000;
      const requestBody: Record<string, unknown> = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType: 'application/json'
        }
      };
      // Google Search grounding is opt-in because Google may bill search queries beyond the free allowance.
      if (useGoogleSearch) requestBody.tools = [{ googleSearch: {} }];
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(requestBody)
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 250);
        lastError = `Gemini ${model} HTTP ${res.status}: ${detail}`;
        if ([408, 429, 500, 502, 503, 504].includes(res.status) || res.status === 404) continue;
        throw new Error(lastError);
      }
      const data = await res.json();
      const candidate = data?.candidates?.[0];
      let out = candidate?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
      if (!out.trim()) {
        lastError = `Gemini ${model} tidak mengembalikan teks`;
        continue;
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
          ].filter(Boolean).join('\n');
          try {
            const parsed = parseJson(out);
            parsed.hasil = String(parsed.hasil || '') + '\n\n' + researchAppendix;
            parsed.laporan = [String(parsed.laporan || ''), 'Tahap ini menggunakan Google Search grounding; sumber dicantumkan di hasil.'].filter(Boolean).join(' ');
            out = JSON.stringify(parsed);
          } catch {
            out = JSON.stringify({ hasil: out + '\n\n' + researchAppendix, laporan: 'Hasil riset Google Search disertakan; format keluaran awal perlu ditinjau.', kendala: [], files: [] });
          }
        }
      }
      return out;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      const retryable = /HTTP (408|429|500|502|503|504)|timeout|network|fetch failed/i.test(lastError);
      const missingModel = /HTTP 404/.test(lastError);
      if (retryable || missingModel) continue;
      throw e;
    }
  }
  throw new Error(`Semua model Gemini gagal dalam percobaan singkat (maksimal 20 detik per model): ${lastError}. Tugas tetap gagal secara eksplisit agar dapat dicoba ulang, bukan ditandai selesai.`);
}
// Tool Assistant gratis: memilih bantuan berdasarkan pekerjaan tanpa memanggil API eksternal berbayar.
function toolAssistFor(employee: Employee, taskTitle: string, taskInstructions: string) {
  const text = (taskTitle + " " + taskInstructions).toLowerCase();
  const common = "Gemini bawaan ZORE AI mengerjakan inti tugas. Hermes Agent menjalankan tinjauan independen melalui workflow backend dengan GroqCloud sebagai provider yang diminta; jangan mengaku berhasil sebelum hasil callback tersimpan. SELURUH KARYAWAN VIRTUAL boleh meminta fasilitas produksi media bersama melalui koordinator/workflow produksi ZORE AI: FFmpeg untuk menyunting/menggabungkan/mengekspor audio-video, FFprobe untuk pemeriksaan teknis, faster-whisper untuk transkripsi dan subtitle Bahasa Indonesia, HandBrakeCLI untuk kompresi/optimasi MP4, Krita untuk aset/ilustrasi 2D, dan Blender untuk aset/animasi 3D. Alat dijalankan di runner produksi terpusat, bukan dianggap terpasang di setiap profil karyawan; tugas harus mengirim kebutuhan dan aset/script ke workflow yang sesuai lalu menunggu hasil nyata. Jangan menyatakan selesai sebelum file keluaran tersedia dan lolos QA. Gemini Notebook dan Stitch hanya alat bantu opsional yang dijalankan manual oleh pemilik; worker hanya boleh menggunakan dokumen atau prototipe yang benar-benar diimpor ke konteks tugas. Jangan meminta atau mengaktifkan API berbayar.";
  const selected: string[] = [];
  if (/dokumen|pdf|riset|sumber|referensi|naskah|brief|analisis/.test(text)) selected.push("Gemini Notebook: opsional untuk menelaah dokumen dan sumber yang diberikan; jalankan manual dan impor hasilnya bila diperlukan. Tanpa hasil impor, jangan mengaku telah membaca Notebook.");
  if (/website|web|aplikasi|dashboard|ui|ux|desain|antarmuka|layout|prototipe/.test(text)) selected.push("Stitch: opsional sebagai referensi UI/prototipe; jalankan manual dan impor hasilnya bila diperlukan. Jangan mengaku telah membuka Stitch bila belum.");
  if (/ilustrasi|lukisan|painting|gambar karakter|concept art|desain karakter|storyboard|animasi 2d/.test(text)) selected.push("Krita 6: alat produksi visual untuk ilustrasi dan aset 2D. Untuk video yang meminta Krita, gunakan mesin produksi krita: buat rangkaian SVG frame berurutan sesuai durasi/FPS; runner akan mengekspor tiap frame melalui Krita headless, lalu FFmpeg menggabungkannya menjadi MP4. Jangan mengaku Krita dipakai kecuali workflow benar-benar berjalan.");
  if (/animasi 3d|model 3d|blender|render 3d/.test(text)) selected.push("Blender: gunakan worker Blender background untuk membuat scene, keyframe, file .blend/.glb dan frame render; FFmpeg menggabungkan frame jika diminta video.");
  if (/mp4|video|film|animasi/.test(text)) selected.push("FFmpeg/FFprobe: FFmpeg untuk encoding dan preview; FFprobe serta full-decode untuk QA. Hasil MP4 harus benar-benar tersimpan sebelum tugas dinyatakan berhasil.");
  if (/audio|suara|dubbing|voice.?over|narasi|musik|podcast|transkrip|subtitle|subtitel|caption|teks video/.test(text)) selected.push("Audio & subtitle: faster-whisper untuk transkripsi Bahasa Indonesia dan berkas SRT; FFmpeg untuk potong/gabung/normalisasi audio dan menyematkan audio/subtitle bila diminta. Pastikan audio sumber benar-benar tersedia dan lakukan pemeriksaan stream dengan FFprobe.");
  if (/kompres|optimasi|ukuran file|perkecil|encode|format video|konversi/.test(text)) selected.push("HandBrakeCLI untuk mengoptimalkan ukuran MP4 setelah ekspor FFmpeg; pertahankan file master, hasil optimasi, dan laporan ukuran/durasi.");
  if (/program|kode|coding|debug|bug|error|build gagal|workflow|github actions|typescript|javascript|python|api|database|supabase|vercel|deployment|deploy/.test(text)) selected.push("PROGRAMMER AI / SELF-HEALING: baca pesan error dan log lengkap; identifikasi akar masalah dengan bukti file/baris; telusuri kode terkait sebelum mengubahnya; buat perubahan sekecil mungkin; jangan menebak API atau menghapus validasi. Jalankan pemeriksaan yang tersedia (format/lint/typecheck/unit test/build); setelah gagal, baca log terbaru dan lakukan maksimal 3 siklus perbaikan yang berbeda. Minta QA independen menguji regresi. Simpan patch dan laporan: penyebab, file berubah, tes dijalankan, hasil, risiko, dan hal yang belum terverifikasi. Jangan menyentuh secret, token, data produksi, migrasi destruktif, billing, permission, atau konfigurasi keamanan tanpa persetujuan pemilik. Jangan menyatakan selesai bila tes/build belum hijau.");
  if (/edit video|potong video|gabung video|montase|transisi/.test(text)) selected.push("Gunakan FFmpeg sebagai editor otomatis di runner; Shotcut/OpenShot bukan aplikasi server yang sudah dipasang dan tidak boleh diklaim tersedia bagi karyawan virtual.");
  if (!selected.length) selected.push("Gemini Notebook atau Stitch hanya dipakai bila dokumen atau referensi UI memang diperlukan dan hasilnya tersedia melalui impor manual.");
  return common + "\\n" + selected.map((x, i) => (i + 1) + ". " + x).join("\\n") + "\\nOpal sudah tidak tersedia dan tidak boleh ditugaskan. Jika alat opsional tidak tersedia, lanjutkan dengan Gemini bawaan, Hermes, dan Groq sesuai konfigurasi serta laporkan keterbatasannya.";
}
function parseJson(raw: string) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(cleaned);
}

function stripSearchMarkup(value: string): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ').trim();
}
async function freeWebResearch(query: string) {
  const endpoint = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query.slice(0, 350));
  const response = await fetch(endpoint, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZORE-AI-FreeResearch/1.0)' },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('Pencarian internet gratis gagal: HTTP ' + response.status);
  const html = await response.text();
  const results: Array<{title:string;url:string;snippet:string}> = [];
  const pattern = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(pattern)) {
    try {
      const rawHref = match[1].replace(/&amp;/g, '&');
      const parsedHref = new URL(rawHref, 'https://html.duckduckgo.com');
      const target = parsedHref.searchParams.get('uddg') || parsedHref.href;
      const targetUrl = new URL(target);
      if (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') continue;
      const title = stripSearchMarkup(match[2]);
      if (!title || results.some(item => item.url === targetUrl.href)) continue;
      const start = Math.max(0, (match.index ?? 0) - 100);
      const snippetMatch = html.slice(start, Math.min(html.length, (match.index ?? 0) + 1800))
        .match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);
      results.push({ title, url: targetUrl.href, snippet: snippetMatch ? stripSearchMarkup(snippetMatch[1]) : '' });
      if (results.length >= 5) break;
    } catch {}
  }
  if (!results.length) throw new Error('Pencarian internet gratis tidak mengembalikan sumber yang dapat diverifikasi.');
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
function parseOutput(raw: string) {
  try {
    const o = parseJson(raw);
    if (typeof o.hasil === 'string' && o.hasil.trim()) return {
      hasil: o.hasil, laporan: typeof o.laporan === 'string' ? o.laporan : '',
      kendala: Array.isArray(o.kendala) ? o.kendala.filter((x: unknown) => typeof x === 'string') : [],
      files: Array.isArray(o.files) ? o.files.slice(0, 30).filter((f: any) => f && typeof f.path === 'string' && (typeof f.content === 'string' || typeof f.content_base64 === 'string')) : [],
      motivasi: typeof o.motivasi === 'string' ? o.motivasi : '',
      inisiatif: typeof o.inisiatif === 'string' ? o.inisiatif : '',
      refleksi_diri: typeof o.refleksi_diri === 'string' ? o.refleksi_diri : '',
      target_berikutnya: typeof o.target_berikutnya === 'string' ? o.target_berikutnya : '',
      technical_report: o.technical_report && typeof o.technical_report === 'object' && !Array.isArray(o.technical_report) ? o.technical_report : null,
    };
  } catch {}
  return { hasil: raw, laporan: '', kendala: [] as string[], files: [] as any[], motivasi: '', inisiatif: '', refleksi_diri: '', target_berikutnya: '', technical_report: null };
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
  const roster = staff.map(e => ({ idx: e.idx, nama: e.name, jabatan: e.role, keahlian: e.persona, identitas: e.core_identity, ambisi: e.ambition, tujuan_jangka_panjang: e.long_term_goal, target_saat_ini: e.current_goal }));
  const requestSpec = buildRequestSpec(t);
  const outputContract = '\n\nKONTRAK PERMINTAAN ASLI PEMILIK (WAJIB DIIKUTI SEMUA TAHAP):\n' + JSON.stringify(requestSpec) + '\nSemua spesialis harus menghasilkan komponen yang dapat dipakai untuk satu produk akhir. Manajer terakhir wajib menggabungkan kontribusi tim menjadi satu produk utama dengan ekstensi/MIME di atas. Laporan, source, skrip, aset, dan audit adalah arsip terpisah, bukan produk pengganti.';
  const system = `Kamu adalah ${manager.name}, ${manager.role}, manajer operasional kreatif ZORE AI. Jika tugas meminta riset ide, tren, referensi, kompetitor, inspirasi, atau informasi internet, WAJIB tugaskan Fajar Nugroho (idx 8) sebagai peneliti internet dan intelijen kreatif pada tahap pertama: cari sumber web gratis, catat judul/URL/tanggal bila tersedia, pisahkan fakta dari inspirasi, nilai kredibilitas dan relevansi, lalu hasilkan minimal 5 alternatif ide dengan keunikan, kelebihan, risiko, dan rekomendasi. Nadia memilih dan membagikan hasil riset kepada spesialis berikutnya; Raka mengembangkan konsep terpilih menjadi naskah bila diperlukan. Fajar tetap mempertahankan tugas rekayasa balik visual dan code specialist. Jangan aktifkan Google Search grounding berbayar atau provider/API berbayar. Jika tugas berkaitan dengan naskah, skenario, cerita, video, iklan, dialog, konten, atau storytelling, bentuk Creative Room: minimal 3 tahap spesialis berbeda sebelum manajer (peneliti/ide, penulis, editor-kritikus), dengan 4-5 tahap bila relevan. Tahapan harus menghasilkan alternatif ide, naskah, kritik silang, revisi, dan pemeriksaan akhir; jangan menugaskan peran yang tidak ada di roster, pilih berdasarkan keahlian. Untuk tugas naskah singkat yang tidak butuh riset, peneliti boleh diganti pengembang konsep. Wajib minta tiap tahap menyerahkan hasil konkret ke tahap berikutnya.  Untuk tugas modeling/animasi 3D atau Blender, tugaskan Dimas Kurniawan (idx 6) sebagai spesialis produksi 2D/3D setelah profilnya menetapkan kompetensi Blender; ia wajib menghasilkan scene .blend dan frame render Blender, bukan Pillow. Setelah tahap render, WAJIB tugaskan Maya Lestari (idx 10) untuk QA independen: verifikasi metadata production_engine=blender, file .blend, frame PNG, storyboard, gerakan, kesesuaian produk/brief, durasi dan audio. Sinta (idx 3) bertugas storyboard/kritik visual, bukan menggantikan QA independen Maya. Bila bukti Blender tidak tersedia atau render hanya memakai Pillow, hentikan dan laporkan gagal 3D; jangan menyebut produksi selesai. Instruksi khusus agen: ${manager.ai_system_instructions ?? 'Atur pekerjaan sesuai keahlian tim dan lakukan pemeriksaan akhir.'} Pecah tugas pemilik menjadi alur kerja berurutan yang benar-benar saling menyerahkan hasil. Pilih karyawan berdasarkan jabatan dan keahlian dalam daftar. Jika tugas meminta video MP4 dengan Krita, wajib tugaskan Fajar Nugroho (idx 8) sebagai tahap eksekusi visual/render agar dispatchVideoProductionTask dapat memilih mesin Krita; jika tugas hanya meminta ilustrasi digital, concept art, atau storyboard visual, tugaskan spesialis visual yang sesuai; jika tugas meminta mengubah, meniru, atau merekonstruksi gambar/video menjadi kode, wajib tugaskan Fajar Nugroho (idx 8, AI Visual Reverse Engineer & Code Specialist) sebagai spesialis utama; karyawan lain boleh menyiapkan aset/analisis pendukung. Jika tugas secara eksplisit meminta QA browser, pengujian website, audit halaman web, debugging melalui Chrome DevTools, atau Chrome DevTools MCP, pilih karyawan yang paling sesuai dengan pekerjaan; Chrome DevTools MCP tersedia sebagai alat bersama untuk semua karyawan, dan Fajar Nugroho (idx 8) tetap menjadi spesialis QA utama bila tidak ada pilihan spesialis lain yang lebih tepat. Jika tugas meminta membuat atau memperbarui tampilan website, dashboard, aplikasi web, landing page, design system, UI/UX, responsivitas, atau aksesibilitas, WAJIB tugaskan Alya Permata (idx 11, AI Frontend & UI/UX Designer) sebagai spesialis desain dan implementasi frontend: analisis kebutuhan pengguna, susun struktur halaman/wireframe, tetapkan gaya visual dan komponen, lalu buat/ubah HTML, CSS, JavaScript, atau React sesuai stack proyek. Jika tugas juga memerlukan integrasi aplikasi, tugaskan Rizky (idx 9) untuk integrasi dan perbaikan teknis, kemudian Maya (idx 10) untuk pengujian independen responsivitas, interaksi, aksesibilitas, dan regresi. Fajar (idx 8) hanya ditambahkan bila ada referensi gambar/video yang perlu direkayasa menjadi kode atau pemeriksaan visual/browser khusus. Alya tidak menggantikan Rizky sebagai pemilik perbaikan bug umum atau Maya sebagai QA independen. Jika tugas berkaitan dengan kode, bug, error, build gagal, workflow CI/CD, API, database, deployment, atau debugging, WAJIB tugaskan Rizky Pradana (idx 9, AI Programmer & Self-Healing Engineer) sebagai pelaksana utama untuk mengumpulkan log/bukti, menelusuri akar masalah, membuat patch minimal, dan menjalankan tes/lint/typecheck/build yang relevan. WAJIB tugaskan Maya Lestari (idx 10, AI QA & Test Automation Engineer) setelah programmer untuk menguji secara independen, memeriksa regresi, menjalankan ulang tes yang relevan, dan melaporkan bukti lulus/gagal tanpa mengubah patch programmer. Nadia (idx 1) tetap menjadi pemeriksa dan pengambil keputusan terakhir. Urutan wajib: (1) Programmer mengumpulkan log dan bukti, (2) Programmer menelusuri kode dan akar masalah, (3) Programmer membuat patch minimal, (4) Programmer menjalankan tes, (5) QA independen menguji dan memeriksa regresi, (6) manajer memutuskan hasil. Jika insiden hanya berupa audit tanpa perubahan kode, Programmer tetap melakukan diagnosis dan QA memvalidasi temuannya. Untuk kegagalan build, jangan mengulang build tanpa perubahan atau bukti baru. Maksimal 3 siklus perbaikan otomatis per insiden; setelah itu hentikan dan eskalasi dengan laporan. Perubahan kode harus menggunakan branch/PR bila jalur tersebut tersedia; jangan mengubah secret, token, billing, permission, data produksi, migrasi destruktif, atau pengamanan tanpa persetujuan pemilik. Jangan menyatakan bug selesai sebelum tes terkait benar-benar lulus. Buat 1 sampai 5 tahap spesialis sebelum pemeriksaan akhir manajer. Jangan memasukkan CEO (idx 0) atau manajer (idx 1) sebagai spesialis; manajer harus menjadi tahap terakhir. Hindari penugasan ganda untuk pekerjaan biasa. KHUSUS Creative Room naskah/cerita/konten, satu penulis boleh ditugaskan kembali pada tahap berbeda (konsep, draf lengkap, revisi setelah kritik); jangan gabungkan tahap-tahap itu. Rancang minimal 4 tahap spesialis bila roster memungkinkan: ide, draf lengkap, kritik silang, revisi; manajer tetap tahap final. Jika pemilik memilih spesialis prioritas dan keahliannya relevan, tempatkan spesialis itu pada tahap awal. Jangan memberi pekerjaan animasi jika tugas hanya tulisan/desain. Setiap instruksi tahap harus jelas, dapat dikerjakan, dan menyebutkan hasil yang harus diserahkan ke tahap berikutnya. Sertakan hanya bantuan opsional yang relevan: Gemini Notebook untuk telaah dokumen/sumber dan Stitch untuk referensi UI. Keduanya dijalankan manual oleh pemilik dan hasilnya perlu diimpor sebelum dipakai; jangan mengklaim telah digunakan otomatis. Opal sudah tidak tersedia; jangan menugaskannya. Balas JSON valid saja: {"ringkasan":"...","tahapan":[{"employee_idx":2,"title":"...","instructions":"..."}]}. Jangan mengarang indeks karyawan.`;
  const preferred = staff.find(e => e.idx === t.employee_idx && e.idx > 1);
  const prompt = `TUGAS PEMILIK: ${t.title}\nINSTRUKSI: ${t.instructions || '(tidak ada)'}${outputContract}\nSPESIALIS PRIORITAS PILIHAN PEMILIK: ${preferred ? `${preferred.name} (${preferred.role})` : 'Tidak ditentukan; pilih berdasarkan keahlian.'}\nKARYAWAN YANG TERSEDIA:\n${JSON.stringify(roster)}\nBuat urutan kerja yang paling relevan. Jika ini tugas naskah/cerita/video/konten, rancang Creative Room dengan tahap konsep multi-ide, penulisan naskah, kritik silang/editor, revisi penulis, lalu pemeriksaan akhir manajer (maksimal 5 spesialis). Minimal 3 spesialis jika roster memungkinkan. Setiap tahap harus memakai hasil tahap sebelumnya dan menyebutkan deliverable konkret. Jika spesialis prioritas sesuai, tempatkan pada tahap pertama.`;
  const storyboardTask = /storyboard|papan cerita|shot.?list|panel adegan|animatic|previsualisasi/i.test(t.title + ' ' + t.instructions);
  const raw = storyboardTask
    ? JSON.stringify({ ringkasan: 'Alur storyboard khusus dengan penugasan spesialis berurutan.', tahapan: [{ employee_idx: 3, title: 'Storyboard utama — Sinta Maharani', instructions: 'Susun storyboard lengkap per panel.' }] })
    : await askGemini(system, prompt, manager);
  const creativeWritingTask = /naskah|skenario|script|storytelling|cerita|dialog|copywriting|iklan|konten video|film pendek|short film|youtube|reels|tiktok|narasi/i.test(t.title + ' ' + t.instructions);
  let plan = buildPlan(raw, staff, creativeWritingTask);
  if (storyboardTask) {
    // A storyboard request always starts with Sinta. Her completed output is
    // passed by the task-chain engine to each downstream specialist in order.
    const has3D = /3d|blender|model(ing)? 3d|previs 3d/i.test(t.title + ' ' + t.instructions);
    const hasAnimation = /animasi|animation|animatic|gerak karakter|motion/i.test(t.title + ' ' + t.instructions);
    const hasVideo = /video|film|reels|tiktok|youtube|mp4|editing/i.test(t.title + ' ' + t.instructions);
    const required = [
      { employee_idx: 3, title: 'Storyboard utama — Sinta Maharani', instructions: 'Baca naskah/brief asli dan hasil tahap sebelumnya. Buat storyboard lengkap per scene dan panel: tujuan adegan, durasi, shot size, sudut kamera, komposisi, posisi karakter, pose/ekspresi, aksi, gerak kamera, dialog/SFX, transisi, continuity, prompt visual tiap panel, dan catatan produksi. Sertakan shot list terstruktur yang dapat diteruskan ke tim. Jangan mengklaim file visual/animatic dibuat bila belum benar-benar dihasilkan. Serahkan hasil panel-by-panel dan keputusan visual kepada spesialis berikutnya.' },
      { employee_idx: 4, title: 'Desain karakter berdasarkan storyboard — Bima Santoso', instructions: 'Gunakan storyboard dan shot list dari Sinta sebagai sumber utama. Susun character sheet, siluet, proporsi, kostum, palet, turnaround, ekspresi, pose kunci, properti, serta aturan konsistensi karakter yang dibutuhkan oleh panel. Tandai panel/shot yang membutuhkan variasi khusus. Serahkan referensi karakter dan daftar aset kepada tahap berikutnya.' },
      { employee_idx: 5, title: 'Desain latar dan lingkungan — Laras Ayu', instructions: 'Gunakan panel Sinta dan referensi Bima. Buat daftar lokasi per scene, layout lingkungan, perspektif, komposisi, palet, pencahayaan, atmosfer, waktu, serta continuity properti/latar. Berikan arahan background per shot dan kebutuhan aset 2D/3D. Serahkan paket environment yang cocok dengan shot list.' }
    ];
    if (has3D) required.push({ employee_idx: 9, title: 'Previsualisasi dan kebutuhan aset 3D — Maya Kusuma', instructions: 'Gunakan storyboard, character sheet, dan environment brief. Susun spesifikasi aset 3D, skala, topology/detail yang diperlukan, material, kamera, blocking, layout, dan format ekspor GLB/BLEND. Jika tool eksekusi tersedia, buat aset nyata; jika tidak, serahkan spesifikasi teknis yang siap dikerjakan dan nyatakan keterbatasannya.' });
    if (hasAnimation) required.push({ employee_idx: has3D ? 10 : 6, title: has3D ? 'Animasi 3D dan rigging — Rizky Aditya' : 'Animasi 2D dan timing — Dimas Kurniawan', instructions: 'Gunakan storyboard dan seluruh referensi desain. Turunkan panel menjadi key pose, timing, spacing, easing, ekspresi, lip-sync bila ada, transisi, dan kebutuhan frame/animasi. Jika diminta 3D, koordinasikan dengan spesifikasi aset Maya; jangan mengklaim render atau animasi selesai tanpa file hasil yang benar-benar dibuat.' });
    else if (hasVideo && required.length < 5) required.push({ employee_idx: 8, title: 'Paket editorial dan post-production — Fajar Nugroho', instructions: 'Gunakan shot list, desain karakter, dan environment. Susun urutan shot, estimasi durasi, transisi, kebutuhan grafis, rasio publikasi, audio/SFX, dan catatan editing. Jangan mengklaim video final dibuat jika belum ada proses render nyata.' });
    plan = { summary: 'Alur storyboard khusus: Sinta menyusun panel dan shot list, lalu hasilnya diteruskan berurutan ke spesialis karakter, lingkungan, dan produksi yang relevan sebelum pemeriksaan akhir Nadia.', stages: [...required, { employee_idx: 1, title: 'Pemeriksaan akhir dan penggabungan paket storyboard', instructions: 'Audit semua hasil Sinta dan spesialis lanjutan. Pastikan setiap panel punya framing, kamera, aksi, durasi, continuity, dan prompt visual; cocokkan karakter/latar dengan shot list; tandai konflik dan bagian yang belum tersedia; gabungkan paket storyboard, shot list, catatan aset, serta handoff produksi menjadi satu hasil final. Jangan mengklaim file aplikasi/animatic dibuat jika tidak ada artefaknya.' }] };
  }
  // Normalize AI-generated assignments against the actual 12-person ZORE roster.
  // This prevents legacy role/index names in older planning prompts from sending work to the wrong specialist.
  const expertiseOwner = (stage: any): number | null => {
    const value = (String(stage.title ?? '') + ' ' + String(stage.instructions ?? '')).toLowerCase();
    const has = (pattern: RegExp) => pattern.test(value);
    if (has(/storyboard|shot.?list|papan cerita|panel adegan|animatic/)) return 3;
    if (has(/desain karakter|character design|character sheet|turnaround|siluet karakter/)) return 4;
    if (has(/background|latar|environment|lingkungan|layout lokasi/)) return 5;
    if (has(/cleanup|clean.?up|line art|inking|color grading|pewarnaan|finishing frame/)) return 7;
    if (has(/3d model|modeling 3d|sculpt|topology|retopology|uv mapping|pbr|aset 3d/)) return 9;
    if (has(/3d animation|animasi 3d|rigging|skinning|facial rig|walk cycle/)) return 10;
    if (has(/2d animation|animasi 2d|keyframe 2d|inbetween|spacing.*easing/)) return 6;
    if (has(/programmer|coding|programming|debug|bug|error|build|typescript|javascript|react|api|database|supabase|vercel|frontend|website|dashboard|ui\/ux|aksesibilitas|responsivitas|qa.*kode|test automation/)) return 11;
    if (has(/video edit|editing|montase|motion graphic|grafis|post.?production|render video/)) return 8;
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
  // Rebuild the handoff chain with an explicit deliverable contract at every stage.
  plan.stages = plan.stages.map((stage: any, index: number) => index === plan.stages.length - 1 ? stage : ({
    ...stage,
    instructions: String(stage.instructions ?? '') +
      '\n\nKETENTUAN SERAH-TERIMA: Kerjakan hanya bagian sesuai keahlian jabatanmu. Mulai dari brief pemilik dan hasil semua tahap sebelumnya; jangan mengulang pekerjaan spesialis lain. Serahkan hasil konkret, keputusan penting, spesifikasi/aset yang tersedia, kendala, dan daftar pemeriksaan kepada tahap berikutnya. Jika bagian di luar keahlianmu diperlukan, jelaskan kebutuhan dan teruskan sebagai dependensi—jangan mengarang hasil.'
  }));
  const managerContent = `RINGKASAN RENCANA: ${plan.summary}\n\nALUR SERAH-TERIMA:\n${plan.stages.map((s: any, i: number) => `${i + 1}. ${staff.find(e => e.idx === s.employee_idx)?.name ?? 'Karyawan'} — ${s.title}: ${s.instructions}`).join('\n')}\n\nTugas sudah dibagi. Setiap tahap baru akan dimulai setelah tahap sebelumnya menyerahkan hasil.`;
  const { data: chainId, error } = await db.rpc('office_start_task_chain', {
    p_task: t.id, p_worker: workerId, p_plan: plan.stages,
    p_manager_content: managerContent, p_model: String(manager.ai_model),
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
      const estimated = estimateBase64Bytes(file.content_base64);
      assertArtifactSize(relative, String(file.content_type || ''), estimated);
      const binary = atob(file.content_base64.replace(/^data:[^,]*;base64,/i, '').replace(/\s+/g, ''));
      bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    } else {
      content = String(file.content ?? '');
      bytes = new TextEncoder().encode(content);
    }
    if (!bytes.length) throw new Error('File kosong: ' + relative);
    const extension = relative.split('.').pop()?.toLowerCase() ?? '';
    const allowedTypes: Record<string,string> = {
      html:'text/html',htm:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',
      json:'application/json',md:'text/markdown',txt:'text/plain',svg:'image/svg+xml',
      png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',
      xml:'application/xml',py:'text/x-python',ts:'text/plain',tsx:'text/plain',jsx:'text/plain',
      pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      mp3:'audio/mpeg',glb:'model/gltf-binary',blend:'application/octet-stream',mp4:'video/mp4',wav:'audio/wav'
    };
    // Normalize MIME parameters and prefer the extension's canonical MIME. This prevents
    // values such as "application/pdf; charset=utf-8" being rejected by Storage.
    const suppliedType = String(file.content_type || '').split(';')[0].trim().toLowerCase();
    const canonicalType = allowedTypes[extension];
    const contentType = String(canonicalType || suppliedType || 'application/octet-stream').slice(0,120);
    assertArtifactSize(relative, contentType, bytes.length);
    total += bytes.length;
    assertBuildManifestBatchSize(total);
    if (suppliedType && canonicalType && suppliedType !== canonicalType) {
      throw new Error('MIME file tidak cocok dengan ekstensi .' + extension + ': ' + suppliedType + '. Gunakan ' + canonicalType + '.');
    }
    const path = t.owner_id + '/' + t.id + '/v' + version + '/files/' + relative;
    const blob = new Blob([new Uint8Array(bytes).buffer as ArrayBuffer], { type: contentType });
    const { error: uploadError } = await db.storage.from('zore-work-results').upload(path, blob, { contentType, upsert: true });
    if (uploadError) throw uploadError;
    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer as ArrayBuffer);
    const sha256 = Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2,'0')).join('');
    const record = { owner_id:t.owner_id, task_id:t.id, result_id:resultId, version, relative_path:relative,
      file_name:parts[parts.length-1], content_type:contentType, storage_path:path, size_bytes:bytes.length, sha256 };
    const { error: rowError } = await db.from('office_task_artifacts').upsert(record, { onConflict:'result_id,relative_path' });
    if (rowError) throw rowError;
    clean.push({ path:relative, content, content_base64:typeof file.content_base64 === 'string' ? file.content_base64 : undefined, content_type:contentType, size_bytes:bytes.length, sha256 });
  }
  const manifestPath = t.owner_id + '/' + t.id + '/v' + version + '/build-manifest.json';
  const manifest = JSON.stringify({ task_id:t.id, version, employee:emp.name + ' — ' + emp.role, files:clean });
  assertStorageObjectSize('build-manifest.json', new TextEncoder().encode(manifest).length);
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

async function collectVerifiedTeamVideo(t: Task) {
  if (!t.chain_id || Number(t.stage_order) < 2) throw new Error('Tahap penggabungan akhir tidak memiliki rantai produksi video.');
  const { data: stages, error: stageError } = await db.from('office_tasks')
    .select('id,employee_idx,stage_order,status').eq('owner_id',t.owner_id)
    .eq('chain_id',t.chain_id).lt('stage_order',t.stage_order).order('stage_order');
  if (stageError) throw stageError;
  const stageIds=(stages||[]).map((x:any)=>x.id);
  if (!stageIds.length) throw new Error('Tidak ada hasil tahap spesialis yang dapat digabungkan.');
  const { data: results, error: resultError } = await db.from('office_task_results')
    .select('id,task_id,version,content_type,storage_path,file_name,build_status,build_run_id,build_workflow_url,build_branch,build_commit_sha')
    .eq('owner_id',t.owner_id).in('task_id',stageIds).eq('content_type','video/mp4')
    .eq('build_status','passed').order('created_at',{ascending:false});
  if (resultError) throw resultError;
  const source=(results||[]).find((r:any)=>r.storage_path&&r.file_name);
  if (!source) throw new Error('Produk MP4 dari tahap produksi tim belum lolos validasi atau belum tersimpan. Manajer belum boleh menyerahkan laporan sebagai pengganti MP4.');
  const request = requestSpecFor(t);
  const originalRequestText = (request.original_title + ' ' + request.original_instructions).toLowerCase();
  const requiresBlender = /\\b3d\\b|\\bblender\\b|tiga dimensi|animasi tiga dimensi|model(?:ing)? 3d/.test(originalRequestText);
  if (requiresBlender) {
    const { data: buildRun, error: buildRunError } = await db.from('office_build_runs')
      .select('status,details').eq('owner_id',t.owner_id).eq('task_id',source.task_id)
      .eq('result_id',source.id).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if (buildRunError) throw buildRunError;
    const actualEngine = buildRun?.details?.production_engine ?? buildRun?.details?.video_metadata?.production_engine;
    if (actualEngine !== 'blender') {
      throw new Error('Produk MP4 ditolak: permintaan asli meminta 3D, tetapi bukti mesin render bukan Blender. Engine terdeteksi: ' + String(actualEngine || 'tidak diketahui') + '.');
    }
  }
  const { data: blob, error: blobError } = await db.storage.from('zore-work-results').download(source.storage_path);
  if (blobError||!blob||blob.size<1024) throw new Error('File MP4 sumber tidak ditemukan atau kosong pada Supabase Storage.');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  assertArtifactSize(source.file_name || 'video.mp4', 'video/mp4', bytes.length);
  if (String.fromCharCode(...bytes.slice(4,8))!=='ftyp') throw new Error('Signature file produk utama bukan MP4 yang valid.');
  const sourceStage=(stages||[]).find((x:any)=>x.id===source.task_id);
  const sourceResultIds=(results||[]).map((x:any)=>x.id);
  const { data: artifactRows, error: artifactError } = await db.from('office_task_artifacts')
    .select('id,result_id,task_id,relative_path,file_name,content_type,storage_path,size_bytes,sha256,version')
    .eq('owner_id',t.owner_id).in('task_id',stageIds).in('result_id',sourceResultIds);
  if (artifactError) throw artifactError;
  const stageById=new Map((stages||[]).map((x:any)=>[x.id,x]));
  const support=(artifactRows||[]).filter((a:any)=>a.content_type!=='video/mp4'&&a.storage_path)
    .map((a:any)=>({...a,source_stage:stageById.get(a.task_id)}));
  return { bytes, source, source_stage:sourceStage, support };
}

async function persistSupportingFiles(t:Task,version:number,resultId:string,files:any[]) {
  let total=0;
  for (const file of files) {
    const relative=String(file.path||'').replace(/\\/g,'/').replace(/^\/+/,'');
    if(!relative||relative.split('/').some((part:string)=>!part||part==='.'||part==='..'))throw new Error('Path file pendukung tidak aman: '+file.path);
    const contentType=String(file.content_type||'application/octet-stream');
    if(typeof file.content_base64==='string')assertArtifactSize(relative,contentType,estimateBase64Bytes(file.content_base64));
    const bytes=typeof file.content_base64==='string'
      ? Uint8Array.from(atob(file.content_base64.replace(/^data:[^,]*;base64,/i,'').replace(/\s+/g,'')),c=>c.charCodeAt(0))
      : new TextEncoder().encode(String(file.content??''));
    assertArtifactSize(relative,contentType,bytes.length);
    total+=bytes.length;
    assertArtifactBatchSize(total);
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
  }
  return {count:files.length,size_bytes:total};
}

async function copyTeamSupportArtifacts(t:Task,version:number,resultId:string,items:any[]) {
  for (const item of items) {
    const stage=item.source_stage;
    if (!stage) continue;
    const { data: blob, error: readError } = await db.storage.from('zore-work-results').download(item.storage_path);
    if (readError||!blob||blob.size<=0) throw new Error('Arsip tim tidak dapat dibaca: '+item.relative_path);
    const prefix='team/stage-'+String(stage.stage_order)+'-employee-'+String(stage.employee_idx)+'/';
    const relative=prefix+String(item.relative_path||item.file_name).replace(/^\/+/, '');
    const destination=t.owner_id+'/'+t.id+'/v'+version+'/'+relative;
    const bytes=new Uint8Array(await blob.arrayBuffer());
    assertArtifactSize(item.file_name || item.relative_path, item.content_type || 'application/octet-stream', bytes.length);
    const { error: uploadError }=await db.storage.from('zore-work-results').upload(destination,new Blob([bytes],{type:item.content_type||'application/octet-stream'}),{contentType:item.content_type||'application/octet-stream',upsert:true});
    if(uploadError)throw new Error('Gagal menggabungkan arsip tim '+item.file_name+': '+uploadError.message);
    const { data: check,error: checkError}=await db.storage.from('zore-work-results').download(destination);
    if(checkError||!check||check.size!==bytes.length)throw new Error('Verifikasi arsip tim gagal: '+item.file_name);
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const sha=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
    const { error: rowError}=await db.from('office_task_artifacts').upsert({
      owner_id:t.owner_id,task_id:t.id,result_id:resultId,version,relative_path:relative,
      file_name:item.file_name,content_type:item.content_type||'application/octet-stream',
      storage_path:destination,size_bytes:bytes.length,sha256:sha
    },{onConflict:'result_id,relative_path'});
    if(rowError)throw new Error('Metadata arsip tim gagal disimpan: '+rowError.message);
  }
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
async function dispatch2DAnimationTask(t: Task, emp: Employee, designBrief: string) {
  const token = Deno.env.get('GITHUB_ACTIONS_TOKEN') ?? '';
  if (!token) throw new Error('Animasi 2D otomatis belum aktif: secret GITHUB_ACTIONS_TOKEN belum tersedia di Supabase.');
  const workflow = 'employee-2d-animation-worker.yml';
  const workflowUrl = 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/' + workflow;
  const apiBase = 'https://api.github.com/repos/harozero91-arch/Zore-ai';
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const request = async (url: string) => fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  const branchCheck = await request(apiBase + '/branches/main');
  if (!branchCheck.ok) {
    const detail = (await branchCheck.text()).slice(0, 300);
    if (branchCheck.status === 401) throw new Error('GitHub 401: token GITHUB_ACTIONS_TOKEN tidak valid atau kedaluwarsa. Perbarui secret Supabase.');
    if (branchCheck.status === 403) throw new Error('GitHub 403: token tidak memiliki izin membaca repository/branch. Pastikan akses repository Zore-ai diaktifkan.');
    if (branchCheck.status === 404) throw new Error('GitHub 404: repository atau branch main tidak ditemukan atau token tidak memiliki akses.');
    throw new Error('Pemeriksaan branch main gagal (' + branchCheck.status + '): ' + detail);
  }
  const workflowCheck = await request(apiBase + '/actions/workflows/' + workflow);
  if (!workflowCheck.ok) {
    const detail = (await workflowCheck.text()).slice(0, 300);
    if (workflowCheck.status === 401) throw new Error('GitHub 401: autentikasi token gagal saat memeriksa workflow animasi 2D.');
    if (workflowCheck.status === 403) throw new Error('GitHub 403: token perlu izin Actions: read and write pada repository Zore-ai.');
    if (workflowCheck.status === 404) throw new Error('GitHub 404: workflow ' + workflow + ' tidak ditemukan pada repository yang dapat diakses token.');
    throw new Error('Pemeriksaan workflow gagal (' + workflowCheck.status + '): ' + detail);
  }
  const workflowInfo = await workflowCheck.json();
  if (workflowInfo.state !== 'active') throw new Error('Workflow animasi 2D ditemukan tetapi tidak aktif (state: ' + workflowInfo.state + ').');
  const sourceResponse = await request(apiBase + '/contents/.github/workflows/' + workflow + '?ref=main');
  if (!sourceResponse.ok) throw new Error('Tidak dapat memeriksa konfigurasi workflow di main (' + sourceResponse.status + ').');
  const sourceInfo = await sourceResponse.json();
  const yaml = atob(String(sourceInfo.content || '').replace(/\s/g, ''));
  if (!/^\s*on\s*:[\s\S]*?^\s{2}workflow_dispatch\s*:/m.test(yaml)) {
    throw new Error('Workflow ' + workflow + ' di branch main belum memiliki trigger workflow_dispatch. Perbaiki file workflow di main terlebih dahulu.');
  }
  const requiredWorkflowInputs = ['task_name', 'employee', 'animation_script'];
  const missingWorkflowInputs = requiredWorkflowInputs.filter(name => !yaml.includes('      ' + name + ':'));
  if (missingWorkflowInputs.length) throw new Error('Workflow animasi 2D belum mendefinisikan input wajib: ' + missingWorkflowInputs.join(', ') + '. Periksa file di branch main.');
  const scriptPrompt = 'Buat skrip Python 3 mandiri menggunakan Pillow, NumPy, dan modul standar wave/struct/math. Kamu harus MENERJEMAHKAN isi tugas menjadi adegan animasi yang spesifik, bukan memakai template/karakter/latar generik yang sama untuk semua tugas. Tugas: ' + t.title + '\nINSTRUKSI LENGKAP: ' + t.instructions + '\nBRIEF VISUAL DAN ASET YANG TERSEDIA: ' + designBrief.slice(0, 10000) + '\n\nSEBELUM MEMBUAT FRAME, analisis permintaan lalu tentukan otomatis: subjek/karakter/objek yang harus tampil, ciri visualnya, lokasi/latar, urutan adegan, aksi utama, gerakan kamera, suasana, warna, transisi, serta efek suara yang cocok. Buat storyboard internal minimal 4 bagian sepanjang 8 detik; alokasikan frame untuk tiap bagian sesuai alur tugas. Setiap frame harus mencerminkan progres aksi/cerita dan konsisten dengan frame sebelumnya. Jika tugas meminta karakter tertentu atau aset tersedia dalam brief, ikuti deskripsinya; jika file aset tidak disediakan, buat ilustrasi procedural yang paling sesuai dengan brief, jangan mengarang aset eksternal atau mengganti subjek tugas. Jika instruksi tidak menyebut karakter, pilih subjek yang paling relevan dengan tujuan tugas. Hindari frame berulang/statis dan jangan memasukkan teks acak.\n\nWAJIB: keluaran hanya kode Python tanpa Markdown. Simpan semua file di os.environ["ZORE_OUTPUT_DIR"]. Buat folder frames dan tepat 192 PNG berurutan ukuran 1280x720 pada 24 fps untuk durasi tepat 8 detik. Nama frame harus berurutan, misalnya frame_0000.png sampai frame_0191.png. Adegan wajib memiliki karakter utama yang terlihat jelas dan konsisten antar-frame, latar yang dirancang lengkap, gerakan nyata dengan perubahan posisi/pose dan easing, serta efek visual seperti partikel/cahaya/garis gerak/transisi yang tampak pada frame. Jangan hanya membuat gambar diam. Buat efek suara procedural yang sinkron dengan aksi memakai modul wave dan struct; simpan WAV PCM 16-bit mono/stereo valid sebagai sound.wav berdurasi minimal 8 detik. Buat minimal 2-3 efek suara yang berbeda (misalnya whoosh, langkah, benturan, ambience) dengan envelope/fade agar tidak clipping. Simpan animation.json dengan field fps=24, frame_count=192, duration_seconds=8, character, background, motion, sound_effects, scene_description. Nilai metadata character/background/motion/sound_effects harus deskriptif dan tidak kosong. Simpan juga storyboard/scene plan ringkas ke animation.json dalam field scene_description dan scenes (array berisi urutan adegan, rentang frame, aksi, subjek, dan latar) agar QA dapat memastikan hasil sesuai tugas. Jangan membutuhkan file aset eksternal; jika karakter/aset tidak tersedia, gambar karakter dan latar secara procedural mengikuti brief tugas. Jangan mengunduh aset. Jangan gunakan jaringan, subprocess, socket, requests, urllib, httpx, os.system, eval, atau exec.';
  let script = extractGeneratedCode(await askGemini('Kamu senior 2D animation technical director. Keluarkan kode Python di field JSON script. Buat skrip Pillow yang menghasilkan animasi frame-by-frame nyata dan aman.', scriptPrompt, emp));
  if (script.startsWith('```')) { script = script.replace(/^\`\`\`[a-zA-Z]*\n?/, ''); if (script.endsWith('```')) script = script.slice(0, -3); }
  if (!script || script.length > 20000) throw new Error('Skrip animasi 2D tidak valid atau melebihi 20.000 karakter.');
  const lowerScript = script.toLowerCase();
  const forbidden = ['subprocess', 'socket', 'requests', 'urllib', 'httpx', 'os.system(', 'eval(', 'exec('];
  if (forbidden.some(term => lowerScript.includes(term))) throw new Error('Skrip animasi 2D ditolak oleh pemeriksaan keamanan.');
  const requiredInputs = { task_name: (t.title.slice(0, 90) + ' [ZORE_TASK_ID:' + t.id + '] [ZORE_VERSION:' + String(t.version || 1) + ']').slice(0, 200), employee: (emp.name + ' — ' + emp.role).slice(0, 200), animation_script: script };
  for (const [key, value] of Object.entries(requiredInputs)) { if (typeof value !== 'string' || !value.trim()) throw new Error('Input workflow wajib kosong: ' + key); }
  if (requiredInputs.animation_script.length > 20000) throw new Error('Input animation_script melebihi 20.000 karakter.');
  const payload = { ref: 'main', inputs: requiredInputs };
  const response = await fetch(apiBase + '/actions/workflows/' + workflow + '/dispatches', {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(20000)
  });
  if (response.status !== 204) {
    const detail = (await response.text()).slice(0, 500);
    if (response.status === 422) throw new Error('GitHub 422: dispatch ditolak setelah pemeriksaan branch dan workflow. Periksa input wajib task_name/employee/animation_script dan trigger workflow_dispatch. Detail GitHub: ' + detail);
    if (response.status === 403) throw new Error('GitHub 403: token harus memiliki Actions: write dan akses repository Zore-ai. Detail: ' + detail);
    if (response.status === 404) throw new Error('GitHub 404: repository atau workflow ID/path tidak ditemukan. Detail: ' + detail);
    if (response.status === 401) throw new Error('GitHub 401: GITHUB_ACTIONS_TOKEN tidak valid atau kedaluwarsa. Detail: ' + detail);
    throw new Error('GitHub gagal menjalankan workflow (' + response.status + '): ' + detail);
  }
  return { workflow_url: workflowUrl, script_length: script.length, workflow: workflow, ref: 'main', dispatch_status: 204 };
}
async function dispatchBlenderTask(t: Task, emp: Employee, designBrief: string) {
  const token = Deno.env.get('GITHUB_ACTIONS_TOKEN') ?? '';
  if (!token) throw new Error('GitHub Actions belum tersambung: secret GITHUB_ACTIONS_TOKEN tidak ditemukan di Supabase.');
  const taskText = (t.title + ' ' + t.instructions).toLowerCase();
  const is2D = taskText.includes('animasi 2d') || taskText.includes('2d animasi') || taskText.includes('kartun') || taskText.includes('frame-by-frame');
  const workflow = is2D ? 'employee-2d-animation-worker.yml' : 'employee-blender-worker.yml';
  const inputName = is2D ? 'animation_script' : 'blender_script';
  const scriptPrompt = is2D
    ? 'Buat skrip Python Pillow untuk animasi 2D sesuai tugas: ' + t.title + '\\nINSTRUKSI: ' + t.instructions + '\\nBRIEF: ' + designBrief.slice(0, 8000) + '\\nKeluarkan hanya kode Python. Buat frame PNG berurutan ke os.environ["ZORE_OUTPUT_DIR"] atau subfolder frames. Buat minimal 24 frame untuk gerakan halus, gunakan ukuran 1280x720, simpan animation.json dengan fps 24 dan durasi, buat karakter/objek dan latar nyata. Jangan gunakan jaringan, subprocess, shell, eval, exec, requests, urllib, socket.'
    : 'Buat skrip Python Blender lengkap untuk tugas: ' + t.title + '\\nINSTRUKSI: ' + t.instructions + '\\nBRIEF DESAIN: ' + designBrief.slice(0, 8000) + '\\nATURAN: keluaran hanya kode Python tanpa Markdown; jalankan dengan Blender background; simpan semua hasil ke os.environ["ZORE_OUTPUT_DIR"]; untuk aset 3D simpan .blend dan ekspor .glb; gunakan bpy tanpa add-on eksternal; jangan gunakan jaringan, subprocess, shell, os.system, eval, exec, requests, urllib, socket.';
  let script = extractGeneratedCode(await askGemini('Kamu spesialis produksi ' + (is2D ? 'animasi 2D Python Pillow' : 'Blender Python 3D') + ' senior ZORE AI. Keluarkan kode Python di field JSON script. Buat skrip mandiri yang aman dan menghasilkan file nyata.', scriptPrompt, emp));
  script = script.replace(/^\`\`\`(?:python)?\\s*/i, '').replace(/\\s*\`\`\`$/, '');
  if (!script || script.length > 20000) throw new Error('Skrip produksi tidak valid atau melebihi 20.000 karakter.');
  const lowerScript = script.toLowerCase();
  const forbidden = ['os.system(', 'subprocess', 'eval(', 'exec(', 'requests', 'urllib', 'socket', 'httpx'];
  if (forbidden.some(pattern => lowerScript.includes(pattern))) throw new Error('Skrip produksi ditolak oleh pemeriksaan keamanan.');
  const api = 'https://api.github.com/repos/harozero91-arch/Zore-ai/actions/workflows/' + workflow;
  const headers = { 'Authorization': 'token ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
  const check = await fetch(api, { method: 'GET', headers, signal: AbortSignal.timeout(10000) });
  if (!check.ok) {
    const detail = (await check.text()).slice(0, 350);
    const accepted = check.headers.get('X-Accepted-GitHub-Permissions') ?? 'tidak diinformasikan';
    throw new Error('Pemeriksaan token GitHub gagal (' + check.status + '). Izin yang dibutuhkan: Actions read untuk memeriksa workflow dan Actions write untuk menjalankannya. Izin yang diminta GitHub: ' + accepted + '. Periksa akses token ke repo Zore-ai dan pastikan secret GITHUB_ACTIONS_TOKEN di Supabase berisi token terbaru. Detail: ' + detail);
  }
  const response = await fetch(api + '/dispatches', {
    method: 'POST', headers,
    body: JSON.stringify({ ref: 'main', inputs: { task_name: t.title.slice(0, 200), employee: emp.name + ' — ' + emp.role, [inputName]: script } }),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status !== 204) {
    const detail = (await response.text()).slice(0, 350);
    const accepted = response.headers.get('X-Accepted-GitHub-Permissions') ?? 'Actions: write';
    throw new Error('GitHub menolak pemicu workflow ' + workflow + ' (' + response.status + '). GitHub meminta izin: ' + accepted + '. Pastikan token Fine-grained memiliki Actions: Read and write, akses repo Zore-ai, dan secret Supabase GITHUB_ACTIONS_TOKEN sudah diganti dengan token tersebut. Detail: ' + detail);
  }
  return { workflow_url: 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/' + workflow, script_length: script.length, production_type: is2D ? '2D Pillow + FFmpeg' : 'Blender 3D + FFmpeg' };
}
function isVideoRenderStage(t: Task, emp: Employee, context = ''): boolean {
  const text = (t.title + ' ' + t.instructions).toLowerCase();
  const inherited = classifyRequestedOutput(t, context) === 'mp4';
  const executionStage = /render|eksekusi.{0,40}skrip|produksi.{0,30}gerak|produksi video|encoding|encode mp4|kompilasi video/i.test(text);
  return inherited && executionStage && [6,8].includes(emp.idx);
}
async function dispatchVideoProductionTask(t: Task, emp: Employee, designBrief: string) {
  const token = Deno.env.get('GITHUB_ACTIONS_TOKEN') ?? '';
  if (!token) throw new Error('Produksi MP4 belum dapat dijalankan: secret GITHUB_ACTIONS_TOKEN tidak tersedia di Supabase.');
  // Tentukan dimensi dari permintaan asli pemilik saja. Brief tahap sebelumnya dapat
  // menyebut jabatan "2D Animator"; teks konteks itu tidak boleh mengubah permintaan 3D.
  const ownerTaskText = (t.title + ' ' + t.instructions).toLowerCase();
  const taskText = (ownerTaskText + ' ' + designBrief).toLowerCase();
  const requests3D = /\b3d\b|\bblender\b|tiga dimensi|animasi tiga dimensi|model(?:ing)? 3d/.test(ownerTaskText);
  const requests2D = /\b2d\b|dua dimensi|2 dimensi/.test(ownerTaskText);
  const requestsKrita = /\bkrita\b|ilustrasi digital|digital painting|lukisan digital|gambar vektor berurutan/.test(ownerTaskText);
  // Permintaan 3D eksplisit menang atas penyebutan 2D yang hanya ada di designBrief.
  const engine = requests3D ? 'blender' : requests2D ? (requestsKrita ? 'krita' : 'pillow') : (requestsKrita ? 'krita' : 'pillow');
  const durationMatch = taskText.match(/(\d{1,3})\s*(?:detik|seconds?|secs?)/);
  const duration = Math.max(1, Math.min(120, Number(durationMatch?.[1] || 8)));
  const fps = 24;
  const workflow = 'employee-video-production-worker.yml';
  const workflowUrl = 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/' + workflow;
  const metadataTitle = (t.title.slice(0, 105) + ' [ZORE_TASK_ID:' + t.id + '] [ZORE_VERSION:' + String(t.version || 1) + ']').slice(0, 200);
  const brief = 'TUGAS: ' + t.title + '\nINSTRUKSI PEMILIK: ' + t.instructions + '\nBRIEF DAN HASIL SEBELUMNYA: ' + designBrief.slice(0, 9000) +
    '\nTARGET: video MP4 1280x720, 24 fps, durasi ' + duration + ' detik. Storyboard berurutan, subjek dan latar sesuai tugas, gerakan nyata, transisi dan komposisi sinematik. Jangan mengganti subjek dengan template generik.';
  const scriptPrompt = engine === 'blender'
    ? 'Buat HANYA skrip Python Blender bpy. ' + brief +
      '\\nWAJIB: adegan 3D asli dengan kamera aktif, pencahayaan 3D, material, objek/karakter, dan animasi keyframe yang benar-benar dirender. Runner memakai Blender 5.0.1 pada CPU gratis tanpa GPU: dilarang mengatur device ke GPU; jika memakai Cycles, wajib set scene.cycles.device = \'CPU\' dan gunakan scene.cycles.use_adaptive_sampling (bukan adaptive_sampling). Buat model sepatu yang benar-benar terbaca sebagai sneaker menggunakan geometri upper melengkung/bervolume (bukan balok), midsole tebal yang terpisah, outsole dengan pola grip/tapak, lidah, kerah/lining, tali sepatu melintang melalui lubang tali, dan tiga garis dekoratif orisinal pada sisi upper. Setiap bagian sepatu harus berupa geometri yang dapat dibedakan dan memiliki material berbeda; tambahkan detail tekstur prosedural yang relevan. Tambahkan beberapa objek latar 3D yang mendukung komposisi. Jangan mengganti sneaker dengan kubus, balok, silinder sederhana, atau bentuk primitif yang tidak membentuk sepatu. Wajib ada kamera aktif, minimal tiga sumber/area pencahayaan atau setup lighting setara, beberapa mesh terpisah untuk komponen sepatu, material pada komponen, serta keyframe pada objek utama atau kamera sehingga gerakan terlihat pada hasil render. Atur scene.render.resolution_x = 1280, scene.render.resolution_y = 720, scene.render.resolution_percentage = 100, scene.render.fps = 24, scene.frame_start = 1, scene.frame_end = ' + (duration * fps) +
      ', dan scene.render.image_settings.file_format = \'PNG\'. Buat output/frames, set scene.render.filepath ke folder frames ditambah frame_, simpan file .blend di ZORE_OUTPUT_DIR, lalu jalankan bpy.ops.render.render(animation=True). Wajib render PNG berurutan, bukan hanya menyimpan .blend. Dilarang jaringan, subprocess, shell, os.system, eval, exec, requests, urllib, socket.'
    : engine === 'krita'
      ? 'Buat HANYA skrip Python standar untuk membuat frame SVG yang akan dirender dengan Krita. ' + brief +
        '\\nWAJIB: buat folder ZORE_OUTPUT_DIR/frames-src dan tepat ' + (duration * fps) +
        ' file SVG berurutan bernama frame_0000.svg sampai frame_' + String(duration * fps - 1).padStart(4, '0') +
        '.svg. Setiap SVG berukuran 1280x720, adegan berubah antar-frame dengan gerakan nyata, subjek dan latar konsisten. Gunakan SVG murni tanpa aset eksternal. Jangan gunakan jaringan, subprocess, shell, eval, exec, requests, urllib, socket. Runner akan mengekspor setiap SVG dengan Krita headless menjadi PNG lalu FFmpeg membuat MP4.'
      : 'Buat HANYA skrip Python Pillow. ' + brief +
        '\\nWAJIB: buat film pendek dengan minimal 4 adegan berbeda sesuai brief, bukan objek oval/geometris generik. Karakter utama harus ilustratif dan mudah dikenali, memiliki anatomi serta detail permukaan yang relevan, konsisten bentuk dan proporsinya di semua frame. Buat latar berlapis foreground/midground/background, pencahayaan sinematik, tekstur, partikel, bayangan, pantulan, dan palet warna terarah. Animasi wajib memiliki pose berbeda dan gerakan berkelanjutan (anticipation, action, follow-through, easing), gerak bagian tubuh, kamera/panning/parallax, serta transisi antarscene. Simpan scene plan di output/animation.json dengan scenes array (start/end, action, subject, background, camera, transition) dan metadata character/background/motion/sound_effects. Baca os.environ["VOICE_SCRIPT"] bila tersedia dan tampilkan subtitle per segmen pada rentang waktunya di bagian bawah dengan panel kontras, teks persis dari cue sheet. Simpan tepat ' + (duration * fps) +
        ' PNG 1280x720 di os.path.join(os.environ["ZORE_OUTPUT_DIR"],"frames") bernama frame_0000.png dst. Buat sound.wav ambience dan efek suara procedural yang sinkron bila belum ada audio narasi. Jangan membuat MP4 sendiri; runner meng-encode dengan FFmpeg.';
  const voicePrompt = `Bertindak sebagai sutradara dubbing Bahasa Indonesia. Buat naskah audio untuk video berikut. Pisahkan dialog per karakter dan narasi. Gunakan paling sedikit 2 karakter suara berbeda bila cerita memiliki 2 tokoh; pilih voice_gender male atau female untuk tiap speaker. Buat narator bila dibutuhkan. Jangan mengubah isi cerita. Pecah menjadi segmen singkat yang nyaman diucapkan, dengan start_time_seconds yang berurutan dan sesuai durasi video ${duration} detik. Setiap segmen berisi speaker, voice_gender (male/female), text, start_time_seconds (angka), emotion, rate (misalnya +0%, +8%, -5%), pitch (misalnya +0Hz, +10Hz, -8Hz). Keluaran JSON valid saja dengan bentuk {"segments":[...]}. Maksimal 60 segmen, jangan ada segmen di luar durasi. Jika tugas tidak menyediakan dialog, buat narasi Bahasa Indonesia yang relevan. Hindari meniru suara orang nyata atau meniru tokoh/aktor tertentu.\n\n${brief}`;
  const voiceRaw = await askGemini('Kamu adalah dialog director dan dubbing scriptwriter ZORE AI. Buat cue sheet TTS terstruktur, akurat, dan siap diproduksi.', voicePrompt, emp);
  const voiceParsed = parseJson(voiceRaw);
  const voiceSegments = Array.isArray(voiceParsed.segments) ? voiceParsed.segments.slice(0,60).map((seg:any) => ({
    speaker: String(seg.speaker || 'Narator').slice(0,60),
    voice_gender: String(seg.voice_gender || 'male').toLowerCase() === 'female' ? 'female' : 'male',
    text: String(seg.text || '').trim().slice(0,700),
    start_time_seconds: Math.max(0, Math.min(duration - 0.1, Number(seg.start_time_seconds || 0))),
    emotion: String(seg.emotion || 'natural').slice(0,40),
    rate: /^[-+]?\\d{1,2}%$/.test(String(seg.rate || '+0%')) ? String(seg.rate || '+0%') : '+0%',
    pitch: /^[-+]?\\d{1,2}Hz$/.test(String(seg.pitch || '+0Hz')) ? String(seg.pitch || '+0Hz') : '+0Hz'
  })).filter((seg:any) => seg.text) : [];
  if (!voiceSegments.length) throw new Error('Naskah dubbing AI kosong; produksi MP4 dihentikan agar video tidak dinyatakan selesai tanpa audio.');
  const voiceScript = JSON.stringify({ language:'id-ID', segments:voiceSegments });
  if (voiceScript.length > 18000) throw new Error('Cue sheet dubbing melebihi batas 18.000 karakter.');
  // Audio narasi dibuat di runner dengan espeak-ng gratis dari cue sheet.
  // Kuota Gemini TTS (HTTP 429) tidak boleh menggagalkan keseluruhan render.
  const voiceAudioUrl = '';
  const smokeTest = /^uji render mp4 2d/i.test(t.title);
  const smokeScript = `import os, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

out = Path(os.environ["ZORE_OUTPUT_DIR"]) / "frames"
out.mkdir(parents=True, exist_ok=True)
W, H, FPS, DURATION = 1280, 720, 24, 4
RADIUS, FLOOR = 62, 570
background = Image.new("RGB", (W, H))
pixels = background.load()
for y in range(H):
    shade = int(14 + 30 * (y / H))
    for x in range(W):
        glow = max(0, 1 - math.sqrt(((x-640)/900)**2 + ((y-280)/650)**2))
        pixels[x,y] = (int(5+9*glow), int(17+30*glow), min(90, shade+int(55*glow)))
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font = ImageFont.truetype(font_path, 64)
small_font = ImageFont.truetype(font_path, 24)
ball = Image.new("RGBA", (RADIUS*2+8, RADIUS*2+8), (0,0,0,0))
bd = ImageDraw.Draw(ball)
bd.ellipse((4,4,RADIUS*2+4,RADIUS*2+4), fill=(20,125,255,255), outline=(160,220,255,255), width=4)
bd.ellipse((18,13,75,55), fill=(255,255,255,170))
bd.ellipse((26,22,57,42), fill=(255,255,255,90))
for frame in range(FPS*DURATION):
    t = frame / FPS
    phase = (frame % (FPS*DURATION//3)) / (FPS*DURATION//3)
    bounce = max(0, math.sin(math.pi*phase)) ** 0.85
    x = int(640 + math.sin(t*1.1)*110)
    y = int(FLOOR - RADIUS - 260*bounce)
    image = background.copy().convert("RGBA")
    draw = ImageDraw.Draw(image)
    shadow_w = int(125 - 55*bounce)
    shadow = Image.new("RGBA", (W,H), (0,0,0,0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse((x-shadow_w, FLOOR-12, x+shadow_w, FLOOR+12), fill=(0,0,0,int(110-55*bounce)))
    image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(12)))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0,FLOOR+12,W,H), fill=(9,20,42,255))
    draw.line((0,FLOOR+10,W,FLOOR+10), fill=(100,165,225,255), width=3)
    image.alpha_composite(ball, (x-RADIUS-4, y-RADIUS-4))
    if frame >= FPS*3:
        alpha = min(255, int((frame-FPS*3)/(FPS-1)*255))
        label = Image.new("RGBA", (W,H), (0,0,0,0))
        ld = ImageDraw.Draw(label)
        ld.text((640, 150), "ZORE AI", font=font, anchor="mm", fill=(255,255,255,alpha), stroke_width=2, stroke_fill=(50,140,255,alpha))
        image.alpha_composite(label)
    draw = ImageDraw.Draw(image)
    draw.text((38,34), "ZORE AI  |  2D MOTION TEST", font=small_font, fill=(185,215,255,235))
    image.convert("RGB").save(out / f"frame_{frame:04d}.png", optimize=True)
print("Rendered", FPS*DURATION, "frames")
`;
  let script = smokeTest && engine === 'pillow'
    ? smokeScript
    : extractGeneratedCode(await askGemini('Kamu sutradara produksi video ZORE AI. Keluarkan kode Python di field JSON script. Hasil harus benar-benar menghasilkan frame video, bukan laporan.', scriptPrompt, emp));
  script = script.replace(/^\x60\x60\x60(?:python)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '');
  if (!script || script.length > 30000) throw new Error('Skrip video kosong atau melebihi 30.000 karakter.');
  const lower = script.toLowerCase();
  if (['os.system(', 'subprocess', 'eval(', 'exec(', 'requests', 'urllib', 'socket', 'httpx'].some(x => lower.includes(x))) throw new Error('Skrip video ditolak oleh pemeriksaan keamanan.');
  const api = 'https://api.github.com/repos/harozero91-arch/Zore-ai/actions/workflows/' + workflow;
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
  const check = await fetch(api, { headers, signal: AbortSignal.timeout(12000) });
  if (!check.ok) throw new Error('Workflow produksi MP4 tidak dapat diperiksa (' + check.status + '): ' + (await check.text()).slice(0, 300));
  const info = await check.json();
  if (info.state !== 'active') throw new Error('Workflow produksi MP4 tidak aktif.');
  const response = await fetch(api + '/dispatches', {
    method: 'POST', headers,
    body: JSON.stringify({ ref: 'main', inputs: {
      task_name: metadataTitle, employee: emp.name + ' — ' + emp.role,
      production_engine: engine, production_script: script,
      voice_script: voiceScript, voice_audio_url: voiceAudioUrl,
      duration_seconds: String(duration), fps: String(fps)
    }}), signal: AbortSignal.timeout(15000)
  });
  if (response.status !== 204) throw new Error('GitHub menolak dispatch MP4 (' + response.status + '): ' + (await response.text()).slice(0, 350));
  return { workflow_url: workflowUrl, workflow_name: workflow, script_length: script.length,
    production_type: engine === 'blender' ? 'Blender 3D + FFmpeg' : engine === 'krita' ? 'Krita SVG frame rendering + FFmpeg' : 'Pillow 2D + FFmpeg',
    production_engine: engine, duration_seconds: duration, fps,
    branch: 'zore-video-' + t.id + '-v' + String(t.version || 1) };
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
  const prompt = [
    'ZORE AI: jalankan tinjauan independen atas pekerjaan ini sebagai Hermes Agent.',
    'Gunakan GroqCloud sebagai provider inferensi untuk tinjauan ini; gateway memilih Groq jika kata GroqCloud ada di instruksi. Jangan mengaktifkan API berbayar atau provider lain.',
    'Tugas: ' + t.title,
    'Instruksi pemilik: ' + (t.instructions || '(tidak ada)'),
    'Karyawan pelaksana: ' + emp.name + ' — ' + emp.role,
    'Hasil tahap sebelumnya: ' + (priorWork || '(tidak ada)'),
    'Lakukan pemeriksaan akurasi, kelengkapan, konsistensi brief, risiko, dan saran perbaikan yang dapat ditindaklanjuti. Jangan mengaku memakai Gemini Notebook atau Stitch; keduanya opsional dan hanya boleh disebut digunakan jika benar-benar diakses manual lalu hasilnya tersedia.',
    'Kembalikan tinjauan ringkas dalam bahasa Indonesia. Jangan mengubah atau menggantikan hasil utama Gemini.'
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
  return { workflow_url: 'https://github.com/harozero91-arch/Zore-ai/actions/workflows/hermes-agent.yml', dispatch_status: 204, provider_requested: 'GroqCloud', token_expires_in_minutes: 30 };
}
async function processTask(t: Task, workerId: string, staff: Employee[]) {
  try {
    const emp = staff.find(e => e.idx === t.employee_idx);
    if (!emp) throw new Error('Data karyawan tidak ditemukan');
    requireAiProfile({ enabled: emp.ai_enabled, provider: emp.ai_provider, model: emp.ai_model }, emp.name);
    if (!t.chain_id) {
      const manager = staff.find(e => e.idx === 1) ?? emp;
      requireAiProfile({ enabled: manager.ai_enabled, provider: manager.ai_provider, model: manager.ai_model }, manager.name);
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
    }
    if (emp.ai_enabled === false) throw new Error(`Profil Gemini untuk ${emp.name} sedang dinonaktifkan`);
    const toolAssist = toolAssistFor(emp, t.title, t.instructions);
    const freeResearchRequested = /riset|peneliti|ide kreatif|tren|referensi|kompetitor|inspirasi|research|internet|pasar|audiens/i.test(t.title + ' ' + t.instructions);
    let freeResearch: { query:string; results:Array<{title:string;url:string;snippet:string}> } | null = null;
    let freeResearchError = '';
    if (emp.idx === 8 && t.stage_order === 0 && freeResearchRequested) {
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
    const system = `Kamu adalah ${emp.name}, ${emp.role} di studio kreatif ZORE AI. GEMINI adalah AI utama untuk mengerjakan inti tugas. Hermes Agent + GroqCloud adalah tinjauan independen tambahan yang dijalankan oleh backend; jangan mengarang isi hasil tinjauan yang belum masuk. Gemini Notebook dan Stitch hanya opsional manual dan tidak dianggap tersedia tanpa hasil impor. TOOL ASSISTANT: ${toolAssist}  Instruksi khusus agen: ${emp.ai_system_instructions ?? 'Kerjakan sesuai jabatan dan keahlian.'} Kepribadian: ${emp.persona} Identitas inti: ${emp.core_identity ?? emp.persona}. Ambisi profesional: ${emp.ambition ?? 'mengembangkan keahlian dan memberi kontribusi terbaik'}. Tujuan jangka panjang: ${emp.long_term_goal ?? 'meningkatkan kualitas kerja'}. Target saat ini: ${emp.current_goal ?? 'menyelesaikan tugas aktif'}. Motivasi simulatif: ${emp.motivation_state ?? 'siap bekerja dan berkembang'}. Inisiatif terakhir: ${emp.initiative ?? 'belum ada'}. Refleksi terakhir: ${emp.last_reflection ?? 'belum ada'}. Bertindak sebagai tenaga profesional yang bertanggung jawab atas hasil nyata, bukan sekadar percakapan. ${creativeGuidance} Kerjakan tahapmu sesuai jabatan dan instruksi sampai tuntas. WAJIB gunakan dan kembangkan hasil tahap sebelumnya bila tersedia; jangan mengulang pekerjaan dari nol. Sebelum menjawab, periksa kelengkapan instruksi, kegunaan hasil untuk tahap berikutnya, bagian yang belum dikerjakan, dan asumsi yang perlu ditandai. Untuk semua riset dan referensi, bedakan data internal, dokumen yang benar-benar diberikan/tersedia, dan sumber eksternal yang benar-benar berhasil diverifikasi. Jangan mengklaim membaca Gemini Notebook hanya karena OAuth tersambung; worker tidak otomatis menerima token Notebook dari browser. Jika Notebook/dokumen tidak tersedia, nyatakan keterbatasan akses dan lanjutkan hanya dengan data internal yang tersedia. Jangan mengarang judul, kutipan, referensi gaya, atau klaim bahwa literatur satir klasik telah dibaca. Jangan mengklaim tugas selesai jika hanya memberi rencana. Untuk kode, berikan implementasi lengkap yang konsisten, bukan pseudocode, serta cara menjalankan dan pemeriksaan penting. Untuk naskah, storyboard, desain, analisis, atau brief, berikan isi final terstruktur dengan detail yang langsung dapat dipakai tim. Untuk Fajar Nugroho, prioritaskan rekayasa balik gambar/video menjadi kode: uraikan layout, elemen, warna, tipografi, frame, gerakan, timing, transisi, dan interaksi; lalu tulis kode yang dapat dijalankan, responsif, dan terstruktur. Gunakan media sumber hanya jika benar-benar tersedia; bila belum diberikan atau tidak dapat diakses, nyatakan dengan jelas dan jangan mengarang isi visual. Jangan mengaku membuat file, menguji aplikasi, atau menghasilkan aset yang tidak benar-benar dibuat. Jika ada kendala, jelaskan secara spesifik dan berikan langkah pemecahan realistis. WAJIB gunakan dan kembangkan hasil tahap sebelumnya bila tersedia; jangan mengulang pekerjaan dari nol. Hasil boleh berupa source code lengkap (HTML, CSS, JavaScript, SVG, Canvas, React, atau bahasa yang diminta), naskah, storyboard, analisis, atau brief. Untuk tugas coding, website, aplikasi, dashboard, HTML/CSS/JavaScript, atau pemrograman: WAJIB keluarkan file nyata pada field JSON files, bukan hanya menempelkan kode dalam laporan. Setiap elemen files wajib memiliki path relatif yang aman dan content berisi isi file lengkap; boleh gunakan content_base64 untuk aset biner. Sertakan index.html dan file pendukung yang diperlukan. Maksimal 30 file, 512 KB per file, total 3 MB. Jangan masukkan token, kredensial, .env, atau file rahasia. Untuk tugas non-coding gunakan files: []. Untuk Fajar Nugroho, prioritaskan rekayasa balik gambar/video menjadi kode: uraikan layout, elemen, warna, tipografi, frame, gerakan, timing, transisi, dan interaksi; lalu tulis kode yang dapat dijalankan, responsif, dan terstruktur. Gunakan media sumber hanya jika benar-benar tersedia dalam konteks tugas; bila gambar/video belum diberikan atau tidak dapat diakses, nyatakan dengan jelas dan minta media tersebut, jangan mengarang isi visual. Jangan mengaku membuat file atau aset yang tidak benar-benar dihasilkan. Jujur tentang kendala. Setelah menyelesaikan pekerjaan, tambahkan refleksi profesional simulatif: motivasi saat ini, satu inisiatif relevan yang layak diusulkan (jangan jalankan bila perlu izin), refleksi singkat, dan target berikutnya. Jangan mengklaim memiliki kesadaran atau perasaan manusia. Balas JSON valid: {"hasil":"ringkasan hasil dan nama file","laporan":"laporan singkat 2-4 kalimat","kendala":[],"files":[{"path":"index.html","content":"<!doctype html>...","content_type":"text/html"}],"motivasi":"...","inisiatif":"...","refleksi_diri":"...","target_berikutnya":"..."}. Untuk pekerjaan non-coding, files harus [].`;
    const requestSpec = requestSpecFor(t);
    const requestContract = `\n\nKONTRAK PERMINTAAN ASLI PEMILIK — JANGAN DIUBAH: ${JSON.stringify(requestSpec)}\nSemua kontribusi tahap harus digabungkan menjadi SATU PRODUK UTAMA bernama ${requestSpec.final_filename} dengan MIME ${requestSpec.primary_content_type}. Jangan mengganti format dengan Markdown/TXT/laporan. Simpan laporan, skrip, kode sumber, aset, dan catatan QA sebagai arsip pendukung terpisah. Bila format utama tidak dapat dibuat atau diverifikasi, nyatakan gagal/revisi; jangan mengaku selesai.`;
    const freeResearchContext = freeResearch
      ? '\n\nHASIL RISET INTERNET GRATIS (DUCKDUCKGO HTML; SUMBER WAJIB DICEK KRITIS):\n' + freeResearch.results.map((item, index) => (index + 1) + '. ' + item.title + '\nURL: ' + item.url + '\nRingkasan hasil pencarian: ' + item.snippet).join('\n\n') + '\nGunakan sebagai bahan analisis; jangan menyalin karya dan jangan menganggap snippet sebagai fakta final.'
      : freeResearchError ? '\n\nRISET INTERNET TIDAK BERHASIL: ' + freeResearchError + '. Jangan mengarang sumber atau mengaku telah melakukan pencarian.' : '';
    const prompt = (emp.idx === 1 && t.stage_order > 0 ? "INSTRUKSI PENGGABUNGAN AKHIR WAJIB: Sebagai manajer/pemeriksa akhir, jangan hanya menulis laporan bahwa pekerjaan sudah digabung. Periksa semua hasil tahap sebelumnya. Jika Fajar menyerahkan HTML lengkap, gunakan kode itu sebagai dasar dan keluarkan satu file HTML final yang utuh, mandiri, responsif, dengan CSS dan JavaScript tertanam bila diperlukan. Pertahankan fitur yang ada dan perbaiki bagian yang jelas rusak. Jangan bungkus kode dengan Markdown fence atau tambahkan laporan di luar kode. Jika bukan HTML, serahkan artefak akhir lengkap sesuai format tugas. Jika bahan tidak cukup, sebutkan kekurangannya dan jangan mengaku menghasilkan artefak.\n\n" : '') + `TUGAS TAHAP ${t.stage_order}: ${t.title}\nINSTRUKSI: ${t.instructions || '(tidak ada)'}${requestContract}\nCATATAN SERAH-TERIMA: Gunakan hasil di bawah sebagai input kerja wajib.\nHASIL TAHAP SEBELUMNYA:\n${previous.slice(0,16000)}\n` +
      (t.version > 1 ? `REVISI VERSI ${t.version}: ${t.revision_note || '(tanpa catatan)'}\n` : '');
    const technicalReportInstructions = `\\n\\nKONTRAK LAPORAN TEKNIS WAJIB — FORMAT JSON UNTUK KARYAWAN BERIKUTNYA:
Kembalikan field technical_report sebagai objek JSON valid, bukan string. Field wajib:
{"schema_version":"zore.employee-work-report.v1","status":"completed|partial|blocked","objective":"tujuan tahap","inputs_read":[{"source":"nama hasil/berkas sebelumnya","used_for":"bagian yang dipakai"}],"steps":[{"step":"aksi yang dilakukan","result":"hasil nyata","evidence":"bukti atau lokasi file/log"}],"source_files":[{"path":"path relatif","language":"python/javascript/typescript/html/css/blender-python/json/other","purpose":"fungsi file","verification":"belum diuji|lulus|gagal"}],"commands":[{"command":"perintah yang benar-benar dijalankan","result":"hasil; jika tidak dijalankan tulis NOT_RUN"}],"tests":[{"name":"nama tes","status":"passed|failed|not_run","evidence":"hasil/log atau alasan tidak dijalankan"}],"decisions":[{"decision":"keputusan teknis/kreatif","reason":"alasan"}],"issues":[{"issue":"masalah","severity":"low|medium|high","resolution":"solusi atau belum selesai"}],"handoff":{"next_employee":"nama/peran penerima atau belum ditentukan","next_action":"langkah konkret","warnings":["risiko/asumsi"]},"confidence":"high|medium|low"}.
Jangan mengarang perintah, tes, hasil, file, atau bukti. Jika tes tidak dijalankan, tulis not_run. Jika file kode dibuat, cantumkan path dan bahasa. Laporan ini akan dibaca otomatis oleh karyawan berikutnya; gunakan nama file dan langkah serah-terima yang jelas. Field files tetap berisi file nyata seperti biasa. `;
    const enrichedPrompt = prompt + freeResearchContext + technicalReportInstructions;
    const smokeTask = /^uji render mp4 2d/i.test(t.title);
    const rawOutput = smokeTask
      ? JSON.stringify({ hasil:'Uji teknis produksi MP4 2D. Brief visual dan target durasi diteruskan ke worker render otomatis.', laporan:'Menjalankan smoke test pipeline Pillow + FFmpeg + FFprobe; belum selesai sampai file MP4 lolos validasi.', kendala:[], files:[] })
      : await askGemini(system, enrichedPrompt, emp, useGoogleResearch);
    const out = parseOutput(rawOutput);
    if (scriptCreative && !isVideoRenderStage(t, emp, previous) && out.hasil.trim().length < 1000) {
      const expansionRaw = await askGemini(system, prompt + "\n\nPERBAIKAN WAJIB: Jawaban sebelumnya terlalu pendek dan hanya berupa ringkasan. Tulis ulang FIELD hasil sebagai deliverable lengkap sesuai peran tahap ini. Jangan menyatakan pekerjaan telah dibuat tanpa menampilkan isinya. Pertahankan catatan sumber Google Search yang sudah diterima dan jangan mengarang sumber baru. Ide: tampilkan 5 konsep penuh. Naskah: tampilkan seluruh adegan, timecode, aksi, dialog, audio, transisi, dan penutup. Kritik: tampilkan catatan konkret per adegan. Revisi: tampilkan naskah revisi lengkap. Hasil minimal 1000 karakter. Field laporan tetap ringkas. Balas JSON valid sesuai skema.", emp, useGoogleResearch);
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
    let hermesDispatch: any = null;
    let hermesDispatchError = '';
    try {
      hermesDispatch = await dispatchHermesReview(t, emp, previous);
      out.hasil += '\n\nSTATUS TINJAUAN HERMES/GROQ: Workflow Hermes Agent berhasil dikirim. GroqCloud diminta sebagai provider tinjauan; hasil belum tersedia sampai callback diterima. Pantau: ' + hermesDispatch.workflow_url;
      out.laporan = [out.laporan, 'Tinjauan independen Hermes dengan provider GroqCloud berhasil dipicu; menunggu hasil callback.'].filter(Boolean).join(' ');
    } catch (e) {
      hermesDispatchError = e instanceof Error ? e.message : String(e);
      out.kendala = [...(out.kendala || []), 'Hermes/Groq tidak berhasil dijalankan: ' + hermesDispatchError];
      out.laporan = [out.laporan, 'Tinjauan Hermes/Groq tidak dijalankan: ' + hermesDispatchError].filter(Boolean).join(' ');
    }
    const qaBrowserTask = /chrome devtools|browser qa|qa browser|uji browser|tes browser|uji website|tes website|audit website|cek website|debug website/i.test(t.title + ' ' + t.instructions);
    let qaDispatch: any = null;
    if (qaBrowserTask) {
      const qa = await dispatchChromeDevToolsTask(t);
      qaDispatch = qa;
      out.hasil += '\n\nSTATUS QA BROWSER: Workflow Chrome DevTools MCP berhasil dipicu untuk ' + qa.target_url + '. Hasil pengujian belum boleh dianggap lulus sampai GitHub Actions selesai. Lihat: ' + qa.workflow_url;
      out.laporan = [out.laporan, 'Workflow QA browser Chrome DevTools MCP berhasil dikirim ke GitHub Actions; hasil menunggu penyelesaian runner.'].filter(Boolean).join(' ');
    }
    let animationDispatch: any = null;
    const requestedOutput = classifyRequestedOutput(t, previous);
    if (requestedOutput === 'image') {
      const imageFiles = (out.files || []).filter((file:any) =>
        /\.(?:png|jpe?g)$/i.test(String(file.path || '')) &&
        /^image\/(?:png|jpeg)$/i.test(String(file.content_type || '')) &&
        typeof file.content_base64 === 'string' && file.content_base64.length > 100);
      if (!imageFiles.length) throw new Error('Tugas meminta PNG/JPG, tetapi karyawan belum menyerahkan file gambar biner yang dapat diverifikasi. Laporan Markdown tidak boleh menggantikan gambar.');
    }
    if (requestedOutput === 'zip' && (!Array.isArray(out.files) || out.files.length === 0)) {
      throw new Error('Tugas meminta ZIP, tetapi belum ada file proyek nyata untuk dikemas. Laporan Markdown tidak boleh dianggap sebagai arsip proyek.');
    }
    if (isVideoRenderStage(t, emp, previous)) {
      animationDispatch = await dispatchVideoProductionTask(t, emp, previous + '\n\nHASIL TAHAP PRODUKSI SAAT INI:\n' + out.hasil);
      out.hasil += '\n\nSTATUS PRODUKSI MP4: Permintaan video dikenali sebagai MP4. Workflow ' + animationDispatch.production_type +
        ' telah dipicu. Status belum BERHASIL sampai FFmpeg/ffprobe memvalidasi file MP4, durasi, codec, resolusi, dan full decode lalu file tersimpan di Supabase Storage. Pantau: ' +
        animationDispatch.workflow_url + '\nSkrip produksi: ' + animationDispatch.script_length + ' karakter.';
      out.laporan = [out.laporan, 'Pipeline produksi MP4 ' + animationDispatch.production_type + ' dikirim; menunggu render, encoding, validasi, dan penyimpanan.'].filter(Boolean).join(' ');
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
      const citations = freeResearch.results.map((item, index) => (index + 1) + '. [' + item.title + '](' + item.url + ')').join('\\n');
      out.hasil += '\\n\\n## SUMBER RISET INTERNET GRATIS\\nKueri: ' + freeResearch.query + '\\n' + citations + '\\nSumber dikumpulkan melalui pencarian web gratis; klaim faktual tetap perlu diverifikasi sebelum dipakai.';
      out.laporan = [out.laporan, 'Fajar menggunakan pencarian internet gratis dan mencantumkan ' + freeResearch.results.length + ' sumber.'].filter(Boolean).join(' ');
    } else if (freeResearchError) {
      out.kendala.push('Riset internet tidak berhasil: ' + freeResearchError);
      out.laporan = [out.laporan, 'Riset internet tidak dapat diverifikasi; hasil tidak boleh mengklaim pencarian web berhasil.'].filter(Boolean).join(' ');
    }
    const qaOnlyTask = /chrome devtools|browser qa|qa browser|uji browser|tes browser|uji website|tes website|audit website|cek website|debug website/i.test(t.title + ' ' + t.instructions);
    const codeTask = !qaOnlyTask && /\bwebsite\b|\bweb app\b|\bhtml\b|\bcss\b|\bjavascript\b|\bcoding\b|\bsource code\b|\bprogram\b|\bdashboard\b|\baplikasi\b|\bsoftware\b|\bbuild\b/i.test(t.title + ' ' + t.instructions);
    if (codeTask && (!Array.isArray(out.files) || out.files.length === 0)) {
      throw new Error('Karyawan tidak menyerahkan file source code. Tugas coding tidak boleh diselesaikan hanya dengan laporan teks.');
    }
    const { data: ok, error } = await db.rpc('office_complete_task', {
      p_task: t.id, p_worker: workerId, p_content: out.hasil, p_model: String(emp.ai_model),
      p_report: out.laporan, p_issues: out.kendala, p_requires_build: isVideoRenderStage(t, emp, previous) || (codeTask && Array.isArray(out.files) && out.files.length > 0),
    });
    if (error) throw new Error(error.message);
    // Persist each completed deliverable as a real downloadable Markdown artifact.
    let artifact: { path: string; file_name: string; [key: string]: unknown } | null = null;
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
      const autoIdeaTask = emp.idx === 8 && t.stage_order === 0 &&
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
          const language = ({py:'python',js:'javascript',mjs:'javascript',ts:'typescript',tsx:'typescript',jsx:'javascript',html:'html',css:'css',json:'json',svg:'svg',blend:'blender-binary'} as Record<string,string>)[extension] || 'other';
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
          provenance: { generated_at:new Date().toISOString(), model:String(emp.ai_model), code_files_attached:(out.files||[]).length, report_origin:suppliedReport.schema_version || 'fallback-normalized' }
        };
        const technicalWrite = await db.from('office_reports').insert({
          owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'technical',
          body:JSON.stringify(technicalReport)
        });
        if (technicalWrite.error) throw new Error('Gagal menyimpan laporan teknis JSON: '+technicalWrite.error.message);
        if (hermesDispatch) {
          await db.from('office_reports').insert({ owner_id:t.owner_id, task_id:t.id, employee_idx:t.employee_idx, kind:'progress',
            body:'Workflow Hermes Agent berhasil dikirim dengan GroqCloud sebagai provider yang diminta. Hasil akan dicatat terpisah setelah callback. Pantau: '+hermesDispatch.workflow_url });
          await db.from('office_activity').insert({ owner_id:t.owner_id, employee_idx:t.employee_idx, task_id:t.id, kind:'hermes_dispatched',
            message:'Hermes Agent/GroqCloud mulai meninjau tugas '+t.title+'.' });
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
        if (animationDispatch) {
          const animationBranch = animationDispatch.branch;
          const animationWorkflow = animationDispatch.workflow_name;
          const { error: animationBuildError } = await db.from('office_build_runs').insert({
            owner_id: t.owner_id, task_id: t.id, result_id: resultId, version,
            workflow_name: animationWorkflow, github_run_id: null, status: 'queued',
            branch: animationBranch, commit_sha: null, log_url: animationDispatch.workflow_url,
            started_at: new Date().toISOString(), finished_at: null,
            details: { workflow_type: 'video-production', employee: emp.name,
              production_type: animationDispatch.production_type, production_engine: animationDispatch.production_engine,
              duration_seconds: animationDispatch.duration_seconds, fps: animationDispatch.fps,
              required_outputs: ['video.mp4','preview.gif','storyboard.png','project-assets.zip','production.py','video-qa-report.json'],
              validation_required: ['mp4_container','video_codec','duration','resolution','full_decode','storage_verification'] }
          });
          if (animationBuildError) throw animationBuildError;
          const { error: animationResultError } = await db.from('office_task_results').update({
            build_status: 'queued', build_run_id: null, build_workflow_url: animationDispatch.workflow_url,
            build_branch: animationBranch, build_commit_sha: null, build_error: null,
            build_updated_at: new Date().toISOString()
          }).eq('id', resultId).eq('owner_id', t.owner_id);
          if (animationResultError) throw animationResultError;
        }
        if (requestedOutput === 'mp4' && isVideoRenderStage(t, emp, previous)) {
          // Only the designated render stage may treat MP4 as the primary deliverable. Other stages must save their own reviewable files.
          // A Markdown report is supporting evidence only; it must never masquerade as the requested MP4.
          const reportPath = t.owner_id + '/' + t.id + '/v' + version + '/support/production-report.md';
          const reportBlob = new Blob([out.hasil], { type:'text/markdown; charset=utf-8' });
          const { error: reportUploadError } = await db.storage.from('zore-work-results').upload(reportPath, reportBlob, {
            contentType:'text/markdown; charset=utf-8', upsert:true
          });
          if (reportUploadError) throw new Error('Laporan pendukung gagal disimpan: ' + reportUploadError.message);
          const { data: reportStored, error: reportVerifyError } = await db.storage.from('zore-work-results').download(reportPath);
          if (reportVerifyError || !reportStored || reportStored.size !== reportBlob.size) throw new Error('Verifikasi laporan pendukung gagal.');
          const reportBytes = new Uint8Array(await reportStored.arrayBuffer());
          const reportDigest = await crypto.subtle.digest('SHA-256', reportBytes);
          const reportSha = Array.from(new Uint8Array(reportDigest)).map(x => x.toString(16).padStart(2,'0')).join('');
          const { error: reportRowError } = await db.from('office_task_artifacts').upsert({
            owner_id:t.owner_id, task_id:t.id, result_id:resultId, version,
            relative_path:'support/production-report.md', file_name:'production-report.md',
            content_type:'text/markdown; charset=utf-8', storage_path:reportPath,
            size_bytes:reportBytes.length, sha256:reportSha
          }, { onConflict:'result_id,relative_path' });
          if (reportRowError) throw new Error('Metadata laporan pendukung gagal disimpan: ' + reportRowError.message);
          artifact = { path:reportPath, file_name:'production-report.md', kind:'supporting-report', verified:true, size_bytes:reportBytes.length, sha256:reportSha };
        } else {
          const safeName = (t.title || 'hasil-pekerjaan').toLowerCase()
            .normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'hasil-pekerjaan';
          const requestSpec = requestSpecFor(t);
          const binaryFormats = ['gif','png','jpg','pdf','docx','mp3','wav','zip'];
          const videoProduct = requestSpec.requested_format==='mp4' && emp.idx===1 && t.stage_order>0
            ? await collectVerifiedTeamVideo(t) : null;
          const primary = binaryFormats.includes(requestSpec.requested_format)
            ? await buildPrimaryProduct(requestSpec, out.files || [], out.hasil || '')
            : null;
          const detected = primary
            ? { content: '', extension: requestSpec.primary_extension, contentType: primary.content_type, kind: primary.kind }
            : videoProduct
              ? { content: '', extension: 'mp4', contentType: 'video/mp4', kind: 'verified-team-video' }
              : detectArtifact(out.hasil, t.title || '');
          const fileName = primary ? primary.file_name : videoProduct ? requestSpec.final_filename : `${safeName}-v${version}.${detected.extension}`;
          const relativePath = 'hasil/' + fileName;
          const path = `${t.owner_id}/${t.id}/v${version}/${relativePath}`;
          const blob = primary
            ? new Blob([new Uint8Array(primary.data).buffer as ArrayBuffer], { type: primary.content_type })
            : videoProduct
              ? new Blob([new Uint8Array(videoProduct.bytes).buffer as ArrayBuffer], { type: 'video/mp4' })
              : new Blob([detected.content], { type: detected.contentType });
          assertArtifactSize(fileName, detected.contentType, blob.size);
          const { error: uploadError } = await db.storage.from('zore-work-results').upload(path, blob, { contentType: detected.contentType, upsert: true });
          if (uploadError) throw new Error('Gagal menyimpan file utama: ' + uploadError.message);
          const { data: storedBlob, error: verifyError } = await db.storage.from('zore-work-results').download(path);
          if (verifyError || !storedBlob) throw new Error('File hasil diunggah tetapi gagal diverifikasi: ' + (verifyError?.message || 'file tidak ditemukan'));
          const storedBytes = new Uint8Array(await storedBlob.arrayBuffer());
          const expectedBytes = primary ? primary.data : videoProduct ? videoProduct.bytes : new TextEncoder().encode(detected.content);
          if (storedBytes.length !== expectedBytes.length || storedBytes.length === 0) throw new Error('Verifikasi ukuran file hasil gagal.');
          if (primary && primary.content_type !== requestSpec.primary_content_type) throw new Error('MIME file utama tidak sesuai kontrak permintaan asli.');
          const mainDigest = await crypto.subtle.digest('SHA-256', storedBytes);
          const mainSha = Array.from(new Uint8Array(mainDigest)).map(x => x.toString(16).padStart(2,'0')).join('');
          const { error: mainArtifactError } = await db.from('office_task_artifacts').upsert({ owner_id:t.owner_id, task_id:t.id, result_id:resultId, version, relative_path:relativePath, file_name:fileName, content_type:detected.contentType, storage_path:path, size_bytes:storedBytes.length, sha256:mainSha }, { onConflict:'result_id,relative_path' });
          if (mainArtifactError) throw new Error('Metadata file utama gagal disimpan: ' + mainArtifactError.message);
          const resultMetadata:Record<string,unknown> = { storage_path:path, file_name:fileName, content_type:detected.contentType };
          if (videoProduct) Object.assign(resultMetadata,{
            build_status:'passed',build_error:null,build_run_id:videoProduct.source.build_run_id,
            build_workflow_url:videoProduct.source.build_workflow_url,build_branch:videoProduct.source.build_branch,
            build_commit_sha:videoProduct.source.build_commit_sha,build_updated_at:new Date().toISOString()
          });
          const { error: metadataError } = await db.from('office_task_results').update(resultMetadata).eq('id',resultId).eq('task_id',t.id).eq('owner_id',t.owner_id).eq('version',version);
          if (metadataError) throw new Error('Metadata hasil gagal disimpan: ' + metadataError.message);
          artifact = { path, file_name:fileName, kind:detected.kind, content_type:detected.contentType, verified:true, size_bytes:storedBytes.length, sha256:mainSha };
          if (videoProduct?.support?.length) {
            await copyTeamSupportArtifacts(t,version,resultId,videoProduct.support);
            artifact = { ...artifact, team_archive_files: videoProduct.support.length, source_video_task_id: videoProduct.source.task_id };
          }
          if (out.files?.length) {
            if (codeTask) {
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
    return { id: t.id, saved: ok === true, handed_off: ok === true, artifact, artifact_error: artifactError };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.rpc('office_fail_task', { p_task: t.id, p_worker: workerId, p_error: message });
    return { id: t.id, saved: false, error: message };
  }
}
Deno.serve(async (req) => {
  const secret = req.headers.get('x-worker-secret') ?? '';
  if (!secret) return json({ error: 'unauthorized' }, 401);
  const { data: authorized, error: authError } = await db.rpc('office_worker_authorized', { p_secret: secret });
  if (authError || authorized !== true) return json({ error: 'unauthorized' }, 401);
  if (!GEMINI_KEY) return json({ error: 'GEMINI_API_KEY belum diatur' }, 503);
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
      .select('employee_idx,provider,model,system_instructions,temperature,max_output_tokens,enabled').eq('owner_id', owner);
    if (profileError) return json({ error: profileError.message }, 500);
    const mindByIdx = new Map((minds ?? []).map((m: any) => [m.employee_idx, m]));
    const profileByIdx = new Map((profiles ?? []).map((p: any) => [p.employee_idx, p]));
    staffByOwner.set(owner, ((data ?? []) as Employee[]).map(e => {
      const profile: any = profileByIdx.get(e.idx) ?? {};
      return { ...e, ...(mindByIdx.get(e.idx) ?? {}), ai_provider: profile.provider, ai_model: profile.model, ai_system_instructions: profile.system_instructions, ai_temperature: profile.temperature, ai_max_output_tokens: profile.max_output_tokens, ai_enabled: profile.enabled === true };
    }));
  }
  const results = await Promise.all(((tasks ?? []) as Task[]).map(t => processTask(t, workerId, staffByOwner.get(t.owner_id) ?? [])));
  return json({ worker: workerId, claimed: results.length, results });
});