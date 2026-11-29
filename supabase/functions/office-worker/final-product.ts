import JSZip from 'npm:jszip@3.10.1';
export type OutputContract = {
  requested_format:string; final_filename:string; primary_extension:string; primary_content_type:string;
};
export type OutputFile = { path:string; content?:string; content_base64?:string; content_type?:string };
const mimeByExt:Record<string,string>={
  mp4:'video/mp4',gif:'image/gif',png:'image/png',jpg:'image/jpeg',zip:'application/zip',
  pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  mp3:'audio/mpeg',wav:'audio/wav'
};
function decodeBase64(value:string):Uint8Array{
  const clean=value.replace(/^data:[^,]*;base64,/i,'').replace(/\s+/g,'');
  if(!clean || clean.length>40_000_000 || clean.length%4===1)throw new Error('Payload base64 kosong atau tidak valid.');
  try{return Uint8Array.from(atob(clean),c=>c.charCodeAt(0));}catch{throw new Error('Payload base64 tidak dapat didekode.');}
}
function signature(ext:string,data:Uint8Array){
  const starts=(...bytes:number[])=>bytes.every((b,i)=>data[i]===b);
  if(ext==='png'&&!starts(137,80,78,71,13,10,26,10))throw new Error('File PNG tidak memiliki signature PNG yang valid.');
  if(ext==='jpg'&&!(starts(255,216,255)))throw new Error('File JPG tidak memiliki signature JPEG yang valid.');
  if(ext==='gif'&&!(new TextDecoder().decode(data.slice(0,6))==='GIF87a'||new TextDecoder().decode(data.slice(0,6))==='GIF89a'))throw new Error('File GIF tidak memiliki signature GIF yang valid.');
  if(ext==='pdf'&&new TextDecoder().decode(data.slice(0,5))!=='%PDF-')throw new Error('File PDF tidak memiliki header PDF yang valid.');
  if(ext==='wav'&&!(new TextDecoder().decode(data.slice(0,4))==='RIFF'&&new TextDecoder().decode(data.slice(8,12))==='WAVE'))throw new Error('File WAV tidak memiliki header RIFF/WAVE.');
  if(ext==='mp3'&&!(new TextDecoder().decode(data.slice(0,3))==='ID3'||(data[0]===255&&(data[1]&224)===224)))throw new Error('File MP3 tidak memiliki header audio yang dikenali.');
  if(ext==='docx'&&!(starts(80,75,3,4)||starts(80,75,5,6)))throw new Error('DOCX bukan arsip Office ZIP yang valid.');
  if(data.length===0)throw new Error('Produk akhir kosong.');
}
function safePath(value:string){
  const path=String(value||'').replace(/\\/g,'/').replace(/^\/+/, '');
  if(!path||path.split('/').some(p=>!p||p==='.'||p==='..')||path.includes('\0'))throw new Error('Path arsip tidak aman: '+value);
  return path;
}
export async function buildPrimaryProduct(contract:OutputContract,files:OutputFile[]){
  const ext=String(contract.primary_extension||'').toLowerCase();
  const expectedMime=mimeByExt[ext];
  if(!expectedMime||contract.primary_content_type!==expectedMime)throw new Error('Kontrak format utama tidak didukung atau MIME tidak cocok.');
  if(!Array.isArray(files)||files.length===0)throw new Error('Tidak ada file hasil nyata untuk membentuk produk akhir.');
  if(ext==='zip'){
    const zip=new JSZip(); const names=new Set<string>();
    for(const file of files){
      const path=safePath(file.path);
      if(names.has(path))throw new Error('Path file duplikat di arsip: '+path);
      names.add(path);
      const bytes=typeof file.content_base64==='string'?decodeBase64(file.content_base64):new TextEncoder().encode(String(file.content??''));
      if(!bytes.length)throw new Error('File sumber kosong: '+path);
      zip.file(path,bytes);
    }
    const data=await zip.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:6}});
    if(data.length<22||data[0]!==80||data[1]!==75)throw new Error('ZIP proyek gagal dibentuk atau tidak valid.');
    return {data,file_name:contract.final_filename,content_type:expectedMime,kind:'project-archive',file_count:names.size};
  }
  const candidate=files.find(f=>String(f.path||'').toLowerCase().endsWith('.'+ext)&&typeof f.content_base64==='string');
  if(!candidate)throw new Error('File biner produk utama .'+ext+' tidak diserahkan. Laporan atau source teks tidak boleh menggantikannya.');
  const data=decodeBase64(candidate.content_base64!);
  signature(ext,data);
  return {data,file_name:contract.final_filename,content_type:expectedMime,kind:'verified-binary-product',file_count:1};
}
