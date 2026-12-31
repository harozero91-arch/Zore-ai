import { supabase } from './supabase.js';

const canvas = document.querySelector('#office-scene');
const ctx = canvas?.getContext('2d');
const wrap = canvas?.parentElement;
const card = document.querySelector('#room-card');
const statusNode = document.querySelector('#sv-live-status');
const countNode = document.querySelector('#sv-employee-count');
const taskNode = document.querySelector('#sv-task-count');
const noticeNode = document.querySelector('#sv-notice');
const aiButton = document.querySelector('#sv-ai-cycle');
const chatButton = document.querySelector('#sv-social-chat');
const refreshButton = document.querySelector('#sv-refresh');
const buildToggle = document.querySelector('#sv-build-toggle');
const buildControls = document.querySelector('#sv-build-controls');
const roomNameInput = document.querySelector('#sv-room-name');
const roomFunctionSelect = document.querySelector('#sv-room-function');
const furnitureTypeSelect = document.querySelector('#sv-furniture-type');
const saveRoomButton = document.querySelector('#sv-save-room');
const upgradeRoomButton = document.querySelector('#sv-upgrade-room');
const addFurnitureButton = document.querySelector('#sv-add-furniture');
const deleteFurnitureButton = document.querySelector('#sv-delete-furniture');
const buildHint = document.querySelector('#sv-build-hint');
if (!canvas || !ctx || !wrap) throw new Error('ZORE Side-view canvas tidak ditemukan.');

const FLOORS = [
  { label: 'LANTAI 1 · PUBLIC & LOUNGE', rooms: [
    ['main-lobby','MAIN LOBBY'],['reception','RECEPTION'],['waiting','WAITING LOUNGE'],['pantry','PANTRY'],['rest','EMPLOYEE REST']
  ]},
  { label: 'LANTAI 2 · BUSINESS', rooms: [
    ['marketing','MARKETING'],['finance','FINANCE'],['hr','HUMAN RESOURCES'],['operations','OPERATIONS']
  ]},
  { label: 'LANTAI 3 · PRODUCTION', rooms: [
    ['development','DEVELOPMENT'],['design','DESIGN STUDIO'],['it','IT SUPPORT'],['qa','QUALITY ASSURANCE'],['game','GAME DEVELOPMENT']
  ]},
  { label: 'LANTAI 4 · EXECUTIVE & RESEARCH', rooms: [
    ['executive','EXECUTIVE OFFICE'],['research','AI RESEARCH LAB'],['rnd','R&D CENTER'],['strategy','BUSINESS STRATEGY'],['meeting','MEETING ROOM']
  ]}
];
const HOME = {
  0:['executive',3], 1:['operations',1], 2:['development',2], 3:['design',2],
  4:['design',2], 5:['design',2], 6:['game',2], 7:['qa',2],
  8:['research',3], 9:['rnd',3], 10:['game',2], 11:['it',2]
};
const PALETTE = ['#d49b62','#5aa5c8','#b77ab2','#77b69a','#c58d75','#8c9ed1','#d1b35e','#6daeb1','#b58a62','#9b85c8','#579b91','#7398bd'];
const WORLD = { width: 1040, height: 700, left: -430, top: -296, buildingWidth: 860, floorHeight: 148, stairWidth: 64 };
let ownerId = null;
let employees = [];
let tasks = [];
let minds = [];
let messages = [];
let activity = [];
let characterState = {};
let characters = [];
let roomRects = [];
let selected = new Set();
let buildMode = false;
let selectedRoomId = null;
let selectedFurnitureId = null;
let furniture = [];
let roomOverrides = {};
let handledIntents = {};
let activeFloor = 'all';
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let pointer = null;
const activePointers = new Map();
let pinchStart = null;
let lastFrame = 0;
let lastSave = 0;
let dirty = false;
let raf = 0;
let loading = false;
let currentUserReady = false;
let realtimeReady = false;
let realtimeChannel = null;
let realtimeOwnerId = null;
let realtimeRefreshTimer = 0;
let autoMindTimer = 0;
let autoChatTimer = 0;

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
const roomFloor = id => FLOORS.findIndex(f => f.rooms.some(r => r[0] === id));
const roomLabel = id => FLOORS.flatMap(f => f.rooms).find(r => r[0] === id)?.[1] || 'KANTOR';
const isFresh = value => value && Date.now() - new Date(value).getTime() < 90000;

