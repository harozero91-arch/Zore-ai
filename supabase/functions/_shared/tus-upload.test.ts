import { uploadResumableObject, TUS_CHUNK_BYTES } from './tus-upload.ts';
import { MIB } from './file-limits.ts';
Deno.test('TUS sends chunks of 6 MiB to the direct Storage hostname',async()=>{
 const bytes=new Uint8Array(TUS_CHUNK_BYTES+17);let patches=0;
 const fetcher:typeof fetch=async(input,init)=>{
  const target=String(input);
  if(init?.method==='POST'){
   if(!target.startsWith('https://test-project.storage.supabase.co/'))throw new Error('Direct Storage hostname missing.');
   if(new Headers(init.headers).get('Upload-Length')!==String(bytes.length))throw new Error('Upload-Length missing.');
   return new Response(null,{status:201,headers:{Location:'/storage/v1/upload/resumable/session-1'}});
  }
  if(init?.method==='PATCH'){
   patches++;const h=new Headers(init.headers);const offset=Number(h.get('Upload-Offset'));const chunk=init.body as Uint8Array;
   if(h.get('Content-Type')!=='application/offset+octet-stream')throw new Error('Wrong TUS content type.');
   return new Response(null,{status:204,headers:{'Upload-Offset':String(offset+chunk.byteLength)}});
  }
  throw new Error('Unexpected method '+init?.method);
 };
 const result=await uploadResumableObject({supabaseUrl:'https://test-project.supabase.co',serviceRoleKey:'server-key',bucket:'zore-work-results',path:'owner/task/video.mp4',bytes,contentType:'video/mp4',fetcher});
 if(patches!==2||result.sizeBytes!==bytes.length||!result.resumable)throw new Error('Chunked upload result incorrect.');
});
Deno.test('TUS rejects any object above the verified 18 MiB Storage ceiling before network access',async()=>{
 let called=false;const fetcher:typeof fetch=async()=>{called=true;return new Response(null,{status:500});};let rejected=false;
 try{await uploadResumableObject({supabaseUrl:'https://test-project.supabase.co',serviceRoleKey:'server-key',bucket:'zore-work-results',path:'owner/task/video.mp4',bytes:new Uint8Array(18*MIB+1),contentType:'video/mp4',fetcher});}catch{rejected=true;}
 if(!rejected||called)throw new Error('Oversized video must be rejected before network access.');
});
