import {defaultCue,validCues,type MotionKind,type MotionRequest,type MotionCue} from './motion';

export const invalidMotion='The assistant returned invalid Motion cues. Nothing was changed.';

export function parseMotion(text:string,request:MotionRequest){
  let data:any;
  try{data=JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));}catch{throw Error(invalidMotion);}
  if(!data||Object.keys(data).some(k=>!['answer','cues'].includes(k))||
    typeof data.answer!=='string'||!data.answer.trim()||data.answer.length>600||
    !validCues(data.cues,request.frames))throw Error(invalidMotion);
  return {answer:data.answer.trim() as string,motion:data.cues as MotionCue[],drafts:[]};
}

// A small, offline command vocabulary. It must never imply a model viewed the frame.
export function localMotion(message:string,request:MotionRequest):MotionCue[]|undefined{
  // Keep the words, numbers and colours inside a caption out of the command.
  const quoted:string[]=[];
  const raw=message.trim().replace(/["“]([^"”“]+)["”]/g,(_,text)=>{quoted.push(text);return ' ';})
    .replace(/[๐-๙]/g,ch=>String(ch.charCodeAt(0)-0x0e50));
  if(quoted.length>2||/["“”]/.test(raw))return;
  const kind:MotionKind=/lower[\s-]*third|แถบชื่อ|ป้ายชื่อด้านล่าง/i.test(raw)?'lower-third':
    /call\s*out|ป้าย|กำกับ|ชี้ไป/i.test(raw)?'callout':
    /arrow|ลูกศร/i.test(raw)?'arrow':/title|ชื่อเรื่อง|หัวข้อ|ไตเติล/i.test(raw)?'title':
    /text|ข้อความ|ตัวหนังสือ/i.test(raw)?'text':undefined;
  const color=raw.match(/#[0-9a-f]{6}\b/i)?.[0]??(
    /yellow|เหลือง/i.test(raw)?'#ffdb53':/\bred\b|แดง/i.test(raw)?'#ff615b':
    /green|เขียว/i.test(raw)?'#56dfb1':/blue|ฟ้า|น้ำเงิน/i.test(raw)?'#62b8ff':
    /white|ขาว/i.test(raw)?'#ffffff':undefined);
  const resize=raw.match(/(\d+)\s*%/);
  const delay=raw.match(/(\d+)\s*(?:frames?|เฟรม)/i);
  const duration=raw.match(/(\d+(?:\.\d+)?)\s*(?:seconds?|sec|s\b|วิ)/i);
  const current=request.cues;
  if(!current.length&&!kind&&!quoted.length)return;
  if(!current.length&&kind!=='arrow'&&!quoted.length)return;
  if(!kind&&!quoted.length&&!color&&!resize&&!delay&&!duration)return;
  const list=[...current];
  const active=request.selectedCue??0;
  const append=!current.length||!!kind&&/(?:เพิ่ม|แทรก|\badd\b|\binsert\b)(?!\s*(?:ขนาด|เวลา|\d))/i.test(raw);
  if(append){
    const preceding=current[active];
    const end=preceding?preceding.start+preceding.duration:0;
    const start=end<request.frames?end:0;
    const next=defaultCue(kind||'title',request.frames-start,quoted[0]??'');
    if(preceding&&!start&&next.x===preceding.x&&next.y===preceding.y){
      next.y=next.y<50?75:25;
    }
    list.push({...next,start});
  }
  const index=append?list.length-1:active;
  const before=list[index];
  const base=kind&&kind!==before.kind?{...defaultCue(kind,request.frames,kind==='arrow'?'':before.text,before.detail),
    color:before.color,size:before.size,start:before.start,duration:before.duration}:before;
  const size=!resize?base.size:Math.round(base.size*(1+(/smaller|ลด|เล็ก/i.test(raw)?-1:1)*Number(resize[1])/100));
  const start=delay?Math.max(0,(/เริ่ม|start/i.test(raw)?0:base.start)+Number(delay[1])*(/earlier|เร็วขึ้น/i.test(raw)?-1:1)):base.start;
  const count=duration?Math.round(Number(duration[1])*request.fps):base.duration;
  list[index]={...base,color:color||base.color,text:quoted[0]??base.text,detail:quoted[1]??base.detail,
    start,size,duration:Math.min(request.frames-start,count)};
  if(validCues(list,request.frames))return list;
}
