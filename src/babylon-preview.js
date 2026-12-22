import { supabase } from "./supabase.js";
import JSZip from "jszip";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";
import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import "@babylonjs/loaders/glTF";

const canvas=document.getElementById("renderCanvas");
const viewport=document.getElementById("viewport");
const stats=document.getElementById("stats");
const status=document.getElementById("engineStatus");
const qualitySelect=document.getElementById("quality");
const mobile=matchMedia("(max-width:760px)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
let quality="auto",disposed=false,lastFrame=performance.now(),frames=0,fps=0;
const engine=new Engine(canvas,false,{preserveDrawingBuffer:false,stencil:true,antialias:true,powerPreference:"high-performance",failIfMajorPerformanceCaveat:false},false);
window.__zoreOfficeDiagnostics={...(window.__zoreOfficeDiagnostics||{}),engineCreated:true,webglVersion:engine.webGLVersion||null};
canvas.addEventListener("webglcontextlost",event=>{
 event.preventDefault();
 window.__zoreOfficeDiagnostics={...(window.__zoreOfficeDiagnostics||{}),contextLost:true,at:new Date().toISOString()};
 if(stats)stats.textContent="WebGL terputus. Menunggu pemulihan grafis…";
});
canvas.addEventListener("webglcontextrestored",()=>{
 window.__zoreOfficeDiagnostics={...(window.__zoreOfficeDiagnostics||{}),contextLost:false,contextRestoredAt:new Date().toISOString()};
 requestAnimationFrame(()=>{if(!disposed){engine.resize();engine.runRenderLoop(render);}});
});
const scene=new Scene(engine);
scene.clearColor=new Color4(.50,.62,.69,1);
scene.ambientColor=new Color3(.28,.27,.24);
scene.imageProcessingConfiguration.toneMappingEnabled=true;
scene.imageProcessingConfiguration.exposure=1.08;
scene.imageProcessingConfiguration.contrast=1.12;
scene.environmentIntensity=.72;
const camera=new ArcRotateCamera("zoreCamera",-Math.PI/4,1.02,35,new Vector3(0,2,0),scene);
camera.lowerRadiusLimit=22;camera.upperRadiusLimit=180;
camera.lowerBetaLimit=.72;camera.upperBetaLimit=1.38;
camera.lowerAlphaLimit=-Math.PI*.82;camera.upperAlphaLimit=Math.PI*.32;
camera.panningSensibility=95;camera.wheelPrecision=45;camera.pinchPrecision=90;camera.radius=145;camera.setTarget(new Vector3(26,2,18));
camera.attachControl(canvas,true);
const hemi=new HemisphericLight("softAmbient",new Vector3(0,1,0),scene);hemi.intensity=.72;hemi.diffuse=new Color3(.78,.84,.92);hemi.groundColor=new Color3(.24,.29,.34);
const sun=new DirectionalLight("warmKey",new Vector3(-.45,-1,.35),scene);sun.position=new Vector3(-22,32,-18);sun.intensity=mobile?.78:.95;sun.diffuse=new Color3(1,.91,.78);sun.specular=new Color3(.45,.52,.62);
function mat(name,color,rough=.7,metal=0){
 const m=new PBRMaterial(name,scene);m.albedoColor=Color3.FromHexString(color);m.roughness=rough;m.metallic=metal;return m;
}
const marble=mat("warm ivory travertine","#c8c0b2",.82,.015),wood=mat("natural light oak","#b58a5c",.58,.015),gold=mat("brushed champagne brass","#b99a68",.34,.62),wall=mat("warm limestone plaster","#eee9df",.86),green=mat("olive moss upholstery","#536c55",.84),dark=mat("architectural charcoal metal","#252a2b",.42,.32),skin=mat("skin","#c58d68",.8),suit=mat("deep ink navy","#34424a",.76),glass=mat("display glass","#9bb4b2",.18,.08);
const floorMain=mat("honed natural oak floor","#b88d61",.62,.01),floorExecutive=mat("executive natural oak floor","#b58a5c",.60,.01),floor2D=mat("creative warm oak floor","#b38b62",.62,.01),floor3D=mat("production warm oak floor","#a9825b",.62,.01),floorEngineering=mat("engineering warm oak floor","#b18a61",.64,.01),floorResearch=mat("research warm oak floor","#b89168",.64,.01),floorLine=mat("brushed champagne floor inlay","#b59a70",.38,.58);
function proceduralTexture(name,kind,base,seed=1){
 const texture=new DynamicTexture(name,{width:512,height:512},scene,false),ctx=texture.getContext();
 ctx.fillStyle=base;ctx.fillRect(0,0,512,512);
 let state=seed>>>0;const rand=()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296;};
 if(kind==="stone"){
  for(let i=0;i<1800;i++){const x=rand()*512,y=rand()*512,r=.25+rand()*1.8;ctx.fillStyle=rand()>.5?"rgba(255,255,255,.10)":"rgba(80,70,55,.055)";ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
  for(let i=0;i<14;i++){ctx.strokeStyle="rgba(255,255,255,.10)";ctx.lineWidth=.6+rand();ctx.beginPath();let x=rand()*512,y=rand()*512;ctx.moveTo(x,y);for(let n=0;n<4;n++){x+=rand()*90-45;y+=rand()*70-35;ctx.lineTo(x,y);}ctx.stroke();}
 }else if(kind==="oak"){
  // Subtle plank layout, varied grain and knots prevent the floor from reading as a flat brown plane.
  const plankH=64;
  for(let row=0;row<8;row++){
   const y=row*plankH,offset=(row%2)*96;
   ctx.fillStyle=row%2?"rgba(255,238,210,.045)":"rgba(55,35,20,.035)";
   ctx.fillRect(0,y,512,plankH);
   ctx.strokeStyle="rgba(62,39,22,.22)";ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(0,y+.5);ctx.lineTo(512,y+.5);ctx.stroke();
   for(let x=-offset;x<512;x+=192){
    ctx.strokeStyle="rgba(62,39,22,.20)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+plankH);ctx.stroke();
    ctx.strokeStyle="rgba(255,246,226,.18)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x+2,y+2);ctx.lineTo(x+2,y+plankH-2);ctx.stroke();
   }
  }
  for(let i=0;i<58;i++){const y=rand()*512,x=rand()*512;ctx.strokeStyle=rand()>.5?"rgba(75,45,22,.13)":"rgba(255,245,220,.19)";ctx.lineWidth=.6+rand()*1.5;ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+25,y-5,x+55,y+6,x+95,y-2);ctx.stroke();}
  for(let i=0;i<13;i++){const x=rand()*512,y=rand()*512;ctx.strokeStyle="rgba(92,57,29,.13)";ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(x,y,10+rand()*18,2+rand()*4,rand(),0,Math.PI*2);ctx.stroke();}
 }else{
  for(let i=0;i<2400;i++){ctx.fillStyle=rand()>.5?"rgba(255,255,255,.06)":"rgba(75,65,55,.035)";ctx.fillRect(rand()*512,rand()*512,1+rand()*2,1+rand()*2);}
 }
 texture.wrapU=texture.wrapV=1;texture.uScale=kind==="plaster"?1:2.5;texture.vScale=kind==="plaster"?1:2.5;texture.update(false);return texture;
}
function applyTexture(material,texture){material.albedoTexture=texture;material.albedoColor=Color3.White();material.useAlphaFromAlbedoTexture=false;texture.wrapU=Texture.WRAP_ADDRESSMODE;texture.wrapV=Texture.WRAP_ADDRESSMODE;texture.anisotropicFilteringLevel=mobile?8:8;}
function proceduralSurfaceMaps(name,kind,seed=1){
 const size=512,height=new Float32Array(size*size);let state=seed>>>0;
 const rand=()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296;};
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*size+x;let v=rand()*.10;
  if(kind==="wood"){v+=Math.sin(y*.20+Math.sin(x*.025)*2.2)*.10+Math.sin(y*.055+x*.012)*.055+((y%64)<2?-.24:0)+((x%192)<2?-.12:0);}
  else if(kind==="plaster"){v+=(rand()-.5)*.22+Math.sin(x*.09)*.018*Math.cos(y*.07);}
  else if(kind==="metal"){v+=(rand()-.5)*.035+Math.sin(y*.8)*.012;}
  height[i]=Math.max(0,Math.min(1,.5+v));
 }
 const normal=new DynamicTexture(name+" normal map",{width:size,height:size},scene,false),rough=new DynamicTexture(name+" roughness map",{width:size,height:size},scene,false);
 const nc=normal.getContext(),rc=rough.getContext(),ni=nc.createImageData(size,size),ri=rc.createImageData(size,size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*size+x,p=i*4,l=height[y*size+((x+size-1)%size)],r=height[y*size+((x+1)%size)],u=height[((y+size-1)%size)*size+x],d=height[((y+1)%size)*size+x];
  let nx=(l-r)*2.4,ny=(u-d)*2.4,nz=1,len=Math.hypot(nx,ny,nz);
  ni.data[p]=Math.round((nx/len*.5+.5)*255);ni.data[p+1]=Math.round((ny/len*.5+.5)*255);ni.data[p+2]=Math.round((nz/len*.5+.5)*255);ni.data[p+3]=255;
  const rv=kind==="wood"?178+Math.round(height[i]*35):kind==="metal"?110+Math.round(height[i]*25):210+Math.round(height[i]*30);
  ri.data[p]=ri.data[p+1]=ri.data[p+2]=rv;ri.data[p+3]=255;
 }
 nc.putImageData(ni,0,0);rc.putImageData(ri,0,0);normal.update(false);rough.update(false);
 for(const t of [normal,rough]){t.wrapU=Texture.WRAP_ADDRESSMODE;t.wrapV=Texture.WRAP_ADDRESSMODE;t.anisotropicFilteringLevel=mobile?4:8;}
 return {normal,rough};
}
function applySurfaceMaps(material,maps){material.bumpTexture=maps.normal;material.metallicTexture=maps.rough;material.useRoughnessFromMetallicTextureGreen=false;material.useRoughnessFromMetallicTextureBlue=false;material.useMetallnessFromMetallicTextureBlue=false;material.invertNormalMapY=false;}
const stoneTexture=proceduralTexture("procedural ivory stone grain","stone","#d4cfc4",12);
const oakTexture=proceduralTexture("procedural natural oak grain","oak","#b38b62",24);
const plasterTexture=proceduralTexture("procedural limestone plaster","plaster","#eee9df",36);
// All walkable office zones use the same warm brown oak flooring; stone remains for small tabletops only.
for(const m of [floorMain,floorExecutive,floor2D,floor3D,floorEngineering,floorResearch,wood])applyTexture(m,oakTexture);
for(const m of [marble])applyTexture(m,stoneTexture);
applyTexture(wall,plasterTexture);
const oakSurfaceMaps=proceduralSurfaceMaps("oak plank","wood",81),plasterSurfaceMaps=proceduralSurfaceMaps("plaster micrograin","plaster",93),metalSurfaceMaps=proceduralSurfaceMaps("brushed metal","metal",107);
for(const m of [floorMain,floorExecutive,floor2D,floor3D,floorEngineering,floorResearch,wood])applySurfaceMaps(m,oakSurfaceMaps);
applySurfaceMaps(wall,plasterSurfaceMaps);
applySurfaceMaps(gold,metalSurfaceMaps);
const cutawayRoofMeshes=[],cutawayWallMeshes=[];
function box(name,w,h,d,x,y,z,material,opts={}){const m=MeshBuilder.CreateBox(name,{width:w,height:h,depth:d,...opts},scene);m.position.set(x,y,z);m.material=material;if(/roof|canopy|ceiling/i.test(name))cutawayRoofMeshes.push(m);if(/exterior wall|.*interior wall|.*front .*wall|left .*wall|right .*wall/i.test(name))cutawayWallMeshes.push(m);return m;}
function cylinder(name,diam,height,x,y,z,material,tess=20){const m=MeshBuilder.CreateCylinder(name,{diameter:diam,height,tessellation:tess},scene);m.position.set(x,y,z);m.material=material;return m;}
function sphere(name,diam,x,y,z,material){const m=MeshBuilder.CreateSphere(name,{diameter:diam,segments:12},scene);m.position.set(x,y,z);m.material=material;return m;}

/* ZORE AI INTEGRATED CORPORATE HQ — one continuous building, six connected work zones. */
const campusMat=mat("integrated HQ ground limestone","#d5cfc3",.94),roadMat=mat("warm exterior paving","#a7a095",.94),lawnMat=mat("landscape deep green","#557a55",.98),windowMat=mat("subtle blue display glass","#6c9290",.18,.18),trimMat=mat("restrained ZORE cyan accent","#55aeb0",.34,.38);
const hqFacade=mat("HQ transparent glass facade","#9ebbb7",.16,.12),hqLight=mat("HQ warm limestone frame","#ded5c6",.78,.02),hqRoof=mat("HQ graphite architectural trim","#343638",.42,.24);
hqFacade.alpha=.22;hqFacade.transparencyMode=PBRMaterial.PBRMATERIAL_ALPHABLEND;hqFacade.backFaceCulling=false;
const glassPartition=mat("interior clear glass partitions","#b7ceca",.12,.08);
glassPartition.alpha=.30;glassPartition.transparencyMode=PBRMaterial.PBRMATERIAL_ALPHABLEND;glassPartition.backFaceCulling=false;
const blackFrame=mat("slim black glass mullions","#292c2c",.42,.34);
const linen=mat("warm linen acoustic panels","#d7cbbb",.92,.0);
const leafMat=mat("architectural indoor foliage","#47734f",.9,.0);
const planterMat=mat("matte sand ceramic planters","#c8bba6",.68,.0);
box("single integrated HQ foundation",78,.55,60,0,-.62,0,campusMat);
box("continuous HQ main floor",74,.16,56,0,-.27,0,floorMain);
/* Continuous outer perimeter: no detached satellite buildings. */
// Main arrival facade is deliberately opened at the center for a clear, legible public entrance.
box("HQ north exterior wall left",32.5,9,.8,-21.75,4.25,-27.6,hqFacade);
box("HQ north exterior wall right",32.5,9,.8,21.75,4.25,-27.6,hqFacade);
box("HQ north entrance upper glass transom",11,2.4,.22,0,7.55,-27.6,hqFacade);
box("HQ north entrance left glass sidelight",2.7,5.8,.18,-4.15,3.0,-27.6,hqFacade);
box("HQ north entrance right glass sidelight",2.7,5.8,.18,4.15,3.0,-27.6,hqFacade);
box("HQ north entrance left mullion",.12,5.8,.24,-5.55,3,-27.6,blackFrame);
box("HQ north entrance right mullion",.12,5.8,.24,5.55,3,-27.6,blackFrame);
box("HQ south exterior wall",76,9,.8,0,4.25,27.6,hqFacade);
box("HQ west exterior wall",.8,9,56,-37.6,4.25,0,hqFacade);
box("HQ east exterior wall",.8,9,56,37.6,4.25,0,hqFacade);
/* Four connected department wings share the same foundation and enclosed corridors. */
function hqWing(name,x,z,w,d,accent,floorMaterial){
 const wingMat=mat(name+" warm low partition",accent,.82,.02);
 /* Open-plan production studio: a shared floor plate, low dividers and no enclosing box/roof. */
 box(name+" studio floor",w,.24,d,x,-.08,z,floorMaterial);
 box(name+" studio perimeter inlay",w-1,.025,.10,x,-.205,z+d/2-1,cafeWood);
 box(name+" studio center runner",1.1,.018,d-4,x,-.19,z,cafeStone);
 /* Waist-high partitions define departments without hiding their work areas. */
 box(name+" rear low divider",w-1,1.25,.28,x,.64,z-d/2,wingMat);
 box(name+" left low divider",.28,1.25,d-1,x-w/2,.64,z,wingMat);
 box(name+" right low divider",.28,1.25,d-1,x+w/2,.64,z,wingMat);
 // Clear upper glazing separates studios while retaining long architectural sightlines.
 box(name+" rear upper glass partition",w-1,2.25,.09,x,2.36,z-d/2,glassPartition);
 box(name+" left upper glass partition",.09,2.25,d-1,x-w/2,2.36,z,glassPartition);
 box(name+" right upper glass partition",.09,2.25,d-1,x+w/2,2.36,z,glassPartition);
 for(let gx=x-w/2;gx<=x+w/2;gx+=4)box(name+" rear glass mullion",.055,2.3,.12,gx,2.36,z-d/2,blackFrame);
 // Interior-facing feature wall: warm acoustic backing, timber battens and restrained ZORE cyan reveal.
 box(name+" rear acoustic feature backing",Math.min(8,w*.42),.92,.10,x,.70,z-d/2+.20,linen);
 const featureW=Math.min(7.6,w*.40);
 for(let sx=x-featureW/2;sx<=x+featureW/2+.01;sx+=.34){
  box(name+" oak acoustic wall batten",.055,.82,.07,sx,.70,z-d/2+.28,wood);
 }
 box(name+" feature wall lower brass reveal",featureW,.035,.08,x,.20,z-d/2+.27,gold);
 box(name+" feature wall warm brass light reveal",featureW*.72,.035,.055,x,1.19,z-d/2+.27,gold);
 // Warm wall sconces add depth without filling the room with large decorative meshes.
 for(const sx of [x-featureW*.38,x+featureW*.38]){
  box(name+" wall sconce backplate",.20,.42,.08,sx,1.95,z-d/2+.12,blackFrame);
  box(name+" wall sconce diffuser",.13,.28,.06,sx,1.95,z-d/2+.20,gold);
 }
 box(name+" front left low divider",w*.20,1.25,.28,x-w*.40,.64,z+d/2,wingMat);
 box(name+" front right low divider",w*.20,1.25,.28,x+w*.40,.64,z+d/2,wingMat);
 /* Distinctive illuminated studio identity marker, kept at human scale. */
 box(name+" studio identity plinth",7.2,.28,.5,x,1.55,z-d/2+.7,dark);
 box(name+" studio identity light",6.8,.12,.16,x,1.76,z-d/2+.7,trimMat);
}
/* Shared amenity spaces inspired by the reference plan: a cafe lounge, glass focus rooms and a sculptural stair. */
const cafeWood=mat("cafe solid oak"," #b88d60".trim(),.58,.01);
const cafeFabric=mat("cafe warm woven upholstery","#b7a58b",.9,.0);
const cafeStone=mat("cafe pale stone tabletop","#d8d0c2",.46,.02);
for(const [x,z] of [[-3,-22],[3,-22],[0,-17]]){
 cylinder("cafe round table pedestal",.22,1.35,x,.68,z,blackFrame,16);
 cylinder("cafe round oak tabletop",1.65,.16,x,1.38,z,cafeWood,28);
 for(let n=0;n<3;n++){const a=n*Math.PI*2/3;const sx=x+Math.cos(a)*1.55,sz=z+Math.sin(a)*1.55;box("cafe stool seat",.72,.18,.72,sx,.78,sz,cafeFabric);cylinder("cafe stool base",.12,.62,sx,.42,sz,blackFrame,12);}
}
box("cafe service counter",5.8,1.05,1.25,0,.56,-26,cafeWood);
box("cafe stone counter top",6,.12,1.38,0,1.12,-26,cafeStone);
box("cafe counter brass reveal",5.7,.035,.035,0,.96,-25.34,gold);
for(const x of [-2,0,2]){const pendant=cylinder("cafe pendant shade",.48,.16,x,4.1,-22,gold,20);pendant.rotation.x=Math.PI/2;box("cafe pendant stem",.035,1.0,.035,x,4.65,-22,blackFrame);}
function glassFocusPod(name,x,z,w=5,d=4){
 box(name+" warm rug",w,.045,d,x,-.16,z,linen);
 for(const dx of [-w/2,w/2])box(name+" glass side",.08,2.7,d,x+dx,1.35,z,glassPartition);
 for(const dz of [-d/2,d/2])box(name+" glass end",w,2.7,.08,x,1.35,z+dz,glassPartition);
 for(const dx of [-w/2,w/2])for(const dz of [-d/2,d/2])box(name+" black corner post",.10,2.85,.10,x+dx,1.42,z+dz,blackFrame);
 box(name+" oak discussion table",2.8,.14,1.2,x,1.05,z,cafeWood);
 for(const dx of [-1.65,1.65])for(const dz of [-.95,.95]){box(name+" lounge chair",.82,.18,.82,x+dx,.52,z+dz,cafeFabric);box(name+" lounge chair back",.82,.85,.14,x+dx,.94,z+dz+(dz<0?-.34:.34),cafeFabric);}
}
glassFocusPod("northwest focus pod",-8,-15,5,4);
glassFocusPod("southwest focus pod",-8,15,5,4);
/* Clean straight architectural stair with equal treads, aligned stringers and matching handrails.
   One flight replaces the scattered diagonal steps so the navigation path reads clearly. */
const stairX=13.2,stairStartZ=7.2,stairRun=.48,stairRise=.17,stairWidth=2.8,stairCount=12;
for(let step=0;step<stairCount;step++){
 const y=.12+step*stairRise,z=stairStartZ-step*stairRun;
 box("atrium stair oak tread "+step,stairWidth,.16,.56,stairX,y,z,cafeWood);
 box("atrium stair brass nosing "+step,stairWidth,.025,.045,stairX,y+.085,z-.245,gold);
}
const stairLength=stairCount*stairRun,stairAngle=-Math.atan2(stairRise,stairRun);
for(const side of [-1,1]){
 const railX=stairX+side*(stairWidth/2+.10);
 const stringer=box("atrium stair aligned stringer",.16,.34,stairLength,railX,.16+(stairCount-1)*stairRise/2,stairStartZ-stairLength/2,blackFrame);
 stringer.rotation.x=stairAngle;
 for(let n=0;n<=stairCount;n++){
  const t=n/stairCount,postY=.72+t*(stairCount*stairRise),postZ=stairStartZ-t*stairLength;
  box("atrium stair glass baluster",.055,1.0,.055,railX,postY,postZ,glassPartition);
 }
 const handrail=box("atrium stair continuous oak handrail",.13,.13,stairLength+.2,railX,.88+(stairCount-1)*stairRise/2,stairStartZ-stairLength/2,wood);
 handrail.rotation.x=stairAngle;
}
box("atrium stair upper landing",stairWidth+1,.18,2.4,stairX,stairCount*stairRise,stairStartZ-stairLength-1.0,cafeWood);
box("atrium stair lower landing",stairWidth+1,.18,1.8,stairX,.08,stairStartZ+.95,cafeWood);
 // Continuous side skirting and landing edge details keep the stair assembly visually joined.
 for(const side of [-1,1]){
  box("atrium stair landing edge trim",.12,.12,2.35,stairX+side*(stairWidth/2+.48),.20,stairStartZ+.95,gold);
 }

