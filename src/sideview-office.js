const canvas=document.querySelector("#office-scene"),ctx=canvas.getContext("2d"),wrap=canvas.parentElement,card=document.querySelector("#room-card");
const floors=[
 {name:"FLOOR 01 · MAIN FLOOR",rooms:[["MAIN LOBBY",0.18],["RECEPTION",0.15],["WAITING LOUNGE",0.19],["PANTRY",0.17],["EMPLOYEE LOUNGE",0.17]]},
 {name:"FLOOR 02 · BUSINESS",rooms:[["MARKETING",0.23],["FINANCE",0.18],["HUMAN RESOURCES",0.2],["OPERATIONS",0.25]]},
 {name:"FLOOR 03 · PRODUCTION",rooms:[["DEVELOPMENT",0.27],["DESIGN STUDIO",0.2],["IT SUPPORT",0.17],["QUALITY ASSURANCE",0.2]]},
 {name:"FLOOR 04 · EXECUTIVE & RESEARCH",rooms:[["EXECUTIVE OFFICE",0.22],["AI RESEARCH LAB",0.25],["R&D CENTER",0.2],["MEETING ROOM",0.2]]}
];
let scale=1,offsetX=0,offsetY=0,activeFloor="all",drag=null,roomRects=[];
function resize(){const r=wrap.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(r.width*d);canvas.height=Math.round(r.height*d);ctx.setTransform(d,0,0,d,0,0);draw()}
function rounded(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}}
function draw(){const w=wrap.clientWidth,h=wrap.clientHeight;ctx.clearRect(0,0,w,h);ctx.save();ctx.translate(w/2+offsetX,h/2+offsetY);ctx.scale(scale,scale);const bw=Math.min(1000,w*0.88),left=-bw/2,top=-Math.min(290,h*.43),fh=126,wall="#294b5c",floor="#9b7653";roomRects=[]; 
 // roof and connected building shell
 rounded(left-13,top-24,bw+26,20,5,"#173d52","#4b7184");ctx.fillStyle="#66d9e9";ctx.font="800 10px system-ui";ctx.textAlign="center";ctx.fillText("ZORE AI  ·  HEADQUARTERS",0,top-10);
 floors.forEach((f,fi)=>{const y=top+fi*fh;if(activeFloor!=="all"&&Number(activeFloor)!==fi){ctx.globalAlpha=.18}
 rounded(left,y,bw,fh-8,4,"#122c3c","#416176");ctx.fillStyle="#213d4d";ctx.fillRect(left,y+fh-17,bw,9);ctx.fillStyle=floor;ctx.fillRect(left,y+fh-20,bw,4);
 ctx.fillStyle="#91b4c5";ctx.font="700 9px system-ui";ctx.textAlign="left";ctx.fillText(f.name,left+12,y+15);
 const usableY=y+24,usableH=fh-49,total=f.rooms.reduce((s,a)=>s+a[1],0),gap=5;let x=left+7;const roomW=(bw-14-gap*(f.rooms.length-1))*0;let available=bw-14-gap*(f.rooms.length-1),sum=total;
 f.rooms.forEach(([name,weight],ri)=>{const rw=available*weight/sum;rounded(x,usableY,rw,usableH,3,ri%2?"#173749":"#1b4052","#547487");ctx.fillStyle="#c4dce5";ctx.font="700 9px system-ui";ctx.textAlign="center";ctx.fillText(name,x+rw/2,usableY+18,Math.max(50,rw-8));ctx.fillStyle="#7ba1b3";ctx.fillRect(x+rw*.2,usableY+usableH-23,rw*.6,4);ctx.fillStyle="#b8d8e2";ctx.fillRect(x+rw*.2,usableY+usableH-34,rw*.6,10);ctx.fillStyle="#67d8e7";ctx.fillRect(x+rw*.24,usableY+usableH-31,rw*.16,4);roomRects.push({x,y:usableY,w:rw,h:usableH,name,floor:fi});if(ri<f.rooms.length-1){ctx.fillStyle="#9bc2cf";ctx.fillRect(x+rw-2,usableY+usableH-28,4,25)}x+=rw+gap});
 // elevator / stair core at far right visually joins every floor
 ctx.globalAlpha=activeFloor==="all"?1:.18;rounded(left+bw-27,y+6,20,fh-31,3,"#244b60","#6a91a1");ctx.fillStyle="#a8dbe4";ctx.font="7px system-ui";ctx.textAlign="center";ctx.fillText("LIFT",left+bw-17,y+fh/2-2);ctx.globalAlpha=1;
 if(activeFloor!=="all")ctx.globalAlpha=1;
 });
 // side facade pillars
 ctx.fillStyle="#365b6d";ctx.fillRect(left-10,top,bw>0?10:0,fh*4-8);ctx.fillRect(left+bw,top,10,fh*4-8);
 ctx.restore();ctx.textAlign="left"}
function fit(){scale=Math.min(1,(wrap.clientWidth-34)/1000,(wrap.clientHeight-30)/(126*4+35));offsetX=0;offsetY=0;draw()}
function showFloor(v){activeFloor=v;document.querySelectorAll("[data-floor]").forEach(b=>b.classList.toggle("active",b.dataset.floor===v));draw()}
document.querySelectorAll("[data-floor]").forEach(b=>b.addEventListener("click",()=>showFloor(b.dataset.floor)));
document.querySelector("#zoom-in").addEventListener("click",()=>{scale=Math.min(1.8,scale*1.15);draw()});document.querySelector("#zoom-out").addEventListener("click",()=>{scale=Math.max(.45,scale/1.15);draw()});document.querySelector("#fit-view").addEventListener("click",fit);
canvas.addEventListener("pointerdown",e=>{drag={x:e.clientX,y:e.clientY,ox:offsetX,oy:offsetY,moved:false};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener("pointermove",e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;offsetX=drag.ox+dx;offsetY=drag.oy+dy;draw()});
canvas.addEventListener("pointerup",e=>{if(drag&&!drag.moved){const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left-wrap.clientWidth/2-offsetX)/scale,y=(e.clientY-r.top-wrap.clientHeight/2-offsetY)/scale;const hit=roomRects.find(a=>x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h);if(hit){card.hidden=false;card.innerHTML="<strong>"+hit.name+"</strong><small>"+floors[hit.floor].name+" · Detail operasional akan dihubungkan ke data ZORE setelah audit skema.</small>"}else card.hidden=true}drag=null});
new ResizeObserver(resize).observe(wrap);resize();fit();