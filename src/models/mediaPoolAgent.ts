// This grammar describes visible Library filters only. Paths are logical bin
// names. There is no payload for a disk path, raw ID list, deletion or commit.
import {initialPoolView,type PoolView} from './mediaPoolView';

export type MediaInstruction={
  action:'find'|'select'|'copy'|'move';selected:boolean;kind:string;query:string;filter:Partial<PoolView>;
  from?:string;to?:string;bin?:string;targetBin?:string;excludePresent:boolean;
};
const clean=(raw:string)=>raw.trim().replace(/^["“]|["”]$/g,'').trim();
const verbs=/^((?:find|filter|search|select|copy|move)\b|หา|ค้นหา|กรอง|เลือก|คัดลอก|ก็อปปี้|ย้าย)\s*(.*)$/i;
const operations:Record<string,MediaInstruction['action']>={
  find:'find',search:'find',filter:'find',หา:'find',ค้นหา:'find',กรอง:'find',select:'select',เลือก:'select',
  copy:'copy',คัดลอก:'copy',ก็อปปี้:'copy',move:'move',ย้าย:'move',
};
const safeName=(name:string)=>!!name&&name.length<=200&&!/[/\\:\x00-\x1f]|^(?:\.\.?|~)$/.test(name);
const safeBins=(value:string)=>value.split('/').every(safeName);
// Protect quoted text before separating Thai words and interpreting a compound
// command. A prompt containing “then move” can never become an operation.
function splitCommand(raw:string){
  if(!raw||raw.length>700||/[\x00-\x1f\uE000\uE001]|(?:file|https?):\/\/|\\/i.test(raw))return;
  const quotes:string[]=[];
  const text=raw.trim().replace(/^(?:please\s+|ช่วย(?:ผม)?\s*)/i,'')
    .replace(/[“”]/g,'"').replace(/"[^"]*"/g,value=>'\uE000'+(quotes.push(value)-1)+'\uE001');
  if(text.includes('"')||/(?:^|\s)(?:delete|remove|trash|purge)\b|(?:^|\s|แล้ว)(?:ลบทิ้ง|ลบถาวร|ลบไฟล์|ลบ|ทิ้ง)/i.test(text))return;
  const match=text.match(verbs);
  if(!match)return;
  const restore=(s:string)=>s.replace(/\uE000(\d+)\uE001/g,(_,i)=>quotes[Number(i)]);
  let action=operations[match[1].toLowerCase()];
  let rest=match[2].trim().replace(/(?:ด้วย)?(?:นะ)?(?:ครับ|ค่ะ|คะ)$/,'').trim();
  const compound=/(?:แล้ว(?:ก็)?\s*|\s+(?:and\s+)?then\s+)(copy\b|move\b|ย้าย|คัดลอก|ก็อปปี้)\s*/gi;
  const operationsFound=[...rest.matchAll(compound)];
  if(operationsFound.length){
    if(operationsFound.length>1||!['find','select'].includes(action))return;
    action=operations[operationsFound[0][1].toLowerCase()];
    rest=rest.replace(compound,' ');
  }
  // Extract a project and optional logical folder. Only the terminal clause
  // can set the destination. Never interpret an OS path as a project.
  let to:string|undefined,targetBin:string|undefined;
  if(action==='copy'||action==='move'){
    const destination=rest.match(/(?:(?:^|\s)(?:to|into)(?:\s+|:)\s*(?:project\s+)?|(?:ไป(?:ยัง|ที่)?|เข้า(?:ไปที่)?|(?:^|\s)ปลายทาง)\s*:?\s*(?:โปรเจ็?[กค](?:ต์|ท์)?\s*)?)(.+)$/i);
    if(!destination)return;
    const value=restore(destination[1]).trim();
    if(!/^(?:"[^"]+"(?:\/[^"]+)?|[^"]+)$/.test(value))return;
    const [project,...parts]=value.split('/').map(clean);
    if(!safeName(project)||parts.some(s=>!safeName(s)))return;
    to=project;
    if(parts.length)targetBin=parts.join('/');
    rest=rest.slice(0,destination.index).trim();
  }
  let absentFrom='',unusedIn='';
  rest=rest
    .replace(/(ชื่อไฟล์|ชื่อ|พรอมต์|พรอมพ์|โมเดล|แท็ก|โฟลเดอร์|prompt)\s*(?:ที่)?(?:มีคำว่า|มีข้อความว่า|มี|คือ|ว่า)\s*/gi,'$1 ')
    .replace(/(?:ที่)?(?:ยัง)?ไม่มี(?:อยู่)?ใน(?!ปลายทาง)\s*(?:โปรเจ็?[กค](?:ต์|ท์)?\s*)?([^\s]+)/g,(_,name)=>{
      absentFrom=clean(restore(name));return ' new-only ';
    })
    .replace(/(?:ที่)?(?:ยัง)?ไม่ได้ใช้ใน\s*(?:โปรเจ็?[กค](?:ต์|ท์)?\s*)?([^\s]+)/g,(_,name)=>{
      unusedIn=clean(restore(name));return ' unused ';
    })
    .replace(/(?:จาก|ของ|ในโปรเจ็?[กค](?:ต์|ท์)?)\s*(?:โปรเจ็?[กค](?:ต์|ท์)?\s*)?(.+?)(?=\s+(?:ที่|ซึ่ง|และ|ยัง|ไม่ได้|prompt|name|tag|model|bin|folder|ชื่อ|โฟลเดอร์)|$)/gi,
      (_,name)=>' from:'+ (name.includes(' ')?'"'+name.trim()+'"':name)+' ')
    .replace(/\bfrom\s+project\s+/gi,'from ')
    .replace(/(?:รายการ|ไฟล์|สื่อ)?ที่เลือก(?:ไว้)?/g,' selected ')
    .replace(/(?:ที่)?(?:ยังไม่มีที่ปลายทาง|ไม่ซ้ำปลายทาง)/g,' new-only ')
    .replace(/(?:ที่)?(?:ยัง)?ไม่ได้ใช้(?:งาน)?/g,' unused ')
    .replace(/(?:ที่)?ใช้งานอยู่/g,' used ')
    .replace(/(?:ที่|ซึ่ง)(?:มี)?\s*(?=prompt|พรอมต์|พรอมพ์|ชื่อ|แท็ก|โมเดล|ซ้ำ|หาย|ป้องกัน)/gi,' ')
    .replace(/(?:รูปภาพ|รูป|ภาพ|คลิป|วิดีโอ|เสียง|ไฟล์|สื่อ)(?=ทั้งหมด|จาก|ชื่อ|ที่|\uE000)/g,v=>v+' ')
    .replace(/(ชื่อไฟล์|ชื่อ|พรอมต์|พรอมพ์|โมเดล|แท็ก|โฟลเดอร์|prompt)(?=\uE000)/gi,'$1 ')
    .replace(/(?:^|\s)with\s+(?=prompt|tag|name|filename|model|original|submitted|direction)/gi,' ');
  if(absentFrom&&absentFrom!==to)return;
  return {action,rest:restore(rest).trim(),to,targetBin,unusedIn};
}