/* The wing volumes physically meet the central HQ hub and corridor spine. */
hqWing("2D CREATIVE WING",-23,-15,24,20,"#596d80",floor2D);
hqWing("3D PRODUCTION WING",23,-15,24,20,"#526f7d",floor3D);
hqWing("ENGINEERING WING",23,15,24,20,"#536f70",floorEngineering);
hqWing("RESEARCH QA WING",-23,15,24,20,"#77765f",floorResearch);
/* Enclosed links make the whole floorplan one connected building. */
box("northwest enclosed connector",4,5.8,6,-11,-3,-8,hqLight);
box("northeast enclosed connector",4,5.8,6,11,-3,-8,hqLight);
box("southwest enclosed connector",4,5.8,6,-11,-3,8,hqLight);
box("southeast enclosed connector",4,5.8,6,11,-3,8,hqLight);
/* Open executive hub: replace opaque roof slabs with four narrow architectural beams. */
box("executive hub graphite north roof beam",24,.16,.22,0,4.6,-9,hqRoof);
box("executive hub graphite south roof beam",24,.16,.22,0,4.6,9,hqRoof);
box("executive hub graphite east roof beam",.22,.16,18,12,4.6,0,hqRoof);
box("executive hub graphite west roof beam",.22,.16,18,-12,4.6,0,hqRoof);
box("executive hub warm metal north reveal",23.6,.035,.045,0,4.70,-9,gold);
box("executive hub warm metal south reveal",23.6,.035,.045,0,4.70,9,gold);
box("executive hub warm metal east reveal",.045,.035,17.6,12,4.70,0,gold);
box("executive hub warm metal west reveal",.045,.035,17.6,-12,4.70,0,gold);
/* Soft architectural lighting: warm work zones, neutral circulation, restrained cyan accents. */
const officeLights=[];
function addOfficeLight(name,x,y,z,color,intensity,range){
 const light=new PointLight(name,new Vector3(x,y,z),scene);
 light.diffuse=Color3.FromHexString(color);light.specular=new Color3(.35,.42,.5);
 light.intensity=mobile?intensity*.68:intensity;light.range=range;
 officeLights.push(light);return light;
}
addOfficeLight("executive warm ceiling light",-5,6.2,-3,"#ffe7cb",.78,28);
addOfficeLight("executive fill ceiling light",7,6.2,5,"#f1eadc",.62,26);
addOfficeLight("studio 2D ceiling light",-28,6.1,-20,"#fff0d8",.76,28);
addOfficeLight("studio 3D ceiling light",28,6.1,-20,"#f5ead8",.76,28);
addOfficeLight("engineering ceiling light",28,6.1,20,"#e8eee4",.72,28);
addOfficeLight("research ceiling light",-28,6.1,20,"#fff0d8",.72,28);
addOfficeLight("cafe pendant warm pool",0,4.6,-22,"#ffe1b5",.46,16);
addOfficeLight("atrium skylight fill",0,7.2,0,"#fff3df",.38,34);
addOfficeLight("northwest feature wall wash",-23,2.7,-24,"#ffe7c9",.22,10);
addOfficeLight("northeast feature wall wash",23,2.7,-24,"#ffe7c9",.22,10);
addOfficeLight("southwest feature wall wash",-23,2.7,6,"#ffe7c9",.22,10);
addOfficeLight("southeast feature wall wash",23,2.7,6,"#ffe7c9",.22,10);
/* Glass atrium opening above the existing executive office preserves its visibility. */
/* Skylight framing stays slim so it cannot cover the central office in cutaway views. */
box("atrium north slim glass skylight",30,.08,.62,0,8.0,-13,windowMat);
box("atrium south slim glass skylight",30,.08,.62,0,8.0,13,windowMat);
box("atrium east slim glass skylight",.62,.08,22,16,8.0,0,windowMat);
box("atrium west slim glass skylight",.62,.08,22,-16,8.0,0,windowMat);
// Floor-to-ceiling glazing with slim dark mullions replaces the opaque-box appearance.
for(const z of [-27.98,27.98]){
 for(let x=-36;x<=36;x+=6)box("glass facade vertical mullion",.13,8.8,.18,x,4.25,z,blackFrame);
 box("glass facade upper rail",76,.16,.18,0,8.62,z,blackFrame);
 box("glass facade lower rail",76,.12,.18,0,.18,z,blackFrame);
}
for(const x of [-37.98,37.98]){
 for(let z=-24;z<=24;z+=6)box("side glass facade mullion",.18,8.8,.13,x,4.25,z,blackFrame);
 box("side glass facade upper rail",.18,.16,56,x,8.62,0,blackFrame);
 box("side glass facade lower rail",.18,.12,56,x,.18,0,blackFrame);
}
for(const [tx,tz] of [[-34,-25],[-34,25],[34,-25],[34,25],[-18,-27],[18,-27],[-18,27],[18,27]]){
 cylinder("HQ landscape tree trunk",.55,3,tx,1.2,tz,wood,10);
 sphere("HQ landscape canopy",4.2,tx,3.8,tz,lawnMat);
}
/* WHOLE-OFFICE ARCHITECTURAL PASS — facade rhythm, thresholds, ceiling structure and landscape. */
const architecturalConcrete=mat("architectural warm concrete","#c9c1b3",.88,.01);
const facadeBronze=mat("dark bronze facade hardware","#353b3b",.32,.58);
const acousticOak=mat("architectural oak slat finish","#9d744c",.54,.02);
const softStone=mat("pale stone architectural trim","#e2dbcf",.76,.01);
const landscapeStone=mat("landscape honed stone","#bdb5a8",.86,.01);
applySurfaceMaps(acousticOak,oakSurfaceMaps);
applySurfaceMaps(facadeBronze,metalSurfaceMaps);
applySurfaceMaps(architecturalConcrete,plasterSurfaceMaps);
/* Continuous plinth, recessed shadow gap and upper fascia visually tie all four wings together. */
box("HQ continuous exterior stone plinth",76,.48,.96,0,.02,-27.58,architecturalConcrete);
box("HQ continuous south exterior stone plinth",76,.48,.96,0,.02,27.58,architecturalConcrete);
box("HQ continuous west exterior stone plinth",.96,.48,56,-37.58,.02,0,architecturalConcrete);
box("HQ continuous east exterior stone plinth",.96,.48,56,37.58,.02,0,architecturalConcrete);
for(const z of [-27.96,27.96]){
 box("HQ facade bronze head channel",76,.18,.24,0,8.78,z,facadeBronze);
 box("HQ facade stone sill band",76,.22,.34,0,.38,z,softStone);
 for(let x=-33;x<=33;x+=12){
  box("HQ facade structural stone pier",.34,8.2,.42,x,4.45,z,architecturalConcrete);
  box("HQ facade pier bronze reveal",.045,7.7,.06,x+.23,4.45,z+(z<0?.24:-.24),gold);
 }
}
for(const x of [-37.96,37.96]){
 box("HQ side facade bronze head channel",.24,.18,56,x,8.78,0,facadeBronze);
 box("HQ side facade stone sill band",.34,.22,56,x,.38,0,softStone);
 for(let z=-21;z<=21;z+=12)box("HQ side facade structural stone pier",.42,8.2,.34,x,4.45,z,architecturalConcrete);
}
/* Human-scale wall baseboards and timber ceiling-edge beams add depth to circulation. */
for(const z of [-26.95,26.95]){
 box("HQ interior continuous oak skirting",72,.22,.12,0,.12,z,acousticOak);
 box("HQ interior upper shadow cornice",72,.16,.18,0,8.35,z,facadeBronze);
}
for(const x of [-36.95,36.95]){
 box("HQ interior side oak skirting",.12,.22,54,x,.12,0,acousticOak);
 box("HQ interior side upper shadow cornice",.18,.16,54,x,8.35,0,facadeBronze);
}
/* Repeated structural columns and slim ceiling rafts give the open office a believable scale. */
for(const x of [-30,-15,0,15,30]){
 for(const z of [-24,0,24]){
  if(Math.abs(x)===30||Math.abs(z)===24){
   box("HQ structural column stone core",.48,8.0,.48,x,3.85,z,architecturalConcrete);
   box("HQ column bronze collar",.58,.16,.58,x,7.75,z,facadeBronze);
   box("HQ column dark foot",.62,.28,.62,x,.14,z,facadeBronze);
  }
 }
}
for(const [x,z,w,d] of [[-23,-15,20,16],[23,-15,20,16],[-23,15,20,16],[23,15,20,16]]){
 box("department ceiling raft oak perimeter",w,.12,.16,x,7.65,z-d/2,acousticOak);
 box("department ceiling raft oak perimeter",w,.12,.16,x,7.65,z+d/2,acousticOak);
 box("department ceiling raft cross beam",.16,.12,d,x-w/2,7.65,z,acousticOak);
 box("department ceiling raft cross beam",.16,.12,d,x+w/2,7.65,z,acousticOak);
 for(let lx=x-w/2+2;lx<x+w/2;lx+=4){
  box("recessed linear ceiling light housing",.12,.08,d-2,lx,7.72,z,facadeBronze);
  box("recessed linear ceiling light diffuser",.08,.035,d-2.2,lx,7.665,z,softStone);
 }
}
/* Landscape edges, low planters and bollard lighting finish the arrival perimeter. */
for(const [x,z,w,d] of [[-28,-30,15,2.2],[28,-30,15,2.2],[-28,30,15,2.2],[28,30,15,2.2],[-40,0,2.2,24],[40,0,2.2,24]]){
 box("HQ perimeter landscape stone planter",w,.62,d,x,.10,z,landscapeStone);
 box("HQ planter recessed dark soil",w-.22,.12,d-.22,x,.43,z,lawnMat);
 for(let i=0;i<Math.max(2,Math.floor(w/3));i++){
  const px=x-w/2+1.2+i*(w-2.4)/Math.max(1,Math.floor(w/3)-1);
  sphere("HQ planter foliage cluster",.9,px,.95,z,leafMat);
 }
}
for(const [x,z] of [[-34,-31],[-22,-31],[22,-31],[34,-31],[-34,31],[-22,31],[22,31],[34,31]]){
 cylinder("HQ pathway bollard base",.22,.16,x,.48,z,facadeBronze,16);
 cylinder("HQ pathway bollard stem",.10,.78,x,.92,z,facadeBronze,12);
 cylinder("HQ pathway bollard warm diffuser",.16,.12,x,1.36,z,softStone,16);
 addOfficeLight("HQ landscape bollard light",x,1.42,z,"#ffe6c2",.12,5);
}
/* Door thresholds are visibly articulated instead of ending as bare wall openings. */
for(const [x,z] of [[-11,-8],[11,-8],[-11,8],[11,8],[0,-18],[0,18]]){
 box("HQ circulation threshold stone sill",3.2,.08,.42,x,.04,z,softStone);
 box("HQ circulation threshold bronze inlay",2.8,.025,.055,x,.095,z,facadeBronze);
}
const campusZones={
 executive:{label:"Direksi",target:new Vector3(0,2,0),radius:27},
 creative:{label:"Studio 2D",target:new Vector3(-23,3,-15),radius:18},
 studio3d:{label:"Studio 3D",target:new Vector3(23,3,-15),radius:18},
 engineering:{label:"Engineering",target:new Vector3(23,3,15),radius:18},
 research:{label:"Research & QA",target:new Vector3(-23,3,15),radius:18},
 employee:{label:"Employee Hub",target:new Vector3(0,2,0),radius:27}
};
// Ruang utama dengan lantai marmer, dinding panel kayu, dan aksen metal.
box("marble floor",22,.35,16,0,-.2,0,floorExecutive);
for(let x=-10;x<=10;x+=4)box("executive floor joint",.025,.012,14,x,.0,0,floorLine);
for(let z=-6;z<=6;z+=4)box("executive floor joint",20,.012,.025,0,.0,z,floorLine);
box("rear wall",22,8,.45,0,3.8,-8,wall);
box("left wall",.45,8,16,-11,3.8,0,wall);
for(let x=-10.5;x<=10.5;x+=1.5){box("wall wood panel",.09,6.8,.08,x,3.6,-10.72,wood);box("panel gold trim",.025,6.8,.035,x+.12,3.6,-10.66,gold);}
box("wall crown",22,.22,.5,0,7.2,-8.8,gold);
box("back feature panel",10,3.8,.12,0,4.3,-10.55,wood);
box("brand plaque",5,.9,.15,0,5.6,-10.42,gold);
box("brand inset",4.75,.68,.16,0,5.6,-10.31,dark);
for(let x=-12;x<=12;x+=6){box("floor inlay",.035,.012,20,x,.0,0,gold);}
for(let z=-8;z<=8;z+=4){box("floor inlay",28,.012,.035,0,.0,z,gold);}
// Meja direktur dan workstation.
box("executive desk top",5,.28,2.2,0,1.65,-4,wood);
box("desk gold edge",5.04,.055,2.23,0,1.79,-4,gold);
for(const x of [-2,2])box("desk pedestal",.48,1.5,1.8,x,.85,-4,wood);
box("desk blotter",2.6,.035,1.05,0,1.82,-4,green);
box("monitor body",1.55,1,.12,0,2.45,-3.45,dark);
box("monitor screen",1.38,.82,.025,0,2.47,-3.37,glass);
box("monitor stand",.16,.42,.16,0,2.12,-3.48,gold);
// Workstation terdistribusi berdasarkan indeks karyawan dan departemen.
const workstationAnchors=Array(12);
const workstationFurniture=new Set();
const addWorkstationMesh=m=>{workstationFurniture.add(m);return m;};
const departmentLayouts=[
 {id:"executive",label:"DIREKSI & MANAJEMEN",employees:[0,1],center:[0,0],points:[[-6,-2],[6,-2]],accent:gold},
 {id:"studio2d",label:"STUDIO 2D",employees:[3,6,4],center:[-23,-15],points:[[-5,-1],[0,-1],[5,-1]],accent:trimMat},
 {id:"studio3d",label:"STUDIO 3D",employees:[9,10,5],center:[23,-15],points:[[-5,-1],[0,-1],[5,-1]],accent:windowMat},
 {id:"engineering",label:"ENGINEERING",employees:[11,2],center:[23,15],points:[[-4,-1],[4,-1]],accent:gold},
 {id:"research",label:"RESEARCH & QA",employees:[8,7],center:[-23,15],points:[[-6,-1],[6,-1]],accent:green}
];
for(const dept of departmentLayouts){
 const [cx,cz]=dept.center;
 // Papan identitas dan area kerja ditempatkan di dalam ruang departemen.
 box(dept.id+" department sign backing",9.4,1.12,.16,cx,5.65,cz-14.48,dark);
 box(dept.id+" department sign",9,.85,.22,cx,5.65,cz-14.35,dept.accent);
 for(let j=0;j<dept.employees.length;j++){
  const idx=dept.employees[j],[ox,oz]=dept.points[j],x=cx+ox,z=cz+oz;
  const anchor={x,z,seatZ:z+1.42,face:Math.PI,departmentId:dept.id,workstationId:dept.id+"-WS-"+(j+1)};
  workstationAnchors[idx]=anchor;
  const n=idx+1;
  addWorkstationMesh(box("workstation desk "+n,2.65,.16,1.35,x,1.18,z,wood));
  addWorkstationMesh(box("workstation desk edge "+n,2.69,.045,1.39,x,1.275,z,dept.accent));
  addWorkstationMesh(box("workstation monitor body "+n,1.18,.82,.10,x,2.02,z-.46,dark));
  addWorkstationMesh(box("workstation monitor screen "+n,1.06,.68,.025,x,2.03,z-.40,glass));
  addWorkstationMesh(box("workstation monitor stand "+n,.14,.30,.13,x,1.63,z-.46,gold));
  addWorkstationMesh(box("workstation keyboard "+n,.78,.045,.25,x,1.31,z+.20,dark));
  addWorkstationMesh(box("workstation chair seat "+n,.96,.18,.9,x,.82,z+1.42,green));
  addWorkstationMesh(box("workstation chair back "+n,.96,.95,.16,x,1.34,z+1.82,green));
  addWorkstationMesh(cylinder("workstation chair post "+n,.13,.55,x,.48,z+1.42,gold));
  addWorkstationMesh(cylinder("workstation chair base "+n,.72,.10,x,.17,z+1.42,dark,20));
  // Tambahkan perlengkapan khusus tiap departemen tanpa menambah beban mesh berlebihan.
  if(dept.id==="studio2d"){
   addWorkstationMesh(box("2d reference tablet "+n,.8,.07,.52,x+1.15,1.32,z-.05,trimMat));
  }else if(dept.id==="studio3d"){
   addWorkstationMesh(box("3d asset display "+n,.75,.58,.12,x+1.2,1.9,z-.42,windowMat));
  }else if(dept.id==="engineering"){
   addWorkstationMesh(box("engineering code panel "+n,.72,.52,.08,x+1.15,1.88,z-.4,trimMat));
  }else if(dept.id==="research"){
   addWorkstationMesh(box("research report stack "+n,.65,.16,.48,x+1.1,1.36,z+.05,marble));
  }
 }
}


/* DETAILED ERGONOMIC WORKSTATIONS — replace blocky placeholder desks and chairs with assembled furniture. */
const furnitureWood=mat("workstation warm oak veneer","#b88755",.38,.02);
const furnitureEdge=mat("workstation oak edge banding","#795236",.48,.02);
const furnitureMetal=mat("workstation satin graphite metal","#343e48",.30,.72);
const furnitureFabric=mat("ergonomic chair charcoal mesh","#303e4a",.88,.01);
const furnitureFabricSide=mat("ergonomic chair padded side","#455665",.82,.01);
const furnitureRubber=mat("chair caster rubber","#171d24",.92,.01);
const furnitureScreen=mat("monitor glass screen","#101d2a",.16,.22);
// Physically grounded surface finish for assembled workstation furniture.
const furnitureFabricTexture=proceduralTexture("woven charcoal upholstery","fabric","#354451",143);
applyTexture(furnitureWood,oakTexture);
applySurfaceMaps(furnitureWood,oakSurfaceMaps);
applyTexture(furnitureFabric,furnitureFabricTexture);
applyTexture(furnitureFabricSide,furnitureFabricTexture);
applySurfaceMaps(furnitureMetal,metalSurfaceMaps);
const furnitureKey=mat("keyboard keycaps","#28333e",.62,.08);
const detailedFurnitureMeshes=[];
function fbox(name,w,h,d,x,y,z,m,bevel=.035){
 const mesh=box(name,w,h,d,x,y,z,m);
 // Avoid optional EdgesRenderer side-effect dependency; rounded furniture geometry already supplies the visual edge detail.
 detailedFurnitureMeshes.push(mesh);return mesh;
}
function fcy(name,diam,height,x,y,z,m,tess=20){
 const mesh=cylinder(name,diam,height,x,y,z,m,tess);detailedFurnitureMeshes.push(mesh);return mesh;
}
for(let idx=0;idx<workstationAnchors.length;idx++){
 const a=workstationAnchors[idx];if(!a)continue;
 const {x,z}=a,n=idx+1,seatZ=a.seatZ;
 // Hide primitive placeholders; retain monitor screens and department-specific accessories.
 for(const mesh of workstationFurniture){
  if(mesh.name.includes("workstation desk "+n)||mesh.name.includes("workstation desk edge "+n)||mesh.name.includes("workstation chair seat "+n)||mesh.name.includes("workstation chair back "+n)||mesh.name.includes("workstation chair post "+n)||mesh.name.includes("workstation chair base "+n))mesh.setEnabled(false);
 }
 // Real desk assembly: veneered top, edge band, apron, four metal legs and adjustable feet.
 fbox("detailed desk oak top "+n,2.72,.13,1.42,x,1.20,z,furnitureWood,.06);
 fbox("detailed desk front edge "+n,2.74,.055,.055,x,1.13,z+.70,furnitureEdge,.018);
 fbox("detailed desk rear edge "+n,2.74,.055,.055,x,1.13,z-.70,furnitureEdge,.018);
 fbox("detailed desk modesty apron "+n,2.15,.25,.07,x,1.00,z-.61,furnitureEdge,.025);
 for(const dx of [-1.18,1.18])for(const dz of [-.57,.57]){
  fbox("desk metal leg "+n, .075,.98,.075,x+dx,.68,z+dz,furnitureMetal,.018);
  fcy("desk leveling foot "+n,.10,.10,x+dx,.15,z+dz,furnitureRubber,12);
 }
 fbox("desk cable tray "+n,1.35,.07,.30,x,1.02,z-.42,furnitureMetal,.02);
 // Monitor gets a slim bezel, neck, broad weighted foot and camera.
 fbox("monitor premium bezel "+n,1.28,.84,.075,x,2.02,z-.48,furnitureMetal,.045);
 fbox("monitor active glass "+n,1.17,.72,.012,x,2.03,z-.435,furnitureScreen,.025);
 fcy("monitor pivot neck "+n,.095,.27,x,1.56,z-.48,furnitureMetal,16);
 fbox("monitor weighted base "+n,.48,.045,.30,x,1.40,z-.45,furnitureMetal,.035);
 fcy("monitor webcam "+n,.045,.025,x,2.43,z-.425,furnitureMetal,12);
 // Keyboard with individual key rows and a separate mouse on a desk mat.
 fbox("desk leather mat "+n,1.18,.018,.48,x-.12,1.285,z+.24,furnitureFabricSide,.035);
 fbox("keyboard body "+n,.82,.045,.28,x-.16,1.32,z+.22,furnitureMetal,.025);
 for(let row=0;row<3;row++)for(let key=0;key<11;key++)
  fbox("keyboard key "+n+" "+row+" "+key,.052,.012,.045,x-.53+key*.073,1.349,z+.13+row*.075,furnitureKey,.006);
 fbox("mouse body "+n,.15,.055,.22,x+.52,1.33,z+.22,furnitureMetal,.06);
 fbox("mouse scroll "+n,.025,.018,.045,x+.52,1.365,z+.18,furnitureFabricSide,.008);
 // Ergonomic task chair: padded seat, mesh back, lumbar support, armrests, gas lift and five-star caster base.
 fbox("ergonomic chair seat cushion "+n,.86,.19,.82,x,.91,seatZ,furnitureFabric,.12);
 fbox("ergonomic chair seat pan "+n,.92,.09,.86,x,.82,seatZ,furnitureMetal,.04);
 fbox("ergonomic chair back mesh "+n,.82,1.02,.12,x,1.48,seatZ+.38,furnitureFabric,.12);
 fbox("ergonomic chair lumbar pad "+n,.70,.22,.14,x,1.27,seatZ+.29,furnitureFabricSide,.07);
 for(const dx of [-.40,.40]){
  fbox("chair back side frame "+n,.065,.95,.10,x+dx,1.48,seatZ+.35,furnitureMetal,.02);
  fbox("chair arm support "+n,.065,.42,.065,x+dx,.98,seatZ+.02,furnitureMetal,.02);
  fbox("chair padded armrest "+n,.16,.075,.42,x+dx,1.20,seatZ+.02,furnitureFabricSide,.035);
 }
 fcy("chair gas lift "+n,.12,.48,x,.56,seatZ,furnitureMetal,20);
 fcy("chair central hub "+n,.25,.12,x,.32,seatZ,furnitureMetal,20);
 for(let spoke=0;spoke<5;spoke++){
  const angle=spoke*Math.PI*2/5,ex=x+Math.cos(angle)*.48,ez=seatZ+Math.sin(angle)*.48;
  const leg=fbox("chair five star base spoke "+n,.52,.065,.09,(x+ex)/2,.25,(seatZ+ez)/2,furnitureMetal,.025);
  leg.rotation.y=-angle;
  fcy("chair caster wheel "+n,.15,.075,ex,.17,ez,furnitureRubber,16).rotation.z=Math.PI/2;
 }
 // Small cable grommet and under-desk power module complete the workstation detail.
 fcy("desk cable grommet "+n,.075,.018,x+.98,1.275,z-.48,furnitureMetal,16);
 fbox("desk power module "+n,.30,.12,.18,x-.92,.98,z-.48,furnitureMetal,.02);
}


 // ZORE DESK DETAIL PASS 2 — compact, believable everyday desk accessories and storage.
 // Keep accessories low-profile so the 12 workstations remain readable on mobile GPUs.
 for(let detailIdx=0;detailIdx<workstationAnchors.length;detailIdx++){
  const detailAnchor=workstationAnchors[detailIdx];if(!detailAnchor)continue;
  const {x,z}=detailAnchor,n=detailIdx+1;
 const drawerCabinet=fbox("under desk oak drawer cabinet "+n,.48,.43,.54,x-1.00,.78,z-.34,furnitureWood,.035);
 fbox("drawer cabinet dark toe kick "+n,.43,.07,.48,x-1.00,.53,z-.34,furnitureMetal,.018);
 for(let drawer=0;drawer<2;drawer++){
  const dy=.70+drawer*.17;
  fbox("drawer front "+n+" "+drawer,.46,.14,.035,x-1.00,dy,z-.055,furnitureEdge,.012);
  fcy("drawer pull "+n+" "+drawer,.035,.13,x-1.00,dy,z-.025,furnitureMetal,12).rotation.z=Math.PI/2;
 }
 // A warm task lamp: weighted base, articulated stem and shallow shade.
 fcy("desk task lamp base "+n,.25,.035,x+1.02,1.30,z-.38,furnitureMetal,20);
 const lampStem=fbox("desk task lamp lower arm "+n,.045,.40,.045,x+1.02,1.50,z-.38,furnitureMetal,.012);lampStem.rotation.z=-.18;
 const lampUpper=fbox("desk task lamp upper arm "+n,.04,.34,.04,x+1.02,1.82,z-.38,furnitureMetal,.012);lampUpper.rotation.z=.48;
 const lampShade=fcy("desk task lamp shade "+n,.25,.12,x+1.10,1.98,z-.38,furnitureMetal,20);
 lampShade.material.emissiveColor=new Color3(.12,.095,.055);
 // Notebook, pen and a small desk organizer provide scale cues without visual clutter.
 fbox("desk notebook cover "+n,.34,.035,.46,x-.94,1.30,z+.34,furnitureFabricSide,.012);
 fbox("desk notebook paper "+n,.30,.012,.42,x-.94,1.322,z+.34,linen,.008);
 fcy("desk pen holder "+n,.14,.22,x+1.08,1.42,z+.28,furnitureMetal,16);
 for(let pen=0;pen<3;pen++){
  const pencil=fbox("desk pen "+n+" "+pen,.018,.20,.018,x+1.02+pen*.045,1.57,z+.28,furnitureEdge,.004);
  pencil.rotation.z=(pen-1)*.12;
 }

 }
