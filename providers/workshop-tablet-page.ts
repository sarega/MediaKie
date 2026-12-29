// Standalone Safari page served only by the temporary drawing listener.
// Do not load the editor bundle, analytics, remote fonts or project assets.
export function tabletPage(language:'en'|'th',nonce:string) {
  const th=language==='th',l=(en:string,thai:string)=>th?thai:en;
  return String.raw`<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>MediaKie · Sketch</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;min-height:100dvh;background:#0d1215;color:#f4f8fa;font:16px -apple-system,system-ui,sans-serif;text-align:center;padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-left)) max(10px,env(safe-area-inset-bottom))}
header,nav{margin:auto;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap}
header{justify-content:space-between;padding:4px 8px;color:#a1e9d6;max-width:1210px}strong{font-size:17px}
#pair{margin:18dvh auto 0;max-width:430px;padding:26px;border-radius:18px;border:1px solid #313e43;background:#162127}
#number{display:block;letter-spacing:.2em;font-size:44px;color:#a1e9d6}p{line-height:1.55}
#ink{width:min(100%,calc(150dvh - 226px),1200px);aspect-ratio:3/2;background:#f2eee5;border-radius:6px;display:block;touch-action:none;margin:12px auto;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
button,input{font:inherit;min-height:44px;border-radius:10px;accent-color:#86ead2;cursor:pointer}
button,input[type=color]{background:#253238;color:#dae8e8;padding:8px 14px;border:1px solid #3f5054}
input[type=color]{width:55px;padding:4px}button:disabled{opacity:.45}button[aria-pressed=true],#send{background:#86ead2;color:#08241b;font-weight:650}
#queue{font-size:14px;margin:7px;color:#b2c5c6}input[type=range]{width:115px}label{display:inline-flex;align-items:center;gap:8px}
[hidden]{display:none!important}@media(max-width:600px){#ink{width:100%}nav{gap:7px}button{padding:8px 10px}}
</style></head>
<body><header><strong>MediaKie · ${l('Sketch','วาดแบบ')}</strong><span id="message" role="status"></span></header>
<main id="pair"><b id="number">…</b><p id="hint">${l('Check the code on the Mac and approve this connection.','ตรวจรหัสให้ตรงกัน แล้วอนุญาตการเชื่อมต่อบน Mac')}</p></main>
<main id="drawing" hidden>
<canvas id="ink" width="1200" height="800" aria-label="${l('Drawing board','กระดานวาดภาพ')}"></canvas>
<nav>
<label>${l('Ink','สี')}<input id="color" type="color" value="#ce4742"></label>
<label>${l('Size','ขนาด')}<input id="size" type="range" min="1" max="55" value="7"><span id="width">7</span></label>
<button id="pen" aria-pressed="false">${l('Pencil only','ใช้ดินสอเท่านั้น')} · OFF</button>
<button id="undo">${l('Undo','ย้อนกลับ')}</button>
<button id="send">${l('Send strokes','ส่งเส้นวาด')}</button>
</nav><p id="queue" role="status"></p></main>
<script nonce="${nonce}">
(()=>{
'use strict';
const el=id=>document.getElementById(id),canvas=el('ink'),g=canvas.getContext('2d'),pair=el('pair'),drawing=el('drawing');
const l=(en,th)=>document.documentElement.lang==='th'?th:en;
const rnd=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(v=>v.toString(16).padStart(2,'0')).join('');
const key='mk-sketch';
let ink=[],pending=[],waiting=[],access='',device=rnd(),link=location.hash.slice(1),expires=0;
let busy=false,paired=false,line=null,pointer=-1,pen=false,remaining=0,finished=false,board=null,revision=-1,misses=0;
try{
  const old=JSON.parse(sessionStorage.getItem(key)||'null');
  if(old&&(!link||old.link===link)&&old.expires>Date.now()){
    access=old.access;device=old.device;link=old.link;expires=old.expires;
    ink=old.ink;pending=old.pending;waiting=old.waiting;
  }
  if(location.hash)history.replaceState(null,'','/');
}catch{}
function persist(){
  try{sessionStorage.setItem(key,JSON.stringify({ink,pending,waiting,device,access,link,expires}));}catch{}
}
function end(){
  finished=true;paired=false;board=null;ink=[];waiting=[];pending=[];
  try{sessionStorage.removeItem(key);}catch{}
  g.clearRect(0,0,1200,800);
  pair.hidden=false;drawing.hidden=true;el('message').textContent='';el('number').textContent='—';
  el('hint').textContent=l('Session ended. Scan a new code in Workshop.','สิ้นสุดการเชื่อมต่อ สแกนรหัสใหม่ในเวิร์กช็อป');
}
function draw(s){
  const p=s.points;
  g.strokeStyle=s.color;g.lineWidth=s.size;g.lineJoin='round';g.lineCap='round';
  g.beginPath();g.moveTo(p[0],p[1]);
  if(p.length===2)g.lineTo(p[0]+.01,p[1]);
  for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
  g.stroke();
}
const reserved=()=>pending.reduce((n,b)=>n+b.strokes.length,0);
function redraw(){
  g.fillStyle='#f2eee5';g.fillRect(0,0,1200,800);
  if(board)g.drawImage(board,0,0,1200,800);
  g.globalAlpha=.66;for(const b of waiting)b.strokes.forEach(draw);
  g.globalAlpha=1;for(const b of pending)b.strokes.forEach(draw);
  ink.forEach(draw);if(line)draw(line);
  el('undo').disabled=!ink.length;
  el('send').disabled=!ink.length||!!line||pending.length>=10;
  el('queue').textContent=l('Strokes','เส้น')+' '+ink.length+' / 50   ·   '+l('Queued','รอส่ง')+' '+pending.length+
    '   ·   '+l('On Mac for review','รอตรวจบน Mac')+' '+waiting.length+'   ·   '+l('Room left','วาดเพิ่มได้')+' '+Math.max(0,remaining-reserved()-ink.length);
}
function point(e){
  if(!line||e.pointerId!==pointer||line.points.length>=3000)return;
  const r=canvas.getBoundingClientRect();
  const x=Math.max(0,Math.min(1200,Math.round((e.clientX-r.left)/r.width*1200)));
  const y=Math.max(0,Math.min(800,Math.round((e.clientY-r.top)/r.height*800)));
  if(line.points.at(-2)!==x||line.points.at(-1)!==y)line.points.push(x,y);
}
canvas.onpointerdown=e=>{
  if(!paired||pen&&e.pointerType!=='pen'||line||ink.length>=50||remaining<=reserved()+ink.length)return;
  e.preventDefault();pointer=e.pointerId;canvas.setPointerCapture(pointer);
  line={color:el('color').value,size:Number(el('size').value),points:[]};point(e);redraw();
};
canvas.onpointermove=e=>{
  if(!line||e.pointerId!==pointer)return;
  e.preventDefault();(e.getCoalescedEvents?.()||[]).forEach(point);point(e);redraw();
};
canvas.onpointerup=e=>{
  if(!line||e.pointerId!==pointer)return;
  point(e);ink.push(line);line=null;pointer=-1;persist();redraw();
};
canvas.onlostpointercapture=canvas.onpointercancel=e=>{
  if(e.pointerId===pointer){line=null;pointer=-1;redraw();}
};
el('size').oninput=e=>el('width').textContent=e.target.value;
el('pen').onclick=()=>{pen=!pen;el('pen').setAttribute('aria-pressed',String(pen));el('pen').textContent=l('Pencil only','ใช้ดินสอเท่านั้น')+' · '+(pen?'ON':'OFF');};
el('undo').onclick=()=>{ink.pop();persist();redraw();};
el('send').onclick=()=>{if(!ink.length)return;pending.push({id:rnd(),strokes:ink});ink=[];persist();redraw();sync();};
async function post(path,payload={}){
  const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),6500);
  try{
    const response=await fetch(path,{method:'POST',cache:'no-store',signal:ctrl.signal,headers:{'Content-Type':'application/json',
      ...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify(payload)});
    if(!response.ok){
      if([403,409,410].includes(response.status))end();
      throw Error(String(response.status));
    }
    return await response.json();
  }finally{clearTimeout(t);}
}
async function sync(){
  if(finished||busy||document.hidden)return;
  if(!link||expires&&Date.now()>=expires){end();return;}
  busy=true;
  try{
    let s=await (access?post('/state'):post('/join',{link,device}));
    if(s.access)access=s.access;
    expires=s.expires;persist();misses=0;
    paired=s.approved;pair.hidden=paired;drawing.hidden=!paired;el('number').textContent=s.match;
    el('message').textContent=paired?l('Connected','เชื่อมต่อแล้ว'):l('Waiting for approval','รอการอนุญาต');
    if(!paired)return;
    if(revision!==s.revision){
      const b=await post('/board');
      if(b.preview){
        const img=new Image();img.src=b.preview;await img.decode();
        if(!finished&&!document.hidden)board=img;else return;
      }else board=null;
      revision=b.revision;
    }
    if(pending.length){
      const b=pending[0];
      if(!s.received.includes(b.id)&&!s.handled.includes(b.id))s=await post('/ink',b);
      pending.shift();if(s.received.includes(b.id))waiting.push(b);
    }
    waiting=waiting.filter(b=>!s.handled.includes(b.id));
    remaining=s.remaining;persist();redraw();
  }catch(e){
    if(finished)return;
    if(e.message==='422'){
      el('message').textContent=l('Waiting for space on the Mac','รอพื้นที่ว่างบน Mac');
    }else{
      if(++misses>=2){board=null;revision=-1;redraw();}
      el('message').textContent=l('Offline · waiting to reconnect','ออฟไลน์ · รอเชื่อมต่อใหม่');
    }
  }finally{busy=false;}
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){board=null;revision=-1;redraw();}else sync();
});
sync();setInterval(sync,1500);window.addEventListener('online',sync);window.addEventListener('pageshow',sync);
})();
</script></body></html>`;
}