export function parseMediaInstruction(text:string):MediaInstruction|undefined{
  const parsed=splitCommand(text);
  if(!parsed)return;
  const {action,to,targetBin,unusedIn}=parsed;
  const request:MediaInstruction={action,selected:false,kind:'all',query:'',filter:{},excludePresent:false};
  let rest=parsed.rest;
  const transfer=action==='copy'||action==='move';
  if(to)request.to=to;
  if(targetBin)request.targetBin=targetBin;
  let invalid=false;
  let used=0;
  // Match both form-like filters and short natural phrases. Keep quoted
  // words together so "unused" inside a prompt stays prompt text.
  const field=/(?:^|\s)(original|submitted|direction|prompt|พรอมต์|พรอมพ์|name|filename|ชื่อไฟล์|ชื่อ|model|โมเดล|tag|แท็ก|from|จาก|bin|folder|โฟลเดอร์)(?:\s+(?:contains|has|มีคำว่า|มี|คือ))?(?:\s*[:=]\s*|\s+)("[^"]+"|[^\s"]+)/gi;
  const assigned=new Set<string>();
  rest=rest.replace(field,(_m,key,raw)=>{
    const value=clean(raw);
    const id=key.toLowerCase();
    const dest=['from','จาก'].includes(id)?'from':['bin','folder','โฟลเดอร์'].includes(id)?'bin':
      ['name','filename','ชื่อไฟล์','ชื่อ'].includes(id)?'name':['model','โมเดล'].includes(id)?'model':['tag','แท็ก'].includes(id)?'tag':'prompt';
    if(!value||value.length>300||assigned.has(dest))invalid=true;
    assigned.add(dest);
    if(dest==='from'||dest==='bin'){
      if(!(dest==='from'?safeName(value):safeBins(value)))invalid=true;
      request[dest]=value;
    }else{
      request.filter[dest]=value;
      if(['original','submitted','direction'].includes(id))request.filter.part=id;
    }
    if(dest!=='from')used++;
    return ' ';
  });
  if(invalid||rest.includes('"'))return;
  const kinds:Record<string,string>={image:'image',images:'image',photo:'image',photos:'image',ภาพ:'image',รูป:'image',รูปภาพ:'image',
    video:'video',videos:'video',วิดีโอ:'video',คลิป:'video',audio:'audio',เสียง:'audio','3d':'archive'};
  const usage={unused:'free',ไม่ได้ใช้:'free',ยังไม่ได้ใช้:'free',used:'used',ใช้งานอยู่:'used',missing:'missing',หาย:'missing',
    protected:'protected',ป้องกัน:'protected',duplicate:'duplicate',duplicates:'duplicate',ซ้ำ:'duplicate'} as const;
  const query:string[]=[];
  for(const raw of rest.split(/\s+/)){
    const word=raw.toLowerCase();
    if(!word||['media','files','file','where','and','ที่','และ','ไฟล์','สื่อ'].includes(word))continue;
    if(['selected','selection','ที่เลือก','ที่เลือกไว้','รายการที่เลือก'].includes(word))request.selected=true;
    else if(['new-only','ยังไม่มีที่ปลายทาง','ไม่ซ้ำปลายทาง'].includes(word))request.excludePresent=true;
    else if(Object.hasOwn(kinds,word)){
      if(request.kind!=='all'&&request.kind!==kinds[word])return;
      request.kind=kinds[word];used++;
    }else if(Object.hasOwn(usage,word)){
      if(request.filter.usage)return;
      request.filter.usage=usage[word as keyof typeof usage];used++;
    }else if(word==='all'||word==='ทั้งหมด')used++;
    else if(raw.includes(':')||raw.includes('/'))return;
    else query.push(raw);
  }
  if(unusedIn){
    if(request.from&&request.from!==unusedIn&&!request.from.endsWith(' '+unusedIn))return;
    request.from??=unusedIn;
  }
  if(!transfer&&request.excludePresent)return;
  if(request.selected&&(!transfer||used||query.length||request.from))return;
  if(transfer&&!request.selected&&!used&&!query.length)return;
  if(!transfer&&!used&&!query.length&&!request.from)return;
  request.query=query.join(' ');
  return request;
}

export function applyMediaFilter(view:PoolView,request:MediaInstruction):PoolView{
  return {...initialPoolView,size:view.size,list:view.list,listSize:view.listSize,
    primary:view.primary,secondary:view.secondary,desc:view.desc,secondaryDesc:view.secondaryDesc,group:view.group,...request.filter};
}
export const poolAgentCommands={poolFind:'Find media by filters',poolSelect:'Select matching media',poolCopy:'Review media copy',poolMove:'Review media move'} as const;
export const poolCommand=(request:MediaInstruction)=>({find:'poolFind',select:'poolSelect',copy:'poolCopy',move:'poolMove'} as const)[request.action];