/* PREMIUM STUDIO DRESSING — lightweight real 3D props, kept around room edges. */
const decorMat=mat("studio decor matte","#263746",.58,.18);
const decorCyan=mat("studio decor cyan","#28c9d8",.32,.48);
const decorWarm=mat("studio decor warm brass","#c7a56a",.4,.5);
const decorLeaf=mat("studio decor foliage","#397653",.88,.02);
const decorPot=mat("studio decor ceramic","#394b55",.5,.12);
function decorPlant(name,x,z,scale=1){
 cylinder(name+" sand ceramic planter",.92*scale,.78*scale,x,.39*scale,z,planterMat,20);
 cylinder(name+" planter rim",.96*scale,.10*scale,x,.75*scale,z,decorWarm,20);
 cylinder(name+" dark soil",.74*scale,.055*scale,x,.81*scale,z,dark,20);
 cylinder(name+" central stem",.10*scale,1.2*scale,x,1.36*scale,z,wood,12);
 for(let i=0;i<7;i++){
  const a=i*Math.PI*2/7,leaf=sphere(name+" broad leaf "+i,.72*scale,x+Math.cos(a)*.48*scale,1.82*scale+(i%2)*.16*scale,z+Math.sin(a)*.48*scale,leafMat);
  leaf.scaling.set(.52,1.55,.34);leaf.rotation.z=Math.cos(a)*.5;leaf.rotation.x=Math.sin(a)*.5;
 }
}
function decorWallPanel(name,x,y,z,w,h,accent){
 box(name+" backing",w,h,.14,x,y,z,decorMat);
 box(name+" accent",w*.82,.055,.045,x,y-h*.34,z-.09,accent);
 box(name+" top light",w*.72,.035,.035,x,y+h*.39,z-.10,decorCyan);
}
function decorShelf(name,x,z,accent){
 box(name+" shelf back",2.5,2.25,.18,x,1.18,z,decorMat);
 for(const y of [.48,1.18,1.88])box(name+" shelf board",2.55,.10,.62,x,y,z-.28,decorWarm);
 for(const dx of [-1.12,1.12])box(name+" shelf side",.10,2.2,.62,x+dx,1.18,z-.28,decorCyan);
 for(let i=0;i<3;i++){
  const book=box(name+" display item "+i,.28,.42,.32,x-.72+i*.7,.76,z-.30,i===1?decorCyan:decorWarm);
  book.rotation.z=(i-1)*.08;
 }
}
function decorStudio(name,cx,cz,accent,kind){
 // Potted greenery softens corners; all props sit outside the workstation row.
 decorPlant(name+" plant A",cx-9.2,cz+6.7,.9);
 decorPlant(name+" plant B",cx+9.2,cz+6.7,.9);
 decorWallPanel(name+" feature display",cx,3.35,cz-9.78,6.8,2.15,accent);
 decorShelf(name+" equipment shelf",cx+8.6,cz-5.8,accent);
 // Small ceiling/edge glow markers identify each production zone.
 box(name+" warm stone floor marker",2.4,.02,.10,cx, -.19,cz+8.1,cafeStone);
 if(kind==="creative"){
  decorWallPanel(name+" inspiration board",cx-8.4,3.1,cz-7.2,3.1,2.0,decorWarm);
  for(let i=0;i<3;i++)box(name+" art canvas "+i,.72,.92,.08,cx-8.8+i*.95,2.75,cz-7.08,i===1?decorWarm:decorCyan);
 }else if(kind==="3d"){
  for(let i=0;i<3;i++){const orb=sphere(name+" model sculpture "+i,.62,cx-1.2+i*1.2,1.15,cz+7.0,i===1?decorWarm:decorCyan);orb.scaling.y=1.25;}
 }else if(kind==="engineering"){
  decorWallPanel(name+" circuit panel",cx-8.4,3.1,cz-7.2,3.1,2.0,decorCyan);
  for(let i=0;i<4;i++)box(name+" circuit trace "+i,.07,.07,1.2,cx-9.35+i*.62,2.7,cz-7.05,decorCyan);
 }else if(kind==="research"){
  decorWallPanel(name+" analytics board",cx-8.4,3.1,cz-7.2,3.1,2.0,decorWarm);
  for(let i=0;i<4;i++)box(name+" chart bar "+i,.28,.22+i*.16,.08,cx-9.25+i*.58,2.25+i*.08,cz-7.05,decorCyan);
 }
}
decorStudio("2D CREATIVE", -23,-15,decorWarm,"creative");
decorStudio("3D PRODUCTION",23,-15,decorCyan,"3d");
decorStudio("ENGINEERING LAB",23,15,decorCyan,"engineering");
decorStudio("RESEARCH QA", -23,15,decorWarm,"research");
// Executive reception details: logo feature wall, plants and award/display plinth.
decorWallPanel("ZORE executive brand wall",0,5.15,-10.05,7.8,2.5,gold);
decorPlant("Executive indoor plant left",-9.1,-5.7,1.05);
decorPlant("Executive indoor plant right",9.1,-5.7,1.05);
box("Executive award plinth",1.45,.9,.95,-8.5,.45,5.4,decorMat);
box("Executive award top",1.52,.10,1.02,-8.5,.95,5.4,decorWarm);
const executiveAward=sphere("Executive award sculpture",.55,-8.5,1.35,5.4,decorWarm);
executiveAward.scaling.y=1.45;

// ZORE GRAND FRONT OFFICE — public arrival, entrance canopy, reception and waiting lounge.
// Additive to the existing integrated HQ: no employee, task, database or room systems are replaced.
const frontOfficeStone=mat("ZORE arrival plaza warm limestone","#c9c4b8",.86,.02);
const frontOfficeDark=mat("ZORE reception graphite","#293236",.48,.28);
const frontOfficeOak=mat("ZORE reception natural oak","#9b704b",.62,.02);
const frontOfficeCyan=mat("ZORE reception cyan identity","#48c2c8",.3,.34);
const frontOfficeGlass=mat("ZORE entrance door clear glass","#a9d1d0",.12,.12);
frontOfficeGlass.alpha=.38;frontOfficeGlass.transparencyMode=PBRMaterial.PBRMATERIAL_ALPHABLEND;frontOfficeGlass.backFaceCulling=false;
box("ZORE front arrival forecourt",25,.16,12,0,-.12,-35.4,frontOfficeStone);
box("ZORE front arrival central walkway",8,.08,9,0,-.015,-30.6,campusSidewalkMat);
for(const x of [-10.2,10.2]){
 box("ZORE front garden planter",4.1,.42,3.4,x,.12,-35.1,planterMat);
 for(let i=0;i<3;i++){const shrub=sphere("ZORE front garden shrub",1.25,x-1.15+i*1.15,.85,-35.1,leafMat);shrub.scaling.set(.9,1,.9);}
 box("ZORE front bollard base",.42,.16,.42,x,.08,-30.4,frontOfficeDark);
 cylinder("ZORE front bollard",.16,.9,x,.58,-30.4,frontOfficeDark,16);
 box("ZORE front bollard light",.18,.12,.18,x,1.02,-30.4,frontOfficeCyan);
}
box("ZORE main entrance canopy soffit",17,.28,5.2,0,6.15,-30.05,frontOfficeDark);
box("ZORE main entrance canopy cyan reveal",16.6,.09,.12,0,6.0,-32.62,frontOfficeCyan);
for(const x of [-7.7,7.7]){box("ZORE entrance canopy support",.28,5.9,.28,x,3.15,-31.9,hqLight);box("ZORE entrance canopy footing",.72,.18,.72,x,.12,-31.9,frontOfficeStone);}
box("ZORE entrance door left leaf",2.05,3.25,.12,-1.08,1.68,-27.72,frontOfficeGlass);
box("ZORE entrance door right leaf",2.05,3.25,.12,1.08,1.68,-27.72,frontOfficeGlass);
for(const x of [-2.05,2.05]){box("ZORE entrance door vertical frame",.09,3.35,.16,x,1.68,-27.82,blackFrame);box("ZORE entrance door pull handle",.055,.82,.08,x*.52,1.62,-27.92,frontOfficeDark);}
box("ZORE entrance door top frame",4.2,.12,.18,0,3.36,-27.82,blackFrame);
const zoreFrontSignTexture=new DynamicTexture("ZORE main entrance illuminated sign",{width:1024,height:256},scene,false);
zoreFrontSignTexture.hasAlpha=true;
zoreFrontSignTexture.drawText("ZORE AI",null,174,"bold 132px Arial","#f4f7f5","rgba(25,34,37,0)",true,true);
const zoreFrontSignMat=new StandardMaterial("ZORE main entrance sign material",scene);
zoreFrontSignMat.diffuseTexture=zoreFrontSignTexture;zoreFrontSignMat.emissiveColor=new Color3(.32,.48,.5);zoreFrontSignMat.specularColor=Color3.Black();
const zoreFrontSign=MeshBuilder.CreatePlane("ZORE AI main entrance sign",{width:6.4,height:1.6},scene);
zoreFrontSign.position.set(0,4.65,-27.98);zoreFrontSign.material=zoreFrontSignMat;
box("ZORE entrance sign backing",7.2,1.9,.22,0,4.65,-27.78,frontOfficeDark);
box("ZORE lobby reception desk plinth",5.8,1.05,1.25,0,.55,-17.0,frontOfficeDark);
box("ZORE lobby reception oak counter",6.05,.16,1.38,0,1.12,-17.0,frontOfficeOak);
box("ZORE lobby reception cyan front inset",4.6,.42,.045,0,.66,-17.66,frontOfficeCyan);
box("ZORE lobby reception worktop",5.9,.10,1.42,0,1.24,-17.0,frontOfficeStone);
for(const x of [-2.4,2.4])box("ZORE lobby reception desk end panel",.12,.88,1.18,x,.62,-17.0,frontOfficeOak);
for(const x of [-6.2,6.2]){
 box("ZORE lobby waiting sofa base",3.5,.42,1.18,x,.38,-20.0,cafeFabric);
 box("ZORE lobby waiting sofa back",3.5,1.05,.28,x,.92,-20.48,cafeFabric);
 for(const sx of [-1.42,1.42])box("ZORE lobby waiting sofa arm",.34,.72,1.18,x+sx,.65,-20.0,frontOfficeOak);
 box("ZORE lobby side table top",1.15,.12,.9,x,.72,-17.75,frontOfficeStone);
 cylinder("ZORE lobby side table stem",.12,.62,x,.38,-17.75,frontOfficeDark,12);
}
for(const x of [-10.2,10.2]){box("ZORE lobby indoor planter",1.5,.48,1.5,x,.12,-15.1,planterMat);const plant=sphere("ZORE lobby indoor plant canopy",1.9,x,1.25,-15.1,leafMat);plant.scaling.y=1.25;}
box("ZORE lobby welcome feature plinth",1.8,.22,.9,0,.11,-22.4,frontOfficeStone);
box("ZORE lobby welcome feature cyan column",.18,2.1,.18,0,1.25,-22.4,frontOfficeCyan);


// Sembunyikan furnitur demo lama agar tidak menumpuk dengan 12 workstation baru.
for(const mesh of scene.meshes){if(/^(executive desk top|desk gold edge|desk pedestal|desk blotter|monitor body|monitor screen|monitor stand|chair base|chair post|chair seat|chair back|meeting table|meeting gold rim|meeting table support|meeting chair seat|meeting chair back|meeting chair stem|meeting divider|divider cap)$/i.test(mesh.name))mesh.setEnabled(false);}
// Individual locomotion profiles: role-based differences without duplicating the movement system.
const employeeMotionProfiles=[
 {style:"executive",speed:.62,cadence:5.3,stride:.34,arm:.42,knee:.48,pause:4.2,route:1.25},
 {style:"coordinator",speed:.78,cadence:6.1,stride:.40,arm:.62,knee:.58,pause:2.8,route:1.10},
 {style:"scripter",speed:.70,cadence:5.7,stride:.36,arm:.48,knee:.52,pause:3.8,route:.88},
 {style:"storyboard",speed:.66,cadence:5.4,stride:.34,arm:.55,knee:.46,pause:4.0,route:.92},
 {style:"character-artist",speed:.68,cadence:5.5,stride:.35,arm:.58,knee:.50,pause:3.9,route:.90},
 {style:"environment-artist",speed:.72,cadence:5.8,stride:.38,arm:.60,knee:.54,pause:3.5,route:1.15},
 {style:"creative-coder",speed:.74,cadence:6.0,stride:.39,arm:.46,knee:.56,pause:3.4,route:.95},
 {style:"qa-inspector",speed:.58,cadence:5.0,stride:.29,arm:.38,knee:.42,pause:5.0,route:.78},
 {style:"researcher",speed:.61,cadence:5.2,stride:.31,arm:.44,knee:.44,pause:4.8,route:.86},
 {style:"asset-artist",speed:.69,cadence:5.6,stride:.36,arm:.57,knee:.51,pause:3.8,route:.92},
 {style:"animator",speed:.82,cadence:6.5,stride:.43,arm:.68,knee:.64,pause:2.9,route:1.05},
 {style:"engineer",speed:.76,cadence:6.0,stride:.39,arm:.50,knee:.57,pause:3.6,route:1.0}
];
// Rute asimetris per karyawan: variasi bentuk, titik awal, dan arah lintasan.
function employeeRouteOffsets(idx,dx,dz){
 const patterns=[
  [[1,0],[1,1],[-1,1],[-1,0],[0,-.8]],
  [[0,1],[-1,1],[-1,-.45],[.45,-.8],[1,-.1]],
  [[-1,0],[-1,-1],[.35,-1],[1,.35],[.15,1]],
  [[.55,-1],[-.85,-1],[-1,.35],[.8,1],[1,.15]]
 ];
 let points=patterns[idx%patterns.length].map(([x,z])=>[x*dx,z*dz]);
 const shift=(idx*2)%points.length;
 points=points.slice(shift).concat(points.slice(0,shift));
 if(idx%2===1)points.reverse();
 return points;
}
function smoothEmployeeTurn(node,targetAngle,dt){
 const current=node.rotation.y;
 const diff=Math.atan2(Math.sin(targetAngle-current),Math.cos(targetAngle-current));
 node.rotation.y=current+diff*Math.min(1,dt*(3.2+(node.metadata?.turnRate||0)));
}
const employeeTemperaments=[
 {trait:"tenang dan berwibawa",pace:.82,focus:1.35,gesture:.55,social:.58},
 {trait:"proaktif dan komunikatif",pace:1.18,focus:.88,gesture:1.25,social:1.35},
 {trait:"analitis dan tekun",pace:.88,focus:1.32,gesture:.68,social:.72},
 {trait:"imajinatif dan ekspresif",pace:.94,focus:1.12,gesture:1.28,social:1.05},
 {trait:"kreatif dan detail",pace:.90,focus:1.22,gesture:1.10,social:.86},
 {trait:"observatif dan eksploratif",pace:1.02,focus:1.08,gesture:.92,social:1.0},
 {trait:"logis dan praktis",pace:1.06,focus:1.18,gesture:.72,social:.82},
 {trait:"teliti dan sistematis",pace:.76,focus:1.48,gesture:.62,social:.68},
 {trait:"penasaran dan reflektif",pace:.82,focus:1.38,gesture:.72,social:.78},
 {trait:"artistik dan sabar",pace:.86,focus:1.34,gesture:1.18,social:.82},
 {trait:"dinamis dan ekspresif",pace:1.22,focus:1.02,gesture:1.38,social:1.08},
 {trait:"presisi dan berorientasi solusi",pace:1.08,focus:1.3,gesture:.72,social:.76}
];
function employeeBehaviorFor(idx){
 const employee=gameEmployees.find(e=>Number(e.idx)===Number(idx));
 const task=gameTasks.find(t=>Number(t.employee_idx)===Number(idx)&&["in_progress","revision","submitted","queued","failed"].includes(t.status));
 const base=employeeTemperaments[idx]||employeeTemperaments[0],persona=String(employee?.persona||"").toLowerCase();
 const mind=gameMinds.find(m=>Number(m.employee_idx)===Number(idx))||{};
 const analytical=/analitis|analytical|logis|rasional|data|sistematis/.test(persona+" "+String(mind.core_identity||""));
 const expressive=/kreatif|kreativ|imajin|ekspres|artistik|komunikatif/.test(persona+" "+String(mind.initiative||""));
 const careful=/teliti|detail|presisi|sabar|quality|qa/.test(persona+" "+String(mind.current_goal||""));
 const status=task?.status||"available",focused=status==="in_progress"||status==="revision";
 const motivation=String(mind.motivation_state||"").toLowerCase(),initiative=String(mind.initiative||"").toLowerCase();
 const currentGoal=String(mind.current_goal||"").toLowerCase(),lastReflection=String(mind.last_reflection||"").toLowerCase();
 const intentText=[motivation,initiative,currentGoal,lastReflection,String(task?.title||"").toLowerCase()].join(" ");
 const thinking=/think|berpikir|analisis|reflect|menimbang|evaluasi|mengkaji/.test(intentText);
 const collaborating=/collab|diskusi|komunik|koordin|rekan|bantuan|masukan|review|sinkron|berbagi ide/.test(intentText);
 const waiting=status==="queued"||status==="submitted"||status==="failed"||/wait|menunggu|blocked|menanti/.test(intentText);
 const intentMode=waiting?"wait":collaborating?"collaborate":thinking?"think":focused?"focus":"explore";
 return {trait:base.trait,pace:base.pace*(analytical?.94:expressive?1.04:1),focus:base.focus*(careful?1.18:1),gesture:base.gesture*(expressive?1.18:1),social:base.social*(expressive?1.12:1),status,focused:focused||thinking,thinking,collaborating,motivation,initiative,currentGoal:mind.current_goal||"",lastReflection:mind.last_reflection||"",intentMode,taskTitle:task?.title||"",focusSeconds:Math.max(5,10*base.focus*(careful?1.22:1)),breakSeconds:Math.max(2,3.5/base.pace),waiting};
}
const generatedWalkers=[];
// Initialize persistence bindings before worker() creates characters and restores saved positions.
const EMPLOYEE_MOTION_STORAGE_KEY="zore.employee-motion.v2";
const motionSessionSeed=Math.floor(Date.now()/1000);
let lastEmployeeMotionSave=0;
const restoredMotionEmployees=new Set();
let persistedMotionCount=0,motionStorageStatus="menunggu";

function worker(x,z,shirt,turn=0){
 const slot=generatedWalkers.length,anchor=workstationAnchors[slot]||{x,z,seatZ:z+1.4,face:Math.PI},motion=employeeMotionProfiles[slot]||employeeMotionProfiles[0];
 const root=new TransformNode("employee "+(slot+1),scene);root.position.set(anchor.x,0,anchor.seatZ);root.rotation.y=anchor.face;
 const part=(name,w,h,d,px,py,pz,material,parent=root)=>{const m=MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene);m.position.set(px,py,pz);m.material=material;m.parent=parent;return m;};
 const body=MeshBuilder.CreateCapsule("employee body "+(slot+1),{height:1.28,radius:.30},scene);body.position.set(0,1.55,0);body.material=shirt;body.parent=root;
 const head=MeshBuilder.CreateSphere("employee head "+(slot+1),{diameter:.54,segments:16},scene);head.position.set(0,2.48,-.04);head.material=skin;head.parent=root;
 const hair=MeshBuilder.CreateSphere("employee hair "+(slot+1),{diameter:.56,segments:12,slice:.48},scene);hair.position.set(0,2.64,-.04);hair.material=dark;hair.parent=root;
 const legs=[],knees=[],arms=[],feet=[];
 for(const side of [-1,1]){
  const hip=new TransformNode("employee hip joint "+slot+" "+side,scene);hip.parent=root;hip.position.set(side*.17,1.02,0);legs.push(hip);
  const thigh=MeshBuilder.CreateCapsule("employee thigh "+slot+" "+side,{height:.72,radius:.12},scene);thigh.parent=hip;thigh.position.y=-.36;thigh.material=dark;
  const knee=new TransformNode("employee knee joint "+slot+" "+side,scene);knee.parent=hip;knee.position.y=-.70;knees.push(knee);
  const shin=MeshBuilder.CreateCapsule("employee shin "+slot+" "+side,{height:.66,radius:.095},scene);shin.parent=knee;shin.position.y=-.32;shin.material=dark;
  const foot=part("employee shoe",.22,.13,.38,0,-.68,.12,dark,knee);feet.push(foot);
  const shoulder=new TransformNode("employee shoulder joint "+slot+" "+side,scene);shoulder.parent=root;shoulder.position.set(side*.38,1.98,.02);arms.push(shoulder);
  const upper=MeshBuilder.CreateCapsule("employee upper arm "+slot+" "+side,{height:.62,radius:.10},scene);upper.parent=shoulder;upper.position.y=-.31;upper.material=shirt;
  const elbow=new TransformNode("employee elbow joint "+slot+" "+side,scene);elbow.parent=shoulder;elbow.position.y=-.60;
  const fore=MeshBuilder.CreateCapsule("employee forearm "+slot+" "+side,{height:.56,radius:.085},scene);fore.parent=elbow;fore.position.y=-.28;fore.material=skin;
 }
 // Patrol the usable studio floor, not just the immediate desk perimeter.
 const route=employeeRouteOffsets(slot,5.4*motion.route,5.8*motion.route).map(([ox,oz])=>new Vector3(anchor.x+ox,0,anchor.seatZ+oz));
 const routeIndex=slot%route.length;
 const walker={idx:slot,node:root,legs,knees,arms,feet,route,routeIndex,target:route[routeIndex],working:false,wait:.45+((slot*1.17)%3.1),speed:motion.speed,cadence:motion.cadence,strideAmount:motion.stride,armAmount:motion.arm,kneeAmount:motion.knee,routeScale:motion.route,style:motion.style,phase:slot*1.37,home:new Vector3(anchor.x,0,anchor.seatZ),behaviorMode:"roam",behaviorClock:((slot*1.73)%7),turnRate:(slot%4)*.28};generatedWalkers.push(walker);restoreEmployeeMotionState(walker,slot,walker.home);
 return root;
}
for(let i=0;i<12;i++){const a=workstationAnchors[i];worker(a.x,a.z,i%2?suit:green,Math.PI);}
const generatedWorkerMeshes=new Set(generatedWalkers.flatMap(w=>scene.meshes.filter(m=>m.parent===w.node)));
// Area rapat: meja panjang dan kursi menghadap meja.
box("meeting table",8,.22,2.2,0,1.35,5,wood);box("meeting gold rim",8.05,.05,2.24,0,1.49,5,gold);
for(const x of [-3,3])box("meeting table support",.35,1.25,1.5,x,.65,5,dark);
for(const x of [-3,-1.5,1.5,3])for(const z of [2.9,7.1]){box("meeting chair seat",1,.2,.95,x,.78,z,green);box("meeting chair back",1,1,.18,x,1.32,z+(z<5?-.38:.38),green);cylinder("meeting chair stem",.12,.55,x,.38,z,dark);}
box("meeting divider",.18,2.4,9,-10,1.2,1,wood);box("divider cap",.28,.12,9,-10,2.45,1,gold);
// Lighting fixtures and columns.
for(const x of [-10,0,10]){cylinder("gold column",.16,7,x,3.5,-8,gold,16);cylinder("column base",.42,.16,x,.12,-8,wood,20);}
for(const x of [-8,0,8]){const fixture=box("ceiling light",3,.08,.55,x,7.5,-2,gold);const diffuser=box("light diffuser",2.7,.04,.42,x,7.43,-2,floorLine);diffuser.material.emissiveColor=new Color3(.24,.29,.34);fixture.material.emissiveColor=new Color3(.12,.09,.04);}

/* ZORE PREMIUM CAMPUS EXPANSION — roads, residences, landscape and six connected zones.
   Kept outside the existing HQ footprint (x ±39, z ±30); no employee/DB/AI objects are replaced. */
const campusExpansionRoot=new TransformNode("ZORE premium campus expansion",scene);
const campusZoneRoots={};
for(const id of ["B-arrival","C-residential","D-garden","E-parking","F-future"]){
 campusZoneRoots[id]=new TransformNode("ZORE campus zone "+id,scene);
 campusZoneRoots[id].parent=campusExpansionRoot;
}
const campusRoadMat=mat("campus asphalt fine aggregate","#343a3b",.92,.015);
const campusRoadEdgeMat=mat("campus asphalt edge","#252b2d",.96,.01);
const campusLaneWhite=mat("campus road marking white","#f1eee5",.48,.02);
const campusLaneYellow=mat("campus road marking amber","#e2b64f",.52,.02);
const campusSidewalkMat=mat("campus sidewalk warm concrete","#b9b6ae",.88,.01);
const campusCurbMat=mat("campus curb pale granite","#d5d0c5",.78,.01);
const campusGrassMat=mat("campus lawn varied green","#547b55",.98,0);
 // Continuous landscape surrounds the existing HQ footprint without covering its foundation.
 // Four terrain strips preserve the HQ's existing floor datum while grounding the campus expansion.
 const campusTerrainMat=mat("continuous campus landscape turf","#587b58",.98,0);
 const campusTerrainRoot=campusZoneRoots["B-arrival"];
 campusBox("campus terrain north",320,.12,100,30,-.12,-80,campusTerrainMat,campusTerrainRoot);
 campusBox("campus terrain south",320,.12,180,30,-.12,120,campusTerrainMat,campusTerrainRoot);
 campusBox("campus terrain west",80,.12,60,-79,-.12,0,campusTerrainMat,campusTerrainRoot);
 campusBox("campus terrain east",150,.12,60,115,-.12,0,campusTerrainMat,campusTerrainRoot);
