import {parseMediaInstruction,poolAgentCommands,poolCommand} from './mediaPoolAgent';
// The window and the provider can suggest an operation from this list. Only
// the current UI owns executable callbacks. No selector, script, path, URL,
// network request or arbitrary project patch is an accepted operation.
export const workspaceAreas=[
  'Home','Image','Video','Explainer Video','3D Video','Audio','Music','3D','Image Editor','Layers','Library','Projects',
  'Workshop','Draft & Sketch','Story Board','Camera Lab','Production','Studio','Story',
  'References','Scenes','Video Editor','Editing','Shooting',
] as const;
export type AgentArea=typeof workspaceAreas[number];

export const destinations={
  goHome:'Home',goExplainer:'Explainer Video',goVideo3D:'3D Video',goImage:'Image',goVideo:'Video',goAudio:'Audio',goMusic:'Music',go3d:'3D',
  goImageEditor:'Image Editor',goLayers:'Layers',goLibrary:'Library',goProjects:'Projects',
  goDraft:'Draft & Sketch',goBoard:'Story Board',goCamera:'Camera Lab',goProduction:'Production',
  goStory:'Story',goReferences:'References',goScenes:'Scenes',goEditing:'Editing',goShooting:'Shooting',
} as const;
export type Destination=keyof typeof destinations;

export const commandNames={
  ...destinations,...poolAgentCommands,
  shortcuts:'Open shortcut settings',settings:'Open settings',
  aim:'Aim at selection',lock:'Lock in the center',left:'Lock on the left third',right:'Lock on the right third',
  unlock:'Unlock camera',ground:'Ground',eye:'Eye level',high:'High angle',overhead:'Overhead',
  lens:'Set focal length (mm)',height:'Set camera height (m)',duration:'Set shot duration (seconds)',
  key:'Add keyframe',undo:'Undo',prevShot:'Previous shot',nextShot:'Next shot',
  addShot:'Add shot',duplicateShot:'Duplicate shot',newScene:'New Scene',sketchSelection:'Sketch in Workshop',
  bundle:'Bundle selected references',unbundle:'Ungroup selected references',selectRange:'Select references in range',
  foldBundles:'Collapse all bundles',unfoldBundles:'Expand all bundles',
  expand:'Expand / restore viewport',clean:'Show / hide controls',resetPanels:'Reset layout',
  play:'Play / Pause',previousFrame:'Previous frame',nextFrame:'Next frame',
  zoomIn:'Zoom in',zoomOut:'Zoom out',zoomFit:'Fit to view',
  markIn:'Mark In',markOut:'Mark Out',marker:'Add marker at playhead',fitTimeline:'Fit timeline',
  coPilot:'AI Timeline Co-Pilot',start:'Go to start',end:'Go to end',
  appendPrompt:'Append to prompt',appendStory:'Append to story',appendDirection:'Append to visual direction',
  search:'Search library',searchProjects:'Search projects and archives',showModels:'Browse models',clearSearch:'Clear search',clearSelection:'Clear selection',selectAll:'Select all',
  selectNext:'Select next',selectPrevious:'Select previous',draftAgent:'Open sketch assistant',
  showSources:'Show sources',showReview:'Show review panel',showActivity:'Open activity drawer',
  brush:'Brush',eraser:'Eraser',
  switchMode:'Switch Editing / Shooting',referenceNotes:'Append to reference notes',
  shotNotes:'Append to shot action',expandNotes:'Show notes',appendSpeech:'Append to speech text',
} as const;
export type CommandId=keyof typeof commandNames;
export const isDestination=(id:CommandId):id is Destination=>Object.hasOwn(destinations,id);
export const isCommand=(v:unknown):v is CommandId=>typeof v==='string' && Object.hasOwn(commandNames,v);
export type AgentAction={id:CommandId;value?:string|number};
export type WorkspaceBrief={area:AgentArea;commands:CommandId[]};
export const numberBounds:Partial<Record<CommandId,readonly [number,number]>>={
  lens:[14,135],height:[.1,10],duration:[.1,60],
};
export const textLimits:Partial<Record<CommandId,number>>={
  poolFind:700,poolSelect:700,poolCopy:700,poolMove:700,
  appendPrompt:1600,appendStory:1600,appendDirection:1200,search:120,searchProjects:120,referenceNotes:1200,shotNotes:1200,appendSpeech:1600,
};
export const threadId=(area:AgentArea)=>'workspace/'+area;
export function validScope(scope:WorkspaceBrief){
  return !!scope && Object.keys(scope).every(k=>k==='area'||k==='commands') && workspaceAreas.includes(scope.area) &&
    Array.isArray(scope.commands) && scope.commands.length<=60 && new Set(scope.commands).size===scope.commands.length &&
    scope.commands.every(isCommand);
}
export function validAction(action:AgentAction,allowed:readonly CommandId[]){
  if(!action || !isCommand(action.id) || !allowed.includes(action.id) ||
     Object.keys(action).some(k=>k!=='id'&&k!=='value'))return false;
  const {id,value}=action, range=numberBounds[id], max=textLimits[id];
  if(Object.hasOwn(poolAgentCommands,id)){
    const request=typeof value==='string'&&parseMediaInstruction(value);
    return !!request&&poolCommand(request)===id;
  }
  if(range)return typeof value==='number' && Number.isFinite(value) && value>=range[0] && value<=range[1];
  if(max)return typeof value==='string' && !!value.trim() && value.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value);
  return value===undefined;
}
export function commandSpec(id:CommandId){
  const range=numberBounds[id], max=textLimits[id];
  if(Object.hasOwn(poolAgentCommands,id))return id+' = '+commandNames[id]+
    ' (text starting with '+id.slice(4).toLowerCase()+' followed by selected OR filters: images/videos/audio, unused, name:"…", prompt:"…", original:"…", submitted:"…", direction:"…", tag:"…", model:"…", from:"project name", bin:"logical bin". For copy/move append to "project name/bin". Review only. No disk paths.)';
  return id+' = '+(isDestination(id)?'Open ':'')+commandNames[id]+
    (range?' (number '+range.join(' to ')+')':max?' (plain text up to '+max+' chars)':'');
}