function layoutRooms() {
  roomRects = [];
  const {left,top,buildingWidth,floorHeight,stairWidth} = WORLD;
  FLOORS.forEach((floor,fi) => {
    const y = top + (3-fi)*floorHeight;
    const roomArea = buildingWidth - stairWidth - 16;
    const gap = 5;
    const widths = roomArea - gap*(floor.rooms.length-1);
    const weights = floor.rooms.map((_,i) => [1.15,1,1.1,1.05,1][i] || 1);
    const total = weights.reduce((a,b)=>a+b,0);
    let x = left+8;
    floor.rooms.forEach(([id,name],i) => {
      const w = widths*weights[i]/total;
      roomRects.push({id,name,floor:fi,x,y:y+25,w,h:floorHeight-43,cx:x+w/2,cy:y+floorHeight-43});
      x += w+gap;
    });
  });
}
function roomForEmployee(idx) {
  const fixed=HOME[Number(idx)];
  if(fixed)return fixed[0];
  const person=employees.find(e=>Number(e.idx)===Number(idx));
  const role=String(person?.role||'').toLowerCase();
  if(/ceo|chief|direktur|executive|pimpinan/.test(role))return 'executive';
  if(/marketing|brand|pemasaran/.test(role))return 'marketing';
  if(/finance|keuangan|accounting|akunt/.test(role))return 'finance';
  if(/human resource|\bhr\b|sdm|rekrut/.test(role))return 'hr';
  if(/operation|operasional/.test(role))return 'operations';
  if(/game developer|game development/.test(role))return 'game';
  if(/developer|programmer|engineer|software|coding/.test(role))return 'development';
  if(/design|designer|desain|artist/.test(role))return 'design';
  if(/quality|qa|tester|testing/.test(role))return 'qa';
  if(/it support|support|infrastruktur|network/.test(role))return 'it';
  if(/research|peneliti|artificial intelligence|\bai\b/.test(role))return 'research';
  if(/r&d|product development|inovasi/.test(role))return 'rnd';
  if(/strategy|strategi|business/.test(role))return 'strategy';
  return 'main-lobby';
}
function workstationSlots(room) {
  const assigned=employees.filter(e=>roomForEmployee(e.idx)===room.id).length;
  const count=Math.max(1,assigned,Math.floor((room.w-28)/54));
  const groundY=room.y+room.h-13;
  return Array.from({length:count},(_,i)=>({
    x:count===1?room.cx:room.x+24+i*(room.w-48)/(count-1),
    y:groundY
  }));
}
function employeeSeatPosition(idx,room) {
  const colleagues=employees.filter(e=>roomForEmployee(e.idx)===room.id).sort((a,b)=>Number(a.idx)-Number(b.idx));
  const ordinal=Math.max(0,colleagues.findIndex(e=>Number(e.idx)===Number(idx)));
  const slots=workstationSlots(room);
  const slot=slots[ordinal%slots.length];
  const row=Math.floor(ordinal/slots.length);
  return {x:slot.x,y:slot.y-row*18,floor:room.floor,roomId:room.id};
}
function defaultPosition(idx) {
  const room = roomRects.find(r=>r.id===roomForEmployee(idx)) || roomRects[0];
  return employeeSeatPosition(idx,room);
}
function makeCharacters() {
  characters = employees.map(employee => {
    const idx = Number(employee.idx);
    const saved = characterState.employees?.[String(idx)];
    const home = defaultPosition(idx);
    const savedFloor=clamp(Number(saved?.floor)||0,0,3);
    const savedRoom=roomRects.find(r=>r.id===saved?.roomId&&r.floor===savedFloor);
    const start = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
      ? {x:saved.x,y:saved.y,floor:savedFloor,roomId:savedRoom?.id||FLOORS[savedFloor].rooms[0][0]}
      : home;
    return {...employee,idx,...start,home,workRoomId:saved?.workRoomId||home.roomId,returnRoomId:saved?.returnRoomId||null,returnAt:saved?.returnAt||null,from:{...start},target:{...start},route:[],routeStep:0,
      phase:idx*1.17,walk:0,blink:0,selected:false,task:null,latestTask:null,mind:null,bubble:null};
  });
  for (const c of characters) {
    c.task = tasks.find(t=>Number(t.employee_idx)===c.idx && t.status==='in_progress') || null;
    c.latestTask = tasks.find(t=>Number(t.employee_idx)===c.idx) || null;
    c.mind = minds.find(m=>Number(m.employee_idx)===c.idx) || null;
    const msg = messages.find(m=>Number(m.employee_idx)===c.idx && isFresh(m.created_at));
    if (msg) c.bubble = {text:String(msg.content||'').slice(0,95),until:Date.now()+Math.max(0,90000-(Date.now()-new Date(msg.created_at).getTime()))};
  }
  // A fresh Gemini-generated collaboration intention becomes a real in-office visit.
  for (const c of characters) {
    if (!c.mind || !isFresh(c.mind.updated_at) || handledIntents[String(c.idx)]===c.mind.updated_at) continue;
    const match=String(c.mind.initiative||'').match(/^Diskusi dengan\s+(.+?)(?:[.,]|$)/i);
    if (!match) continue;
    const peer=characters.find(p=>p.idx!==c.idx&&p.name.toLowerCase()===match[1].trim().toLowerCase());
    if (peer && c.roomId!==peer.roomId) moveCharacter(c,peer.roomId);
  }
}
function setNotice(message,kind='info') {
  if (!noticeNode) return;
  noticeNode.textContent = message;
  noticeNode.dataset.kind = kind;
}
function updateHeader() {
  if (countNode) countNode.textContent = String(employees.length);
  if (taskNode) taskNode.textContent = String(tasks.filter(t=>['in_progress','queued','processing','pending'].includes(t.status)).length);
  if (statusNode) statusNode.textContent = currentUserReady ? (realtimeReady ? 'SUPABASE REALTIME AKTIF' : 'DATA SUPABASE TERHUBUNG') : 'MENUNGGU LOGIN';
  const dot=document.querySelector('.sv-status .sv-live-dot');
  if(dot)dot.style.background=currentUserReady?(realtimeReady?'#58d8a5':'#d3a85d'):'#d3a85d';
  if (chatButton) chatButton.disabled = selected.size !== 2 || !currentUserReady || loading;
  if (aiButton) aiButton.disabled = !currentUserReady || loading;
}
function queueRealtimeRefresh() {
  clearTimeout(realtimeRefreshTimer);
  realtimeRefreshTimer=setTimeout(async()=>{
    if(loading){queueRealtimeRefresh();return;}
    try{await loadData();draw();}
    catch(error){setNotice('Pembaruan realtime gagal dimuat: '+(error.message||String(error)),'error');}
  },650);
}
function setupRealtime() {
  if(!supabase||!ownerId||realtimeOwnerId===ownerId&&realtimeChannel)return;
  if(realtimeChannel)void supabase.removeChannel(realtimeChannel);
  realtimeOwnerId=ownerId;realtimeReady=false;
  const channel=supabase.channel('zore-sideview-live:'+ownerId);
  for(const table of ['office_employees','office_tasks','office_activity','office_ai_chat_messages']){
    channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'owner_id=eq.'+ownerId},queueRealtimeRefresh);
  }
  realtimeChannel=channel.subscribe(status=>{
    realtimeReady=status==='SUBSCRIBED';
    updateHeader();
    if(realtimeReady)setNotice('Realtime aktif: roster, tugas, aktivitas, dan pesan akan diperbarui otomatis.','success');
  });
}
async function loadData() {
  if (!supabase) throw new Error('Konfigurasi Supabase belum tersedia di halaman ini.');
  const {data:{user},error:authError} = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) {
    currentUserReady=false;
    updateHeader();
    throw new Error('Silakan masuk ke akun ZORE terlebih dahulu agar data karyawan dapat dimuat.');
  }
  ownerId=user.id;
  setupRealtime();
  const [staffRes,taskRes,mindRes,messageRes,activityRes,stateRes] = await Promise.all([
    supabase.from('office_employees').select('idx,name,role,persona').eq('owner_id',ownerId).order('idx'),
    supabase.from('office_tasks').select('id,employee_idx,title,status,progress,updated_at,created_at').eq('owner_id',ownerId).order('updated_at',{ascending:false}).limit(200),
    supabase.from('office_employee_minds').select('employee_idx,current_goal,initiative,motivation_state,updated_at').eq('owner_id',ownerId),
    supabase.from('office_ai_chat_messages').select('employee_idx,content,message_kind,created_at,sender_type,recipient_indices').eq('owner_id',ownerId).eq('sender_type','employee').order('created_at',{ascending:false}).limit(24),
    supabase.from('office_activity').select('employee_idx,kind,message,created_at').eq('owner_id',ownerId).order('created_at',{ascending:false}).limit(12),
    supabase.from('studio_character_states').select('state,updated_at').eq('owner_id',ownerId).maybeSingle()
  ]);
  for (const result of [staffRes,taskRes,mindRes,messageRes,activityRes,stateRes]) if (result.error) throw result.error;
  employees=staffRes.data||[];
  tasks=taskRes.data||[];
  minds=mindRes.data||[];
  messages=messageRes.data||[];
  activity=activityRes.data||[];
  characterState=stateRes.data?.state||{};
  furniture=Array.isArray(characterState.furniture)?characterState.furniture:[];
  roomOverrides=characterState.rooms&&typeof characterState.rooms==='object'?characterState.rooms:{};
  handledIntents=characterState.handledIntents&&typeof characterState.handledIntents==='object'?characterState.handledIntents:{};
  if (!employees.length) throw new Error('Tidak ditemukan roster karyawan untuk akun ini.');
  if (employees.length !== 12) console.warn('Roster aktual ZORE:',employees.length,'dari target 12; UI mengikuti jumlah database dan tidak membuat identitas otomatis.');
  makeCharacters();
  currentUserReady=true;
  updateHeader();
  renderFeed();
}
function renderFeed() {
  const feed=document.querySelector('#sv-activity-feed');
  if (!feed) return;
  const items=[];
  for (const m of messages.slice(0,5)) {
    const person=employees.find(e=>Number(e.idx)===Number(m.employee_idx));
    items.push({at:m.created_at,label:person?.name||'Karyawan',text:String(m.content||'').slice(0,100),kind:'chat'});
  }
  for (const a of activity.slice(0,5)) {
    const person=employees.find(e=>Number(e.idx)===Number(a.employee_idx));
    items.push({at:a.created_at,label:person?.name||'Sistem ZORE',text:String(a.message||a.kind||'Aktivitas tercatat'),kind:'activity'});
  }
  items.sort((a,b)=>new Date(b.at)-new Date(a.at));
  feed.innerHTML=items.slice(0,6).map(item=>'<div class="sv-feed-item"><b>'+esc(item.label)+'</b><span>'+esc(item.text)+'</span><small>'+new Date(item.at).toLocaleString('id-ID')+'</small></div>').join('')||'<p class="sv-empty">Belum ada catatan aktivitas.</p>';
}
function roomAnchor(roomId) {
  const r=roomRects.find(x=>x.id===roomId)||roomRects[0];
  return {x:r.cx,y:r.y+r.h*.62,floor:r.floor,roomId:r.id};
}
function roomDoor(roomId) {
  const room=roomRects.find(r=>r.id===roomId)||roomRects[0];
  return {x:room.cx,y:floorY(room.floor)+WORLD.floorHeight-22,floor:room.floor,roomId};
}
function roomObstacleRects(room) {
  const boxes=workstationSlots(room).map(slot=>({x:slot.x-22,y:slot.y-44,w:44,h:17}));
  const dimensions={
    plant:[20,20],sofa:[42,22],shelf:[30,38],whiteboard:[42,30],
    'meeting-table':[52,22],desk:[42,18],monitor:[24,22],coffee:[24,20]
  };
  for(const item of furniture.filter(f=>f.roomId===room.id&&f.type!=='chair')){
    const [w,h]=dimensions[item.type]||[32,20];
    const x=room.x+clamp(Number(item.x)||.5,.05,.95)*room.w;
    const y=room.y+clamp(Number(item.y)||.6,.08,.92)*room.h;
    boxes.push({x:x-w/2,y:y-h/2,w,h});
  }
  return boxes;
}
function findRoomPath(start,end,room) {
  const cell=10,minX=room.x+7,maxX=room.x+room.w-7,minY=room.y+18,maxY=room.y+room.h-3;
  const cols=Math.max(2,Math.floor((maxX-minX)/cell)+1),rows=Math.max(2,Math.floor((maxY-minY)/cell)+1);
  const toCell=p=>({x:clamp(Math.round((p.x-minX)/cell),0,cols-1),y:clamp(Math.round((p.y-minY)/cell),0,rows-1)});
  const fromCell=p=>({x:minX+p.x*cell,y:minY+p.y*cell});
  const s=toCell(start),goal=toCell(end),key=p=>p.x+','+p.y;
  const obstacles=roomObstacleRects(room);
  const blocked=p=>{
    if((p.x===s.x&&p.y===s.y)||(p.x===goal.x&&p.y===goal.y))return false;
    const point=fromCell(p);
    return obstacles.some(b=>point.x>=b.x&&point.x<=b.x+b.w&&point.y>=b.y&&point.y<=b.y+b.h);
  };
  const queue=[s],came=new Map([[key(s),null]]),dirs=[[1,0],[-1,0],[0,1],[0,-1]];
  let found=false;
  for(let head=0;head<queue.length&&head<cols*rows;head++){
    const current=queue[head];
    if(current.x===goal.x&&current.y===goal.y){found=true;break;}
    for(const [dx,dy] of dirs){
      const next={x:current.x+dx,y:current.y+dy},k=key(next);
      if(next.x<0||next.x>=cols||next.y<0||next.y>=rows||came.has(k)||blocked(next))continue;
      came.set(k,key(current));queue.push(next);
    }
  }
  if(!found)return [start,end];
  const path=[];let k=key(goal);
  while(k){const [x,y]=k.split(',').map(Number);path.push(fromCell({x,y}));k=came.get(k);}
  path.reverse();
  const compact=[start];
  for(let i=1;i<path.length-1;i++){
    const a=compact[compact.length-1],b=path[i],d=path[i+1];
    if((Math.abs(b.x-a.x)<1&&Math.abs(d.x-b.x)<1)||(Math.abs(b.y-a.y)<1&&Math.abs(d.y-b.y)<1))continue;
    compact.push(b);
  }
  compact.push(end);
  return compact;
}
function moveCharacter(c,roomId,targetOverride=null) {
  const target=targetOverride||roomAnchor(roomId),currentRoom=roomRects.find(r=>r.id===c.roomId)||roomRects[0];
  const destinationRoom=roomRects.find(r=>r.id===roomId)||roomRects[0];
  const currentDoor=roomDoor(currentRoom.id),targetDoor=roomDoor(destinationRoom.id);
  if(c.floor!==target.floor&&activeFloor!=='all')setFloor('all');
  const points=[];
  const appendRoomPath=(from,to,room)=>{
    for(const p of findRoomPath(from,to,room).slice(1))points.push({x:p.x,y:p.y,floor:room.floor,roomId:room.id});
  };
  appendRoomPath({x:c.x,y:c.y},currentDoor,currentRoom);
  const stairsX=WORLD.left+WORLD.buildingWidth-WORLD.stairWidth/2;
  if(currentRoom.floor!==destinationRoom.floor){
    points.push({x:stairsX,y:currentDoor.y,floor:currentRoom.floor,roomId:'stairs'});
    const direction=destinationRoom.floor>currentRoom.floor?1:-1;
    for(let floor=currentRoom.floor+direction;direction>0?floor<=destinationRoom.floor:floor>=destinationRoom.floor;floor+=direction){
      points.push({x:stairsX,y:floorY(floor)+WORLD.floorHeight-22,floor,roomId:'stairs'});
    }
  }
  if(currentRoom.id!==destinationRoom.id||currentRoom.floor!==destinationRoom.floor){
    points.push({x:targetDoor.x,y:targetDoor.y,floor:destinationRoom.floor,roomId:destinationRoom.id});
  }
  appendRoomPath(targetDoor,target,destinationRoom);
  c.route=points;c.routeStep=0;c.target=points[0]||target;c.pendingRoomId=roomId;
  dirty=true;
}
function floorY(fi) { return WORLD.top+(3-fi)*WORLD.floorHeight; }
function updateMovement(dt) {
  for (const c of characters) {
    if(c.returnAt&&Date.now()>=new Date(c.returnAt).getTime()&&!c.route.length){const destination=c.returnRoomId||c.workRoomId;c.returnAt=null;c.returnRoomId=null;const room=roomRects.find(r=>r.id===destination);if(room)moveCharacter(c,destination,employeeSeatPosition(c.idx,room));}
    if (!c.route.length) continue;
    const t=c.target,dx=t.x-c.x,dy=t.y-c.y,dist=Math.hypot(dx,dy);
    const speed=95;
    if (dist<2) {
      c.x=t.x;c.y=t.y;c.floor=t.floor;
      c.routeStep++;
      if (c.routeStep>=c.route.length) {c.route=[];c.roomId=c.pendingRoomId||c.roomId;c.pendingRoomId=null;c.home={x:c.x,y:c.y,floor:c.floor,roomId:c.roomId};dirty=true;}
      else c.target=c.route[c.routeStep];
    } else {
      const step=Math.min(dist,speed*dt);
      c.x+=dx/dist*step;c.y+=dy/dist*step;c.walk+=dt*10;
    }
  }
}
function rr(x,y,w,h,r,fill,stroke) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x,y,w,h,r); else ctx.rect(x,y,w,h);
  ctx.fillStyle=fill;ctx.fill();
  if (stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}
}
function drawRoom(r) {
  const override=roomOverrides[r.id]||{};
  const displayName=override.name||r.name;
  const floorShade=['#8a684d','#9a7655','#8b6b50','#a27b56'][r.floor];
  rr(r.x,r.y,r.w,r.h,3,r.floor%2?'#18394a':'#1c4354',Number(override.level||0)>0?'#67dce9':'#527387');
  ctx.fillStyle='#a4c2ce';ctx.font='bold 9px system-ui';ctx.textAlign='center';
  ctx.fillText(displayName,r.cx,r.y+16,Math.max(40,r.w-8));
  ctx.fillStyle='#4d7182';ctx.fillRect(r.x+4,r.y+r.h-12,r.w-8,7);
  ctx.fillStyle=floorShade;ctx.fillRect(r.x+4,r.y+r.h-5,r.w-8,5);
  // Windows and wall lamps
  for(let i=0;i<Math.max(1,Math.floor(r.w/72));i++){
    const wx=r.x+12+i*62;
    if(wx<r.x+r.w-12){rr(wx,r.y+28,25,17,2,'#4b8294','#8ac5d1');ctx.fillStyle='#b8e4e8';ctx.fillRect(wx+11,r.y+28,2,17);}
  }
  // Door opening connects each room to the shared corridor below.
  ctx.fillStyle='#0d2635';ctx.fillRect(r.cx-8,r.y+r.h-2,16,8);
  ctx.strokeStyle='#b3c8cb';ctx.lineWidth=1;ctx.strokeRect(r.cx-7,r.y+r.h-10,14,10);
  // Functional desk cluster and visible seat positions
  for(const slot of workstationSlots(r)){
    const dx=slot.x,gy=slot.y;
    ctx.fillStyle='#8b6040';ctx.fillRect(dx-21,gy-30,42,7);
    ctx.fillStyle='#c5d8d8';ctx.fillRect(dx-16,gy-42,32,11);
    ctx.fillStyle='#5dd5e6';ctx.fillRect(dx-13,gy-39,26,5);
    // Seat is drawn directly under its workstation; character anchor matches its foot position.
    ctx.fillStyle='#63869a';ctx.fillRect(dx-7,gy-27,14,7);ctx.fillRect(dx-7,gy-20,14,5);
    ctx.fillStyle='#54717d';ctx.fillRect(dx-5,gy-15,3,8);ctx.fillRect(dx+2,gy-15,3,8);
  }
}
function drawFurniture(room) {
  for(const item of furniture.filter(f=>f.roomId===room.id)){
    const x=room.x+clamp(Number(item.x)||.5,.05,.95)*room.w;
    const y=room.y+clamp(Number(item.y)||.6,.08,.92)*room.h;
    const selectedItem=item.id===selectedFurnitureId;
    if(item.type==='plant'){
      ctx.fillStyle='#8b6747';ctx.fillRect(x-5,y+2,10,7);ctx.fillStyle='#63b58c';ctx.beginPath();ctx.arc(x,y-5,9,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(x-7,y-1,6,0,Math.PI*2);ctx.fill();
    }else if(item.type==='sofa'){
      rr(x-18,y-7,36,15,4,'#527a91','#9ab8c5');ctx.fillStyle='#9db9c5';ctx.fillRect(x-16,y+7,4,4);ctx.fillRect(x+12,y+7,4,4);
    }else if(item.type==='shelf'){
      rr(x-12,y-19,24,27,2,'#805c3e','#c09a70');ctx.fillStyle='#c49c70';ctx.fillRect(x-10,y-9,20,2);ctx.fillRect(x-10,y,20,2);
    }else if(item.type==='whiteboard'){
      rr(x-18,y-16,36,23,2,'#d8e7e4','#7396a0');ctx.strokeStyle='#5d9ba8';ctx.beginPath();ctx.moveTo(x-11,y-7);ctx.lineTo(x+10,y-7);ctx.moveTo(x-11,y);ctx.lineTo(x+4,y);ctx.stroke();
    }else if(item.type==='meeting-table'){
      rr(x-22,y-5,44,9,3,'#a87a51','#d4ae7e');ctx.fillStyle='#718d9b';ctx.fillRect(x-17,y+4,4,8);ctx.fillRect(x+13,y+4,4,8);
    }else if(item.type==='chair'){
      rr(x-6,y-11,12,10,2,'#63849a','#b2cbd2');ctx.fillStyle='#8da9b7';ctx.fillRect(x-5,y,10,5);ctx.fillRect(x-4,y+5,2,5);ctx.fillRect(x+2,y+5,2,5);
    }else if(item.type==='monitor'){
      rr(x-10,y-15,20,14,2,'#243b4b','#7c9ba8');ctx.fillStyle='#59d5e5';ctx.fillRect(x-7,y-12,14,8);ctx.fillRect(x-1,y-1,2,6);
    }else if(item.type==='coffee'){
      rr(x-10,y-7,20,9,3,'#956a47','#c49a6d');ctx.fillStyle='#e6e2d3';ctx.beginPath();ctx.arc(x,y-11,4,0,Math.PI*2);ctx.fill();
    }else{
      rr(x-15,y-6,30,8,2,'#956a47','#c49a6d');ctx.fillStyle='#6d8795';ctx.fillRect(x-11,y+2,3,8);ctx.fillRect(x+8,y+2,3,8);
    }
    if(selectedItem){ctx.strokeStyle='#65e5f2';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y-3,23,0,Math.PI*2);ctx.stroke();}
  }
}
function hitFurniture(point) {
  let nearest=null,best=22;
  for(const item of furniture){
    const room=roomRects.find(r=>r.id===item.roomId);if(!room)continue;
    const x=room.x+clamp(Number(item.x)||.5,.05,.95)*room.w,y=room.y+clamp(Number(item.y)||.6,.08,.92)*room.h;
    const d=Math.hypot(point.x-x,point.y-y);if(d<best){nearest=item;best=d;}
  }
  return nearest;
}
function drawBuilding() {
  const {left,top,buildingWidth,floorHeight,stairWidth}=WORLD;
  rr(left-14,top-32,buildingWidth+28,floorHeight*4+44,7,'#0b2230','#6a91a3');
  rr(left-24,top-50,buildingWidth+48,20,5,'#173e53','#73a9b8');
  ctx.fillStyle='#7de5ee';ctx.font='900 12px system-ui';ctx.textAlign='center';ctx.fillText('ZORE AI  ·  HEADQUARTERS',left+buildingWidth/2,top-36);
  for(let fi=0;fi<4;fi++){
    const y=floorY(fi);
    rr(left,y,buildingWidth,floorHeight-5,3,'#122d3d','#3f6679');
    ctx.fillStyle='#b9d3da';ctx.font='bold 9px system-ui';ctx.textAlign='left';ctx.fillText(FLOORS[fi].label,left+10,y+14);
    ctx.fillStyle='#8f6b4c';ctx.fillRect(left,y+floorHeight-12,buildingWidth,7);
    roomRects.filter(r=>r.floor===fi).forEach(r=>{drawRoom(r);drawFurniture(r);});
    // shared lift/stairwell visually connects every floor
    rr(left+buildingWidth-stairWidth+5,y+22,stairWidth-10,floorHeight-34,3,'#244b60','#78a5b5');
    ctx.fillStyle='#b7dce2';ctx.font='bold 8px system-ui';ctx.textAlign='center';
    ctx.fillText('LIFT',left+buildingWidth-stairWidth/2,y+44);
    ctx.strokeStyle='#9cc8d2';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(left+buildingWidth-stairWidth+16,y+floorHeight-28);ctx.lineTo(left+buildingWidth-16,y+55);ctx.stroke();
    for(let n=0;n<5;n++){ctx.beginPath();ctx.moveTo(left+buildingWidth-stairWidth+16+n*8,y+floorHeight-28-n*7);ctx.lineTo(left+buildingWidth-stairWidth+25+n*8,y+floorHeight-28-n*7);ctx.stroke();}
    ctx.fillStyle='#294e61';ctx.fillRect(left-8,y,8,floorHeight-5);ctx.fillRect(left+buildingWidth,y,8,floorHeight-5);
    if(activeFloor!=='all'&&Number(activeFloor)!==fi){ctx.fillStyle='#071522aa';ctx.fillRect(left,y,buildingWidth,floorHeight-5);}
  }
  ctx.fillStyle='#6f9cac';ctx.fillRect(left-24,top+floorHeight*4-5,buildingWidth+48,8);
}
function isAtChair(c) {
  const room=roomRects.find(r=>r.id===c.roomId);
  if(!room)return false;
  const anchors=workstationSlots(room);
  for(const item of furniture.filter(f=>f.roomId===room.id&&f.type==='chair')){
    anchors.push({x:room.x+clamp(Number(item.x)||.5,.05,.95)*room.w,y:room.y+clamp(Number(item.y)||.6,.08,.92)*room.h+10});
  }
  return anchors.some(a=>Math.hypot(c.x-a.x,c.y-a.y)<=15);
}
function drawCharacter(c,now) {
  const x=c.x,y=c.y;
  if(activeFloor!=='all'&&Number(activeFloor)!==c.floor)return;
  const walking=c.route.length>0,seated=Boolean(c.task&&!walking&&isAtChair(c));
  const bob=walking?Math.sin(c.walk)*2:Math.sin(now/600+c.phase)*1.1;
  const color=PALETTE[c.idx%PALETTE.length],swing=walking?Math.sin(c.walk)*3:Math.sin(now/850+c.phase)*.6;
  ctx.fillStyle='#020a10aa';ctx.beginPath();ctx.ellipse(x,y+2,11,4,0,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#172b39';ctx.lineWidth=4;ctx.lineCap='round';
  ctx.beginPath();
  if(seated){
    ctx.moveTo(x-4,y-10);ctx.lineTo(x-10,y-4);ctx.lineTo(x-2,y-2);
    ctx.moveTo(x+4,y-10);ctx.lineTo(x+10,y-4);ctx.lineTo(x+2,y-2);
  }else{
    ctx.moveTo(x-4,y-11+bob);ctx.lineTo(x-5+swing,y-2);
    ctx.moveTo(x+4,y-11+bob);ctx.lineTo(x+5-swing,y-2);
  }
  ctx.stroke();
  rr(x-8,seated?y-27:y-29+bob,16,seated?16:19,4,color,'#1a3443');
  ctx.strokeStyle='#e8bfa2';ctx.lineWidth=3;
  ctx.beginPath();
  if(seated){
    ctx.moveTo(x-7,y-23);ctx.lineTo(x-11,y-17);ctx.lineTo(x-4,y-18);
    ctx.moveTo(x+7,y-23);ctx.lineTo(x+11,y-17);ctx.lineTo(x+4,y-18);
  }else{
    ctx.moveTo(x-7,y-24+bob);ctx.lineTo(x-11-swing*.4,y-14+bob);
    ctx.moveTo(x+7,y-24+bob);ctx.lineTo(x+11+swing*.4,y-14+bob);
  }
  ctx.stroke();
  ctx.fillStyle='#f1c6a5';ctx.beginPath();ctx.arc(x,y-36+bob,7,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#202a32';ctx.beginPath();ctx.arc(x,y-39+bob,7,Math.PI,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.ellipse(x-4,y-37+bob,4,3,-.35,Math.PI,Math.PI*2);ctx.fill();
  const blink=Math.sin(now/1900+c.phase*2.1)>.994;
  ctx.strokeStyle='#24323b';ctx.lineWidth=1.2;
  if(blink){ctx.beginPath();ctx.moveTo(x-3,y-36+bob);ctx.lineTo(x-1,y-36+bob);ctx.moveTo(x+2,y-36+bob);ctx.lineTo(x+4,y-36+bob);ctx.stroke();}
  else{ctx.fillStyle='#26333c';ctx.beginPath();ctx.arc(x-2,y-36+bob,0.8,0,Math.PI*2);ctx.arc(x+3,y-36+bob,0.8,0,Math.PI*2);ctx.fill();}
  ctx.strokeStyle='#9d6259';ctx.beginPath();ctx.moveTo(x-1,y-32+bob);ctx.lineTo(x+2,y-32+bob);ctx.stroke();
  ctx.fillStyle='#f7f5e9';ctx.font='bold 8px system-ui';ctx.textAlign='center';
  ctx.fillText(c.name.split(' ')[0],x,y+12,72);
  if(c.task){ctx.fillStyle='#62e0ac';ctx.beginPath();ctx.arc(x+10,y-32+bob,3,0,Math.PI*2);ctx.fill();}
  if(selected.has(c.idx)){ctx.strokeStyle='#69e4f0';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(x,y-20,14,24,0,0,Math.PI*2);ctx.stroke();}
  if(c.bubble&&c.bubble.until>Date.now()){
    const text=c.bubble.text.replace(/\s+/g,' ').slice(0,42);
    rr(x-60,y-68+bob,120,22,6,'#f1f7f8','#70d5e3');
    ctx.fillStyle='#183040';ctx.font='9px system-ui';ctx.textAlign='center';ctx.fillText(text,x,y-54+bob,110);
  }
}
function draw(now=performance.now()) {
  const w=wrap.clientWidth,h=wrap.clientHeight,d=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
  ctx.save();ctx.translate(w/2+offsetX,h/2+offsetY);ctx.scale(scale,scale);
  ctx.fillStyle='#071a28';ctx.fillRect(-w,-h,w*2,h*2);
  drawBuilding();
  characters.slice().sort((a,b)=>a.y-b.y).forEach(c=>drawCharacter(c,now));
  ctx.restore();
  const selectedNames=characters.filter(c=>selected.has(c.idx)).map(c=>c.name);
  if(chatButton){chatButton.textContent=selected.size===2?'Mulai interaksi Gemini':'Pilih 2 karyawan';chatButton.disabled=selected.size!==2||!currentUserReady||loading;}
  if(card&&!card.hidden&&selectedNames.length) card.dataset.selected=selectedNames.join(', ');
}
function loop(now) {
  const dt=lastFrame?Math.min(.05,(now-lastFrame)/1000):0;lastFrame=now;
  updateMovement(dt);draw(now);
  if(dirty&&now-lastSave>2200) void saveState();
  raf=requestAnimationFrame(loop);
}
function fitView() {
  const w=wrap.clientWidth,h=wrap.clientHeight;
  scale=Math.min(1.04,(w-34)/WORLD.width,(h-36)/WORLD.height);
  offsetX=0;offsetY=0;draw();
}
function setFloor(v) {
  activeFloor=v;
  document.querySelectorAll('[data-floor]').forEach(b=>b.classList.toggle('active',b.dataset.floor===v));
  draw();
}
function screenToWorld(clientX,clientY) {
  const r=canvas.getBoundingClientRect();
  return {x:(clientX-r.left-wrap.clientWidth/2-offsetX)/scale,y:(clientY-r.top-wrap.clientHeight/2-offsetY)/scale};
}
function hitCharacter(p) {
  return characters.find(c=>Math.hypot(c.x-p.x,c.y-20-p.y)<18);
}
function hitRoom(p) { return roomRects.find(r=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h); }
function updateBuilderControls() {
  const room=roomRects.find(r=>r.id===selectedRoomId);
  const hasRoom=Boolean(room);
  if(saveRoomButton)saveRoomButton.disabled=!hasRoom;
  if(upgradeRoomButton){upgradeRoomButton.disabled=!hasRoom;const level=Number(roomOverrides[selectedRoomId]?.level||0);upgradeRoomButton.textContent='Upgrade Lv.'+(level+1);}
  if(addFurnitureButton)addFurnitureButton.disabled=!hasRoom;
  if(deleteFurnitureButton)deleteFurnitureButton.disabled=!selectedFurnitureId;
  if(roomNameInput)roomNameInput.disabled=!hasRoom;
  if(roomFunctionSelect)roomFunctionSelect.disabled=!hasRoom;
  if(room){const override=roomOverrides[room.id]||{};if(roomNameInput)roomNameInput.value=override.name||room.name;if(roomFunctionSelect)roomFunctionSelect.value=override.function||'workspace';}
  if(buildHint)buildHint.textContent=room?'Ruangan dipilih: '+(roomOverrides[room.id]?.name||room.name)+'. Pilih furnitur di gedung untuk menggeser atau menghapusnya.':'Pilih ruangan di gedung terlebih dahulu.';
}
function showRoom(r) {
  selectedRoomId=r.id;
  const people=characters.filter(c=>c.roomId===r.id);
  const taskPeople=people.filter(c=>c.task);
  const override=roomOverrides[r.id]||{};
  const roomFurniture=furniture.filter(f=>f.roomId===r.id);
  const baseCapacity=Math.max(1,Math.floor((r.w-24)/74));
  const extraSeats=Math.max(roomFurniture.filter(f=>f.type==='chair').length,roomFurniture.filter(f=>f.type==='desk').length);
  const capacity=baseCapacity+extraSeats+Number(override.level||0);
  if(card){
    card.hidden=false;
    card.innerHTML='<strong>'+esc(override.name||r.name)+'</strong><small>'+esc(FLOORS[r.floor].label)+' · '+esc(override.function||'Area kerja')+' · Level '+Number(override.level||0)+'</small><small>'+people.length+' karyawan berada di ruangan · '+taskPeople.length+' memiliki tugas sedang dikerjakan</small><small>Kapasitas perkiraan: '+capacity+' tempat kerja · '+roomFurniture.length+' furnitur tambahan</small><small>'+(buildMode?'Mode bangun aktif: atur nama, fungsi, upgrade, dan furnitur di panel bawah.':'Pilih karyawan lalu ketuk ruangan untuk memindahkannya.')+'</small>';
  }
  updateBuilderControls();
}
function addFurniture() {
  if(!buildMode||!selectedRoomId)return;
  const item={id:'f-'+Date.now()+'-'+furniture.length,type:furnitureTypeSelect?.value||'desk',roomId:selectedRoomId,x:.5,y:.63};
  furniture.push(item);selectedFurnitureId=item.id;dirty=true;updateBuilderControls();draw();setNotice('Furnitur ditambahkan. Perubahan akan disimpan otomatis.','success');
}
function moveSelectedFurniture(direction) {
  const item=furniture.find(f=>f.id===selectedFurnitureId);if(!item)return;
  const delta=.035;
  if(direction==='left')item.x=clamp(item.x-delta,.1,.9);
  if(direction==='right')item.x=clamp(item.x+delta,.1,.9);
  if(direction==='up')item.y=clamp(item.y-delta,.12,.88);
  if(direction==='down')item.y=clamp(item.y+delta,.12,.88);
  dirty=true;draw();
}
function deleteSelectedFurniture() {
  if(!selectedFurnitureId)return;
  furniture=furniture.filter(f=>f.id!==selectedFurnitureId);selectedFurnitureId=null;dirty=true;updateBuilderControls();draw();
}
function saveRoomConfig() {
  if(!selectedRoomId)return;
  const room=roomRects.find(r=>r.id===selectedRoomId);if(!room)return;
  const old=roomOverrides[selectedRoomId]||{};
  roomOverrides[selectedRoomId]={...old,name:roomNameInput?.value.trim()||room.name,function:roomFunctionSelect?.value||'workspace',level:Number(old.level||0)};
  dirty=true;showRoom(room);draw();setNotice('Nama dan fungsi ruangan diperbarui.','success');
}
function upgradeRoom() {
  if(!selectedRoomId)return;
  const old=roomOverrides[selectedRoomId]||{};
  roomOverrides[selectedRoomId]={...old,level:Math.min(5,Number(old.level||0)+1)};
  dirty=true;const room=roomRects.find(r=>r.id===selectedRoomId);if(room)showRoom(room);draw();setNotice('Level ruangan dinaikkan.','success');
}
function onPointerDown(e) {
  activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  pointer={x:e.clientX,y:e.clientY,ox:offsetX,oy:offsetY,moved:false,dragFurnitureId:null};
  canvas.setPointerCapture(e.pointerId);
  if(buildMode&&activePointers.size===1){
    const item=hitFurniture(screenToWorld(e.clientX,e.clientY));
    if(item){selectedFurnitureId=item.id;selectedRoomId=item.roomId;pointer.dragFurnitureId=item.id;updateBuilderControls();}
  }
  if(activePointers.size===2){
    const pair=[...activePointers.values()];
    pinchStart={distance:Math.hypot(pair[0].x-pair[1].x,pair[0].y-pair[1].y),scale};
    pointer.moved=true;
  }
}
function onPointerMove(e) {
  if(activePointers.has(e.pointerId))activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinchStart&&activePointers.size>=2){
    const pair=[...activePointers.values()];
    const distance=Math.hypot(pair[0].x-pair[1].x,pair[0].y-pair[1].y);
    scale=clamp(pinchStart.scale*(distance/Math.max(1,pinchStart.distance)),.35,1.8);
    draw();return;
  }
  if(!pointer)return;
  if(buildMode&&pointer.dragFurnitureId&&activePointers.size===1){
    const item=furniture.find(f=>f.id===pointer.dragFurnitureId);
    const room=item&&roomRects.find(r=>r.id===item.roomId);
    if(item&&room){
      const p=screenToWorld(e.clientX,e.clientY);
      item.x=clamp((p.x-room.x)/room.w,.05,.95);
      item.y=clamp((p.y-room.y)/room.h,.08,.92);
      pointer.moved=true;dirty=true;draw();
    }
    return;
  }
  const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
  if(Math.abs(dx)+Math.abs(dy)>5)pointer.moved=true;
  if(pointer.moved){offsetX=pointer.ox+dx;offsetY=pointer.oy+dy;draw();}
}
function onPointerUp(e) {
  activePointers.delete(e.pointerId);
  if(activePointers.size<2)pinchStart=null;
  if(!pointer){draw();return;}
  if(!pointer.moved){
    const p=screenToWorld(e.clientX,e.clientY),person=hitCharacter(p),room=hitRoom(p);
    if(buildMode){
      const item=hitFurniture(p);
      if(item){selectedFurnitureId=item.id;selectedRoomId=item.roomId;updateBuilderControls();if(card){const r=roomRects.find(x=>x.id===item.roomId);showRoom(r);}}
      else if(room){selectedFurnitureId=null;showRoom(room);}
      else if(card)card.hidden=true;
    }else if(person){
      if(e.shiftKey || (selected.size===1&&!selected.has(person.idx))){if(selected.has(person.idx))selected.delete(person.idx);else selected.add(person.idx);if(selected.size>2){selected.clear();selected.add(person.idx);}}
      else {selected.clear();selected.add(person.idx);}
      if(card){card.hidden=false;card.innerHTML='<strong>'+esc(person.name)+'</strong><small>'+esc(person.role)+'</small><small>'+esc(person.latestTask?'Tugas terakhir: '+person.latestTask.title+' ('+person.latestTask.status+')':'Belum ada tugas tercatat')+'</small><small>'+esc(person.mind?.current_goal||'Belum ada tujuan AI terbaru')+'</small><small>Ketuk karyawan kedua untuk memilih pasangan interaksi.</small>';}
    } else if(room){
      if(selected.size){characters.filter(c=>selected.has(c.idx)).forEach(c=>moveCharacter(c,room.id));}
      showRoom(room);
    } else if(card)card.hidden=true;
    updateHeader();
  }
  pointer=null;draw();
}
async function saveState() {
  if(!ownerId||!currentUserReady||!dirty)return;
  lastSave=performance.now();dirty=false;
  const state={
    version:1,
    employees:Object.fromEntries(characters.map(c=>[String(c.idx),{x:Number(c.x.toFixed(2)),y:Number(c.y.toFixed(2)),floor:c.floor,roomId:c.roomId,workRoomId:c.workRoomId,returnRoomId:c.returnRoomId,returnAt:c.returnAt}])),
    furniture,rooms:roomOverrides,handledIntents,updatedAt:new Date().toISOString()
  };
  const {error}=await supabase.from('studio_character_states').upsert({owner_id:ownerId,state,updated_at:new Date().toISOString()},{onConflict:'owner_id'});
  if(error){dirty=true;setNotice('Posisi belum tersimpan: '+error.message,'error');}
  else setNotice('Posisi dan lantai karakter tersimpan ke Supabase.','success');
}
async function refresh() {
  if(loading)return;
  loading=true;updateHeader();setNotice('Memuat roster, tugas, percakapan, dan posisi kantor dari Supabase…');
  try {await loadData();setNotice(employees.length===12?'Data aktual berhasil dimuat: seluruh 12 karyawan terdaftar.':'Data aktual berhasil dimuat: '+employees.length+' dari target 12 karyawan ditemukan di Supabase. Tidak ada identitas tambahan yang dibuat otomatis.','success');}
  catch(error){currentUserReady=false;setNotice(error.message||String(error),'error');}
  finally{loading=false;updateHeader();draw();}
}
async function runIntentConversation() {
  const initiator=characters.find(c=>c.mind&&isFresh(c.mind.updated_at)&&/^Diskusi dengan\s+/i.test(c.mind.initiative||''));
  if(!initiator)return false;
  const match=String(initiator.mind.initiative||'').match(/^Diskusi dengan\s+(.+?)(?:[.,]|$)/i);
  if(!match)return false;
  const peer=characters.find(p=>p.idx!==initiator.idx&&p.name.toLowerCase()===match[1].trim().toLowerCase());
  if(!peer)return false;
  const recentPairMessage=messages.some(m=>Date.now()-new Date(m.created_at).getTime()<5*60*1000&&
    [initiator.idx,peer.idx].includes(Number(m.employee_idx))&&
    (Array.isArray(m.recipient_indices)?m.recipient_indices.map(Number):[]).includes(Number(m.employee_idx)===initiator.idx?peer.idx:initiator.idx));
  if(recentPairMessage)return false;
  const {data,error}=await supabase.functions.invoke('zore-ai-orchestrator',{body:{
    action:'social_encounter',speaker_idx:initiator.idx,recipient_idx:peer.idx,
    reason:'Inisiatif kolaborasi ini berasal dari refleksi Gemini yang tersimpan pada profil karyawan. Temui rekan yang disebutkan, bicarakan tujuan aktual masing-masing, dan tawarkan bantuan yang relevan.'
  }});
  if(error)throw error;
  if(data?.error||data?.success===false)throw new Error(data?.message||data?.error||'Interaksi otomatis tidak dikonfirmasi.');
  await loadData();draw();
  handledIntents[String(initiator.idx)]=initiator.mind.updated_at;
  const refreshedPeer=characters.find(c=>c.idx===peer.idx);
  if(refreshedPeer?.mind&&isFresh(refreshedPeer.mind.updated_at))handledIntents[String(refreshedPeer.idx)]=refreshedPeer.mind.updated_at;
  const meetingPair=[initiator.idx,peer.idx];
  sendPairToMeeting(meetingPair);
  await saveState();
  if(Array.isArray(data?.messages)&&data.messages.length){
    const until=Date.now()+12000;
    for(const msg of data.messages){const person=characters.find(x=>x.idx===Number(msg.employee_idx));if(person)person.bubble={text:String(msg.content||'').slice(0,95),until};}
  }
  return true;
}
async function runMindCycle() {
  if(!currentUserReady||loading)return;
  loading=true;updateHeader();setNotice('Meminta siklus refleksi karyawan melalui ZORE Orchestrator → Hermes → Gemini…');
  try{
    const {data,error}=await supabase.functions.invoke('zore-ai-orchestrator',{body:{action:'autonomous_mind_tick'}});
    if(error)throw error;
    if(data?.error)throw new Error(data.message||data.error);
    await loadData();draw();
    const conversationStarted=await runIntentConversation();
    setNotice(conversationStarted?'Siklus AI selesai: niat kolaborasi terbaru menghasilkan percakapan karyawan melalui Hermes/Gemini.':'Siklus AI selesai. Tujuan dan inisiatif hanya ditampilkan jika tersimpan di database.','success');
  }catch(error){setNotice('Siklus AI tidak berhasil: '+(error.message||String(error)),'error');}
  finally{loading=false;updateHeader();}
}
async function runAutonomousChatCycle() {
  if(!currentUserReady||loading||document.visibilityState!=='visible')return;
  loading=true;updateHeader();
  try{
    const {data,error}=await supabase.functions.invoke('zore-ai-orchestrator',{body:{action:'autonomous_chat_tick'}});
    if(error)throw error;
    if(data?.error||data?.success===false)throw new Error(data?.message||data?.error||'Siklus percakapan otomatis tidak dikonfirmasi.');
    const generated=Array.isArray(data?.messages)?data.messages:[];
    if(!generated.length)return;
    const indices=[...new Set(generated.map(m=>Number(m.employee_idx)).filter(n=>Number.isInteger(n)&&n>=0&&n<12))];
    await loadData();draw();
    if(indices.length>=2){sendPairToMeeting(indices.slice(0,2));await saveState();}
    const until=Date.now()+12000;
    for(const msg of generated){
      const person=characters.find(c=>c.idx===Number(msg.employee_idx));
      if(person)person.bubble={text:String(msg.content||'').slice(0,95),until};
    }
    setNotice('Percakapan spontan karyawan tersimpan melalui Hermes/Gemini.','success');
  }catch(error){
    setNotice('Percakapan otomatis belum berhasil: '+(error.message||String(error)),'error');
  }finally{loading=false;updateHeader();}
}
function scheduleMindCycle() {
  clearTimeout(autoMindTimer);
  if(!currentUserReady||document.visibilityState!=='visible')return;
  autoMindTimer=setTimeout(async()=>{
    await runMindCycle();
    scheduleMindCycle();
  },10*60*1000);
}
function scheduleChatCycle() {
  clearTimeout(autoChatTimer);
  if(!currentUserReady||document.visibilityState!=='visible')return;
  autoChatTimer=setTimeout(async()=>{
    await runAutonomousChatCycle();
    scheduleChatCycle();
  },30*60*1000);
}
function scheduleAutonomyCycles() {
  scheduleMindCycle();
  scheduleChatCycle();
}
function sendPairToMeeting(indices) {
  const pair=characters.filter(c=>indices.includes(c.idx));
  for(const person of pair){
    moveCharacter(person,'meeting');
    person.returnRoomId=person.workRoomId||person.roomId;
    person.returnAt=new Date(Date.now()+18000).toISOString();
  }
  dirty=true;draw();
}
async function runSocialEncounter() {
  const pair=characters.filter(c=>selected.has(c.idx));
  if(pair.length!==2)return;
  const pairIndices=pair.map(c=>c.idx);
  loading=true;updateHeader();setNotice('Memulai interaksi nyata dua karyawan melalui Orchestrator, Hermes, dan Gemini…');
  try{
    const {data,error}=await supabase.functions.invoke('zore-ai-orchestrator',{body:{
      action:'social_encounter',speaker_idx:pair[0].idx,recipient_idx:pair[1].idx,
      reason:'Kedua karyawan dipilih untuk berinteraksi di kantor virtual. Mulai percakapan alami sesuai kepribadian, konteks tugas aktual, dan tujuan kerja masing-masing.'
    }});
    if(error)throw error;
    if(data?.error||data?.success===false)throw new Error(data.message||data.error||'Orchestrator tidak mengonfirmasi percakapan.');
    await loadData();draw();
    sendPairToMeeting(pairIndices);
    await saveState();
    if(Array.isArray(data?.messages)&&data.messages.length){
      const now=Date.now();
      for(const msg of data.messages){const c=characters.find(x=>x.idx===Number(msg.employee_idx));if(c)c.bubble={text:String(msg.content||'').slice(0,95),until:now+12000};}
    }
    setNotice('Interaksi berhasil dicatat oleh sistem. Gelembung percakapan ditampilkan dari pesan yang dikembalikan.','success');
  }catch(error){setNotice('Interaksi belum berhasil: '+(error.message||String(error)),'error');}
  finally{loading=false;updateHeader();}
}
document.querySelectorAll('[data-floor]').forEach(b=>b.addEventListener('click',()=>setFloor(b.dataset.floor)));
document.querySelector('#zoom-in')?.addEventListener('click',()=>{scale=Math.min(1.8,scale*1.15);draw();});
document.querySelector('#zoom-out')?.addEventListener('click',()=>{scale=Math.max(.35,scale/1.15);draw();});
document.querySelector('#fit-view')?.addEventListener('click',fitView);
aiButton?.addEventListener('click',runMindCycle);
buildToggle?.addEventListener('click',()=>{buildMode=!buildMode;if(buildControls)buildControls.hidden=!buildMode;buildToggle.textContent=buildMode?'Tutup mode bangun':'Aktifkan mode bangun';if(!buildMode)selectedFurnitureId=null;updateBuilderControls();draw();});
saveRoomButton?.addEventListener('click',saveRoomConfig);
upgradeRoomButton?.addEventListener('click',upgradeRoom);
addFurnitureButton?.addEventListener('click',addFurniture);
deleteFurnitureButton?.addEventListener('click',deleteSelectedFurniture);
document.querySelectorAll('[data-furniture-move]').forEach(button=>button.addEventListener('click',()=>moveSelectedFurniture(button.dataset.furnitureMove)));
chatButton?.addEventListener('click',runSocialEncounter);
refreshButton?.addEventListener('click',refresh);
canvas.addEventListener('pointerdown',onPointerDown);
canvas.addEventListener('pointermove',onPointerMove);
canvas.addEventListener('pointerup',onPointerUp);
canvas.addEventListener('pointercancel',e=>{activePointers.delete(e.pointerId);pinchStart=null;pointer=null;});
canvas.addEventListener('wheel',e=>{e.preventDefault();const factor=e.deltaY<0?1.08:.92;scale=clamp(scale*factor,.35,1.8);draw();},{passive:false});
new ResizeObserver(fitView).observe(wrap);
window.addEventListener('pagehide',()=>{void saveState();cancelAnimationFrame(raf);clearTimeout(autoMindTimer);clearTimeout(autoChatTimer);});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){void saveState();clearTimeout(autoMindTimer);clearTimeout(autoChatTimer);}
  else scheduleAutonomyCycles();
});
layoutRooms();
void refresh().then(()=>scheduleAutonomyCycles());
raf=requestAnimationFrame(loop);