const campusSoilMat=mat("campus planting soil","#4a3b2d",1,0);
const campusHouseWall=[mat("residence warm sand render","#d5c2a5",.88),mat("residence muted sage render","#9aa58d",.9),mat("residence light concrete render","#b9b7ae",.9),mat("residence warm ivory render","#e2d7c4",.88),mat("residence slate render","#78858a",.86),mat("residence pale terracotta render","#c6a18b",.9)];
const campusRoofMat=[mat("residence charcoal standing seam roof","#353d42",.5,.24),mat("residence graphite roof tile","#4a4d4b",.76,.06),mat("residence warm clay roof tile","#985f48",.8,.02)];
const campusTimber=mat("residence exterior timber","#8d6244",.62,.01);
const campusWindow=mat("residence insulated blue glass","#71969a",.16,.2);
campusWindow.alpha=.68;campusWindow.transparencyMode=PBRMaterial.PBRMATERIAL_ALPHABLEND;campusWindow.backFaceCulling=false;
const campusFrame=mat("residence dark aluminium frames","#30383b",.38,.48);
const campusStone=mat("residence stone paving","#a9a397",.84,.02);
const campusMetal=mat("campus street furniture metal","#30383c",.42,.42);
const campusLampGlow=mat("campus warm lamp diffuser","#ffe0a7",.32,.05);campusLampGlow.emissiveColor=new Color3(.8,.55,.25);
const campusCyan=mat("ZORE campus cyan signage","#4ab8c0",.3,.32);
function campusBox(name,w,h,d,x,y,z,material,parent,rotationY=0){
 const m=MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene);
 m.position.set(x,y,z);m.rotation.y=rotationY;m.material=material;m.parent=parent;return m;
}
function campusCylinder(name,diam,height,x,y,z,material,parent,tess=16){
 const m=MeshBuilder.CreateCylinder(name,{diameter:diam,height,tessellation:tess},scene);
 m.position.set(x,y,z);m.material=material;m.parent=parent;return m;
}
function campusRoad(name,x,z,w,d,rotation=0){
 const node=new TransformNode("road segment "+name,scene);node.parent=campusZoneRoots["B-arrival"];
 const asphalt=campusBox(name+" asphalt",w,.12,d,x,.02,z,campusRoadMat,node,rotation);
 asphalt.receiveShadows=true;
 campusBox(name+" left curb",w,.22,.32,x,.10,z-d/2-.16,campusCurbMat,node,rotation);
 campusBox(name+" right curb",w,.22,.32,x,.10,z+d/2+.16,campusCurbMat,node,rotation);
 campusBox(name+" left sidewalk",w,.12,1.65,x,.16,z-d/2-1.08,campusSidewalkMat,node,rotation);
 campusBox(name+" right sidewalk",w,.12,1.65,x,.16,z+d/2+1.08,campusSidewalkMat,node,rotation);
 return node;
}
// Main boulevard and a connected residential loop. All road slabs sit at the same ground datum.
campusRoad("main two-way boulevard",30,-49,154,10);
campusRoad("residential east-west connector",88,1,92,8);
campusRoad("future expansion north-south connector",132,48,8,86);
campusRoad("future expansion access boulevard",68,91,128,8);
campusRoad("north residential branch 01",60,-41.5,6,15);
campusRoad("north residential branch 02",83,-41.5,6,15);
campusRoad("north residential branch 03",106,-41.5,6,15);
campusRoad("south residential branch 01",60,11.5,6,13);
campusRoad("south residential branch 02",83,11.5,6,13);
campusRoad("south residential branch 03",106,11.5,6,13);
campusRoad("residential north-south spine",132,-23,8,56);
campusRoad("HQ arrival access",0,-40.5,10,17);
campusRoad("parking access spur",-75.5,-34,19,8);
campusRoad("garden pedestrian access",-50,34,24,7);
for(let x=-43;x<=103;x+=8){
 campusBox("main road broken white lane marking",3.1,.025,.16,x,.095,-49,campusLaneWhite,campusZoneRoots["B-arrival"]);
}
campusBox("main boulevard double yellow centerline",154,.028,.10,30,.098,-49,campusLaneYellow,campusZoneRoots["B-arrival"]);
for(let z=-24;z<=24;z+=8)campusBox("residential road broken lane marking",.14,.025,2.8,88,.095,z,campusLaneWhite,campusZoneRoots["B-arrival"]);
function campusCrossing(x,z,orientation="x"){
 for(let i=0;i<7;i++){
  const px=x+(orientation==="x"?(i-3)*.72:0),pz=z+(orientation==="z"?(i-3)*.72:0);
  campusBox("zebra crossing white stripe",orientation==="x"?.48:4.2,.035,orientation==="x"?4.2:.48,px,.105,pz,campusLaneWhite,campusZoneRoots["B-arrival"]);
 }
}
campusCrossing(0,-49,"x");campusCrossing(88,1,"z");
function campusStreetLamp(x,z,scale=1){
 const root=new TransformNode("campus street lamp",scene);root.parent=campusZoneRoots["B-arrival"];root.position.set(x,0,z);
 campusCylinder("street lamp footing",.48,.18,0,.16,0,campusMetal,root);
 campusCylinder("street lamp post",.16,5.4,0,2.9,0,campusMetal,root);
 campusBox("street lamp arm",1.35,.12,.12,.56,5.45,0,campusMetal,root,-.12);
 campusBox("street lamp LED housing",.68,.14,.36,1.12,5.38,0,campusMetal,root,-.12);
 campusBox("street lamp warm LED diffuser",.54,.035,.25,1.12,5.29,0,campusLampGlow,root,-.12);
 root.scaling.setAll(scale);
 return root;
}
for(const [x,z] of [[-38,-49],[-18,-49],[18,-49],[38,-49],[58,-49],[78,-49],[98,-49],[118,-49],[138,-49],[48,1],[68,1],[88,1],[108,1],[128,1],[132,-43],[132,-23],[132,-3]])campusStreetLamp(x,z,x%2===0?1:.94);
// Gate, security portal, signage and a legible vehicle entrance.
const gateRoot=new TransformNode("ZORE campus entrance gate",scene);gateRoot.parent=campusZoneRoots["B-arrival"];
campusBox("gate left stone pier",1.5,5.2,1.5,-7,2.6,-54,campusStone,gateRoot);
campusBox("gate right stone pier",1.5,5.2,1.5,7,2.6,-54,campusStone,gateRoot);
campusBox("gate overhead charcoal beam",15,.65,1.1,0,5.05,-54,campusMetal,gateRoot);
campusBox("gate cyan fascia",10,.09,.12,0,5.02,-53.42,campusCyan,gateRoot);
campusBox("ZORE AI gate sign",7.2,.9,.16,0,4.35,-53.35,campusMetal,gateRoot);
campusBox("gate barrier arm",.16,.18,7.2,5.1,1.15,-52,campusLaneWhite,gateRoot,.08);
campusBox("security booth base",3.2,2.4,2.6,10,1.2,-57,campusHouseWall[2],gateRoot);
campusBox("security booth glass front",2.4,1.2,.08,10,1.55,-55.65,campusWindow,gateRoot);
campusBox("security booth roof",3.5,.22,2.9,10,2.48,-57,campusMetal,gateRoot);
// Parking lot: bounded stalls, accessible aisle and low landscape separators.
const parkingRoot=campusZoneRoots["E-parking"];
campusBox("parking asphalt lot",31,.12,25,-54,.0,-34,campusRoadMat,parkingRoot);
campusBox("parking north curb",31,.20,.28,-54,.1,-46.6,campusCurbMat,parkingRoot);
campusBox("parking south curb",31,.20,.28,-54,.1,-21.4,campusCurbMat,parkingRoot);
for(let i=0;i<9;i++){
 const x=-68+i*3.5;
 campusBox("parking bay divider",.09,.025,10.2,x,.085,-34,campusLaneWhite,parkingRoot);
}
campusBox("parking accessible bay marking",3.1,.03,.12,-65,.09,-34,campusLaneWhite,parkingRoot);
// Six distinct residential plots, each with a unique silhouette and material palette.
const houseSpecs=[
 {id:"01",name:"Rumah Modern Dua Lantai",x:60,z:-24,w:14,d:12,floors:2,wall:0,roof:0,style:"two"},
 {id:"02",name:"Rumah Minimalis Satu Lantai",x:83,z:-24,w:14,d:12,floors:1,wall:1,roof:1,style:"minimal"},
 {id:"03",name:"Rumah Modern Balkon",x:106,z:-24,w:14,d:12,floors:2,wall:2,roof:0,style:"balcony"},
 {id:"04",name:"Rumah dengan Taman Depan",x:60,z:25,w:14,d:12,floors:1,wall:3,roof:2,style:"garden"},
 {id:"05",name:"Rumah Modern Garasi",x:83,z:25,w:15,d:13,floors:2,wall:4,roof:0,style:"garage"},
 {id:"06",name:"Rumah Kontemporer Besar",x:108,z:25,w:17,d:14,floors:2,wall:5,roof:1,style:"large"}
];
const residenceRoot=campusZoneRoots["C-residential"];
function makeResidence(spec){
 const root=new TransformNode("residence "+spec.id+" "+spec.name,scene);root.parent=residenceRoot;root.position.set(spec.x,0,spec.z);
 const {w,d,floors,style}=spec,wallMat=campusHouseWall[spec.wall],roofMat=campusRoofMat[spec.roof],front=-d/2;
 // Plot, foundation, lawn and low boundary walls.
 campusBox(spec.name+" plot lawn",w+5,.12,d+7,0,-.05,0,campusGrassMat,root);
 campusBox(spec.name+" stone foundation",w,.48,d,0,.24,0,campusStone,root);
 campusBox(spec.name+" ground floor walls",w,3.1,d,0,2.02,0,wallMat,root);
 if(floors===2){
  campusBox(spec.name+" upper floor volume",w*.84,2.8,d*.78,-.35,4.88,-.15,wallMat,root);
  campusBox(spec.name+" upper floor slab",w*.9,.22,d*.84,-.35,3.55,-.15,campusStone,root);
 }
 // Distinct roof geometry: low-profile flat roof or two pitched planes.
 if(style==="minimal"||style==="garden"){
  campusBox(spec.name+" broad flat roof",w+1.0,.34,d+1.0,0,3.72,0,roofMat,root);
  campusBox(spec.name+" roof parapet front",w+1,.52,.22,0,4.05,front-.42,wallMat,root);
 }else{
  const roofY=floors===2?6.45:3.85,roofW=w+1.5,roofD=d+1.5;
  const left=campusBox(spec.name+" pitched roof left",roofW*.53,.24,roofD, -roofW*.235,roofY,0,roofMat,root,-.34);
  const right=campusBox(spec.name+" pitched roof right",roofW*.53,.24,roofD,roofW*.235,roofY,0,roofMat,root,.34);
  campusBox(spec.name+" roof ridge cap",.28,.28,roofD+.15,0,roofY+.55,0,campusFrame,root);
  left.rotation.z=.34;right.rotation.z=-.34;left.receiveShadows=true;right.receiveShadows=true;
 }
 // Windows and frames on the street-facing facade.
 const frontY=floors===2?2.2:1.95;
 for(const [wx,wy,ww,wh] of [[-w*.28,frontY,2.25,1.35],[w*.28,frontY,2.25,1.35]]){
  campusBox(spec.name+" window frame",ww+.18,wh+.18,.12,wx,wy,front-.08,campusFrame,root);
  campusBox(spec.name+" glazing",ww,wh,.06,wx,wy,front-.16,campusWindow,root);
  campusBox(spec.name+" window sill",ww+.34,.12,.22,wx,wy-wh/2-.12,front-.12,campusStone,root);
  campusBox(spec.name+" window lintel",ww+.3,.12,.18,wx,wy+wh/2+.10,front-.12,campusStone,root);
  campusBox(spec.name+" window mullion",.07,wh,.07,wx,wy,front-.21,campusFrame,root);
 }
 // Entrance door, porch, canopy and two entry steps.
 campusBox(spec.name+" front door frame",1.35,2.35,.16,0,1.55,front-.12,campusTimber,root);
 campusBox(spec.name+" front door leaf",1.08,2.12,.08,0,1.52,front-.22,campusFrame,root);
 campusBox(spec.name+" door glass",.48,1.3,.025,0,1.7,front-.27,campusWindow,root);
 campusCylinder(spec.name+" door handle",.07,.28,.38,1.5,front-.34,campusMetal,root,12);
 campusBox(spec.name+" front porch",4.6,.18,2.2,0,.42,front-1.05,campusStone,root);
 campusBox(spec.name+" porch canopy",5.1,.18,2.3,0,3.05,front-1.0,roofMat,root);
 for(const px of [-2,2])campusBox(spec.name+" porch column",.18,2.5,.18,px,1.75,front-1.85,campusFrame,root);
 for(let step=0;step<2;step++)campusBox(spec.name+" entry step",3.1,.16,.42,0,.16+step*.15,front-2.15+step*.35,campusStone,root);
 // Side elevation windows.
 for(const side of [-1,1]){
  campusBox(spec.name+" side window frame",.12,1.15,2.1,side*(w/2+.07),2.0,1.4,campusFrame,root);
  campusBox(spec.name+" side glazing",.06,.98,1.85,side*(w/2+.14),2.0,1.4,campusWindow,root);
 }
 // Style-specific articulation so the six silhouettes are not clones.
 if(style==="two"){
  campusBox("two-storey residence timber screen",3.5,2.4,.12,-w*.29,4.9,front-.2,campusTimber,root);
  for(let i=0;i<7;i++)campusBox("two-storey residence screen slat",.07,2.25,.08,-w*.43+i*.48,4.9,front-.29,campusFrame,root);
 }else if(style==="balcony"){
  campusBox("balcony slab",5.4,.22,1.65,1.8,3.75,front-.85,campusStone,root);
  campusBox("balcony glass balustrade",5.3,.9,.08,1.8,4.3,front-1.58,campusWindow,root);
  for(let i=0;i<7;i++)campusBox("balcony railing post",.06,.96,.10,-.8+i*.86,4.3,front-1.58,campusFrame,root);
 }else if(style==="garden"){
  campusBox("garden house timber pergola",5.4,.16,2.4,3.8,2.85,front-1.2,campusTimber,root);
  for(let i=0;i<6;i++)campusBox("garden house pergola slat",.10,.12,2.4,1.45+i*.9,2.95,front-1.2,campusFrame,root);
 }else if(style==="garage"){
  campusBox("garage annex",5.2,2.8,5.8,-w*.27,1.65,d*.23,campusHouseWall[4],root);
  campusBox("garage door",4.55,2.3,.12,-w*.27,1.55,d*.23-2.96,campusFrame,root);
  for(let i=0;i<5;i++)campusBox("garage door rib",4.4,.045,.05,-w*.27,.65+i*.4,d*.23-3.04,campusStone,root);
 }else if(style==="large"){
  campusBox("large residence cantilever upper wing",w*.72,.24,d*.65,w*.14,6.35,-.2,campusFrame,root);
  campusBox("large residence panoramic glass",w*.54,1.55,.07,w*.12,5.1,front-.18,campusWindow,root);
  campusBox("large residence stone chimney",1.3,3.4,1.4,w*.31,5.25,d*.28,campusStone,root);
 }
 // Boundary fence, gate, driveway, garden beds and outdoor fixtures.
 for(const side of [-1,1]){
  campusBox(spec.name+" boundary side wall",.22,.8,d+5,side*(w/2+2.2),.4,0,campusStone,root);
  for(let z=-d/2;z<=d/2;z+=2.3)campusBox(spec.name+" fence vertical picket",.055,1.1,.055,side*(w/2+2.2),.9,z,campusFrame,root);
 }
 campusBox(spec.name+" rear boundary",w+4.4,.8,.22,0,.4,d/2+2.5,campusStone,root);
 campusBox(spec.name+" front garden bed",w*.72,.18,1.0,0,.12,front-3.3,campusSoilMat,root);
 campusBox(spec.name+" driveway paving",4.2,.12,4.2,w*.28,.02,front-4.4,campusStone,root);
 for(const px of [-w*.34,w*.34]){
  campusCylinder(spec.name+" garden shrub",.85,.72,px,.48,front-3.35,campusGrassMat,root,12);
  campusCylinder(spec.name+" exterior bollard",.16,.9,px,.55,front-1.7,campusMetal,root,12);
  campusBox(spec.name+" warm exterior lantern",.22,.22,.22,px,1.08,front-1.7,campusLampGlow,root);
 }
 campusBox(spec.name+" house name plaque",3.2,.55,.12,0,2.9,front-.2,campusFrame,root);
 return root;
}
const residenceRoots=houseSpecs.map(makeResidence);
// Landscape garden and future development reserve are defined as usable parcels, not empty voids.
const gardenRoot=campusZoneRoots["D-garden"];
campusBox("ZORE community garden lawn",32,.12,28,-53,.0,35,campusGrassMat,gardenRoot);
campusBox("garden central paved plaza",11,.12,9,-53,.08,35,campusSidewalkMat,gardenRoot);
for(const [x,z] of [[-65,25],[-57,25],[-49,25],[-65,45],[-57,45],[-49,45],[-68,35],[-38,35]]){
 campusCylinder("garden tree trunk",.42,3.3,x,1.65,z,campusTimber,gardenRoot,12);
 const crown=MeshBuilder.CreateSphere("garden tree crown",{diameter:3.8,segments:10},scene);crown.position.set(x,4,z);crown.material=campusGrassMat;crown.parent=gardenRoot;
}
for(let i=0;i<5;i++){
 campusBox("garden timber bench seat",2.0,.16,.58,-57+i*2.1, .62,35,campusTimber,gardenRoot);
 campusBox("garden bench back",2.0,.72,.12,-57+i*2.1,1.0,35.28,campusFrame,gardenRoot);
}
campusBox("future expansion parcel lawn",42,.12,34,4,.0,91,campusGrassMat,campusZoneRoots["F-future"]);
campusBox("future expansion access paving",42,.10,5,4,.08,72,campusSidewalkMat,campusZoneRoots["F-future"]);
campusBox("future zone information sign",9,2.8,.24,4,1.45,73,campusFrame,campusZoneRoots["F-future"]);
campusBox("future zone cyan header",8.4,.12,.08,4,2.55,72.85,campusCyan,campusZoneRoots["F-future"]);
// Zone identity pylons: visible wayfinding for arrival, homes, garden and parking.
function campusSign(name,x,z,labelMaterial){
 const node=new TransformNode("campus zone sign "+name,scene);node.parent=campusZoneRoots["B-arrival"];
 campusBox(name+" sign footing",1.2,.25,.9,x,.14,z,campusStone,node);
 campusBox(name+" sign post",.16,2.2,.16,x,1.3,z,campusMetal,node);
 campusBox(name+" sign face",3.6,1.1,.18,x,2.65,z,labelMaterial,node);
 campusBox(name+" sign cyan stripe",3.3,.07,.08,x,2.18,z-.11,campusCyan,node);
}
campusSign("ZONA A KANTOR ZORE",0,-34,campusFrame);
campusSign("ZONA C RESIDENSIAL",91,10,campusFrame);
campusSign("ZONA D TAMAN",-53,19,campusFrame);
campusSign("ZONA E PARKIR",-54,-20,campusFrame);
campusSign("ZONA F EKSPANSI",4,68,campusFrame);
// Share tree and streetlight geometry through Babylon instances for repeated campus props.
const campusTreeMaster=MeshBuilder.CreateSphere("campus instanced tree canopy master",{diameter:3.4,segments:10},scene);
campusTreeMaster.material=campusGrassMat;campusTreeMaster.isVisible=false;
for(const [x,z,s] of [[48,-42,1],[54,-8,.9],[73,-42,1.1],[96,-42,.95],[116,-42,1.05],[48,18,.95],[73,18,1.1],[96,18,.9],[118,18,1.05],[145,-12,1.1],[145,15,.95],[-38,-60,.9],[0,-62,1],[38,-62,.9]]){
 const tree=campusTreeMaster.createInstance("campus tree instance");tree.position.set(x,2.1*s,z);tree.scaling.setAll(s);tree.parent=campusExpansionRoot;
}
window.__zoreOfficeDiagnostics={...(window.__zoreOfficeDiagnostics||{}),campusExpansion:{zones:6,residences:residenceRoots.length,roads:14,roadSegments:14,gate:true,parking:true,garden:true,instancedTrees:14,geometry:"procedural Babylon.js"}};

