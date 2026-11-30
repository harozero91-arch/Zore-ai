import { assertArtifactSize, MIB } from './file-limits.ts';
export const TUS_CHUNK_BYTES = 6 * MIB;
type UploadOptions = { supabaseUrl:string; serviceRoleKey:string; bucket:string; path:string; bytes:Uint8Array; contentType:string; upsert?:boolean; fetcher?:typeof fetch };
function toBase64(value:string) {
  const bytes=new TextEncoder().encode(value); let binary='';
  for(let i=0;i<bytes.length;i+=0x8000) binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(binary);
}
function resumableEndpoint(value:string) {
  const parsed=new URL(value);
  if(parsed.protocol!=='https:') throw new Error('TUS Storage memerlukan SUPABASE_URL HTTPS.');
  const match=parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
  if(match) parsed.hostname=match[1]+'.storage.supabase.co';
  parsed.pathname='/storage/v1/upload/resumable'; parsed.search=''; parsed.hash='';
  return parsed;
}
async function readOffset(url:URL,headers:Record<string,string>,fetcher:typeof fetch) {
  const response=await fetcher(url,{method:'HEAD',headers:{...headers,'Tus-Resumable':'1.0.0'},signal:AbortSignal.timeout(30000)});
  if(!response.ok) throw new Error('Sesi upload resumable tidak dapat dilanjutkan (HTTP '+response.status+').');
  const offset=Number(response.headers.get('Upload-Offset'));
  if(!Number.isSafeInteger(offset)||offset<0) throw new Error('Storage mengembalikan Upload-Offset tidak valid.');
  return offset;
}
export async function uploadResumableObject(options:UploadOptions) {
  const {supabaseUrl,serviceRoleKey,bucket,path,bytes,contentType,upsert=true}=options;
  const fetcher=options.fetcher??fetch;
  assertArtifactSize(path,contentType,bytes.byteLength);
  if(!serviceRoleKey) throw new Error('Kunci server Storage tidak tersedia.');
  if(!bucket||!path||path.startsWith('/')||path.split('/').some(p=>!p||p==='.'||p==='..')) throw new Error('Path Storage tidak valid.');
  if(!bytes.byteLength) throw new Error('Tidak dapat mengunggah file kosong.');
  const endpoint=resumableEndpoint(supabaseUrl);
  const auth={Authorization:'Bearer '+serviceRoleKey,apikey:serviceRoleKey};
  const metadata=['bucketName '+toBase64(bucket),'objectName '+toBase64(path),'contentType '+toBase64(contentType||'application/octet-stream'),'cacheControl '+toBase64('3600')].join(',');
  const create=await fetcher(endpoint,{method:'POST',headers:{...auth,'Tus-Resumable':'1.0.0','Upload-Length':String(bytes.byteLength),'Upload-Metadata':metadata,'x-upsert':upsert?'true':'false'},signal:AbortSignal.timeout(30000)});
  if(create.status!==201) throw new Error('Storage gagal membuat sesi TUS (HTTP '+create.status+'): '+(await create.text()).slice(0,500));
  const location=create.headers.get('Location');
  if(!location) throw new Error('Storage tidak mengembalikan URL sesi TUS.');
  const uploadUrl=new URL(location,endpoint);
  if(uploadUrl.origin!==endpoint.origin) throw new Error('Host sesi upload Storage tidak dikenal.');
  let offset=0;
  while(offset<bytes.byteLength) {
    const end=Math.min(offset+TUS_CHUNK_BYTES,bytes.byteLength); let sent=false; let lastError='';
    for(let attempt=0;attempt<3&&!sent;attempt++) {
      try {
        const patch=await fetcher(uploadUrl,{method:'PATCH',headers:{...auth,'Tus-Resumable':'1.0.0','Upload-Offset':String(offset),'Content-Type':'application/offset+octet-stream'},body:new Blob([bytes.slice(offset,end).buffer as ArrayBuffer]),signal:AbortSignal.timeout(120000)});
        if(patch.status===204) {
          const next=Number(patch.headers.get('Upload-Offset'));
          if(next!==end) throw new Error('Offset TUS tidak cocok setelah potongan dikirim.');
          offset=next; sent=true; continue;
        }
        lastError='HTTP '+patch.status+': '+(await patch.text()).slice(0,300);
        if(patch.status<500&&patch.status!==409) throw new Error('Upload TUS ditolak: '+lastError);
      } catch(error) { lastError=error instanceof Error?error.message:String(error); }
      if(!sent&&attempt<2) {
        offset=await readOffset(uploadUrl,auth,fetcher);
        if(offset>bytes.byteLength) throw new Error('Offset sesi TUS melampaui ukuran file.');
        if(offset===bytes.byteLength) sent=true;
      }
    }
    if(!sent) throw new Error('Upload resumable terhenti pada '+offset+'/'+bytes.byteLength+' byte: '+lastError);
  }
  return {path,sizeBytes:bytes.byteLength,chunkBytes:TUS_CHUNK_BYTES,resumable:true};
}
