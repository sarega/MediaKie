import { clamp } from './cameraLab';
import { localObject } from './objectLocal';
import { actionBlockout } from './actionBlockout';
import type { BlockoutPlan, BlockoutRequest, BlockoutProposal, View } from './blockout';

// Free, deterministic coverage for a few simple briefs. These rules never
// select a model or fall back to a network request.
export function localBlockout(text:string,req:BlockoutRequest,language:'en'|'th'):BlockoutProposal|undefined {
  if(req.kind==='object'){
    const direction=localObject(text,req.selected,req.fps);
    return direction ? {kind:'object',direction} : undefined;
  }
  const th=language==='th';
  const say=(a:string,b:string)=>th?a:b;
  const note=text.toLowerCase().replace(/[๐-๙]/g,v=>String(v.charCodeAt(0)-3664));
  const low=/ต่ำ|ระดับล้อ|ติดพื้น|ลดกล้อง|มุมเงย|\blow\b|wheel|ground/.test(note);
  const high=/มุมสูง|ยกกล้อง|กดลง|\bhigh\b|overhead/.test(note);
  const close=/ชิด|ใกล้|แคบ|ซูมเข้า|close|push in|tight/.test(note);
  const wide=/กว้าง|ถอย|ห่าง|ไกล|wide|pull back/.test(note);
  const lens=Number(note.match(/(\d+(?:\.\d+)?)\s*(?:mm\b|มม|มิล)/)?.[1]);
  const side=/ซ้าย|\bleft\b/.test(note)?'left':/ขวา|\bright\b/.test(note)?'right':/กลาง|center/.test(note)?'center':undefined;
  if(req.kind==='reframe'){
    const {start,end,subject,gate,anchor}=req.selected;
    if(!(low||high||close||wide||side||lens))return;
    if(lens&&(lens<14||lens>135))return;
    const car=subject==='car';
    const mm=lens||(low?24:start.mm);
    const move=(p:typeof start,last:boolean):View=>{
      const height=low?(last ? .54:.36):high?(last?3:3.4):Math.max(.1,p.height);
      const width=car&&low?(last?6.25:6.5):p.width*(close ? .72:wide?1.35:1);
      const d=clamp(width*mm/gate,Math.max(.4,Math.abs(height-p.pivot)+.15),19.98);
      const orbit=car&&low?(last?32:60):p.orbit;
      return {width:d*gate/mm,orbit,height,anchor:side??anchor};
    };
    return {kind:'reframe',camera:{mm,from:move(start,false),to:move(end,true)}};
  }
  const car=/รถ|แท็กซี่|taxi|\bcar(s)?\b|drive|vehicle/.test(note);
  const air=/เครื่องบิน|บินไล่|aircraft|airplane|\bplanes?\b|jet\b/.test(note);
  const runners=/วิ่งหนี|วิ่งไล่|runner|foot chase|running away|chase on foot/.test(note);
  const carChase=car&&/ไล่|แข่ง|chas|pursu|rac(e|ing)/.test(note)&&!/คนวิ่งหนี|foot chase|chase on foot/.test(note);
  if(air||runners||carChase){
    const seconds=Number(note.match(/(\d+(?:\.\d+)?)\s*(?:วิ(?:นาที)?|s(?:ec(?:ond)?s?)?\b)/)?.[1]??6);
    const count=Number(note.match(/(\d+)\s*(?:ช็อ?[ตท]|ชอต|shots?\b)/)?.[1]??3);
    if(count<1||count>8||seconds<count*.25||seconds>60)return;
    return {kind:'blockout',plan:actionBlockout(air?'air':carChase?'cars':'runners',req,th,
      seconds,text.replace(/\s+/g,' ').trim(),count)};
  }
  const house=/บ้าน|ตึก|house|home/.test(note);
  const encounter=/สองคน|เจอ|พบกัน|สนทนา|คุย|สองตัวละคร|meet|talk|two people/.test(note);
  const cinema=/โรงหนัง|โรงภาพยนตร์|cinema|theat(?:er|re)/.test(note);
  const seat=/เก้าอี้|ม้านั่ง|bench|seat/.test(note);
  const bag=/กระเป๋า|suitcase|bag/.test(note);
  if(!(car||house||cinema||encounter||seat||bag||/คน|ผู้หญิง|ผู้ชาย|ตัวละคร|กล่อง|นักแสดง|actor|woman|man\b|person|figure|box/.test(note)))return;
  const duration=Number(note.match(/(\d+(?:\.\d+)?)\s*(?:วิ(?:นาที)?|s(?:ec(?:ond)?s?)?\b)/)?.[1]??10);
  const count=Number(note.match(/(\d+)\s*(?:ช็อ?[ตท]|ชอต|shots?\b)/)?.[1]??4);
  if(count<1||count>8||duration<(count===4?1.25:count*.25)||duration>60)return;
  // Timing is shown separately. Keep the brief intact in the idea field.
  const idea=text.replace(/\s+/g,' ').trim().slice(0,500);
  const title=idea.replace(/[0-9๐-๙]+(?:\.[0-9๐-๙]+)?\s*(?:ช็อ?[ตท]|ชอต|shots?\b|วิ(?:นาที)?|s(?:ec(?:ond)?s?)?\b)/gi,'')
    .split(/[.!?]\s/)[0].replace(/[\s,.·-]+$/,'').trim()||idea;
  const plan:BlockoutPlan={
    title:title.length>60?title.slice(0,59).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+'…':title,idea,
    stage:cinema?'cinema':'empty',night:/กลางคืน|ยามค่ำ|พลบค่ำ|กลางดึก|\bnight\b|dusk/.test(note),
    lead:{name:say('ตัวเอก','Lead'),x:-1.05,z:2.55},
    prop:{kind:seat?'bench':bag?'case':'box',x:seat ? .33:-.48,z:3.24,height:seat ? .92:.64,yaw:-15},
    objects:[],shots:[],
  };
  if(house&&!cinema)plan.objects.push({id:'house',kind:'house',name:say('บ้าน','House'),at:[0,0,-1.7]});
  if(encounter)plan.objects.push({id:'other',kind:'figure',name:say('คู่สนทนา','Partner'),at:[1.1,0,3.1],yaw:-105});
  if(car){
    const reverse=/จากขวา|ไปทางซ้าย|right to left/.test(note);
    const color=/สีฟ้า|สีน้ำเงิน|blue/.test(note)?'#3973bd':/สีขาว|white/.test(note)?'#e1e6df':/ดำ|black/.test(note)?'#253140':'#ee4737';
    plan.objects.push({id:'car',kind:'car',name:say('รถ','Car'),at:[reverse?6.35:-3.65,.035,5.95],
      end:[reverse?-3.65:6.35,.035,5.95],yaw:reverse?-90:90,color});
    for(const x of [-8,0,8])plan.objects.push({id:'lane'+(x+8),kind:'road',name:say('ถนน','Road'),at:[x,0,7.6],size:[5.8,.034,8],yaw:90});
  }
  const shots:BlockoutPlan['shots']=[];
  const shot=(name:string,subject:string,mm:number,from:View,to:View)=>{
    shots.push({name,beat:name,subject,seconds:duration/count,mm,from,to});
  };
  const view=(width:number,orbit:number,height:number,anchor:View['anchor']='center'):View=>({width,orbit,height,anchor});
  shot(say('เปิดฉาก','Establish'),'lead',28,view(12.4,-5,4.25,'left'),view(10.8,-3,3.95,'left'));
  if(car)shot(say('ตามรถ','Track car'),'car',35,view(7.5,16,3.25),view(6.6,4,2.98));
  else if(encounter)shot(say('คู่สนทนา','Partner'),'other',45,view(3.9,-23,1.65),view(3.15,-17,1.6));
  else shot(say('รายละเอียด','Detail'),'prop',50,view(2.3,18,1.3),view(1.8,10,1.1));
  shot(say('ปฏิกิริยา','Reaction'),'lead',65,view(1.53,26,1.61,'left'),view(1.13,23,1.58,'left'));
  shot(say('ถอยออก','Pull back'),'lead',36,view(6.55,-2,2.62,'left'),view(8.4,-9,3.5,'left'));
  for(let i=0;i<count;i++){
    const shot=shots[i%shots.length];
    const seconds=count===4?[.2,.275,.225,.30][i]*duration:duration/count;
    plan.shots.push({...shot,seconds});
  }
  return {kind:'blockout',plan};
}