const generatedOfficeMeshes=new Set(scene.meshes);
let importedOfficeRoot=null;
let importedAnimationGroups=[];
let importedWalkers=[];
let importedWalkClip=null;
let importedWorkClip=null;
let importedIdleClips=[];
let importedCharacterClips=[];
let lastMovementTick=0;
function restoreEmployeeMotionState(walker,idx,home){
 try{
  const raw=localStorage.getItem(EMPLOYEE_MOTION_STORAGE_KEY),all=JSON.parse(raw||"{}"),v=all[String(idx)];
  if(!v||!Number.isFinite(v.x)||!Number.isFinite(v.z)||Math.hypot(v.x-home.x,v.z-home.z)>250)return;
  // Save and restore in the same local coordinate space used by advance() and route waypoints.
  walker.node.position.set(v.x,Number.isFinite(v.y)?v.y:home.y,v.z);
  if(Number.isFinite(v.rotationY))walker.node.rotation.y=v.rotationY;
  if(["roam","return","work","travel","social","respond"].includes(v.behaviorMode))walker.behaviorMode=v.behaviorMode==="return"?"travel":v.behaviorMode;
  if(Number.isFinite(v.behaviorClock))walker.behaviorClock=Math.max(0,Math.min(v.behaviorClock,120));
  if(Number.isFinite(v.routeIndex)&&walker.route?.length)walker.routeIndex=((v.routeIndex%walker.route.length)+walker.route.length)%walker.route.length;
  else if(Number.isFinite(v.officeRouteIndex)&&walker.route?.length)walker.routeIndex=((v.officeRouteIndex%walker.route.length)+walker.route.length)%walker.route.length;
  if(Number.isFinite(v.targetX)&&Number.isFinite(v.targetZ))walker.target=new Vector3(v.targetX,home.y,v.targetZ);
  if(Number.isFinite(v.socialCooldownRemaining))walker.socialCooldownUntil=(performance.now()/1000)+Math.max(0,Math.min(v.socialCooldownRemaining,86400));
  if(Number.isFinite(v.roamDuration))walker.roamDuration=Math.max(1,Math.min(v.roamDuration,60));
  if(typeof v.destinationZone==="string"&&["creative","studio3d","engineering","research","executive"].includes(v.destinationZone))walker.destinationZone=v.destinationZone;
  if(typeof v.lastVisitedZone==="string"&&["creative","studio3d","engineering","research","executive"].includes(v.lastVisitedZone))walker.lastVisitedZone=v.lastVisitedZone;
  if(Number.isFinite(v.workDuration))walker.workDuration=Math.max(1,Math.min(v.workDuration,60));
  restoredMotionEmployees.add(Number(idx));motionStorageStatus="data posisi ditemukan";
 }catch(error){motionStorageStatus="gagal membaca penyimpanan";console.warn("ZORE: posisi karyawan tidak dapat dipulihkan",idx,error);}
}
function persistEmployeeMotionState(now){
 if(now-lastEmployeeMotionSave<2)return;lastEmployeeMotionSave=now;
 try{
  const all={},byIdx=new Map();
  for(const w of generatedWalkers)if(Number.isInteger(w.idx))byIdx.set(w.idx,w);
  // Prefer the visible GLB character over its hidden procedural fallback.
  for(const w of importedWalkers)if(Number.isInteger(w.idx))byIdx.set(w.idx,w);
  for(const [idx,w] of byIdx){
   if(idx<0||idx>11||!w.node?.position)continue;
   const p=w.node.position,t=w.target;
   all[String(idx)]={x:p.x,y:p.y,z:p.z,rotationY:w.node.rotation.y,behaviorMode:w.behaviorMode,behaviorClock:w.behaviorClock,routeIndex:w.routeIndex,targetX:t?.x,targetZ:t?.z,destinationZone:w.destinationZone,lastVisitedZone:w.lastVisitedZone,roamDuration:w.roamDuration,workDuration:w.workDuration,socialCooldownRemaining:Math.max(0,(w.socialCooldownUntil||0)-now)};
  }
  localStorage.setItem(EMPLOYEE_MOTION_STORAGE_KEY,JSON.stringify(all));
  persistedMotionCount=Object.keys(all).length;motionStorageStatus="penyimpanan berhasil";
 }catch(error){motionStorageStatus="penyimpanan gagal";console.warn("ZORE: gagal menyimpan posisi karyawan",error);}
}
// Flush motion immediately on tab close or backgrounding instead of waiting for autosave.
const flushEmployeeMotionState=()=>{try{lastEmployeeMotionSave=-Infinity;persistEmployeeMotionState(performance.now()/1000);}catch(error){console.warn("ZORE: gagal menyimpan posisi saat kantor ditutup",error);}};
window.addEventListener("pagehide",flushEmployeeMotionState);
window.addEventListener("beforeunload",flushEmployeeMotionState);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")flushEmployeeMotionState();});
const characterNodePattern=/(employee|karyawan|character|char|staff|agent|worker|person|npc)[_\\s-]*\\d{1,2}$/i;
function setupImportedCharacterMovement(result,boundsMin,boundsMax){
 importedWalkers=[];importedWalkClip=null;importedWorkClip=null;importedIdleClips=[];importedCharacterClips=[];
 const nodes=[...(result.transformNodes||[]),...(result.meshes||[])];
 // Detect character roots using names and employee metadata, including names without numeric suffixes.
 const named=nodes.filter(node=>{
  if(!node||!node.position)return false;
  const name=String(node.name||""),meta=node.metadata||{};
  return characterNodePattern.test(name)||meta.employeeIdx!==undefined||meta.employee_idx!==undefined||
    /(?:employee|karyawan|character|staff|agent|worker|npc)/i.test(name);
 });
 const candidates=named.filter(node=>{
  let parent=node.parent;
  while(parent){
   if(named.includes(parent))return false;
   parent=parent.parent;
  }
  return true;
 });
 const used=new Set();
 for(const node of candidates){
  const meta=node.metadata||{};
  const raw=meta.employeeIdx??meta.employee_idx;
  const match=String(node.name||"").match(/(?:employee|karyawan|character|char|staff|agent|worker|person|npc)[_\s-]*(\d{1,2})/i);
  let idx=Number.isInteger(Number(raw))?Number(raw):(match?Number(match[1])-1:importedWalkers.length);
  if(idx<0||idx>11||used.has(idx)){
   // Duplicate or out-of-range GLB character roots must not remain visible.
   try{node.setEnabled(false);}catch{}
   continue;
  }
  used.add(idx);
  const slot=idx,anchor=workstationAnchors[slot];
  // Anchor the imported character first, then build a larger route around that real studio location.
  if(anchor){
   try{node.setAbsolutePosition(new Vector3(anchor.x,0,anchor.seatZ));node.rotation.y=0;}catch{}
  }
  const origin=node.position.clone();
  const margin=Math.min(1.6,Math.max(.35,(boundsMax.x-boundsMin.x)*.035),(boundsMax.z-boundsMin.z)*.035);
  const minX=boundsMin.x+margin,maxX=boundsMax.x-margin,minZ=boundsMin.z+margin,maxZ=boundsMax.z-margin;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const dx=Math.min(6.2,Math.max(3.8,(maxX-minX)*.12)),dz=Math.min(6.4,Math.max(3.8,(maxZ-minZ)*.12));
  const points=employeeRouteOffsets(idx,dx,dz);
  const route=points.map(([x,z])=>new Vector3(clamp(origin.x+x,minX,maxX),origin.y,clamp(origin.z+z,minZ,maxZ)));
  const routeIndex=(idx*2)%route.length;
  const walker={node,origin,target:route[routeIndex],route,routeIndex,speed:(employeeMotionProfiles[idx]?.speed||.68)*(.68+(idx%4)*.085),wait:.55+((idx*1.31)%3.6),idx,style:employeeMotionProfiles[idx]?.style||"general",working:false,turnRate:(idx%4)*.35,behaviorMode:"roam",behaviorClock:((idx*1.91)%8)};importedWalkers.push(walker);restoreEmployeeMotionState(walker,idx,origin);
 }
 importedAnimationGroups=result.animationGroups||[];
 for(const group of importedAnimationGroups){try{group.stop();}catch{}}
 const belongsToWalker=(target,walker)=>{
  let current=target;
  if(current&&typeof current.getTransformNode==="function"){try{current=current.getTransformNode()||current;}catch{}}
  while(current){if(current===walker.node)return true;current=current.parent;}
  return false;
 };
 const cloneForWalker=(source,walker)=>{
  if(!source)return null;
  const clip=new AnimationGroup(source.name+"-employee-"+walker.idx,scene);
  let count=0;
  for(const item of source.targetedAnimations||[]){
   if(belongsToWalker(item.target,walker)){clip.addTargetedAnimation(item.animation,item.target);count++;}
  }
  if(!count){clip.dispose();return null;}
  clip.speedRatio=1;
  return clip;
 };
 for(const walker of importedWalkers){
  const scoped=importedAnimationGroups.map(source=>({source,clip:cloneForWalker(source,walker)})).filter(item=>item.clip);
  walker.clips=scoped;
  const walkSource=importedAnimationGroups.find(g=>/walk|locomotion|move/i.test(g.name||""))||null;
  const workSource=importedAnimationGroups.find(g=>/sit|sitting|typing|working|computer|desk/i.test(g.name||""))||null;
  const idleSources=importedAnimationGroups.filter(g=>/idle|stand|rest/i.test(g.name||""));
  walker.walkClip=scoped.find(item=>/walk|locomotion|move/i.test(item.source.name||""))?.clip||walkSource;
  walker.workClip=scoped.find(item=>/sit|sitting|typing|working|computer|desk/i.test(item.source.name||""))?.clip||workSource;
  walker.idleClips=scoped.filter(item=>/idle|stand|rest/i.test(item.source.name||"")).map(item=>item.clip);
  if(!walker.idleClips.length)walker.idleClips=idleSources;
  // Never start a sitting/typing clip at an arbitrary campus position. Employees
  // spawn standing; work animation is enabled only after reaching a real workstation.
  const initial=walker.idleClips[0]||null;
  const profile=employeeMotionProfiles[walker.idx]||employeeMotionProfiles[0];
  if(walker.walkClip&&walker.walkClip!==walkSource)walker.walkClip.speedRatio=Math.max(.75,Math.min(1.3,(profile.cadence||5.8)/5.8));
  if(initial){try{initial.start(true);}catch(error){console.warn("Animasi karyawan gagal",walker.idx,error);}}
  // A distinct cadence and subtle body lean reinforce each employee's role profile.
  walker.phase=walker.idx*.83;walker.cadence=employeeMotionProfiles[walker.idx]?.cadence||5.6;
  walker.lean=walker.idx%2===0?1:-1;
 }
 importedWalkClip=null;importedWorkClip=null;importedIdleClips=[];
 lastMovementTick=performance.now()/1000;
 console.info("ZORE character movement setup",{walkers:importedWalkers.length,animationGroups:importedAnimationGroups.map(g=>g.name),individualClips:importedWalkers.map(w=>({idx:w.idx,walk:!!w.walkClip,work:!!w.workClip,idle:w.idleClips?.length||0}))});
}
function applyWorkstationIntegration(result){
 const occupied=new Set(importedWalkers.map(w=>Number(w.idx)));
 const characterRoots=importedWalkers.map(w=>w.node);
 // Keep only character hierarchies from the imported campus package. The procedural
 // office is the canonical workstation layout, so GLB desks/floors cannot drift from anchors.
 for(const mesh of result.meshes||[]){
  if(!mesh||typeof mesh.getTotalVertices!=="function"||mesh.getTotalVertices()===0)continue;
  let parent=mesh,belongsToEmployee=false;
  while(parent){
   if(characterRoots.includes(parent)){belongsToEmployee=true;break;}
   parent=parent.parent;
  }
  if(!belongsToEmployee)mesh.setEnabled(false);
 }
 // Preserve the procedural office and show a seated fallback only for vacant employee slots.
 for(const mesh of generatedOfficeMeshes){
  if(!generatedWorkerMeshes.has(mesh)){mesh.setEnabled(true);continue;}
  const slot=generatedWalkers.findIndex(w=>w.node===mesh.parent);
  mesh.setEnabled(slot>=0&&!occupied.has(slot));
 }
 for(let slot=0;slot<generatedWalkers.length;slot++){
  generatedWalkers[slot].node.setEnabled(!occupied.has(slot));
 }
 console.info("ZORE workstation integration",{glbEmployees:occupied.size,proceduralEmployees:12-occupied.size,workstations:12,unmatchedSlots:[...Array(12).keys()].filter(i=>!occupied.has(i))});
}
function updateImportedCharacterMovement(now){
 const dt=Math.min(.05,Math.max(0,now-lastMovementTick));lastMovementTick=now;
 const randomFor=(idx,base,spread)=>base+((idx*37+motionSessionSeed*17)%100)/100*spread;
 const allWalkers=generatedWalkers.concat(importedWalkers);
 const triggerSynchronizedConversation=(initiator,partner)=>{
  if(!gameUser||!supabase||initiator.socialChatStarted||partner.socialChatStarted)return;
  initiator.socialChatStarted=true;partner.socialChatStarted=true;
  const speakerIdx=Number(initiator.idx),recipientIdx=Number(partner.idx);
  void supabase.functions.invoke("zore-ai-orchestrator",{body:{
   action:"social_encounter",speaker_idx:speakerIdx,recipient_idx:recipientIdx,
   reason:"Kedua karyawan baru saja saling mendekat di kantor virtual. Mulai dengan sapaan langsung, tanggapi konteks pekerjaan dan tujuan masing-masing, lalu bertukar satu gagasan atau tawaran bantuan yang relevan."
  }}).then(({data,error})=>{
   if(error||data?.error){console.warn("ZORE social conversation:",data?.message||error?.message);initiator.socialChatStarted=false;partner.socialChatStarted=false;return;}
   if(data?.success&&Array.isArray(data.messages)){
    const panel=document.getElementById("aiNaturalChatResult");
    if(panel)panel.innerHTML=data.messages.map(m=>'<div class="ai-natural-message"><b>'+safeText(m.name)+' · '+safeText(m.role)+'</b><br>'+safeText(m.content)+'</div>').join("");
    showConversationSpeechBubbles(data.messages,[]);
    if(typeof loadNaturalChatList==="function")void loadNaturalChatList();
   }
  }).catch(error=>{console.warn("ZORE social conversation:",error);initiator.socialChatStarted=false;partner.socialChatStarted=false;});
 };
 const findSocialPartner=(walker,idx,behavior)=>{
  const candidates=allWalkers.filter(other=>other!==walker&&other.node?.isEnabled()!==false&&Number.isInteger(other.idx)&&Number(other.idx)!==Number(idx)&&!["social","respond"].includes(other.behaviorMode)&&!(other.socialReservedUntil>now));
  if(!candidates.length)return null;
  const requestedName=String(behavior.initiative||"").match(/diskusi dengan\s+([^.,;]+)/i)?.[1]?.trim().toLowerCase()||"";
  const preferred=candidates.filter(other=>{const peer=employeeBehaviorFor(other.idx);return behavior.collaborating||peer.collaborating||peer.waiting;});
  const named= requestedName ? candidates.filter(other=>String(gameEmployees.find(e=>Number(e.idx)===Number(other.idx))?.name||"").toLowerCase()===requestedName) : [];
  const pool=named.length?named:(preferred.length?preferred:candidates);
  pool.sort((a,b)=>Vector3.DistanceSquared(a.node.position,walker.node.position)-Vector3.DistanceSquared(b.node.position,walker.node.position));
  return pool[0]||null;
 };
 // Studio adalah home base, bukan pagar pergerakan. Gemini menulis current_goal,
 // initiative dan refleksi ke memori karyawan; tubuh memakai niat itu untuk memilih zona tujuan.
 const campusTravelNodes={
  creative:{connector:new Vector3(-11,0,-8),target:new Vector3(-23,0,-7)},
  studio3d:{connector:new Vector3(11,0,-8),target:new Vector3(23,0,-7)},
  engineering:{connector:new Vector3(11,0,8),target:new Vector3(23,0,23)},
  research:{connector:new Vector3(-11,0,8),target:new Vector3(-23,0,23)},
  executive:{connector:new Vector3(0,0,0),target:new Vector3(0,0,0)}
 };
 const campusZoneOrder=["creative","studio3d","engineering","research","executive"];
 const zoneForIntent=(walker,behavior)=>{
  const text=[behavior.currentGoal,behavior.initiative,behavior.lastReflection,behavior.taskTitle,behavior.trait].join(" ").toLowerCase();
  if(/desain|design|ilustr|gambar|storyboard|2d|kreatif|creative/.test(text))return "creative";
  if(/3d|model|render|animasi|asset|karakter|blender/.test(text))return "studio3d";
  if(/coding|kode|program|software|engineering|debug|api|web|backend|frontend/.test(text))return "engineering";
  if(/analisis|analys|riset|research|qa|quality|testing|test|data|audit|evaluasi|review/.test(text))return "research";
  if(/rapat|meeting|direksi|manajemen|koordinasi|koordinator|briefing/.test(text))return "executive";
  // If Gemini's current goal is broad, use the employee's role/home department,
  // then rotate to a different shared zone instead of circling their own desk.
  const homeId=workstationAnchors[walker.idx]?.departmentId;
  const homeZone=homeId==="studio2d"?"creative":homeId==="studio3d"?"studio3d":homeId==="engineering"?"engineering":homeId==="research"?"research":"executive";
  const start=(Math.max(0,walker.idx)+Math.floor(motionSessionSeed/60))%campusZoneOrder.length;
  for(let n=0;n<campusZoneOrder.length;n++){
   const candidate=campusZoneOrder[(start+n)%campusZoneOrder.length];
   if(candidate!==homeZone)return candidate;
  }
  return "executive";
 };
 const nearestCampusZone=(position)=>{
  let nearest="executive",best=Infinity;
  for(const key of campusZoneOrder){
   const point=campusTravelNodes[key].target;
   const distance=Vector3.DistanceSquared(position,point);
   if(distance<best){best=distance;nearest=key;}
  }
  return nearest;
 };
 const buildCampusTravelRoute=(walker,destination)=>{
  const from=nearestCampusZone(walker.node.position),points=[];
  // First converge on the current zone's open connector, then cross the central hub.
  // This prevents a diagonal shortcut through workstation furniture or low partitions.
  points.push(campusTravelNodes[from].target.clone());
  if(from!=="executive")points.push(campusTravelNodes[from].connector.clone());
  points.push(campusTravelNodes.executive.target.clone());
  if(destination!=="executive")points.push(campusTravelNodes[destination].connector.clone());
  points.push(campusTravelNodes[destination].target.clone());
  return points.filter((point,index)=>index===0||Vector3.DistanceSquared(point,points[index-1])>.25);
 };
 // Local desk waypoints remain available for short movements around a workstation.
 const nextOfficeWaypoint=(walker)=>{
  const route=Array.isArray(walker.route)?walker.route:[];
  if(!route.length)return (walker.home||walker.origin||walker.node.position).clone();
  const current=Number.isInteger(walker.routeIndex)?walker.routeIndex:Math.abs(Number(walker.idx)||0)%route.length;
  walker.routeIndex=(current+1)%route.length;
  const point=route[walker.routeIndex];
  return new Vector3(point.x,walker.node.position.y,point.z);
 };
 const advance=(walker,idx,behavior,home)=>{
  if(walker.behaviorMode==="travel"&&!Array.isArray(walker.campusRoute)){
   walker.campusRoute=buildCampusTravelRoute(walker,walker.destinationZone||zoneForIntent(walker,behavior));
   walker.campusRouteIndex=0;walker.target=(walker.campusRoute[0]||campusTravelNodes.executive.target).clone();
  }
  walker.behaviorClock=(walker.behaviorClock||0)+dt;
  if(!Number.isInteger(walker.routeIndex))walker.routeIndex=Math.abs(Number(idx)||0)%(walker.route?.length||1);
  if(!walker.behaviorMode||walker.behaviorMode==="focus"||walker.behaviorMode==="waiting")walker.behaviorMode="roam";
  // Convert a collaboration intention in the live employee mind into an actual colleague visit.
  const socialInitiativeDue=behavior.collaborating||((behavior.social||0)>=1.08&&walker.behaviorMode==="work"&&walker.behaviorClock>randomFor(idx,5,9));
  if(socialInitiativeDue&&!["social","respond"].includes(walker.behaviorMode)&&now>=(walker.socialCooldownUntil||0)&&!behavior.waiting){
   const partner=findSocialPartner(walker,idx,behavior);
   if(partner){
    walker.socialPartnerIdx=partner.idx;walker.socialModeStarted=now;walker.socialArrivedAt=0;walker.behaviorMode="social";walker.behaviorClock=0;
    walker.socialReservedUntil=now+35;partner.socialPartnerIdx=idx;partner.socialModeStarted=now;partner.socialArrivedAt=0;partner.behaviorMode="respond";partner.behaviorClock=0;partner.socialReservedUntil=now+35;
    const toward=partner.node.position.subtract(walker.node.position);toward.y=0;const distance=Math.max(.001,toward.length());
    walker.target=partner.node.position.subtract(toward.scale(1.35/distance));walker.target.y=home.y;
    const reply=walker.node.position.subtract(partner.node.position);reply.y=0;const replyDistance=Math.max(.001,reply.length());
    partner.target=walker.node.position.subtract(reply.scale(1.35/replyDistance));partner.target.y=partner.home?.y??partner.origin?.y??home.y;
   }
  }
  if(["social","respond"].includes(walker.behaviorMode)){
   const partner=allWalkers.find(other=>other!==walker&&Number(other.idx)===Number(walker.socialPartnerIdx));
   if(!partner||now-(walker.socialModeStarted||now)>35){
    walker.behaviorMode="travel";walker.behaviorClock=0;walker.destinationZone=walker.destinationZone||zoneForIntent(walker,behavior);walker.campusRoute=buildCampusTravelRoute(walker,walker.destinationZone);walker.campusRouteIndex=0;walker.target=(walker.campusRoute[0]||campusTravelNodes[walker.destinationZone].target).clone();walker.socialCooldownUntil=now+480;walker.socialPartnerIdx=null;walker.socialReservedUntil=0;
   }else{
    const delta=partner.node.position.subtract(walker.node.position);delta.y=0;
    if(delta.length()<1.7){
     walker.node.rotation.y=Math.atan2(delta.x,delta.z);
     partner.node.rotation.y=Math.atan2(-delta.x,-delta.z);
     if(!walker.socialArrivedAt)walker.socialArrivedAt=now;
     if(!walker.socialChatStarted&&!partner.socialChatStarted)triggerSynchronizedConversation(walker,partner);
     if(now-walker.socialArrivedAt>28){walker.behaviorMode="travel";walker.behaviorClock=0;walker.destinationZone=walker.destinationZone||zoneForIntent(walker,behavior);walker.campusRoute=buildCampusTravelRoute(walker,walker.destinationZone);walker.campusRouteIndex=0;walker.target=(walker.campusRoute[0]||campusTravelNodes[walker.destinationZone].target).clone();walker.socialCooldownUntil=now+480;walker.socialPartnerIdx=null;walker.socialReservedUntil=0;walker.socialArrivedAt=0;}
    }
   }
  }
  if(walker.behaviorMode==="roam"){
   if(!walker.roamDuration)walker.roamDuration=randomFor(idx,22,34);
   if(walker.behaviorClock>=walker.roamDuration){
    const currentZone=nearestCampusZone(walker.node.position);
    const zoneIndex=campusZoneOrder.indexOf(currentZone);
    walker.destinationZone=campusZoneOrder[(zoneIndex+1+Math.max(0,idx%4))%campusZoneOrder.length];
    walker.campusRoute=buildCampusTravelRoute(walker,walker.destinationZone);
    walker.campusRouteIndex=0;walker.behaviorMode="travel";walker.behaviorClock=0;
    walker.target=(walker.campusRoute[0]||campusTravelNodes[walker.destinationZone].target).clone();
   }
  }else if(walker.behaviorMode==="return"){
   const delta=walker.target.subtract(walker.node.position);delta.y=0;
   if(delta.length()<.32){
    walker.node.position.x=home.x;walker.node.position.z=home.z;
    walker.behaviorMode="work";walker.behaviorClock=0;
    const taskBias=behavior.focused?1.35:1;
    walker.workDuration=randomFor(idx,4,8)*taskBias;
   }
  }else if(walker.behaviorMode==="work"&&walker.behaviorClock>=walker.workDuration){
   // Setelah satu siklus kerja, otak memilih lokasi berikutnya. Tidak ada perintah
   // otomatis kembali ke studio asal; karyawan bebas berpindah antarzona kantor.
   const currentZone=nearestCampusZone(walker.node.position);
   let destination=zoneForIntent(walker,behavior);
   // A completed work cycle in the same zone triggers a deliberate campus visit.
   // This prevents employees from endlessly circling only their assigned studio.
   if(destination===currentZone&&walker.lastVisitedZone===currentZone){
    const currentIndex=campusZoneOrder.indexOf(currentZone);
    destination=campusZoneOrder[(currentIndex+1+Math.max(0,idx%4))%campusZoneOrder.length];
   }
   walker.destinationZone=destination;
   walker.campusRoute=buildCampusTravelRoute(walker,destination);
   walker.campusRouteIndex=0;
   walker.behaviorMode="travel";walker.behaviorClock=0;
   walker.target=(walker.campusRoute[0]||campusTravelNodes[destination].target).clone();
  }
  const moving=walker.behaviorMode==="roam"||walker.behaviorMode==="return"||walker.behaviorMode==="travel"||walker.behaviorMode==="social"||walker.behaviorMode==="respond";
  if(moving){
   const delta=walker.target.subtract(walker.node.position);delta.y=0;
   const distance=delta.length();
   if(distance<.65&&walker.behaviorMode==="roam"){
    walker.target=nextOfficeWaypoint(walker);
   }else if(distance>=.14){
    const direction=delta.scale(1/Math.max(distance,.0001));
    walker.node.position.addInPlace(direction.scale(Math.min(distance,walker.speed*dt)));
    smoothEmployeeTurn(walker.node,Math.atan2(direction.x,direction.z),dt);
   }else if(walker.behaviorMode==="travel"){
    const route=walker.campusRoute||[];
    if(walker.campusRouteIndex<route.length-1){
     walker.campusRouteIndex++;
     walker.target=route[walker.campusRouteIndex].clone();
    }else{
     walker.behaviorMode="work";walker.behaviorClock=0;
     walker.lastVisitedZone=walker.destinationZone||nearestCampusZone(walker.node.position);
     walker.workDuration=randomFor(idx,7,13)*(behavior.focused?1.3:1);
     walker.target=walker.node.position.clone();
    }
   }
  }
  return walker.behaviorMode==="work";
 };
 // Procedural employees: each has their own work/rest cycle and a real seated pose.
 for(let wi=0;wi<generatedWalkers.length;wi++){
  const walker=generatedWalkers[wi],behavior=employeeBehaviorFor(wi),home=walker.home;
  const seated=advance(walker,wi,behavior,home);
  if(seated){
   walker.node.position.y=-.52;
   if(walker.legs?.length>=2){walker.legs[0].rotation.x=-1.02;walker.legs[1].rotation.x=-1.02;}
   if(walker.knees?.length>=2){walker.knees[0].rotation.x=1.18;walker.knees[1].rotation.x=1.18;}
   if(walker.arms?.length>=2){const pulse=Math.sin(now*1.7+walker.phase)*.035;walker.arms[0].rotation.x=-1.05+pulse;walker.arms[1].rotation.x=-1.12-pulse;}
   walker.node.rotation.z=0;
  }else{
   walker.node.position.y=Math.abs(Math.sin(now*walker.cadence+walker.phase))*0.025;
   const delta=walker.target.subtract(walker.node.position);delta.y=0;
   if(delta.length()>.14){
    walker.phase+=dt*walker.cadence;
    const stride=Math.sin(walker.phase)*walker.strideAmount;
    if(walker.legs?.length>=2){walker.legs[0].rotation.x=stride;walker.legs[1].rotation.x=-stride;}
    if(walker.knees?.length>=2){walker.knees[0].rotation.x=Math.max(0,-Math.sin(walker.phase))*walker.kneeAmount;walker.knees[1].rotation.x=Math.max(0,Math.sin(walker.phase))*walker.kneeAmount;}
    if(walker.arms?.length>=2){walker.arms[0].rotation.x=-stride*walker.armAmount;walker.arms[1].rotation.x=stride*walker.armAmount;}
   }else{
    if(walker.legs?.length>=2)walker.legs.forEach(j=>j.rotation.x=0);
    if(walker.knees?.length>=2)walker.knees.forEach(j=>j.rotation.x=0);
    if(walker.arms?.length>=2)walker.arms.forEach(j=>j.rotation.x=0);
   }
  }
 }
 // Imported GLB employees: play the matching individual sit/work or walk clip.
 for(const walker of importedWalkers){
  const behavior=employeeBehaviorFor(walker.idx),home=walker.origin;
  const reachedWork=advance(walker,walker.idx,behavior,home);
  const anchor=workstationAnchors[Number(walker.idx)];
  const atRealWorkstation=!!anchor&&Math.hypot(walker.node.position.x-anchor.x,walker.node.position.z-anchor.seatZ)<2.15;
  // A character may sit/type only beside its assigned desk and chair, never in a corridor.
  const seated=reachedWork&&atRealWorkstation;
  const walk=walker.walkClip||null;
  const work=walker.workClip||walker.idleClips?.[0]||null;
  if(seated){
   if(walk?.isPlaying)walk.stop();
   if(work&&!work.isPlaying)work.start(true);
  }else{
   if(work?.isPlaying)work.stop();
   const delta=walker.target.subtract(walker.node.position);delta.y=0;
   const moving=delta.length()>.14;
   if(walk&&moving&&!walk.isPlaying)walk.start(true);
   else if(walk&&!moving&&walk.isPlaying)walk.stop();
   if(!walk&&!moving){
    const idle=walker.idleClips?.[0];if(idle&&!idle.isPlaying)idle.start(true);
   }else if(moving){for(const idle of walker.idleClips||[])if(idle!==work&&idle.isPlaying)idle.stop();}
  }
  if(!seated){
   walker.phase=(walker.phase||0)+dt*(walker.cadence||5.6);
   walker.node.rotation.z=Math.sin(walker.phase)*.009*(walker.lean||1);
  }else walker.node.rotation.z*=.9;
 }
 persistEmployeeMotionState(now);
}

