import type { ObjectContext, ObjectPlan, ObjectMark } from './objectDirection';
import { validObjectPlan } from './objectDirection';
import { fpsExact, type SequenceFps } from './timebase';
import type { XYZ } from './stageMotion';
import { round } from './cameraLab';

// A small, deterministic vocabulary. Unknown instructions do not switch to a
// paid model, and no command is committed before the 3D comparison is accepted.
export function localObject(text:string,c:ObjectContext,fps:SequenceFps):ObjectPlan|undefined {
  const note=text.toLowerCase().replace(/[๐-๙]/g,v=>String(v.charCodeAt(0)-3664));
  const frames=[...note.matchAll(/(?:เฟรม(?:\s*ที่)?|\bframe|\bf)\s*(-?\d+(?:\.\d+)?)/g)];
  if (frames.length<2) return singleObject(note,c,fps,Number(frames[0]?.[1]??c.frame));
  if (frames.length>64) return;

  // A series of explicit marks is one reviewable change. Each relative move
  // starts at the previous mark. Never silently drop a bad middle instruction.
  const plan:ObjectPlan={marks:[]};
  let cursor=c;
  for (const [i,m] of frames.entries()) {
    const frame=Number(m[1]);
    const part=note.slice(i===0?0:m.index,frames[i+1]?.index);
    const step=singleObject(part,cursor,fps,frame,true);
    if (!step || step.marks.length!==1 || step.action || step.size || step.visible!=null ||
        (step.facing && step.facing!=='manual')) return;
    const key=step.marks[0];
    if (step.facing) plan.facing=step.facing;
    plan.marks.push(key);
    cursor={...cursor,at:key.at??cursor.at,rotation:key.rotation??cursor.rotation};
  }
  if (validObjectPlan(plan,c)) return plan;
}

function singleObject(note:string,c:ObjectContext,fps:SequenceFps,frame:number,series=false):ObjectPlan|undefined {
  if (!Number.isInteger(frame)||frame<0||frame>c.end) return;
  const p:ObjectPlan={marks:[]};
  if (/ซ่อน|\bhide\b/.test(note)&&!/เลิกซ่อน/.test(note))p.visible=false;
  else if(/แสดงวัตถุ|เลิกซ่อน|\bunhide\b|\bshow (?:object|actor|it)\b/.test(note))p.visible=true;
  const key:ObjectMark={frame};
  const metres=(m:RegExpMatchArray)=>Number(m[1])*(/cm|ซม|เซน/.test(m[2]??'')?.01:1);
  const jump=/กระโดด|\bjump\b/.test(note);
  const fall=/ร่วง|ตกลง|หล่น|\bfall\b|drop from/.test(note);
  if(jump||fall) {
    const m=note.match(/(\d+(?:\.\d+)?)\s*(cm|ซม|เซน|เมตร|ม\.|m\b)/);
    const sec=Number(note.match(/(\d+(?:\.\d+)?)\s*(?:วิ|seconds?|s\b)/)?.[1]??.8);
    p.action={frame,kind:jump?'jump':'fall',height:m?metres(m):.9,duration:Math.min(c.end-frame,Math.round(sec*fpsExact(fps)))};
  }
  if(/เลิกหันตาม|หยุดหันตาม|stop following|manual/.test(note))p.facing='manual';
  else if(/หันตามกล้อง|ตามกล้องตลอด|หัน.+กล้องตลอด|follow (?:the )?camera|always face/.test(note))p.facing='camera';
  else if(/หัน.*กล้อง|มองกล้อง|face (?:the )?camera/.test(note)){
    if(frame!==c.frame)return;
    p.facing='once';
  }
  if(c.human) {
    if(/นั่ง|\bsit\b/.test(note))key.pose='sit';
    else if(/นอน|\blie\b/.test(note))key.pose='lie';
    else if(/วิ่ง|\brun\b/.test(note))key.pose='run';
    else if(/ยืน|\bstand\b/.test(note))key.pose='stand';
  }
  const turns=note.matchAll(/(?:หมุน|เอียง|rotate|turn|roll|pitch|yaw|หัน)\s*(?:แกน|axis)?\s*([xyz])?\s*(?:ไป)?\s*(ซ้าย|ขวา|left|right)?\s*(-?\d+(?:\.\d+)?)/g);
  const axis=(name:string):[number,number]=>name==='x'?[0,1]:name===c.up.toLowerCase()?[1,1]:[2,c.up==='Z'?-1:1];
  for(const turn of turns) {
    const [j,sign]=turn[1]?axis(turn[1]):[/roll|เอียง/.test(turn[0])?2:/pitch/.test(turn[0])?0:1,1];
    key.rotation??=[...c.rotation];
    key.rotation[j]=round(key.rotation[j]+Number(turn[3])*sign*(/ซ้าย|left/.test(turn[2])?-1:1),4);
    if(j===1&&c.following&&!p.facing)p.facing='manual';
  }
  const moves=note.matchAll(/(?:เลื่อน|ขยับ|move)\s*(?:แกน|axis)?\s*([xyz])\s*(-?\d+(?:\.\d+)?)\s*(cm|ซม|เซน|เมตร|ม\.|m\b)?/g);
  const lift=note.match(/(?:ยก|ลอย|บิน|lift|raise|float)\s*(?:ขึ้น|สูง|เหนือพื้น|by|to)?\s*(\d+(?:\.\d+)?)\s*(cm|ซม|เซน|เมตร|ม\.|m\b)?/);
  for(const move of moves) {
    key.at??=[...c.at];
    const [j,sign]=axis(move[1]);
    key.at[j]+=sign*metres([move[0],move[2],move[3]]);
  }
  if(lift) {
    key.at??=[...c.at];
    key.at[1]=metres(lift)+(/ยก|raise|lift/.test(lift[0])?c.at[1]:0);
  }
  if(!p.action&&!lift&&/ติดพื้น|ลงพื้น|วาง.+พื้น|แตะพื้น|\b(?:floor|ground)\b/.test(note)){
    if(series){
      key.at??=[...c.at];
      key.at[1]=0;
    } else p.action={frame,kind:'floor',height:0,duration:0};
  }
  const size=note.match(/(?:ขนาด|size)\s*(\d+(?:\.\d+)?)\s*[x×, ]\s*(\d+(?:\.\d+)?)\s*[x×, ]\s*(\d+(?:\.\d+)?)/);
  const tall=note.match(/(?:ส่วนสูง|สูง|height|tall)\s*(\d+(?:\.\d+)?)\s*(cm|ซม|เซน|เมตร|ม\.|m\b)?/);
  const scale=note.match(/(ย่อ|ลด|ขยาย|เพิ่ม|shrink|enlarge|reduce|increase)[^\d]{0,15}(\d+(?:\.\d+)?)\s*%/);
  if(size)p.size=[+size[1],+size[2],+size[3]];
  else if(tall&&!lift&&!jump&&!fall||scale){
    const factor=scale?1+Number(scale[2])/100*(/ย่อ|ลด|shrink|reduce/.test(scale[1])?-1:1):metres(tall)/c.size[1];
    p.size=c.size.map(n=>round(n*factor,6)) as XYZ;
  }
  if(key.at||key.pose||key.rotation)p.marks.push(key);
  if(validObjectPlan(p,c))return p;
}
