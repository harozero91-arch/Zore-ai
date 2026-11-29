import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import JSZip from "npm:jszip@3.10.1";
import { buildPrimaryProduct } from "./final-product.ts";

function b64(bytes:Uint8Array){return btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(""));}

Deno.test("ZIP output packages all team source files as one real archive",async()=>{
  const spec={requested_format:"zip",final_filename:"hasil-aplikasi.zip",primary_extension:"zip",primary_content_type:"application/zip"};
  const result=await buildPrimaryProduct(spec,[
    {path:"index.html",content:"<!doctype html><html><body>ZORE</body></html>"},
    {path:"src/app.js",content:"console.log('zore');"}
  ]);
  assertEquals(result.content_type,"application/zip");
  const zip=await JSZip.loadAsync(result.data);
  assertEquals(await zip.file("index.html")!.async("string"),"<!doctype html><html><body>ZORE</body></html>");
  assertEquals(await zip.file("src/app.js")!.async("string"),"console.log('zore');");
});

Deno.test("PNG output requires binary image and valid PNG signature",async()=>{
  const data=await Deno.readFile("tests/fixtures/sample.png");
  const result=await buildPrimaryProduct({requested_format:"png",final_filename:"hasil.png",primary_extension:"png",primary_content_type:"image/png"},[{path:"hasil.png",content_base64:b64(data)}]);
  assertEquals(result.data.length,data.length);
  assertEquals(result.content_type,"image/png");
});

Deno.test("PDF output requires a real PDF binary, not markdown text",async()=>{
  const data=await Deno.readFile("tests/fixtures/sample.pdf");
  const result=await buildPrimaryProduct({requested_format:"pdf",final_filename:"hasil.pdf",primary_extension:"pdf",primary_content_type:"application/pdf"},[{path:"hasil.pdf",content_base64:b64(data)}]);
  assertEquals(new TextDecoder().decode(result.data.slice(0,5)),"%PDF-");
  await assertRejects(()=>buildPrimaryProduct({requested_format:"pdf",final_filename:"palsu.pdf",primary_extension:"pdf",primary_content_type:"application/pdf"},[{path:"palsu.pdf",content:"# Ini bukan PDF"}]));
});

Deno.test("PDF can be rendered from the final team's document text",async()=>{
  const result=await buildPrimaryProduct({requested_format:"pdf",final_filename:"dokumen-final.pdf",primary_extension:"pdf",primary_content_type:"application/pdf"},[],"# Dokumen final ZORE AI\n\nIsi dokumen akhir yang sudah digabungkan dari seluruh karyawan.");
  assertEquals(new TextDecoder().decode(result.data.slice(0,5)),"%PDF-");
  assertEquals(result.kind,"generated-pdf-document");
});
Deno.test("ZIP rejects unsafe paths and duplicate paths",async()=>{
  const spec={requested_format:"zip",final_filename:"hasil.zip",primary_extension:"zip",primary_content_type:"application/zip"};
  await assertRejects(()=>buildPrimaryProduct(spec,[{path:"../secret.txt",content:"x"}]));
  await assertRejects(()=>buildPrimaryProduct(spec,[{path:"a.txt",content:"x"},{path:"a.txt",content:"y"}]));
});