/* REAL-TIME EMPLOYEE SPEECH BUBBLES — one lightweight billboard per active speaker. */
const officeSpeechBubbles=new Map();
function employeeSceneRoot(idx){
 const imported=importedWalkers.find(w=>Number(w.idx)===Number(idx));
 if(imported?.node)return imported.node;
 return generatedWalkers[Number(idx)]?.node||null;
}
function showEmployeeSpeechBubble(idx,message){
 const root=employeeSceneRoot(idx);if(!root||!message)return;
 let entry=officeSpeechBubbles.get(Number(idx));
 if(!entry){
  const texture=new DynamicTexture("employee-speech-texture-"+idx,{width:512,height:192},scene,false);
  texture.hasAlpha=true;
  const material=new StandardMaterial("employee-speech-material-"+idx,scene);
  material.diffuseTexture=texture;material.opacityTexture=texture;material.emissiveColor=new Color3(.92,.97,1);material.disableLighting=true;material.backFaceCulling=false;
  const plane=MeshBuilder.CreatePlane("employee-speech-bubble-"+idx,{width:2.8,height:1.05},scene);
  plane.material=material;plane.billboardMode=MeshBuilder.BILLBOARDMODE_ALL;plane.parent=root;plane.position.set(0,3.35,0);plane.isPickable=false;
  entry={plane,texture,material,until:0};officeSpeechBubbles.set(Number(idx),entry);
 }
 const ctx=entry.texture.getContext();
 ctx.clearRect(0,0,512,192);
 ctx.fillStyle="rgba(8,22,34,0.94)";ctx.strokeStyle="#35d8e8";ctx.lineWidth=7;
 ctx.beginPath();ctx.roundRect(10,10,492,150,28);ctx.fill();ctx.stroke();
 ctx.fillStyle="#ffffff";ctx.font="bold 25px Arial";ctx.textAlign="center";ctx.textBaseline="middle";
 const words=String(message).replace(/\s+/g," ").trim().slice(0,105).split(" ");
 let lines=[""],line=0;
 for(const word of words){const next=(lines[line]+" "+word).trim();if(next.length>30&&line<2){lines.push(word);line++;}else lines[line]=next;}
 lines.slice(0,3).forEach((value,i)=>ctx.fillText(value,256,54+i*42,450));
 entry.texture.update();
 entry.plane.setEnabled(true);entry.until=performance.now()+6500;
}
function showConversationSpeechBubbles(messages,fallbackIndices=[]){
 // Display each actual Gemini turn in sequence so the office reads as a live exchange,
 // rather than showing both speakers' lines simultaneously.
 (messages||[]).forEach((message,index)=>{
  const raw=message.employee_idx;
  const idx=raw!==undefined&&raw!==null?Number(raw):Number(fallbackIndices[index%Math.max(1,fallbackIndices.length)]);
  if(!Number.isInteger(idx)||idx<0||idx>=12||!message.content)return;
  setTimeout(()=>showEmployeeSpeechBubble(idx,message.content),index*3600);
 });
}

/* ZORE COIN CENTER -> LIVE 3D INVENTORY
   Purchased items are independent scene roots; employee rigs and office geometry remain intact. */
const zorePurchasedAssetRoots=new Map();
let zorePurchasedAssetChannel=null;
const zorePurchasedMaterialCache=new Map();
function purchasedMaterial(name,color,roughness=.72,metallic=.04){
 const key=name+"|"+color;
 if(zorePurchasedMaterialCache.has(key))return zorePurchasedMaterialCache.get(key);
 const material=mat("zore purchased "+name+" "+zorePurchasedMaterialCache.size,color,roughness,metallic);
 zorePurchasedMaterialCache.set(key,material);return material;
}
function purchasedPart(root,name,w,h,d,x,y,z,material){
 const mesh=MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene);
 mesh.position.set(x,y,z);mesh.material=material;mesh.parent=root;return mesh;
}
function createPurchasedOfficeAsset(purchase,item,ordinal){
 const root=new TransformNode("zore-purchased-"+purchase.id,scene);
 const zone=item.placement_zone||purchase.metadata?.placement_zone||"office";
 const code=item.item_code||purchase.item_code;
 const oak=purchasedMaterial("oak","#a8794f",.48,.02),graphite=purchasedMaterial("graphite","#293744",.34,.62),cyan=purchasedMaterial("cyan glass","#55c6d4",.2,.22),fabric=purchasedMaterial("premium upholstery","#263e4b",.84,.01),ceramic=purchasedMaterial("warm ceramic","#d1c2a8",.7,.01),leaf=purchasedMaterial("plant leaves","#477a55",.9,0),goldMetal=purchasedMaterial("champagne metal","#b99a68",.3,.72);
 let x=0,z=0;
 if(zone==="workstation"){const anchor=workstationAnchors[ordinal%workstationAnchors.length]||workstationAnchors[0];x=anchor.x;z=anchor.z;}
 else if(zone==="executive_office"){x=ordinal%2?5.8:-5.8;z=-5.8;}
 else if(zone==="meeting_room"){x=(ordinal%3-1)*2.2;z=9.4+Math.floor(ordinal/3)*1.5;}
 else if(zone==="studio"){x=23+(ordinal%3-1)*2.5;z=-20.5;}
 else if(zone==="ai_lab"){x=25+(ordinal%3-1)*2.8;z=18.5;}
 else if(zone==="campus"){x=42+(ordinal%3)*2.2;z=18+Math.floor(ordinal/3)*2.2;}
 else{x=-32+(ordinal%4)*2.4;z=-20+Math.floor(ordinal/4)*2.4;}
 if(code==="office_plant"){
  const px=zone==="office"?x:x+2,pz=z+1.2;
  const pot=MeshBuilder.CreateCylinder("zore purchased ceramic planter",{diameterTop:.78,diameterBottom:.58,height:.72,tessellation:20},scene);pot.position.set(px,.36,pz);pot.material=ceramic;pot.parent=root;
  const soil=MeshBuilder.CreateCylinder("zore purchased planter soil",{diameter:.59,height:.05,tessellation:20},scene);soil.position.set(px,.72,pz);soil.material=oak;soil.parent=root;
  for(let i=0;i<7;i++){const a=i*Math.PI*2/7,leafMesh=MeshBuilder.CreateSphere("zore purchased plant leaf",{diameter:.48,segments:10},scene);leafMesh.position.set(px+Math.cos(a)*.32,1.18+(i%3)*.22,pz+Math.sin(a)*.32);leafMesh.scaling.set(.55,1.55,.48);leafMesh.material=leaf;leafMesh.parent=root;}
  const stem=MeshBuilder.CreateCylinder("zore purchased plant stem",{diameter:.07,height:1,tessellation:8},scene);stem.position.set(px,1.12,pz);stem.material=leaf;stem.parent=root;
 }else if(code==="desk_lamp"){
  const lx=x+1.03,lz=z-.32,base=MeshBuilder.CreateCylinder("zore purchased desk lamp base",{diameter:.34,height:.07,tessellation:20},scene);base.position.set(lx,1.34,lz);base.material=graphite;base.parent=root;
  purchasedPart(root,"zore purchased desk lamp lower arm",.055,.48,.055,lx,1.60,lz,graphite);purchasedPart(root,"zore purchased desk lamp upper arm",.05,.38,.05,lx+.14,1.98,lz,graphite);
  const shade=MeshBuilder.CreateCylinder("zore purchased desk lamp shade",{diameterTop:.25,diameterBottom:.4,height:.16,tessellation:20},scene);shade.position.set(lx+.14,2.19,lz);shade.material=goldMetal;shade.parent=root;
  const glow=MeshBuilder.CreateSphere("zore purchased desk lamp diffuser",{diameter:.16,segments:10},scene);glow.position.set(lx+.14,2.1,lz);glow.material=cyan;glow.parent=root;
 }else if(code==="ergonomic_chair"){
  const cx=x+1.45,cz=z+1.48;purchasedPart(root,"zore purchased ergonomic seat",.94,.18,.86,cx,.92,cz,fabric);purchasedPart(root,"zore purchased ergonomic back",.88,1.12,.16,cx,1.55,cz+.34,fabric);purchasedPart(root,"zore purchased chair headrest",.48,.28,.18,cx,2.18,cz+.34,fabric);
  const lift=MeshBuilder.CreateCylinder("zore purchased chair gas lift",{diameter:.14,height:.48,tessellation:16},scene);lift.position.set(cx,.57,cz);lift.material=graphite;lift.parent=root;
  const base=MeshBuilder.CreateCylinder("zore purchased chair base",{diameter:.82,height:.1,tessellation:20},scene);base.position.set(cx,.3,cz);base.material=graphite;base.parent=root;
  for(let i=0;i<5;i++){const a=i*Math.PI*2/5,cast=MeshBuilder.CreateSphere("zore purchased chair caster",{diameter:.16,segments:8},scene);cast.position.set(cx+Math.cos(a)*.42,.16,cz+Math.sin(a)*.42);cast.material=graphite;cast.parent=root;}
 }else if(code==="executive_desk"){
  purchasedPart(root,"zore purchased executive desk top",3.6,.16,1.55,x,1.35,z,oak);
  for(const dx of [-1.45,1.45])for(const dz of [-.55,.55])purchasedPart(root,"zore purchased executive desk leg",.12,1.25,.12,x+dx,.68,z+dz,graphite);
  purchasedPart(root,"zore purchased executive desk front trim",3.62,.055,.06,x,1.42,z+.76,goldMetal);
 }else if(code==="pro_monitor"||code==="ai_workstation"){
  const width=code==="ai_workstation"?1.65:1.4;purchasedPart(root,"zore purchased monitor body",width,.98,.1,x+1.12,2.05,z-.52,graphite);purchasedPart(root,"zore purchased monitor display",width-.13,.82,.025,x+1.12,2.06,z-.455,cyan);purchasedPart(root,"zore purchased monitor stand",.16,.42,.16,x+1.12,1.57,z-.52,goldMetal);
  if(code==="ai_workstation"){purchasedPart(root,"zore purchased workstation tower",.52,.92,.58,x+1.92,.75,z+.12,graphite);purchasedPart(root,"zore purchased workstation tower accent",.035,.7,.04,x+2.2,.76,z+.12,cyan);}
 }else if(code==="meeting_room"){
  purchasedPart(root,"zore purchased meeting room platform",7.5,.12,5.2,x,.08,z,oak);for(const dx of [-3,3])purchasedPart(root,"zore purchased meeting display",.12,2.7,.12,x+dx,1.4,z-2.5,graphite);purchasedPart(root,"zore purchased meeting glass panel",6,2.4,.045,x,1.45,z-2.5,cyan);
 }else if(code==="studio_3d"){
  purchasedPart(root,"zore purchased 3d studio workbench",4.5,.18,2.2,x,1.1,z,oak);purchasedPart(root,"zore purchased studio console",3.8,.8,.16,x,1.62,z-.95,graphite);for(let i=0;i<3;i++)purchasedPart(root,"zore purchased studio display",.85,.62,.07,x-1.2+i*1.2,2.12,z-.84,cyan);
 }else if(code==="campus_expansion"){
  purchasedPart(root,"zore purchased campus extension floor",12,.18,9,x,.02,z,campusMat);for(const dx of [-5.8,5.8])for(const dz of [-4.3,4.3])purchasedPart(root,"zore purchased expansion column",.28,4.8,.28,x+dx,2.4,z+dz,hqLight);purchasedPart(root,"zore purchased expansion roof",12,.22,9,x,4.9,z,hqRoof);purchasedPart(root,"zore purchased expansion facade",11,3.7,.12,x,2.55,z-4.35,hqFacade);
 }
 root.metadata={zoreCoinPurchaseId:purchase.id,itemCode:code,assetKey:item.asset_key||purchase.metadata?.asset_key,placementZone:zone};return root;
}
async function syncPurchasedOfficeAssets(){
 if(!gameUser||!supabase)return;
 const [pr,cr]=await Promise.all([
  supabase.from("zore_coin_purchases").select("id,item_code,quantity,status,metadata,created_at").eq("owner_id",gameUser.id).eq("status","purchased").order("created_at",{ascending:true}).limit(250),
  supabase.from("zore_coin_catalog").select("item_code,item_name,asset_key,placement_zone").eq("active",true)
 ]);
 if(pr.error||cr.error)throw pr.error||cr.error;
 const catalog=new Map((cr.data||[]).map(item=>[item.item_code,item])),rows=pr.data||[],activeIds=new Set(rows.map(row=>row.id));
 for(const [id,root] of zorePurchasedAssetRoots)if(!activeIds.has(id)){root.dispose(false,true);zorePurchasedAssetRoots.delete(id);}
 let ordinal=0;
 for(const purchase of rows){const placementIndex=ordinal++;if(zorePurchasedAssetRoots.has(purchase.id))continue;const item=catalog.get(purchase.item_code)||{item_code:purchase.item_code,asset_key:purchase.metadata?.asset_key,placement_zone:purchase.metadata?.placement_zone};zorePurchasedAssetRoots.set(purchase.id,createPurchasedOfficeAsset(purchase,item,placementIndex));}
 window.__zoreOfficeDiagnostics={...(window.__zoreOfficeDiagnostics||{}),coinAssetsPlaced:zorePurchasedAssetRoots.size,coinAssetSyncAt:new Date().toISOString()};
}
function startPurchasedAssetRealtime(){
 if(!supabase||!gameUser)return;
 if(zorePurchasedAssetChannel)supabase.removeChannel(zorePurchasedAssetChannel);
 zorePurchasedAssetChannel=supabase.channel("zore-coin-assets-"+gameUser.id)
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"zore_coin_purchases",filter:"owner_id=eq."+gameUser.id},()=>syncPurchasedOfficeAssets().catch(error=>console.error("ZORE Coin 3D asset sync failed",error)))
  .on("postgres_changes",{event:"UPDATE",schema:"public",table:"zore_coin_purchases",filter:"owner_id=eq."+gameUser.id},()=>syncPurchasedOfficeAssets().catch(error=>console.error("ZORE Coin 3D asset refresh failed",error)))
  .subscribe();
 syncPurchasedOfficeAssets().catch(error=>console.error("ZORE Coin inventory load failed",error));
}

function startOfficeCommunicationRealtime(){
 if(!supabase||!gameUser)return;
 if(window.zoreOfficeCommunicationChannel){supabase.removeChannel(window.zoreOfficeCommunicationChannel);window.zoreOfficeCommunicationChannel=null;}
 window.zoreOfficeCommunicationChannel=supabase.channel("zore-office-live-communication-"+gameUser.id)
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"office_ai_chat_messages",filter:"owner_id=eq."+gameUser.id},payload=>{
   const row=payload.new||{},idx=Number(row.employee_idx);
   if(Number.isInteger(idx)&&idx>=0&&idx<12&&row.content)showEmployeeSpeechBubble(idx,row.content);
  }).subscribe();
}
let behaviorRefreshTimer=null;
function startEmployeeBehaviorRealtime(){
 if(!supabase||!gameUser)return;
 if(window.zoreEmployeeBehaviorChannel)supabase.removeChannel(window.zoreEmployeeBehaviorChannel);
 const scheduleRefresh=()=>{
  if(behaviorRefreshTimer)clearTimeout(behaviorRefreshTimer);
  behaviorRefreshTimer=setTimeout(()=>{refreshGameData().catch(error=>console.warn("ZORE behavior refresh",error));},450);
 };
 window.zoreEmployeeBehaviorChannel=supabase.channel("zore-employee-behavior-"+gameUser.id)
  .on("postgres_changes",{event:"*",schema:"public",table:"office_tasks",filter:"owner_id=eq."+gameUser.id},scheduleRefresh)
  .on("postgres_changes",{event:"*",schema:"public",table:"office_employee_minds",filter:"owner_id=eq."+gameUser.id},scheduleRefresh)
  .subscribe((state)=>{if(state==="SUBSCRIBED")console.info("ZORE employee behavior realtime connected");});
}

let activeChatEmployee=null,activeChatConversation=null,activeChatChannel=null;
const chatPanel=document.getElementById("employeeChat"),chatMessages=document.getElementById("employeeChatMessages"),chatInput=document.getElementById("employeeChatInput"),chatStatus=document.getElementById("employeeChatStatus"),chatName=document.getElementById("employeeChatName"),chatRole=document.getElementById("employeeChatRole");
const chatHistoryByEmployee=new Map();
function addChatBubble(role,text){const empty=chatMessages.querySelector(".chat-empty");if(empty)empty.remove();const bubble=document.createElement("div");bubble.className="chat-bubble "+(role==="user"?"user":"assistant");bubble.textContent=String(text||"");chatMessages.appendChild(bubble);chatMessages.scrollTop=chatMessages.scrollHeight;}
function bindChatRealtime(conversationId){
 if(activeChatChannel){supabase.removeChannel(activeChatChannel);activeChatChannel=null;}
 if(!conversationId)return;
 activeChatChannel=supabase.channel("zore-employee-chat-"+conversationId).on("postgres_changes",{event:"INSERT",schema:"public",table:"ai_messages",filter:"conversation_id=eq."+conversationId},payload=>{
  const row=payload.new;if(!row||row.owner_id!==gameUser?.id)return;
  const cached=chatHistoryByEmployee.get(Number(activeChatEmployee?.idx))||{id:conversationId,messages:[]};
  if(cached.messages.some(m=>m.content===row.content&&m.role===row.role))return;
  cached.id=conversationId;cached.messages.push({role:row.role,content:row.content});chatHistoryByEmployee.set(Number(activeChatEmployee?.idx),cached);
  if(!chatPanel.hidden)addChatBubble(row.role,row.content);
 }).subscribe();
}
async function openEmployeeChat(employee){
 if(!employee||!gameUser)return;setZoreLayer("communication");activeChatEmployee=employee;activeChatConversation=null;chatName.textContent=employee.name;chatRole.textContent=employee.role||"Karyawan ZORE AI";chatPanel.hidden=false;chatMessages.innerHTML='<p class="chat-empty">Memuat riwayat percakapan…</p>';chatInput.focus();
 const cached=chatHistoryByEmployee.get(Number(employee.idx));if(cached){activeChatConversation=cached.id;bindChatRealtime(activeChatConversation);chatMessages.innerHTML="";for(const m of cached.messages)addChatBubble(m.role,m.content);return;}
 try{const {data:cs,error}=await supabase.from("ai_conversations").select("id,employee_idx,updated_at").eq("owner_id",gameUser.id).eq("employee_idx",Number(employee.idx)).order("updated_at",{ascending:false}).limit(1);if(error)throw error;
 if(cs?.length){activeChatConversation=cs[0].id;const {data:rows,error:me}=await supabase.from("ai_messages").select("role,content,created_at").eq("owner_id",gameUser.id).eq("conversation_id",activeChatConversation).order("created_at",{ascending:true}).limit(80);if(me)throw me;chatMessages.innerHTML="";for(const m of rows||[])addChatBubble(m.role,m.content);chatHistoryByEmployee.set(Number(employee.idx),{id:activeChatConversation,messages:rows||[]});bindChatRealtime(activeChatConversation);if(!rows?.length)chatMessages.innerHTML='<p class="chat-empty">Belum ada pesan. Mulai percakapan.</p>';}else chatMessages.innerHTML='<p class="chat-empty">Belum ada percakapan. Kirim pertanyaan atau instruksi pertama.</p>';chatStatus.textContent="Riwayat tersimpan di ZORE";
 }catch(error){chatMessages.innerHTML="";addChatBubble("assistant","Riwayat gagal dimuat: "+error.message);chatStatus.textContent="Koneksi percakapan bermasalah";}
}
async function sendEmployeeChat(){
 const message=chatInput.value.trim();if(!message||!activeChatEmployee)return;chatInput.value="";addChatBubble("user",message);chatStatus.textContent="Karyawan sedang berpikir…";const send=document.getElementById("employeeChatSend");send.disabled=true;
 try{const {data,error}=await supabase.functions.invoke("zore-ai-chat",{body:{message,employee_idx:Number(activeChatEmployee.idx),conversation_id:activeChatConversation}});if(error)throw error;if(data?.error)throw new Error(data.message||data.error);activeChatConversation=data.conversation_id;bindChatRealtime(activeChatConversation);addChatBubble("assistant",data.reply);const idx=Number(activeChatEmployee.idx),cached=chatHistoryByEmployee.get(idx)||{id:activeChatConversation,messages:[]};cached.id=activeChatConversation;cached.messages.push({role:"user",content:message},{role:"assistant",content:data.reply});chatHistoryByEmployee.set(idx,cached);chatStatus.textContent="Dijawab "+String(data.provider||"AI")+" · tersimpan";
 if(document.getElementById("employeeChatSpeak").checked&&"speechSynthesis"in window){speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(data.reply);u.lang="id-ID";u.rate=.94+(Number(activeChatEmployee?.idx||0)%4)*.025;u.pitch=.9+(Number(activeChatEmployee?.idx||0)%6)*.045;const voice=speechSynthesis.getVoices().find(v=>/^id(-|_)/i.test(v.lang));if(voice)u.voice=voice;speechSynthesis.speak(u);}
 }catch(error){addChatBubble("assistant","Belum berhasil diproses: "+String(error.message||error)+". Periksa koneksi AI dan coba lagi.");chatStatus.textContent="Gagal menghubungi AI";}
 finally{send.disabled=false;chatInput.focus();}
}
document.getElementById("employeeChatSend").addEventListener("click",sendEmployeeChat);chatInput.addEventListener("keydown",e=>{if(e.key==="Enter")sendEmployeeChat();});document.getElementById("employeeChatClose").addEventListener("click",()=>{chatPanel.hidden=true;if(activeChatChannel){supabase.removeChannel(activeChatChannel);activeChatChannel=null;}if("speechSynthesis"in window)speechSynthesis.cancel();});
document.getElementById("employeeChatAssign").addEventListener("click",async()=>{
 if(!activeChatEmployee||!gameUser)return;
 const title=prompt("Judul tugas untuk "+activeChatEmployee.name+":");if(!title?.trim())return;
 const instructions=prompt("Instruksi dan kriteria hasil:")||"";
 chatStatus.textContent="Menyimpan tugas…";
 const {error}=await supabase.rpc("office_assign_task",{p_idx:Number(activeChatEmployee.idx),p_title:title.trim(),p_instr:instructions,p_est:30});
 if(error){chatStatus.textContent="Tugas gagal dibuat: "+error.message;return;}
 chatStatus.textContent="Tugas tersimpan · antrean karyawan diperbarui";await refreshGameData();
});
document.getElementById("employeeChatMic").addEventListener("click",()=>{const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Rec){chatStatus.textContent="Dikte suara tidak didukung browser ini.";return;}const r=new Rec();r.lang="id-ID";r.interimResults=false;r.onresult=e=>{chatInput.value=e.results[0][0].transcript;chatStatus.textContent="Suara dikenali";chatInput.focus();};r.onerror=e=>chatStatus.textContent="Mikrofon: "+e.error;chatStatus.textContent="Mendengarkan…";r.start();});

