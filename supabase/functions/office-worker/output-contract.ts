export type OutputFormat = 'mp4'|'gif'|'png'|'jpg'|'zip'|'pdf'|'docx'|'mp3'|'wav'|'website'|'auto';
export type RequestSpec = { schema_version:1; original_title:string; original_instructions:string; goal:string; product_type:string; requested_format:OutputFormat; format_explicit:boolean; primary_extension:string; primary_content_type:string; final_filename:string; success_criteria:string[]; archive_separate:true };
export type RequestTask = { title:string; instructions:string; handoff_context?:string|null };

function explicitlyRequestsZip(text:string){
  return /(?:buat(?:kan)?|hasilkan|minta|saya\s+mau|tolong\s+buat|kemas(?:kan)?|simpan)\s+(?:kan\s+)?(?:file\s+)?(?:arsip\s+)?zip\b|\b(?:format|file|arsip)\s+zip\s+(?:yang\s+)?(?:diminta|saya\s+minta|untuk\s+saya)\b|\bzip\s+(?:secara\s+)?eksplisit\s+diminta\b|\b(?:dalam|ke|menjadi)\s+(?:file\s+)?zip\b/i.test(text);
}

export function buildRequestSpec(t: RequestTask): RequestSpec {
  const raw=(t.title+'\n'+(t.instructions||'')).trim();
  const text=raw.toLowerCase();
  const ext=text.match(/\.(mp4|gif|png|jpe?g|zip|pdf|docx|mp3|wav)\b/i)?.[1]?.toLowerCase();
  let format:OutputFormat='auto';
  if(ext==='jpeg') format='jpg';
  else if(ext==='mp4'||ext==='gif') format='auto';
  else if(ext) format=ext as OutputFormat;
  else if(explicitlyRequestsZip(raw)) format='zip';
  else if(/\bpng\b/.test(text)) format='png';
  else if(/\bjpg\b|\bjpeg\b/.test(text)) format='jpg';
  else if(/\bpdf\b/.test(text)) format='pdf';
  else if(/\bdocx\b|dokumen word/.test(text)) format='docx';
  else if(/\bmp3\b/.test(text)) format='mp3';
  else if(/\bwav\b|audio|podcast/.test(text)) format='wav';
  else if(/gambar|ilustrasi|foto|desain visual/.test(text)) format='png';

  const types:Record<string,[string,string]> = {
    png:['png','image/png'],jpg:['jpg','image/jpeg'],zip:['zip','application/zip'],
    pdf:['pdf','application/pdf'],docx:['docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    mp3:['mp3','audio/mpeg'],wav:['wav','audio/wav'],website:['md','text/markdown'],auto:['md','text/markdown']
  };
  const [extension,mime]=types[format]||types.auto;
  const safe=(t.title||'hasil-akhir').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||'hasil-akhir';
  const codeLike=/\b(source code|coding|program|aplikasi|software|website|web app|dashboard|html|css|javascript|video|film|movie|animasi|animation|3d|2d|blender|motion)\b/i.test(raw);
  return {
    schema_version:1,original_title:t.title,original_instructions:t.instructions||'',archive_separate:true,
    goal:raw.slice(0,1200),product_type:format==='zip'?'paket source code':format==='png'||format==='jpg'?'gambar':format==='mp3'||format==='wav'?'audio':codeLike?'kode sumber':'dokumen',
    requested_format:format,format_explicit:format!=='auto',
    primary_extension:extension,primary_content_type:mime,final_filename:safe+'.'+extension,
    success_criteria:['Hasil utama sesuai instruksi asli pemilik','Untuk tugas coding, file source code nyata diserahkan terpisah','ZIP hanya dibuat bila diminta secara eksplisit','Produk tidak kosong dan file dapat dibuka','Komponen penting dari seluruh tahap tim telah digabungkan']
  };
}

export function requestSpecFor(t:RequestTask):RequestSpec{
  try{
    const value=JSON.parse(String(t.handoff_context||''));
    if(value?.schema_version===1&&value?.requested_format){
      const spec=value as RequestSpec;
      const originalTitle=String(spec.original_title||t.title||'hasil-akhir');
      const originalInstructions=String(spec.original_instructions||t.instructions||'');
      const original=originalTitle+'\n'+originalInstructions;
      // Migrate old inferred ZIP requirements: legacy video/code tasks were incorrectly forced into ZIP.
      if((['mp4','gif'].includes(spec.requested_format)||spec.requested_format==='zip'&&!explicitlyRequestsZip(original))){
        const safe=originalTitle.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||'hasil-akhir';
        return {...spec,original_title:originalTitle,original_instructions:originalInstructions,requested_format:'auto',product_type:'kode sumber',format_explicit:false,primary_extension:'md',primary_content_type:'text/markdown',final_filename:safe+'.md'};
      }
      return spec;
    }
  }catch{}
  return buildRequestSpec(t);
}

export function classifyRequestedOutput(t:RequestTask,_context=''):'image'|'zip'|'document'{
  const format=requestSpecFor(t).requested_format;
  if(['png','jpg'].includes(format))return 'image';
  if(format==='zip')return 'zip';
  return 'document';
}
