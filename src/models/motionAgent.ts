import {withTiming} from './motionKeys';
import {isData,parseMotionRows} from './motionData';
import {defaultCue,hasPointer,validCues,type MotionKind,type MotionRequest,type MotionCue} from './motion';

export const invalidMotion='The assistant returned invalid Motion cues. Nothing was changed.';

// The CLI can choose layout, order and timing. For a numerical chart every
// new (label,value) must come from the director. Never accept guessed data
// simply because the reply happens to conform to the JSON schema.
export function suppliedChart(c:MotionCue,original:MotionCue,instruction:string){
  const current=c.data;
  const previous=original?.kind==='bars'?original.data:undefined;
  const normalized=(s:string)=>s.normalize('NFC').replace(/[๐-๙]/g,ch=>String(ch.charCodeAt(0)-0x0e50)).toLowerCase();
  const brief=normalized(instruction);
  const supplied=(s:string)=>brief.includes(normalized(s));
  if(current.unit!==previous?.unit&&!supplied(current.unit))return false;
  if(current.source!==previous?.source&&!['Director','ผู้กำกับ'].includes(current.source)&&!supplied(current.source))return false;
  const old=previous?.rows??[];
  return current.rows.every(r=>{
    if(old.some(o=>o.label===r.label&&o.value===r.value))return true;
    // Numbers elsewhere (a duration, a percentage, a different row) cannot
    // authorize a value here. Match a label and its number together.
    const label=normalized(r.label);
    for(let i=brief.indexOf(label);i>=0;i=brief.indexOf(label,i+1)){
      if(i>0&&/[a-z0-9]/.test(brief[i-1])&&/^[a-z0-9]/.test(label))continue;
      const tail=brief.slice(i+label.length);
      const pair=tail.match(/^["”']?[ \t]*(?:[:,=|：]|is\b|เป็น|เท่ากับ)?[ \t]*([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?![\d.]|,\d)/u);
      if(pair&&Number(pair[1])===r.value)return true;
    }
    return false;
  });
}

export function parseMotion(text:string,request:MotionRequest,instruction?:string){
  let data:any;
  try{data=JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));}catch{throw Error(invalidMotion);}
  if(!data||Object.keys(data).some(k=>!['answer','cues'].includes(k))||
    typeof data.answer!=='string'||!data.answer.trim()||data.answer.length>600||
    !validCues(data.cues,request.frames,'agent'))throw Error(invalidMotion);
  if(instruction!==undefined&&data.cues.some((c:MotionCue,i:number)=>c.kind==='bars'&&
    !suppliedChart(c,request.cues[i],instruction)))throw Error(invalidMotion);
  return {answer:data.answer.trim() as string,motion:data.cues as MotionCue[],drafts:[]};
}

// Only design fields cross the boundary. Photo IDs, local media, voice
// bindings and baked tracking keys never become part of a model request.
export function motionForAgent(request:MotionRequest):MotionRequest{
  return {...request,cues:request.cues.map(({kind,text,detail,color,size,x,y,toX,toY,start,duration,data})=>
    ({kind,text,detail,color,size,x,y,toX,toY,start,duration,...(data&&{data})}))};
}
export function mergeMotionProposal(request:MotionRequest,cues:MotionCue[]){
  if(!validCues(cues,request.frames,'agent'))throw Error(invalidMotion);
  // A patch of a selected layer may not rewrite its siblings.
  if(request.selectedCue!==undefined){
    const original=motionForAgent(request).cues;
    const proposed=motionForAgent({...request,cues}).cues;
    if(cues.length<original.length||original.some((cue,i)=>(i!==request.selectedCue||cues.length!==original.length)&&
      JSON.stringify(proposed[i])!==JSON.stringify(cue)))
      throw Error(invalidMotion);
  }
  if(request.cues.slice(cues.length).some(c=>c.sync?.locked))throw Error(invalidMotion);
  const result=cues.map((cue,i)=>{
    const prior=request.cues[i];
    if(!prior)return cue;
    if(request.selectedCue!==undefined&&i!==request.selectedCue)return prior;
    const timing=withTiming(prior,prior.sync?.locked?{}:{start:cue.start,duration:cue.duration});
    return {...cue,...(prior.end&&{end:prior.end}),...(timing.keys&&{keys:timing.keys}),...(prior.alpha!==undefined&&{alpha:prior.alpha}),...(prior.follow&&hasPointer(cue.kind)&&{follow:prior.follow}),...(prior.sync&&{sync:prior.sync}),
      ...(prior.sync?.locked&&{start:prior.start,duration:prior.duration}),
      ...(prior.image&&isData(cue.kind)&&{image:prior.image})};
  });
  if(!validCues(result,request.frames))throw Error(invalidMotion);
  return result;
}

// A small, offline command vocabulary. It must never imply a model viewed the frame.
export function localMotion(message:string,request:MotionRequest):MotionCue[]|undefined{
  // Keep the words, numbers and colours inside a caption out of the command.
  const quoted:string[]=[];
  const [instruction,...table]=message.trim().split(/\r?\n/);
  const raw=instruction.replace(/["“]([^"”“]+)["”]/g,(_,text)=>{quoted.push(text);return ' ';})
    .replace(/[๐-๙]/g,ch=>String(ch.charCodeAt(0)-0x0e50));
  if(quoted.length>2||/["“”]/.test(raw))return;
  const kind:MotionKind=/\b(?:bars?|bar chart)\b|กราฟ|แผนภูมิ/i.test(raw)?'bars':
    /\bsteps?\b|ขั้นตอน/i.test(raw)?'steps':
    /\b(?:diagram|flowchart|flow)\b|แผนภาพ/i.test(raw)?'diagram':
    /lower[\s-]*third|แถบชื่อ|ป้ายชื่อด้านล่าง/i.test(raw)?'lower-third':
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
  if(table.length){
    if(!isData(base.kind))return;
    try{
      const data=parseMotionRows(table.join('\n'),base.kind,{
        rows:[],unit:base.kind==='bars'?quoted[1]||'':'',source:/[ก-๙]/.test(message)?'ผู้กำกับ':'Director',
      });
      list[index]={...base,data};
    }catch{return;}
  }else if(isData(base.kind)&&(!current.length||append||current[active]?.kind!==base.kind))return;
  const size=!resize?base.size:Math.round(base.size*(1+(/smaller|ลด|เล็ก/i.test(raw)?-1:1)*Number(resize[1])/100));
  const start=delay?Math.max(0,(/เริ่ม|start/i.test(raw)?0:base.start)+Number(delay[1])*(/earlier|เร็วขึ้น/i.test(raw)?-1:1)):base.start;
  const count=duration?Math.round(Number(duration[1])*request.fps):base.duration;
  list[index]={...(table.length?list[index]:base),color:color||base.color,text:quoted[0]??base.text,detail:table.length?base.detail:quoted[1]??base.detail,
    start,size,duration:Math.min(request.frames-start,count)};
  if(validCues(list,request.frames))return list;
}