const modelInput=document.getElementById("officeModel");
const restoreButton=document.getElementById("restoreOffice");
async function loadBundledOffice(){
 status.textContent="Mengunduh paket kantor ZORE…";
 try{
  const response=await fetch("/assets/zore-virtual-office-12-employees.zip");
  if(!response.ok)throw new Error("Paket GLB tidak ditemukan ("+response.status+").");
  const zipBytes=await response.arrayBuffer();
  const archive=await JSZip.loadAsync(zipBytes);
  const entry=archive.file("zore_virtual_office_12_employees.glb");
  if(!entry)throw new Error("Model utama tidak ditemukan di dalam ZIP.");
  const glb=await entry.async("blob");
  const url=URL.createObjectURL(glb);
  try{
   if(importedOfficeRoot){importedOfficeRoot.dispose(false,true);importedOfficeRoot=null;}
   const result=await SceneLoader.ImportMeshAsync("", "", url, scene, undefined, ".glb");
   console.info("ZORE rig check",{animationGroups:importedAnimationGroups.map(g=>g.name),skeletons:(result.skeletons||[]).map(sk=>({name:sk.name,bones:sk.bones.length}))});
   const meshes=result.meshes.filter(mesh=>mesh.getTotalVertices()>0);
   if(!meshes.length)throw new Error("Model GLB tidak berisi mesh.");
   let min=new Vector3(Infinity,Infinity,Infinity),max=new Vector3(-Infinity,-Infinity,-Infinity);
   for(const mesh of meshes){mesh.computeWorldMatrix(true);const b=mesh.getBoundingInfo().boundingBox;min=Vector3.Minimize(min,b.minimumWorld);max=Vector3.Maximize(max,b.maximumWorld);}
   const size=max.subtract(min),largest=Math.max(size.x,size.y,size.z);
   if(!Number.isFinite(largest)||largest<=0)throw new Error("Ukuran model tidak valid.");
   importedOfficeRoot=new TransformNode("zore-campus-root",scene);
   const importedRoots=[...(result.transformNodes||[]),...meshes].filter(node=>!node.parent);for(const node of importedRoots)node.parent=importedOfficeRoot;
   const scale=26/largest;importedOfficeRoot.scaling.setAll(scale);
   importedOfficeRoot.position.set(-(min.x+max.x)*.5*scale,-min.y*scale,-(min.z+max.z)*.5*scale);
   setupImportedCharacterMovement(result,min,max);
   applyWorkstationIntegration(result);
   camera.target.set(38,2,0);camera.radius=112;
   restoreButton.hidden=false;
   status.textContent="Kantor GLB ZORE aktif · 12 karyawan · "+importedAnimationGroups.length+" klip animasi";
  }finally{URL.revokeObjectURL(url);}
 }catch(error){status.textContent="Paket kantor gagal dimuat: "+(error?.message||"kesalahan tidak diketahui");console.error("ZORE bundled GLB load failed",error);}
}

document.getElementById("loadOffice").addEventListener("click",()=>modelInput.click());
modelInput.addEventListener("change",async()=>{
 const file=modelInput.files?.[0];if(!file)return;
 if(!/\.glb$/i.test(file.name)){status.textContent="Pilih file .GLB hasil ekspor Blender.";modelInput.value="";return;}
 status.textContent="Memuat model Blender…";
 try{
  if(importedOfficeRoot){importedOfficeRoot.dispose(false,true);importedOfficeRoot=null;}
  const result=await SceneLoader.ImportMeshAsync("", "", file, scene, undefined, ".glb");
  const meshes=result.meshes.filter(mesh=>mesh.getTotalVertices()>0);
  if(!meshes.length)throw new Error("File tidak berisi mesh 3D.");
  let min=new Vector3(Infinity,Infinity,Infinity),max=new Vector3(-Infinity,-Infinity,-Infinity);
  for(const mesh of meshes){mesh.computeWorldMatrix(true);const b=mesh.getBoundingInfo().boundingBox;min=Vector3.Minimize(min,b.minimumWorld);max=Vector3.Maximize(max,b.maximumWorld);}
  const size=max.subtract(min),largest=Math.max(size.x,size.y,size.z);
  if(!Number.isFinite(largest)||largest<=0)throw new Error("Ukuran model tidak valid.");
  importedOfficeRoot=new TransformNode("blender-office-root",scene);
  const importedRoots=[...(result.transformNodes||[]),...meshes].filter(node=>!node.parent);for(const node of importedRoots)node.parent=importedOfficeRoot;
  const scale=22/largest;importedOfficeRoot.scaling.setAll(scale);
  importedOfficeRoot.position.set(-(min.x+max.x)*.5*scale,-min.y*scale,-(min.z+max.z)*.5*scale);
  setupImportedCharacterMovement(result,min,max);
  applyWorkstationIntegration(result);
  restoreButton.hidden=false;status.textContent="Model Blender aktif · "+file.name;
 }catch(error){status.textContent="Gagal memuat GLB: "+(error?.message||"format tidak didukung");console.error("Blender GLB import failed",error);}
 modelInput.value="";
});
restoreButton.addEventListener("click",()=>{
 if(importedOfficeRoot){importedOfficeRoot.dispose(false,true);importedOfficeRoot=null;}
 for(const mesh of generatedOfficeMeshes)mesh.setEnabled(true);
 restoreButton.hidden=true;status.textContent="Kantor prosedural Babylon.js dipulihkan";
});
let shadows=null;
shadows=new ShadowGenerator(mobile?768:1536,sun);shadows.useBlurExponentialShadowMap=true;shadows.blurKernel=mobile?16:24;shadows.bias=.0005;shadows.normalBias=.02;
for(const mesh of scene.meshes){if(mesh.name.includes("employee")||mesh.name.includes("desk")||mesh.name.includes("chair")||mesh.name.includes("workstation")||mesh.name.includes("detailed desk")||mesh.name.includes("ergonomic chair"))shadows.addShadowCaster(mesh);mesh.receiveShadows=true;}
const renderPipeline=new DefaultRenderingPipeline("zorePhotorealPipeline",true,scene,[camera]);
renderPipeline.fxaaEnabled=true;
renderPipeline.samples=mobile?1:4;
renderPipeline.imageProcessingEnabled=false;
renderPipeline.bloomEnabled=false;
function applyQuality(next){
 quality=next;
 const level=next==="high"?(mobile?.9:.75):next==="low"?(mobile?1.5:1.35):(mobile?.9:.85);
 engine.setHardwareScalingLevel(level);
 if(shadows)shadows.getShadowMap().refreshRate=next==="low"?2:1;
}
qualitySelect.addEventListener("change",()=>applyQuality(qualitySelect.value));
applyQuality("auto");
document.getElementById("reset").addEventListener("click",()=>{camera.alpha=-Math.PI/4;camera.beta=1.02;camera.radius=150;camera.target.set(40,2,18);});
document.getElementById("zoomIn").addEventListener("click",()=>{camera.radius=Math.max(camera.lowerRadiusLimit,camera.radius-4);});
document.getElementById("zoomOut").addEventListener("click",()=>{camera.radius=Math.min(camera.upperRadiusLimit,camera.radius+4);});
const resizeObserver=new ResizeObserver(()=>{
 if(viewport.clientWidth>0&&viewport.clientHeight>0)engine.resize();
});
resizeObserver.observe(viewport);
// Android browsers can report the first flex layout one frame late. Resize again
// after layout and on orientation changes so Babylon never keeps a zero-sized buffer.
const resizeOfficeCanvas=()=>{
 if(disposed||!viewport.clientWidth||!viewport.clientHeight)return;
 engine.resize();
 window.__zoreOfficeDiagnostics={...(window.__zoreOfficeDiagnostics||{}),canvasCssWidth:viewport.clientWidth,canvasCssHeight:viewport.clientHeight,bufferWidth:canvas.width,bufferHeight:canvas.height};
};
requestAnimationFrame(()=>{resizeOfficeCanvas();requestAnimationFrame(resizeOfficeCanvas);});
window.addEventListener("resize",resizeOfficeCanvas,{passive:true});
window.addEventListener("orientationchange",()=>setTimeout(resizeOfficeCanvas,180),{passive:true});
engine.resize();
document.addEventListener("visibilitychange",()=>{if(document.hidden){engine.stopRenderLoop();}else if(!disposed){engine.resize();engine.runRenderLoop(render);}});
let lastMovementErrorMessage="",lastMovementErrorLog=0,renderErrorCount=0;
window.__zoreOfficeDiagnostics=window.__zoreOfficeDiagnostics||{};
function render(){
 if(disposed||document.hidden)return;
 const bubbleNow=performance.now();
 for(const entry of officeSpeechBubbles.values()){
  if(entry.until&&bubbleNow>entry.until){entry.plane.setEnabled(false);entry.until=0;}
 }
 // Render the 3D scene before optional AI movement logic. A bad employee behavior
 // must never prevent the building, lighting, camera, and furniture from being drawn.
 try{
  scene.render();
  frames++;
 }catch(error){
  renderErrorCount++;
  window.__zoreOfficeDiagnostics.renderError={message:String(error?.message||error),at:new Date().toISOString(),count:renderErrorCount};
  if(stats)stats.textContent="Render 3D gagal: "+String(error?.message||error);
  if(renderErrorCount===1||renderErrorCount%30===0)console.error("ZORE Babylon scene render failed",error);
  return;
 }
 try{
  updateImportedCharacterMovement(performance.now()/1000);
  lastMovementErrorMessage="";
 }catch(error){
  const message=String(error?.message||error);
  window.__zoreOfficeDiagnostics.movementError={message,at:new Date().toISOString()};
  if(message!==lastMovementErrorMessage||performance.now()-lastMovementErrorLog>5000){
   console.error("ZORE employee movement update failed; 3D rendering continues",error);
   lastMovementErrorMessage=message;lastMovementErrorLog=performance.now();
  }
 }
 const now=performance.now();
 if(now-lastFrame>=1000){
  fps=Math.round(frames*1000/(now-lastFrame));frames=0;lastFrame=now;
  const movementWarning=lastMovementErrorMessage?" · gerak AI tertunda": "";
  stats.textContent=fps+" FPS · "+(mobile?"Android/mobile":"desktop")+" · "+quality+" · "+engine.getRenderWidth()+"×"+engine.getRenderHeight()+" · posisi pulih "+restoredMotionEmployees.size+"/12 · tersimpan "+persistedMotionCount+"/12"+movementWarning;
  window.__zoreOfficeDiagnostics={...window.__zoreOfficeDiagnostics,fps,renderWidth:engine.getRenderWidth(),renderHeight:engine.getRenderHeight(),movementError:lastMovementErrorMessage||null};
 }
}
engine.runRenderLoop(render);


/* SIX-LAYER NAVIGATION — keeps each workspace isolated while retaining the live 3D scene. */

/* Campus navigation changes the 3D camera focus without replacing the existing workspaces. */
document.querySelectorAll("[data-campus-zone]").forEach(button=>{
 button.addEventListener("click",()=>{
  const zone=campusZones[button.dataset.campusZone];if(!zone)return;
  document.querySelectorAll("[data-campus-zone]").forEach(item=>item.classList.toggle("active",item===button));
  camera.setTarget(zone.target.clone());camera.radius=zone.radius;
  camera.alpha=-Math.PI/2;camera.beta=1.08;
  const hint=document.querySelector("#viewport .hint");
  if(hint)hint.textContent="Zona: "+zone.label+" · Geser untuk memutar · cubit untuk zoom";
 });
});
document.getElementById("layerCameraReset")?.addEventListener("click",()=>{
 camera.setTarget(new Vector3(38,2,0));camera.alpha=-Math.PI/2;camera.beta=1.08;camera.radius=112;
 document.querySelectorAll("[data-campus-zone]").forEach(item=>item.classList.toggle("active",item.dataset.campusZone==="executive"));
 const hint=document.querySelector("#viewport .hint");if(hint)hint.textContent="Kampus ZORE AI · 6 zona kerja · Geser untuk memutar · cubit untuk zoom";
});

const layerNav=document.getElementById("layerNav");
const communicationLayer=document.getElementById("communicationLayer");
const backendLayer=document.getElementById("backendLayer");
const communicationContent=document.getElementById("communicationContent");
const naturalChatSection=document.getElementById("naturalChatSection");
const employeeChatElement=document.getElementById("employeeChat");
// Percakapan spontan tetap tertanam di AI Workforce, bukan menu terpisah.
if(communicationContent&&employeeChatElement)communicationContent.appendChild(employeeChatElement);
function selectGameTab(tab,showTabs=true){
 const tabs=document.querySelector(".game-hud-tabs");if(tabs)tabs.hidden=!showTabs;
 document.querySelectorAll("[data-game-tab]").forEach(b=>b.classList.toggle("active",b.dataset.gameTab===tab));
 document.querySelectorAll(".game-hud-view").forEach(v=>v.hidden=v.id!=="gameView-"+tab);
 if(["employees","tasks","overview","workforce","performance"].includes(tab)){refreshGameData();if(tab==="workforce")renderAIWorkforce();if(tab==="performance")renderEmployeePerformance();}
}
function setZoreLayer(layer) {
  const destinations = [
    "office",
    "employees",
    "tasks",
    "workforce",
    "performance",
    "communication",
    "company"
  ];

  if (!destinations.includes(layer) && layer !== "backend") {
    layer = "office";
  }

  document.querySelectorAll("#layerNav [data-layer]").forEach((button) => {
    const active = button.dataset.layer === layer;
    button.classList.toggle("active", active);

    if (active) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });

  hudPanel.classList.remove("open");
  communicationLayer.hidden = true;
  backendLayer.hidden = true;

  if (layer === "office") {
    return;
  }

  if (["employees", "tasks", "workforce", "company"].includes(layer)) {
    hudPanel.classList.add("open");

    const tabByLayer = {
      employees: "employees",
      tasks: "tasks",
      workforce: "workforce",
      performance: "performance",
      company: "overview"
    };

    selectGameTab(tabByLayer[layer], false);

    const heading = document.querySelector(".game-hud-header b");
    if (heading) {
      heading.textContent = {
        employees: "EMPLOYEE CENTER",
        tasks: "MISSION & TASK CENTER",
        workforce: "AI WORKFORCE CENTER",
        performance: "EMPLOYEE PERFORMANCE CENTER",
        company: "COMPANY MANAGEMENT"
      }[layer];
    }
    return;
  }

  if (layer === "communication") {
    communicationLayer.hidden = false;
    loadNaturalChatList();
    return;
  }

  if (layer === "backend") {
    backendLayer.hidden = false;
    updateBackendLayer();
  }
}
function updateBackendLayer(){
 const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
 set("backendDbStatus",gameUser?"Terhubung · sesi aktif":"Belum ada sesi database");
 set("backendEmployeeCount",gameEmployees.length+"/12");
 set("backendProfileCount",gameProfiles.filter(p=>p.enabled).length+"/12");
 set("backendMindCount",gameMinds.length+"/12");
 set("backendTaskCount",String(gameTasks.length));
 set("backendRenderStatus",engine?"Babylon.js aktif":"Engine belum siap");
 set("backendRenderDetail",engine.getRenderWidth()+" × "+engine.getRenderHeight()+" · "+quality+" · "+(mobile?"mobile":"desktop"));
}
layerNav?.addEventListener("click",event=>{
 const button=event.target.closest("[data-layer]");if(button)setZoreLayer(button.dataset.layer);
});
document.querySelectorAll("[data-layer-close]").forEach(button=>button.addEventListener("click",()=>setZoreLayer("office")));
document.getElementById("layerZoomIn")?.addEventListener("click",()=>{camera.radius=Math.max(camera.lowerRadiusLimit,camera.radius-4);});
document.getElementById("layerZoomOut")?.addEventListener("click",()=>{camera.radius=Math.min(camera.upperRadiusLimit,camera.radius+4);});
let cutawayEnabled=false,interiorMode=false;
function setCutaway(enabled){
 cutawayEnabled=enabled;
 for(const mesh of cutawayRoofMeshes)mesh.setEnabled(!enabled);
 for(const mesh of cutawayWallMeshes)mesh.setEnabled(!enabled);
 const button=document.getElementById("layerCutawayToggle");
 if(button){button.textContent=enabled?"Atap/Dinding: Terbuka":"✂ Cutaway";button.setAttribute("aria-pressed",String(enabled));}
}
function setInteriorMode(enabled){
 interiorMode=enabled;
 camera.setTarget(enabled?new Vector3(0,1.6,0):new Vector3(0,2,0));
 camera.alpha=enabled?-Math.PI/2:-Math.PI/4;
 camera.beta=enabled?1.12:1.02;
 camera.radius=enabled?34:82;
 const button=document.getElementById("layerInteriorToggle");
 if(button){button.textContent=enabled?"↗ Eksterior":"👁 Interior";button.setAttribute("aria-pressed",String(enabled));}
 if(enabled)setCutaway(true);else setCutaway(false);
}
document.getElementById("layerCutawayToggle")?.addEventListener("click",()=>setCutaway(!cutawayEnabled));
document.getElementById("layerInteriorToggle")?.addEventListener("click",()=>setInteriorMode(!interiorMode));
document.getElementById("layerExteriorToggle")?.addEventListener("click",()=>{setInteriorMode(false);setCutaway(false);});
document.getElementById("layerCameraReset")?.addEventListener("click",()=>{setInteriorMode(false);setCutaway(false);camera.setTarget(new Vector3(0,0,0));camera.alpha=-Math.PI/2;camera.beta=1.08;camera.radius=82;});
document.getElementById("layerDebugToggle")?.addEventListener("click",event=>{
 const enabled=document.body.classList.toggle("zore-debug-on");event.currentTarget.setAttribute("aria-pressed",String(enabled));
 event.currentTarget.textContent=enabled?"Debug: ON":"Debug";
});

/* ZORE GAME DATA HUD — live employee roster, tasks, approvals and coin ledger. */
const hud=document.getElementById("gameHud"),hudPanel=document.getElementById("gameHudPanel");
const hudBalance=document.getElementById("gameCoinBalance"),hudRoster=document.getElementById("gameEmployeeList"),hudDetails=document.getElementById("gameEmployeeDetails"),hudOverview=document.getElementById("gameOverview");
let gameUser=null,gameEmployees=[],gameTasks=[],gameLedger=[],gameProfiles=[],gameMinds=[],selectedGameEmployee=null;
const safeText=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const gameStatus={queued:"Antrean",in_progress:"Bekerja",submitted:"Menunggu persetujuan",revision:"Revisi",approved:"Disetujui",failed:"Gagal"};
function employeeCoins(idx){return gameLedger.filter(x=>Number(x.employee_idx)===Number(idx)&&["employee_reward","quality_bonus"].includes(x.entry_type)).reduce((n,x)=>n+Number(x.amount||0),0);}
function renderGameOverview(){
 const approved=gameTasks.filter(t=>t.status==="approved").length;
 const active=gameTasks.filter(t=>["queued","in_progress","revision","submitted"].includes(t.status)).length;
 const failed=gameTasks.filter(t=>t.status==="failed").length;
 const level=1+Math.floor(approved/5),progress=(approved%5)*20;
 const earned=gameLedger.filter(x=>["employee_reward","quality_bonus"].includes(x.entry_type)).reduce((n,x)=>n+Number(x.amount||0),0);
 const treasury=gameLedger.filter(x=>x.entry_type==="company_treasury").reduce((n,x)=>n+Number(x.amount||0),0);
 hudOverview.innerHTML='<section class="game-welcome"><span>SIMULASI PERUSAHAAN ZORE</span><h2>Level Perusahaan '+level+'</h2><p>'+approved+' hasil kerja disetujui · '+active+' pekerjaan berjalan</p><div class="game-level-track"><i style="width:'+progress+'%"></i></div><small>'+progress+'% menuju level '+(level+1)+' · '+(5-approved%5)+' persetujuan lagi</small></section><div class="game-stat-grid"><article><b>🪙 '+earned.toLocaleString("id-ID")+'</b><small>Total koin karyawan</small></article><article><b>🏦 '+treasury.toLocaleString("id-ID")+'</b><small>Kas perusahaan</small></article><article><b>👥 '+gameEmployees.length+'</b><small>Karyawan terhubung</small></article><article><b>⚙️ '+active+'</b><small>Tugas aktif / antrean</small></article></div><section class="game-milestone"><h3>Target perusahaan berikutnya</h3><p>Selesaikan '+(5-approved%5)+' hasil kerja lagi untuk naik level. Koin tetap hanya diberikan setelah hasil nyata lolos persetujuan.</p><button class="game-primary" data-game-open-tab="tasks">Lihat tugas perusahaan →</button></section><section class="game-milestone"><h3>Aktivitas terbaru</h3>'+gameTasks.slice(0,4).map(t=>'<p class="game-recent-row"><b>'+safeText(t.title)+'</b><small>'+safeText(gameStatus[t.status]||t.status)+'</small></p>').join("")+'</section><section class="game-milestone"><h3>Struktur organisasi ZORE</h3><p>Susunan divisi dan penanggung jawab berdasarkan roster karyawan yang berhasil dimuat.</p>'+hudRoster.innerHTML+'</section>'+(failed?'<p class="game-warning">'+failed+' tugas gagal perlu diperiksa.</p>':"");
}
function renderEmployeePerformance(){
 const summary=document.getElementById("employeePerformanceSummary"),list=document.getElementById("employeePerformanceList");
 if(!summary||!list)return;
 const approved=gameTasks.filter(t=>t.status==="approved").length;
 const active=gameTasks.filter(t=>["queued","in_progress","revision","submitted"].includes(t.status)).length;
 const failed=gameTasks.filter(t=>t.status==="failed").length;
 const enabled=gameProfiles.filter(p=>p.enabled).length;
 summary.innerHTML='<article><b>'+approved+'</b><small>Hasil disetujui</small></article><article><b>'+active+'</b><small>Tugas aktif / antrean</small></article><article><b>'+failed+'</b><small>Tugas gagal</small></article><article><b>'+enabled+'/12</b><small>Profil AI aktif</small></article>';
 list.innerHTML=gameEmployees.map(e=>{
  const idx=Number(e.idx),tasks=gameTasks.filter(t=>Number(t.employee_idx)===idx);
  const done=tasks.filter(t=>t.status==="approved").length,working=tasks.filter(t=>t.status==="in_progress").length;
  const waiting=tasks.filter(t=>["queued","submitted","revision"].includes(t.status)).length,failedCount=tasks.filter(t=>t.status==="failed").length;
  const profile=gameProfiles.find(p=>Number(p.employee_idx)===idx),mind=gameMinds.find(m=>Number(m.employee_idx)===idx);
  const growth=mind?.growth_notes?String(mind.growth_notes):"Belum ada catatan perkembangan tersimpan.";
  return '<article class="ai-employee-test"><div><b>'+safeText(e.name)+'</b><small>'+safeText(e.role)+' · spesialisasi berdasarkan jabatan</small><small>Profil AI: '+(profile?.enabled?'Aktif':'Tidak aktif / belum terkonfirmasi')+' · '+done+' disetujui · '+working+' dikerjakan · '+waiting+' menunggu · '+failedCount+' gagal</small><small>Perkembangan: '+safeText(growth)+'</small></div><strong>🪙 '+employeeCoins(idx)+'</strong></article>';
 }).join("")||"<p>Data karyawan belum tersedia.</p>";
}
function renderGameTasks(){
 const target=document.getElementById("gameTaskList");
 target.innerHTML=gameTasks.slice(0,60).map(t=>{
 const e=gameEmployees.find(x=>Number(x.idx)===Number(t.employee_idx));
 return '<article class="game-task-row"><b>'+safeText(t.title)+'</b><small>'+safeText(e?.name||"Karyawan tidak diketahui")+' · '+safeText(gameStatus[t.status]||t.status)+' · '+Math.round(Number(t.progress||0)*100)+'%</small>'+(t.status==="submitted"?'<button data-game-approve="'+t.id+'">Setujui hasil & berikan koin</button>':"")+'</article>';
 }).join("")||"<p>Belum ada tugas.</p>";
}
function employeeWorkLabel(idx){
 const t=gameTasks.find(x=>Number(x.employee_idx)===Number(idx)&&["in_progress","submitted","revision","queued","failed"].includes(x.status));
 if(!t)return "Siap menerima tugas";
 return ({in_progress:"Sedang bekerja",submitted:"Menunggu pemeriksaan",revision:"Sedang revisi",queued:"Menunggu antrean",failed:"Butuh bantuan"})[t.status]||"Siap";
}
function renderOrgNode(idx){
 const e=gameEmployees.find(x=>Number(x.idx)===idx);if(!e)return "";
 return '<button class="org-node '+(selectedGameEmployee?.idx===idx?"selected":"")+'" data-game-employee="'+idx+'"><b>'+safeText(e.name)+'</b><small>'+safeText(e.role)+'</small><small class="org-activity">'+safeText(employeeWorkLabel(idx))+'</small><em>🪙 '+employeeCoins(idx)+'</em></button>';
}
function renderGameHud(){
 const treasury=gameLedger.filter(x=>x.entry_type==="company_treasury").reduce((n,x)=>n+Number(x.amount||0),0);
 const total=gameLedger.filter(x=>["employee_reward","quality_bonus"].includes(x.entry_type)).reduce((n,x)=>n+Number(x.amount||0),0);
 hudBalance.textContent=total.toLocaleString("id-ID")+" koin karyawan · "+treasury.toLocaleString("id-ID")+" kas perusahaan";
 const teams=[
  {title:"Kreatif & Konten",ids:[2,3,8,7]},
  {title:"Desain 3D & Animasi",ids:[5,9,10,4,6]},
  {title:"Teknologi & Pengembangan",ids:[11]}
 ];
 hudRoster.innerHTML='<div class="org-chart"><div class="org-level org-ceo">'+renderOrgNode(0)+'</div><div class="org-connector"></div><div class="org-level org-manager">'+renderOrgNode(1)+'</div><div class="org-connector"></div><div class="org-teams">'+teams.map(team=>'<section class="org-team"><h4>'+team.title+'</h4><div class="org-team-members">'+team.ids.map(renderOrgNode).join("")+'</div></section>').join("")+'</div></div>';
 renderSelectedGameEmployee();renderGameTasks();renderGameOverview();
}
function renderSelectedGameEmployee(){
 if(!selectedGameEmployee){hudDetails.innerHTML="<p>Pilih nama pada struktur organisasi untuk melihat profil dan tugas.</p>";return;}
 const e=selectedGameEmployee,tasks=gameTasks.filter(t=>Number(t.employee_idx)===Number(e.idx)).slice(0,8);
 hudDetails.innerHTML='<button class="game-primary" data-game-chat="'+e.idx+'">💬 Bicara dengan '+safeText(e.name)+'</button><div class="game-detail-head"><div><span>PROFIL KARYAWAN ZORE #'+e.idx+'</span><h3>'+safeText(e.name)+'</h3><p>'+safeText(e.role)+'</p></div><strong>🪙 '+employeeCoins(e.idx)+' koin</strong></div><p class="game-persona">'+safeText(e.persona||"Spesialis tim ZORE AI.")+'</p>'+(Number(e.idx)>0&&Number(e.idx)!==4?'<button class="game-primary" data-game-assign="'+e.idx+'">＋ Beri tugas kepada '+safeText(e.name)+'</button>':'<p class="game-persona">Peran ini tidak menerima penugasan langsung.</p>')+'<h4>Tugas karyawan</h4>'+ (tasks.map(t=>'<article class="game-task-row"><b>'+safeText(t.title)+'</b><small>'+safeText(gameStatus[t.status]||t.status)+' · '+Math.round(Number(t.progress||0)*100)+'%</small>'+(t.status==="submitted"?'<button data-game-approve="'+t.id+'">Setujui hasil & berikan koin</button>':"")+'</article>').join("")||"<p>Belum ada tugas.</p>");
}
async function refreshGameData(){
 if(!supabase){hudRoster.innerHTML="<p>Koneksi database tidak tersedia.</p>";return;}
 const {data:{session},error:se}=await supabase.auth.getSession();
 if(se||!session?.user){hudRoster.innerHTML="<p>Sesi tidak ditemukan. Masuk melalui dashboard ZORE terlebih dahulu.</p>";hudBalance.textContent="Belum terhubung";return;}
 gameUser=session.user;
 startAutonomousEmployeeMind();
 if(!naturalChatStartedForUser&&localStorage.getItem("zoreNaturalChatEnabled")!=="0"){
  naturalChatStartedForUser=true;
  setNaturalChatMode(true);
 }
 startOfficeCommunicationRealtime();
  startPurchasedAssetRealtime();
 startEmployeeBehaviorRealtime();
 const [er,tr,lr,pr,mr]=await Promise.all([
  supabase.from("office_employees").select("idx,name,role,persona").eq("owner_id",gameUser.id).order("idx"),
  supabase.from("office_tasks").select("id,employee_idx,title,status,progress,created_at,approved_at").eq("owner_id",gameUser.id).order("created_at",{ascending:false}).limit(100),
  supabase.from("zore_coin_ledger").select("employee_idx,entry_type,amount,task_id,created_at").eq("owner_id",gameUser.id).order("created_at",{ascending:false}).limit(500),
  supabase.from("office_employee_ai_profiles").select("employee_idx,enabled,provider,model").eq("owner_id",gameUser.id),
  supabase.from("office_employee_minds").select("employee_idx,core_identity,ambition,long_term_goal,current_goal,motivation_state,initiative,last_reflection,growth_notes,updated_at").eq("owner_id",gameUser.id)
 ]);
 const err=er.error||tr.error||lr.error||pr.error||mr.error;if(err){hudRoster.innerHTML="<p>Gagal memuat data: "+safeText(err.message)+"</p>";return;}
 gameEmployees=er.data||[];gameTasks=tr.data||[];gameLedger=lr.data||[];gameProfiles=pr.data||[];gameMinds=mr.data||[];
 console.info("ZORE live behavior sync",gameEmployees.map(e=>{const b=employeeBehaviorFor(e.idx);return {idx:e.idx,name:e.name,persona:!!e.persona,mind:!!gameMinds.find(m=>Number(m.employee_idx)===Number(e.idx)),goal:b.currentGoal,motivation:b.motivation,status:b.status};}));
 if(!selectedGameEmployee&&gameEmployees.length)selectedGameEmployee=gameEmployees.find(e=>Number(e.idx)===1)||gameEmployees[0];
 renderGameHud();
 renderAIWorkforce();
 renderEmployeePerformance();
}

