// Included by camera-page inside the sender's single nonce-protected script.
// No project or file URLs are distributed to the capture device.
export const cameraSender=String.raw`
let receiver='',capturing=null,working=false,restoring=false,retryJob,manualRetry=false,lastLive;
const waiting=new Map();
const message=t=>{$('transfer').hidden=false;$('transfer-note').textContent=t;};
const backup=()=>{const item=waiting.values().next().value;$('backup').hidden=!item;return item;};
function signal(command,id){
  try{if(control&&control.readyState==='open')control.send(JSON.stringify({command,id}));}catch{}
}
function archive(action,item){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('kai-camera-originals',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('takes',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Storage unavailable'));
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('takes',action==='list'?'readonly':'readwrite');
      const store=tx.objectStore('takes');
      const op=action==='list'?store.getAll():action==='keep'?store.put(item):store.delete(item.id);
      tx.oncomplete=()=>{db.close();resolve(op.result);};
      tx.onabort=tx.onerror=()=>{db.close();reject(tx.error);};
    };
  });
}
async function resumePending(value){
  if(!value||receiver===value)return;
  receiver=value;restoring=true;
  try{for(const item of await archive('list'))if(item.receiver===receiver&&!waiting.has(item.id))waiting.set(item.id,item);}
  catch{}finally{restoring=false;}
  if(waiting.size){backup();void deliver();}
}
async function sendChunk(item,offset){
  const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
  try{
    const res=await fetch('/original/chunk',{method:'POST',cache:'no-store',credentials:'omit',signal:controller.signal,
      headers:{'Content-Type':'application/octet-stream',Authorization:'Bearer '+key,
        'X-Take-Id':item.id,'X-Take-Ticket':item.ticket,'X-Take-Size':String(item.total),
        'X-Take-Digest':item.digest,'X-Take-Offset':String(offset)},
      body:item.bytes.slice(offset,offset+1048576)});
    if(!res.ok)throw Error('Transfer interrupted');
    return await res.json();
  }finally{clearTimeout(deadline);}
}
const hexBytes=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function deliver(){
  if(working||closed||!approved||!receiver||!waiting.size)return;
  const item=backup();
  if(item.receiver!==receiver)return;
  working=true;clearTimeout(retryJob);$('resend').hidden=true;
  let again=0;
  try{
    if(!item.digest)item.digest=hexBytes(await crypto.subtle.digest('SHA-256',item.bytes));
    const {id,ticket,digest,total,headMs,interrupted}=item;
    const data={id,ticket,digest,total,headMs,interrupted};
    let state=await post(manualRetry?'/original/retry':'/original/status',data);
    manualRetry=false;
    while(!closed&&state.phase==='uploading'&&state.received<total){
      message(txt('Sending original · ','กำลังส่งต้นฉบับ · ')+Math.floor(state.received/total*100)+'%');
      const before=state.received;
      state=await sendChunk(item,before);
      if(state.received<=before)throw Error('No progress');
    }
    if(state.phase==='uploading'&&state.received===total)state=await post('/original/finish',data);
    if(state.phase==='received'&&state.id===id&&state.digest===digest&&state.received===total&&state.total===total){
      await archive('clear',item).catch(()=>{});
      waiting.delete(id);backup();
      message(txt('Original verified and saved on Mac','Mac ตรวจสอบและบันทึกต้นฉบับครบแล้ว'));
      if(waiting.size)again=100;
    }else if(state.phase==='checking'){
      message(txt('Mac is checking the file and frame timing…','Mac กำลังตรวจไฟล์และเวลาแต่ละเฟรม…'));again=850;
    }else{
      message(txt('Verification failed. Keep your copy and retry.','ตรวจไฟล์ไม่ผ่าน เก็บสำเนาไว้แล้วลองส่งใหม่'));
      $('resend').hidden=false;
    }
  }catch{
    message(txt('Original kept here. Will resume when connected.','ต้นฉบับยังอยู่ที่มือถือ จะส่งต่อเมื่อเชื่อมได้'));
    $('resend').hidden=false;again=2100;
  }finally{
    working=false;
    if(again&&!closed)retryJob=setTimeout(deliver,again);
  }
}
$('resend').onclick=()=>{manualRetry=true;void deliver();};
$('backup').onclick=()=>{
  const item=backup();if(!item)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([item.bytes],{type:item.mime}));
  a.download='Take-'+item.id+(item.mime==='video/webm'?'.webm':'.mp4');
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
};
window.addEventListener('online',()=>void deliver());
function stopOriginal(interrupted=false,tail=0){
  const active=capturing;
  if(!active||active.stopping)return;
  active.stopping=true;active.interrupted=interrupted||!active.started;
  clearTimeout(active.deadline);
  const finish=()=>{if(active.rec.state!=='inactive')active.rec.stop();};
  if(tail)setTimeout(finish,tail);else finish();
}
function offline(){
  if(capturing){
    status(txt('Live view interrupted · phone recording continues','ภาพสดขาด · มือถือยังบันทึกอยู่'));
    $('record').textContent=txt('■ Stop on phone','■ หยุดบนมือถือ');
    $('record').disabled=false;$('change').disabled=true;
  }else if(waiting.size){
    status(txt('Live view interrupted · recording stopped','ภาพสดขาด · หยุดบันทึกแล้ว'));$('record').disabled=true;
  }
}
function originalControl(v){
  if(v.kind==='go'&&capturing&&capturing.id===v.id){
    capturing.headMs=Math.min(5000,Math.max(0,Math.round(performance.now()-capturing.started)));
    return;
  }
  if(v.kind==='end'&&capturing&&capturing.id===v.id){stopOriginal(!!v.interrupted,300);return;}
  if(v.kind!=='arm')return;
  if(!stream||capturing||restoring||waiting.size||!window.MediaRecorder||receiver!==v.receiver){
    signal('unavailable',v.id);return;
  }
  try{
    const hasAudio=stream.getAudioTracks().length>0;
    const mime=['video/mp4;codecs=avc1.42E01E'+(hasAudio?',mp4a.40.2':''),'video/mp4','video/webm;codecs=vp8'+(hasAudio?',opus':''),'video/webm']
      .find(m=>MediaRecorder.isTypeSupported(m));
    const rec=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:10000000});
    const active=capturing={rec,id:v.id,headMs:500};
    const parts=[];let bytes=0;
    rec.onstart=()=>{
      active.started=performance.now();signal('armed',v.id);
      message(txt('● Recording the original here · keep this page open','● กำลังบันทึกต้นฉบับบนมือถือ · เปิดหน้านี้ค้างไว้'));
      $('record').disabled=false;$('record').textContent=txt('■ Stop','■ หยุดบันทึก');
      active.deadline=setTimeout(()=>{signal('stop',v.id);stopOriginal(false);},Math.min(45000,v.maxMs)+1150);
    };
    rec.ondataavailable=e=>{
      if(e.data.size){parts.push(e.data);bytes+=e.data.size;}
      if(bytes>244*1048576)stopOriginal(true);
    };
    rec.onerror=()=>{active.interrupted=true;signal('stop',v.id);stopOriginal(true);};
    rec.onstop=async()=>{
      clearTimeout(active.deadline);
      const type=(rec.mimeType||parts[0]?.type||mime||'video/mp4').split(';')[0];
      try{
        if(!bytes)throw Error('Empty file');
        message(txt('Saving original on phone…','กำลังเก็บต้นฉบับบนมือถือ…'));
        const data=await new Blob(parts,{type}).arrayBuffer();parts.length=0;
        const item={id:v.id,ticket:v.ticket,receiver:v.receiver,headMs:active.headMs,
          interrupted:!!active.interrupted,mime:type,bytes:data,total:data.byteLength};
        waiting.set(item.id,item);backup();
        try{await archive('keep',item);}catch{$('volatile').hidden=false;}
        void deliver();
      }catch{message(txt('Recording failed. Check the Mac preview.','บันทึกต้นฉบับไม่ได้ ตรวจภาพที่ Mac'));}
      finally{
        capturing=null;
        if(!closed&&(!control||control.readyState!=='open'||Date.now()-lastSignal>5000))lost();
      }
    };
    rec.start(800);
  }catch{capturing=null;signal('unavailable',v.id);message(txt('Choose Live on Mac or retry.','เลือก Live ที่ Mac หรือลองใหม่'));}
}
`;
