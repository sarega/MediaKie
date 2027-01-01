import {cameraSender} from './camera-sender';
// Self-contained sender, intentionally separate from the main app's bundle.
export function cameraPage(language:'en'|'th',nonce:string){
  const tr=(en:string,th:string)=>language==='th'?th:en;
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Kai Camera</title>
<style nonce="${nonce}">
:root{color-scheme:dark;background:#0b1012;color:#f4f6f7;font:16px/1.45 -apple-system,BlinkMacSystemFont,sans-serif}
*{box-sizing:border-box}body{margin:auto;max-width:840px;padding:16px;padding-top:max(14px,env(safe-area-inset-top));padding-bottom:max(18px,env(safe-area-inset-bottom))}header,.row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
header b{letter-spacing:.03em;color:#81dfce}button,select{font:inherit;font-weight:580;background:#212a2f;color:inherit;border:1px solid #3c474d;border-radius:12px;min-height:48px;padding:9px 14px}button:disabled{opacity:.45}button:focus-visible,select:focus-visible{outline:3px solid #9debd7}button.main{background:#83e1cb;color:#0a2420;border:0;width:100%;margin-top:14px}button[aria-checked=true]{color:#87edcf;border-color:#65c2ae}button[aria-checked=false]{color:#cbd5df}
section{margin-top:22px}#match{font:600 clamp(33px,11vw,59px) ui-monospace,monospace;letter-spacing:.09em;text-align:center;display:block;padding:22px;border:1px solid #3a665c;color:#91e6d3;border-radius:16px}
p{color:#c0d0d3;margin:14px 0}#status{color:#ecf5f6;font-weight:600}video{background:#010203;border-radius:14px;display:block;width:100%;max-height:57dvh;object-fit:contain}
#record{background:#ff6969;color:#1a0a0a;width:100%;font-size:18px;border:0;font-weight:700}
#record:disabled{background:#48535a;color:#dde1e6}#clock{font-variant-numeric:tabular-nums;font-weight:650}
#live .row{margin:12px 0}#audio{font-size:14px;color:#9cd4c9}#caption{font-size:14px} [hidden]{display:none!important}
@media(orientation:landscape) and (max-height:540px){body{max-width:none}#live:not([hidden]){display:grid;grid-template-columns:1fr 34%;gap:14px;align-items:center;margin-top:4px}video{max-height:66dvh}p{margin:6px 0}#caption{display:none}}
</style></head><body>
<header><b>Kai Camera</b><button id="leave">${tr('Disconnect','ตัดการเชื่อมต่อ')}</button></header>
<p id="status" role="status">${tr('Connecting…','กำลังเชื่อมต่อ…')}</p>
<div id="transfer" hidden>
  <p role="status" id="transfer-note"></p>
  <p id="volatile" hidden>${tr('Storage unavailable. Keep this page open and save a copy.','พื้นที่เก็บไฟล์ไม่พร้อม เปิดหน้านี้ค้างไว้แล้วบันทึกสำเนา')}</p>
  <div class="row"><button id="backup" hidden>${tr('Save a copy','เก็บสำเนา')}</button><button id="resend" hidden>${tr('Retry transfer','ส่งอีกครั้ง')}</button></div>
</div>
<section id="pair" hidden><output id="match"></output><p>${tr('Check this code on the Mac, then approve this phone.','ตรวจรหัสให้ตรงกันทั้งสองจอ แล้วกดอนุญาตบน Mac')}</p></section>
<section id="setup" hidden>
<p>${tr('Mac can record the preview. Hybrid also records an original here and transfers it to this Mac. Keep this page in front.','Mac เห็นภาพสดและกดบันทึกได้ โหมด Hybrid จะอัดต้นฉบับบนมือถือแล้วส่งให้ Mac เครื่องนี้ด้วย กรุณาเปิดหน้านี้ไว้ระหว่างถ่าย')}</p>
<div class="row"><select id="facing" aria-label="${tr('Lens','เลือกกล้อง')}">
<option value="environment">${tr('Rear camera','กล้องหลัง')}</option><option value="user">${tr('Front camera','กล้องหน้า')}</option>
</select><button id="mic" role="switch" aria-checked="true" aria-label="${tr('Microphone','ไมโครโฟน')}">${tr('Mic','ไมค์')} ON</button></div>
<button class="main" id="start">${tr('Enable camera','เปิดกล้อง')}</button></section>
<section id="live" hidden><video id="preview" autoplay muted playsinline></video><div>
<div class="row"><span id="audio"></span><span id="clock">00:00</span></div>
<button id="record" disabled>● REC</button><button class="main" id="change">${tr('Change camera','เปลี่ยนกล้อง')}</button>
<p id="caption">${tr('Video is recorded on the Mac. Wait for confirmation before disconnecting.','วิดีโอบันทึกบน Mac รอให้บันทึกเสร็จก่อนตัดการเชื่อมต่อ')}</p></div></section>
<script nonce="${nonce}">
'use strict';
const $=id=>document.getElementById(id),txt=(en,th)=>document.documentElement.lang==='th'?th:en;
const status=text=>$('status').textContent=text;
const link=location.hash.slice(1);
history.replaceState(null,'','/');
let key='',approved=false,closed=false,mode='waiting',timer,stream,peer,control,offerId='',requested=false,epoch=0,lastSignal=0,transferOnly=false;
const show=id=>['pair','setup','live'].forEach(k=>$(k).hidden=id!==k);
async function post(path,data,keepalive=false){
  const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),6000);
  try{
    const response=await fetch(path,{method:'POST',cache:'no-store',credentials:'omit',keepalive,signal:controller.signal,
      headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(data)});
    if(!response.ok)throw Object.assign(Error('No camera connection'),{code:response.status});
    return await response.json();
  }finally{clearTimeout(deadline);}
}
${cameraSender}
function release(){
  epoch++;offerId='';requested=false;
  if(control){control.onclose=null;control.close();control=null;}
  if(peer){peer.onconnectionstatechange=null;peer.close();peer=null;}
  if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
  $('preview').srcObject=null;
}
function leave(notify=true){
  if(closed)return;
  if(capturing)stopOriginal(true);
  clearTimeout(retryJob);
  closed=true;clearTimeout(timer);release();show('');
  $('leave').disabled=true;
  status(txt('Disconnected. Scan a new QR code on the Mac.','ตัดการเชื่อมต่อแล้ว สแกน QR ใหม่จาก Mac'));
  if(notify&&key)post('/leave',{},true).catch(()=>{});
}
$('leave').onclick=()=>leave();
window.addEventListener('pagehide',()=>leave());
function reset(reason){
  if(closed)return;
  release();mode='error';show('setup');$('start').disabled=false;status(reason);
}
function render(v){
  lastLive=v;
  const countdown=v.phase==='countdown',rec=v.phase==='recording'||!!capturing;
  $('caption').textContent=v.hybrid?txt('Hybrid · keep this page open until the original is verified.','Hybrid · เปิดหน้านี้ค้างไว้จนตรวจรับต้นฉบับครบ'):
    txt('Live · video is recorded on the Mac.','Live · วิดีโอบันทึกบน Mac');
  if(countdown){
    $('clock').textContent=String(v.count);
    $('record').textContent=txt('Cancel','ยกเลิก');$('record').disabled=false;$('change').disabled=true;
    $('record').dataset.command='stop';status(txt('Count in · ','นับเข้า · ')+v.count);return;
  }
  $('record').textContent=rec?txt('■ Stop','■ หยุดบันทึก'):'● REC';
  $('clock').textContent='00:'+String(Math.min(59,Math.floor((v.ms||0)/1000))).padStart(2,'0')+' / '+v.limit+'s';
  const pending=v.phase==='saving'||v.phase==='starting';
  $('record').disabled=!capturing&&(requested||!rec&&(!v.ready||pending||v.hybrid&&(waiting.size||restoring)));
  $('change').disabled=rec||pending||requested;
  $('audio').textContent=txt('Mic','ไมค์')+' '+(v.audio?'ON':'OFF');
  status(capturing?txt('● Recording on phone','● กำลังบันทึกบนมือถือ'):v.phase==='rehearsal'?txt('Rehearsal on Mac','ซ้อมที่ Mac'):rec?txt('● Recording on Mac','● กำลังบันทึกบน Mac'):pending?
    txt('Waiting for Mac…','กำลังรอ Mac…'):v.phase==='saved'?txt('Saved to Scene Bin','บันทึกใน Scene Bin แล้ว'):
    v.phase==='error'?txt('Review the take on the Mac','ตรวจสอบเทกบน Mac'):v.ready?
    txt('Live on Mac','ภาพสดบน Mac'):txt('Connected · waiting for video','เชื่อมต่อแล้ว กำลังรอภาพ'));
  $('record').dataset.command=rec?'stop':'start';
}
$('record').onclick=()=>{
  if(capturing){signal('stop',capturing.id);stopOriginal(false,300);return;}
  if(!control||control.readyState!=='open'||$('record').disabled)return;
  requested=true;$('record').disabled=true;$('change').disabled=true;
  status(txt('Waiting for Mac…','กำลังรอ Mac…'));
  control.send(JSON.stringify({command:$('record').dataset.command}));
};
$('mic').onclick=()=>{
  const on=$('mic').getAttribute('aria-checked')!=='true';
  $('mic').setAttribute('aria-checked',String(on));$('mic').textContent=txt('Mic','ไมค์')+' '+(on?'ON':'OFF');
};
$('change').onclick=()=>{release();mode='waiting';show('setup');$('start').disabled=false;status(txt('Choose camera','เลือกกล้อง'));};
const lost=()=>{
  if(capturing){offline();return;}
  reset(txt('Live view ended. Check Wi-Fi, then enable the camera again.','ภาพสดหยุด ตรวจ Wi-Fi แล้วเปิดกล้องอีกครั้ง'));
};
$('start').onclick=async()=>{
  if(closed||!approved||requested)return;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){
    status(txt('Use a trusted HTTPS link in Safari, or use the Mac camera.','กรุณาใช้ HTTPS ที่เชื่อถือได้ใน Safari หรือเลือกกล้องบน Mac'));return;
  }
  release();const turn=epoch;mode='requesting';$('start').disabled=true;
  status(txt('Allow camera access on this phone.','อนุญาตใช้กล้องบนโทรศัพท์เครื่องนี้'));
  try{
    const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:$('facing').value},
      width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:30}},audio:$('mic').getAttribute('aria-checked')==='true'});
    if(turn!==epoch||closed){camera.getTracks().forEach(t=>t.stop());return;}
    stream=camera;$('preview').srcObject=camera;show('live');
    $('record').disabled=true;$('record').textContent='● REC';$('change').disabled=false;
    $('preview').play().catch(()=>{});
    status(txt('Sending live video…','กำลังส่งภาพสด…'));
    const pc=peer=new RTCPeerConnection({iceServers:[]});
    const ch=control=pc.createDataChannel('camera');
    ch.onclose=()=>{if(pc===peer)lost();};
    ch.onmessage=event=>{
      if(pc!==peer||event.data.length>1024)return;
      try{const v=JSON.parse(event.data);if(v.kind){originalControl(v);return;}
        if(!v.phase)return;lastSignal=Date.now();mode='live';if(v.ack)requested=false;render(v);}catch{}
    };
    pc.onconnectionstatechange=()=>{if(pc===peer&&pc.connectionState==='failed')lost();};
    for(const t of stream.getTracks()){
      const sender=pc.addTransceiver(t,{direction:'sendonly',streams:[stream]}).sender;
      if(t.kind==='video'&&sender.getParameters){
        try{
          const params=sender.getParameters();
          params.degradationPreference='maintain-resolution';
          if(params.encodings?.length){
            params.encodings[0].maxBitrate=5000000;
            const dim=t.getSettings();params.encodings[0].scaleResolutionDownBy=Math.max(1,Math.max(dim.width||0,dim.height||0)/1280);
          }
          await sender.setParameters(params);
        }catch{} // Older Safari versions may only offer automatic adaptation.
        if(turn!==epoch)return;
      }
      if(t.kind==='video')t.onended=()=>{if(pc===peer){if(capturing)stopOriginal(true);lost();}};
    }
    await pc.setLocalDescription(await pc.createOffer());
    for(let i=0;i<50&&pc.iceGatheringState!=='complete'&&turn===epoch;i++)await new Promise(done=>setTimeout(done,80));
    if(turn!==epoch)return;
    offerId=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    lastSignal=Date.now();
    await post('/offer',{id:offerId,sdp:pc.localDescription.sdp});
  }catch(e){
    if(turn!==epoch)return;
    const denied=e.name==='NotAllowedError'||e.name==='PermissionDeniedError';
    reset(denied?txt('Camera or mic access denied. Check Safari permissions, or turn off the mic and retry.','กล้องหรือไมค์ไม่ได้รับอนุญาต ตรวจสิทธิ์ Safari หรือปิดไมค์แล้วลองใหม่'):
      txt('Camera unavailable. Close other camera apps or try another camera.','กล้องไม่พร้อม ปิดแอปอื่นที่ใช้กล้องหรือเลือกกล้องใหม่'));
    if(denied)mode='denied';
  }
};
async function poll(){
  if(closed)return;
  try{
    const s=await post('/state',{status:mode,recording:capturing?.id});if(closed)return;
    if(s.approved&&s.receiver)void resumePending(s.receiver);
    if(s.transferOnly&&!capturing){
      if(!transferOnly){
        transferOnly=true;release();show('');mode='waiting';
        status(txt('Camera off · finishing transfer','ปิดกล้องแล้ว · กำลังส่งไฟล์ต่อ'));
      }
      if(!waiting.size&&!working&&!restoring){leave();return;}
      timer=setTimeout(poll,900);return;
    }
    if(s.approved&&!approved){approved=true;status(txt('Paired with Mac','จับคู่กับ Mac แล้ว'));show('setup');}
    if(s.answer&&peer&&offerId===s.id&&!peer.remoteDescription)await peer.setRemoteDescription({type:'answer',sdp:s.answer});
    if(offerId&&Date.now()-lastSignal>16000)lost();
    else if(capturing&&Date.now()-lastSignal>2500)offline();
    timer=setTimeout(poll,mode==='live'?1800:500);
  }catch(e){
    if((capturing||waiting.size)&&![403,410].includes(e.code)){offline();timer=setTimeout(poll,1300);}
    else leave(false);
  }
}
if(!link)leave(false);else post('/join',{link}).then(s=>{
  key=s.access;if(closed)return;
  $('match').textContent=s.match;show('pair');status(txt('Confirm on Mac','ยืนยันบน Mac'));poll();
}).catch(()=>leave(false));
</script></body></html>`;
}