// Explicit Thai and English phrases keep the offline assistant useful without
// a model or sending text outside the computer. Always preview, never auto-run.
const phrases:Partial<Record<CommandId,RegExp>>={
  shortcuts:/shortcuts?|ปุ่มลัด|คีย์ลัด|ช็อตคัต/i,settings:/settings|ตั้งค่า/i,
  goCamera:/camera lab|ห้องกล้อง|แล็บกล้อง/i,goBoard:/story ?board|สตอรีบอร์ด/i,goDraft:/draft|sketch|แบบร่าง|โต๊ะร่าง/i,
  goProduction:/production|โปรดักชัน/i,goShooting:/shooting|ถ่ายทำ/i,goEditing:/video editor|editing|ตัดต่อ/i,
  goReferences:/references|อ้างอิง/i,goScenes:/scenes|รายการฉาก/i,goStory:/story|เนื้อเรื่อง|หน้าเรื่อง/i,
  goExplainer:/explainer|วิดีโออธิบาย/i,goVideo3D:/3d video|video 3d|วิดีโอ (3d|สามมิติ)/i,
  goImageEditor:/image editor|แก้ไขภาพ/i,goImage:/images?|สร้างภาพ/i,goVideo:/video|วิดีโอ/i,
  goAudio:/audio|เสียง/i,goMusic:/music|เพลง/i,go3d:/3d|สามมิติ/i,
  goLibrary:/library|คลัง/i,goProjects:/projects|โปรเจกต์/i,goHome:/home|หน้าหลัก/i,goLayers:/layers|เลเยอร์/i,
  unlock:/unlock|ปลดล(?:็อ?|อ)[กค]/i,overhead:/overhead|มองลง|เหนือหัว|เหนือเป้า/i,
  ground:/ground|ติดพื้น|ระดับพื้น|ลงพื้น|บนพื้น/i,high:/high angle|มุมสูง|ยกกล้อง/i,eye:/eye level|ระดับสายตา/i,
  left:/left|ซ้าย/i,right:/right|ขวา/i,lock:/lock|center|กลางภาพ|ล(?:็อ?|อ)[กค]/i,aim:/aim|เล็ง|หันกล้อง/i,
  addShot:/add (?:a )?shot|new shot|เพิ่มช็อต|เพิ่มชอต|ช็อตใหม่/i,
  duplicateShot:/duplicate shot|ทำซ้ำช็อต|สำเนาช็อต/i,newScene:/new scene|add scene|เพิ่มฉาก|ฉากใหม่/i,
  sketchSelection:/sketch in workshop|ส่งไปร่าง|ร่างในเวิร์กช็อป/i,
  unbundle:/unbundle|ungroup|แยกกลุ่ม|ยกเลิกกลุ่ม/i,
  unfoldBundles:/expand (?:all )?bundles|ขยายบันเดิล/i,foldBundles:/collapse (?:all )?bundles|พับบันเดิล/i,
  bundle:/bundle|group references|รวมกลุ่ม|รวมบันเดิล/i,
  selectRange:/select references in range|เลือกอ้างอิงในช่วง/i,
  key:/keyframe|คีย์เฟรม/i,undo:/undo|ย้อนกลับ|เลิกทำ/i,prevShot:/previous shot|ช็อตก่อน/i,nextShot:/next shot|ช็อตถัด/i,
  expand:/full ?screen|expand|เต็มจอ|ขยายภาพ/i,clean:/hide controls|ซ่อนเครื่องมือ/i,resetPanels:/reset layout|คืนขนาดแผง/i,
  coPilot:/co-?pilot|ผู้ช่วยไทม์ไลน์/i,previousFrame:/previous frame|เฟรมก่อน/i,nextFrame:/next frame|เฟรมถัด/i,
  markIn:/mark in|จุดเข้า/i,markOut:/mark out|จุดออก/i,marker:/marker|มาร์กเกอร์|หมุด/i,
  fitTimeline:/fit timeline|พอดีไทม์ไลน์/i,play:/play|pause|เล่น|หยุด/i,start:/go to start|ไปต้น/i,end:/go to end|ไปท้าย/i,
  zoomIn:/zoom in|ซูมเข้า/i,zoomOut:/zoom out|ซูมออก/i,zoomFit:/fit to view|พอดีจอ/i,
  clearSearch:/clear search|ล้างค้นหา/i,clearSelection:/clear selection|เลิกเลือก/i,selectAll:/select all|เลือกทั้งหมด/i,
  selectNext:/select next|เลือกถัดไป/i,selectPrevious:/select previous|เลือกก่อนหน้า/i,
  showModels:/browse models|show models|เลือกโมเดล|ดูโมเดล/i,draftAgent:/sketch assistant|ผู้ช่วยสเก็ตช์/i,
  showSources:/show sources|แสดงต้นทาง/i,showReview:/show review|แสดงแผงตรวจ/i,showActivity:/activity|กิจกรรม/i,
  brush:/brush|พู่กัน|แปรง/i,eraser:/eraser|ยางลบ/i,switchMode:/switch mode|สลับโหมด/i,
};
export function localAction(prompt:string,allowed:readonly CommandId[]):AgentAction|undefined{
  const text=prompt.trim().replace(/^(?:please\s+|ช่วย(?:ผม)?\s*)/i,'');
  if(/^(?:don't|do not|never|ไม่ต้อง|อย่า|ห้าม)/i.test(text))return;
  if(allowed.some(id=>Object.hasOwn(poolAgentCommands,id))&&
    /^(?:copy\b|move\b|คัดลอก|ย้าย|ก็อปปี้|find\b|filter\b|หา|กรอง|select(?! all$)\b|เลือก(?!ทั้งหมด$)|ค้นหา(?!ในคลัง|โปรเจกต์)|search\s+(?:name|prompt|submitted|original|direction|tag|model|unused|images?|videos?|audio|ชื่อ|พรอมต์|ภาพ|วิดีโอ|ไม่ได้ใช้))/i.test(text)){
    const request=parseMediaInstruction(text);
    if(request){
      const action={id:poolCommand(request),value:text};
      return validAction(action,allowed)?action:undefined;
    }
    if(/^(?:copy|move|คัดลอก|ย้าย|ก็อปปี้)|แล้ว\s*(?:copy|move|ย้าย|คัดลอก)/i.test(text))return;
  }
  for(const [id,re] of [
    ['searchProjects',/^(?:search projects|ค้นหาโปรเจกต์)[:\s]+/i],
    [allowed.includes('searchProjects')?'searchProjects':'search',/^(?:search(?: library)?|ค้นหา(?:ในคลัง)?)[:\s]+/i],
    ['appendPrompt',/^(?:append(?: to)? prompt|เพิ่มพรอมต์|พรอมต์)[:\s]+/i],
    ['appendDirection',/^(?:visual direction|ทิศทางภาพ|เพิ่มทิศทางภาพ)[:\s]+/i],
    ['appendStory',/^(?:append story|เพิ่มเนื้อเรื่อง)[:\s]+/i],
    ['referenceNotes',/^(?:reference notes|เพิ่มบันทึกอ้างอิง)[:\s]+/i],
    ['shotNotes',/^(?:shot notes|เพิ่มบันทึกช็อต)[:\s]+/i],
    ['appendSpeech',/^(?:speech|เพิ่มบทพูด)[:\s]+/i],
  ] as const)if(re.test(text)){
    const action={id,value:text.replace(re,'')};
    return validAction(action,allowed)?action:undefined;
  }
  // Parse numeric instructions after literal text. An image prompt such as
  // "85 mm portrait" should remain part of a prompt, not change a lens.
  const normalized=text.replace(/[๐-๙]/g,ch=>String(ch.charCodeAt(0)-0x0e50));
  const amounts=[...normalized.matchAll(/(?:^|\s|:|[ก-๙])([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(mm\b|มม|มิล|เมตร|m\b|s\b|sec(?:onds?)?\b|วิ)/gi)];
  if(amounts.length>1)return;
  if(amounts.length===1){
    const [,amount,unit]=amounts[0];
    const id=/^(mm|มม|มิล)/i.test(unit)?'lens':/^(m|เมตร)/i.test(unit)?'height':'duration';
    const action:AgentAction={id,value:Number(amount)};
    return validAction(action,allowed)?action:undefined;
  }
  const navigate=/^(?:open|go to|switch to|show|เปิด|ไป|เปลี่ยนไป|สลับไป)/i.test(text);
  const ids=Object.keys(phrases).filter(isCommand);
  if(navigate&&allowed.includes('draftAgent')&&phrases.draftAgent.test(text))return {id:'draftAgent'};
  // Recognize the intent before checking availability. If “unlock” isn't
  // available, its “lock” suffix must never produce the opposite command.
  const id=allowed.find(id=>commandNames[id].toLowerCase()===text.toLowerCase())||
    ids.find(id=>(!isDestination(id)||navigate)&&phrases[id].test(text));
  return id&&validAction({id},allowed)?{id}:undefined;
}
export function parseWorkspaceReply(raw:string,allowed:readonly CommandId[]){
  const text=raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'').trim();
  const bad='The assistant returned an invalid action. Nothing was changed.';
  let obj:any;
  try{obj=text.startsWith('{')?JSON.parse(text):{answer:text};}catch{throw Error(bad);}
  if(!obj||typeof obj.answer!=='string'||!obj.answer.trim()||obj.answer.length>6000||
     Object.keys(obj).some(k=>!['answer','action'].includes(k))||
     (obj.action!=null&&!validAction(obj.action,allowed)))throw Error(bad);
  return {answer:obj.answer,drafts:[],...(obj.action&&{action:obj.action})};
}
