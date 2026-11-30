export type OutputFormat = 'mp4'|'gif'|'png'|'jpg'|'zip'|'pdf'|'docx'|'mp3'|'wav'|'website'|'auto';
export type RequestSpec = { schema_version:1; original_title:string; original_instructions:string; goal:string; product_type:string; requested_format:OutputFormat; format_explicit:boolean; primary_extension:string; primary_content_type:string; final_filename:string; success_criteria:string[]; archive_separate:true };
export type RequestTask = { title:string; instructions:string; handoff_context?:string|null };
export function buildRequestSpec(t: RequestTask): RequestSpec {
  const raw = (t.title + '\n' + (t.instructions || '')).trim();
  const text = raw.toLowerCase();
  const ext = text.match(/\.(mp4|gif|png|jpe?g|zip|pdf|docx|mp3|wav)\b/i)?.[1]?.toLowerCase();
  let format: OutputFormat = 'auto';
  if (ext) format = ext === 'jpeg' ? 'jpg' : ext as OutputFormat;
  else if (/\bmp4\b|video|film|movie|animasi/.test(text)) format = 'mp4';
  else if (/\bgif\b/.test(text)) format = 'gif';
  else if (/\bpng\b/.test(text)) format = 'png';
  else if (/\bjpg\b|\bjpeg\b/.test(text)) format = 'jpg';
  else if (/\bzip\b|arsip proyek|source code|aplikasi|website|web app/.test(text)) format = 'zip';
  else if (/\bpdf\b/.test(text)) format = 'pdf';
  else if (/\bdocx\b|dokumen word/.test(text)) format = 'docx';
  else if (/\bmp3\b/.test(text)) format = 'mp3';
  else if (/\bwav\b|audio|podcast/.test(text)) format = 'wav';
  else if (/website|web app|landing page/.test(text)) format = 'website';
  else if (/gambar|ilustrasi|foto|desain visual/.test(text)) format = 'png';
  else if (/dokumen|laporan|proposal|surat|naskah|buku/.test(text)) format = 'pdf';
  else if (/aplikasi|software|source code/.test(text)) format = 'zip';
  const types: Record<string,[string,string]> = {
    mp4:['mp4','video/mp4'],gif:['gif','image/gif'],png:['png','image/png'],jpg:['jpg','image/jpeg'],
    zip:['zip','application/zip'],pdf:['pdf','application/pdf'],docx:['docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    mp3:['mp3','audio/mpeg'],wav:['wav','audio/wav'],website:['zip','application/zip'],auto:['md','text/markdown']
  };
  // Permintaan video MP4 menjadi paket source ZIP; ZORE AI tidak lagi merender atau mengekspor video.
  if (format === 'mp4') format = 'zip';
  const [extension,mime] = types[format] || types.auto;
  const safe = (t.title || 'hasil-akhir').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60) || 'hasil-akhir';
  return {
    schema_version:1, original_title:t.title, original_instructions:t.instructions || '', archive_separate:true,
    goal:raw.slice(0,1200), product_type:/video|film|movie|animasi|\\bmp4\\b/i.test(text)?'video/source code':format==='gif'?'video/animasi':format==='png'||format==='jpg'?'gambar':format==='zip'||format==='website'?'aplikasi/source code':format==='mp3'||format==='wav'?'audio':'dokumen',
    requested_format:format, format_explicit:!!ext || format!=='auto',
    primary_extension:extension, primary_content_type:mime, final_filename:safe+'.'+extension,
    success_criteria:['Produk akhir benar-benar tersedia dan tidak kosong','Format dan MIME sesuai instruksi asli','File dapat dibuka atau didekode dengan alat yang sesuai','Isi produk sesuai tujuan dan instruksi asli','Komponen penting dari seluruh tahap tim telah digabungkan','Produk akhir terpisah dari arsip pendukung']
  };
}
export function requestSpecFor(t: RequestTask): RequestSpec {
  try {
    const value=JSON.parse(String(t.handoff_context||''));
    if(value?.schema_version===1 && value?.requested_format) {
      const spec={...value} as RequestSpec;
      // Normalisasi kontrak lama yang masih menyebut MP4 agar tetap menghasilkan source ZIP.
      if(spec.requested_format==='mp4') {
        spec.requested_format='zip';
        spec.primary_extension='zip';
        spec.primary_content_type='application/zip';
        spec.final_filename=String(spec.final_filename||'proyek-video.mp4').replace(/\.mp4$/i,'.zip');
        spec.product_type='video/source code';
      }
      return spec;
    }
  } catch {}
  return buildRequestSpec(t);
}
export function classifyRequestedOutput(t: RequestTask, context = ''): 'mp4' | 'image' | 'zip' | 'document' {
  const format=requestSpecFor(t).requested_format;
  if(format==='mp4') return 'mp4';
  if(['png','jpg'].includes(format)) return 'image';
  if(['zip','website'].includes(format)) return 'zip';
  return 'document';
}