function renderAIWorkforce(){
 const statusEl=document.getElementById("aiWorkforceStatus");
 const stats=document.getElementById("aiWorkforceStats");
 const list=document.getElementById("aiEmployeeTests");
 const initiator=document.getElementById("aiDiscussionInitiator");
 const participants=document.getElementById("aiDiscussionParticipants");
 const chatSpeaker=document.getElementById("aiChatSpeaker"),chatRecipient=document.getElementById("aiChatRecipient"),chatGroup=document.getElementById("aiChatGroupParticipants");
 if(!statusEl||!stats||!list)return;
 const enabledProfiles=gameProfiles.filter(p=>p.enabled).length;
 statusEl.textContent=gameEmployees.length+" identitas · "+enabledProfiles+" profil AI aktif · "+gameMinds.length+" memori identitas tersedia.";
 stats.innerHTML='<article><b>'+gameEmployees.length+'/12</b><small>Identitas karyawan</small></article><article><b>'+enabledProfiles+'/12</b><small>Profil AI aktif</small></article><article><b>'+gameMinds.length+'/12</b><small>Memori individual</small></article>';
 list.innerHTML=gameEmployees.map(e=>'<article class="ai-employee-test" data-ai-employee="'+Number(e.idx)+'"><div><b>'+safeText(e.name)+'</b><small>'+safeText(e.role)+'</small></div><small id="ai-test-status-'+Number(e.idx)+'">Belum diuji</small><button type="button" data-ai-test="'+Number(e.idx)+'">Uji AI</button></article>').join("");
 const options=gameEmployees.map(e=>'<option value="'+Number(e.idx)+'">'+safeText(e.name)+' · '+safeText(e.role)+'</option>').join("");
 if(initiator&&!initiator.dataset.ready){initiator.innerHTML=options;initiator.value="1";initiator.dataset.ready="1";}
 if(participants&&!participants.dataset.ready){participants.innerHTML=options;[1,11].forEach(i=>{const o=[...participants.options].find(x=>Number(x.value)===i);if(o)o.selected=true;});participants.dataset.ready="1";}
 if(chatSpeaker&&!chatSpeaker.dataset.ready){chatSpeaker.innerHTML=options;chatSpeaker.value="1";chatSpeaker.dataset.ready="1";}
 if(chatRecipient&&!chatRecipient.dataset.ready){chatRecipient.innerHTML=options;chatRecipient.value="11";chatRecipient.dataset.ready="1";}
 if(chatGroup&&!chatGroup.dataset.ready){chatGroup.innerHTML=options;[1,5,11].forEach(i=>{const o=[...chatGroup.options].find(x=>Number(x.value)===i);if(o)o.selected=true;});chatGroup.dataset.ready="1";}
}
async function runEmployeeCapabilityTest(idx){
 const status=document.getElementById("ai-test-status-"+idx);
 if(status)status.textContent="AI sedang diuji…";
 const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"employee_check",employee_idx:Number(idx)}});
 if(error||data?.error){if(status)status.textContent="Gagal: "+safeText(data?.message||error?.message||data?.error||"unknown");return {ok:false,message:data?.message||error?.message||data?.error};}
 if(status)status.textContent="Lulus respons · "+safeText(data.provider||data.model);
 const result=document.getElementById("aiDiscussionResult");
 if(result)result.textContent=data.employee+" ("+data.role+")\\n"+data.output;
 return {ok:true,data};
}
document.getElementById("aiWorkforceRefresh")?.addEventListener("click",async()=>{await refreshGameData();renderAIWorkforce();});
document.getElementById("aiEmployeeTests")?.addEventListener("click",async event=>{
 const btn=event.target.closest("[data-ai-test]");if(!btn)return;
 btn.disabled=true;
 try{await runEmployeeCapabilityTest(Number(btn.dataset.aiTest));}
 finally{btn.disabled=false;}
});
document.getElementById("aiTestAll")?.addEventListener("click",async()=>{
 if(!confirm("Ini akan mengirim hingga 12 permintaan AI berurutan. Lanjutkan pengujian semua karyawan?"))return;
 const button=document.getElementById("aiTestAll");button.disabled=true;
 let passed=0,failed=0;
 try{
  for(const e of gameEmployees){const result=await runEmployeeCapabilityTest(Number(e.idx));if(result.ok)passed++;else failed++;}
  const status=document.getElementById("aiWorkforceStatus");
  status.textContent="Pengujian selesai: "+passed+" berhasil, "+failed+" gagal. Karyawan yang gagal perlu diperiksa log providernya.";
 }finally{button.disabled=false;}
});
document.getElementById("aiStartDiscussion")?.addEventListener("click",async()=>{
 const topic=document.getElementById("aiDiscussionTopic").value.trim();
 const initiatorIdx=Number(document.getElementById("aiDiscussionInitiator").value);
 const select=document.getElementById("aiDiscussionParticipants");
 const selected=[...select.selectedOptions].map(o=>Number(o.value));
 if(!topic){alert("Isi topik diskusi terlebih dahulu.");return;}
 if(!selected.includes(initiatorIdx))selected.unshift(initiatorIdx);
 const unique=[...new Set(selected)].slice(0,4);
 if(unique.length<2){alert("Pilih minimal dua peserta diskusi.");return;}
 const button=document.getElementById("aiStartDiscussion"),result=document.getElementById("aiDiscussionResult");
 button.disabled=true;result.textContent="Menjalankan diskusi AI-ke-AI. Setiap peserta akan menghasilkan respons dari profil dan instruksi individual…";
 try{
  const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"start_discussion",topic,initiator_idx:initiatorIdx,participant_indices:unique}});
  if(error||data?.error)throw new Error(data?.message||data?.error||error?.message||"Diskusi gagal.");
  result.innerHTML='<b>Diskusi selesai · '+data.transcript.length+' respons AI nyata</b><br>'+data.transcript.map(t=>'<div class="ai-result-message"><b>'+safeText(t.name)+' · '+safeText(t.role)+'</b><br>'+safeText(t.content)+'</div>').join("")+'<p><b>Ringkasan:</b> '+safeText(data.summary?.summary||"Menunggu tinjauan CEO")+'</p><p><b>Status keputusan:</b> menunggu persetujuan CEO</p>';
  await refreshGameData();
 }catch(error){result.textContent="Diskusi belum berhasil: "+String(error.message||error);}
 finally{button.disabled=false;}
});

async function startNaturalEmployeeChat(){
 const speaker=Number(document.getElementById("aiChatSpeaker")?.value);
 const recipient=Number(document.getElementById("aiChatRecipient")?.value);
 const out=document.getElementById("aiNaturalChatResult");
 const button=document.getElementById("aiStartNaturalChat");
 if(speaker===recipient){out.textContent="Pilih dua karyawan yang berbeda.";return;}
 button.disabled=true;out.textContent="AI "+safeText(gameEmployees.find(e=>Number(e.idx)===speaker)?.name||"karyawan")+" sedang mengetik…";
 try{
  const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"start_natural_chat",speaker_idx:speaker,recipient_idx:recipient,reason:"Menyapa rekan kerja dan menanyakan kabar secara alami"}});
  if(error||data?.error)throw new Error(data?.message||data?.error||error?.message||"Obrolan gagal.");
  out.innerHTML=data.messages.map(m=>'<div class="ai-natural-message"><b>'+safeText(m.name)+' · '+safeText(m.role)+'</b><br>'+safeText(m.content)+'</div>').join("");
  showConversationSpeechBubbles(data.messages,[speaker,recipient]);
  await loadNaturalChatList();
 }catch(e){out.textContent="Obrolan gagal: "+String(e.message||e);}
 finally{button.disabled=false;}
}

async function startNaturalGroupChat(){
 const speaker=Number(document.getElementById("aiChatSpeaker")?.value);
 const participants=[...(document.getElementById("aiChatGroupParticipants")?.selectedOptions||[])].map(o=>Number(o.value));
 const out=document.getElementById("aiNaturalChatResult"),button=document.getElementById("aiStartGroupChat");
 if(!participants.includes(speaker))participants.unshift(speaker);
 const unique=[...new Set(participants)].slice(0,4);
 if(unique.length<3){out.textContent="Pilih 3–4 karyawan untuk obrolan grup.";return;}
 button.disabled=true;out.textContent="Beberapa karyawan sedang mengetik dan menanggapi satu sama lain…";
 try{
  const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"start_group_chat",speaker_idx:speaker,recipient_idx:unique.find(i=>i!==speaker),participant_indices:unique,reason:"Obrolan santai antar rekan kerja"}});
  if(error||data?.error)throw new Error(data?.message||data?.error||error?.message||"Obrolan grup gagal.");
  out.innerHTML=data.messages.map(m=>'<div class="ai-natural-message"><b>'+safeText(m.name)+' · '+safeText(m.role)+'</b><br>'+safeText(m.content)+'</div>').join("");
  showConversationSpeechBubbles(data.messages,unique);
  await loadNaturalChatList();
 }catch(e){out.textContent="Obrolan grup gagal: "+String(e.message||e);}
 finally{button.disabled=false;}
}
document.getElementById("aiStartGroupChat")?.addEventListener("click",startNaturalGroupChat);

async function loadNaturalChatList(){
 const select=document.getElementById("aiChatHistorySelect");if(!select)return;
 const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"chat_list"}});
 if(error||data?.error)return;
 select.innerHTML=(data.conversations||[]).map(c=>'<option value="'+safeText(c.id)+'">'+safeText(c.title)+' · '+new Date(c.last_message_at||c.created_at).toLocaleString("id-ID")+'</option>').join("");
}
let naturalChatRealtimeChannel=null;
function renderNaturalChatMessages(messages){
 const out=document.getElementById("aiChatHistory"),names=new Map(gameEmployees.map(e=>[Number(e.idx),e.name]));if(!out)return;
 out.innerHTML=(messages||[]).map(m=>'<div class="ai-natural-message"><b>'+safeText(names.get(Number(m.employee_idx))||"Karyawan")+'</b><br>'+safeText(m.content)+'<small> · '+new Date(m.created_at).toLocaleString("id-ID")+'</small></div>').join("")||"Belum ada pesan.";
}
async function showNaturalChatHistory(){
 const id=document.getElementById("aiChatHistorySelect")?.value,out=document.getElementById("aiChatHistory");if(!id||!out)return;
 out.textContent="Memuat riwayat…";
 const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"chat_history",conversation_id:id}});
 if(error||data?.error){out.textContent="Riwayat gagal dimuat: "+(data?.message||error?.message||data?.error);return;}
 renderNaturalChatMessages(data.messages||[]);
 if(naturalChatRealtimeChannel){await supabase.removeChannel(naturalChatRealtimeChannel);naturalChatRealtimeChannel=null;}
 naturalChatRealtimeChannel=supabase.channel("zore-ai-chat-"+id).on("postgres_changes",{event:"INSERT",schema:"public",table:"office_ai_chat_messages",filter:"conversation_id=eq."+id},async()=>{
  const latest=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"chat_history",conversation_id:id}});
  if(!latest.error&&!latest.data?.error)renderNaturalChatMessages(latest.data.messages||[]);
 }).subscribe();
}
let naturalChatTimer=null,employeeMindTimer=null,employeeMindStarted=false,naturalChatStartedForUser=false;
function startAutonomousEmployeeMind(){
 if(!gameUser||employeeMindStarted)return;
 employeeMindStarted=true;
 const runMindCycle=async()=>{
  if(document.visibilityState!=="visible"||!gameUser)return;
  const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"autonomous_mind_tick"}});
  if(error||data?.error){console.warn("ZORE autonomous mind cycle:",data?.message||error?.message);return;}
  if(data?.success&&data.results?.length)console.info("ZORE employee intentions refreshed",data.results);
 };
 void runMindCycle();
 employeeMindTimer=setInterval(runMindCycle,5*60*1000);
}
function setNaturalChatMode(enabled){
 const button=document.getElementById("aiAutoChatToggle"),status=document.getElementById("aiNaturalChatStatus");
 if(naturalChatTimer)clearInterval(naturalChatTimer);naturalChatTimer=null;
 localStorage.setItem("zoreNaturalChatEnabled",enabled?"1":"0");
 if(button)button.textContent=enabled?"Matikan interaksi spontan":"Aktifkan interaksi spontan saat kantor terbuka";
 if(status)status.textContent=enabled?"Percakapan harian aktif. Pemeriksaan setiap 5 menit; jeda global minimal 10 menit, jeda tiap karyawan minimal 30 menit, maksimal 8 sesi spontan per karyawan per hari.":"Percakapan harian nonaktif.";
 if(enabled){
  const runTick=async()=>{
   if(document.visibilityState!=="visible"||!gameUser)return;
   const {data,error}=await supabase.functions.invoke("zore-ai-orchestrator",{body:{action:"autonomous_chat_tick"}});
   if(error||data?.error){if(status)status.textContent="Interaksi otomatis tertunda: "+(data?.message||error?.message||"provider belum tersedia");return;}
   if(data?.success&&!data.skipped){
    const out=document.getElementById("aiNaturalChatResult");
    if(out)out.innerHTML=data.messages.map(m=>'<div class="ai-natural-message"><b>'+safeText(m.name)+' · '+safeText(m.role)+'</b><br>'+safeText(m.content)+'</div>').join("");
    showConversationSpeechBubbles(data.messages,[]);
    await loadNaturalChatList();
    if(status)status.textContent="Percakapan spontan AI tersimpan · "+new Date().toLocaleTimeString("id-ID");
   }else if(data?.skipped&&status){status.textContent="Menunggu giliran komunikasi berikutnya · "+(data.reason||"batas frekuensi backend");}
  };
  void runTick();
  naturalChatTimer=setInterval(runTick,2*60*1000);
 }
}
document.getElementById("aiStartNaturalChat")?.addEventListener("click",startNaturalEmployeeChat);
document.getElementById("aiLoadChatHistory")?.addEventListener("click",showNaturalChatHistory);
document.getElementById("aiAutoChatToggle")?.addEventListener("click",()=>setNaturalChatMode(localStorage.getItem("zoreNaturalChatEnabled")!=="1"));
// Autonomous schedulers are started after refreshGameData confirms an authenticated session.
// Users may explicitly disable spontaneous chat; that preference is preserved across visits.
startAutonomousEmployeeMind();

async function gameAssignTask(idx){
 const e=gameEmployees.find(x=>Number(x.idx)===Number(idx));if(!e)return;
 const title=prompt("Judul tugas untuk "+e.name+":");if(!title?.trim())return;
 const instructions=prompt("Instruksi dan kriteria hasil:")||"";
 const {error}=await supabase.rpc("office_assign_task",{p_idx:Number(idx),p_title:title.trim(),p_instr:instructions,p_est:30});
 if(error){alert("Tugas gagal dikirim: "+error.message);return;}
 await refreshGameData();alert("Tugas tersimpan dan terhubung dengan "+e.name+". Worker ZORE akan memprosesnya sesuai antrean.");
}
async function gameApproveTask(id){
 if(!confirm("Setujui hasil ini? Koin hanya diberikan setelah validasi hasil oleh server."))return;
 const {error}=await supabase.rpc("office_review_task",{p_task:id,p_approve:true,p_note:null});
 if(error){alert("Persetujuan ditolak: "+error.message);return;}
 await refreshGameData();alert("Hasil disetujui. Saldo koin diperbarui.");
}
document.querySelectorAll("[data-game-tab]").forEach(button=>button.addEventListener("click",()=>{
 const tab=button.dataset.gameTab;
 document.querySelectorAll("[data-game-tab]").forEach(b=>b.classList.toggle("active",b===button));
 document.querySelectorAll(".game-hud-view").forEach(v=>v.hidden=v.id!=="gameView-"+tab);
 if(tab==="employees"||tab==="tasks"||tab==="overview"||tab==="workforce"||tab==="performance"){refreshGameData();if(tab==="workforce")renderAIWorkforce();if(tab==="performance")renderEmployeePerformance();}
}));
hud.addEventListener("click",async event=>{
 const eb=event.target.closest("[data-game-employee]"),ab=event.target.closest("[data-game-assign]"),ok=event.target.closest("[data-game-approve]"),tb=event.target.closest("[data-game-open-tab]"),cb=event.target.closest("[data-game-chat]");
 if(eb){selectedGameEmployee=gameEmployees.find(e=>Number(e.idx)===Number(eb.dataset.gameEmployee));renderGameHud();}
 if(cb){const e=gameEmployees.find(x=>Number(x.idx)===Number(cb.dataset.gameChat));if(e)await openEmployeeChat(e);}
 if(ab)await gameAssignTask(ab.dataset.gameAssign);
 if(ok)await gameApproveTask(ok.dataset.gameApprove);
 if(tb){const tab=tb.dataset.gameOpenTab;document.querySelectorAll("[data-game-tab]").forEach(b=>b.classList.toggle("active",b.dataset.gameTab===tab));document.querySelectorAll(".game-hud-view").forEach(v=>v.hidden=v.id!=="gameView-"+tab);}
});
document.getElementById("gameHudToggle").addEventListener("click",()=>hudPanel.classList.toggle("open"));
document.getElementById("gameHudClose").addEventListener("click",()=>setZoreLayer("office"));
document.getElementById("gameHudRefresh").addEventListener("click",refreshGameData);
refreshGameData();
function employeeIdxFromNode(node){let cur=node;while(cur){const m=cur.metadata||{},v=m.employeeIdx??m.employee_idx;if(v!==undefined&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<=11)return Number(v);const name=String(cur.name||"");const match=name.match(/(?:employee|karyawan|character|char|staff|agent)[_\s-]*(\d{1,2})/i);if(match){const n=Number(match[1]);if(n>=1&&n<=12)return n-1;if(n===0)return 0;}const e=gameEmployees.find(x=>x.name&&name.toLowerCase().includes(x.name.toLowerCase()));if(e)return Number(e.idx);cur=cur.parent;}return null;}
let clickStart=null;canvas.addEventListener("pointerdown",e=>{clickStart={x:e.clientX,y:e.clientY,t:performance.now()};},{passive:true});canvas.addEventListener("pointerup",e=>{if(!clickStart)return;const p=clickStart;clickStart=null;if(Math.hypot(e.clientX-p.x,e.clientY-p.y)>7||performance.now()-p.t>500)return;const hit=scene.pick(scene.pointerX,scene.pointerY);if(!hit?.hit||!hit.pickedMesh)return;const idx=employeeIdxFromNode(hit.pickedMesh),employee=gameEmployees.find(x=>Number(x.idx)===idx);if(employee)openEmployeeChat(employee);else if(idx===null)status.textContent="Klik karakter belum memiliki ID mesh; pilih karyawan dari panel Karyawan untuk membuka chat.";});
loadBundledOffice();
status.textContent="Babylon.js aktif · siap memuat model Blender (.glb)";
window.addEventListener("beforeunload",()=>{disposed=true;resizeObserver.disconnect();engine.dispose();});
