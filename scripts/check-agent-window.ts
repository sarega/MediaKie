import assert from 'node:assert/strict';
import {blockoutContext} from '../src/components/workshop/blockoutCamera';
import {makeCameraScene} from '../src/models/cameraLab';
import {defaultCue} from '../src/models/motion';
import {setTimeout as delay} from 'node:timers/promises';
import {
  commandNames,localAction,parseWorkspaceReply,validAction,validScope,type AgentAction,type CommandId,
} from '../src/models/agentActions';
import {editorCatalog} from '../src/models/editorShortcuts';
import {
  defaultProfiles,agentCatalog,cameraCatalog,cameraCommand,loadProfiles,shortcutConflict,
} from '../src/models/workspaceShortcuts';
import {
  actionRevision,channelName,createWorkspaceHost,type AgentMessage,type AgentSnapshot,type AgentTools,
} from '../src/components/agent/agentBridge';

const all=Object.keys(commandNames) as CommandId[];
const phrases:[string,AgentAction][]=[
  ['ล็อกกล้องด้านซ้าย',{id:'left'}],['lock on the right third',{id:'right'}],
  ['ปลดล็อกกล้อง',{id:'unlock'}],['เล็งกล้องไปที่ตัวละคร',{id:'aim'}],
  ['ช่วยยกกล้องสูง ๒.๕ เมตร',{id:'height',value:2.5}],['.5 m',{id:'height',value:.5}],
  ['ยืดช็อตเป็น 6 วินาที',{id:'duration',value:6}],['Set the lens to 66 mm',{id:'lens',value:66}],
  ['เปิด Camera Lab',{id:'goCamera'}],['Open Image Editor',{id:'goImageEditor'}],['Go to Shooting',{id:'goShooting'}],
  ['เพิ่มทิศทางภาพ แสงเย็นจากซ้าย',{id:'appendDirection',value:'แสงเย็นจากซ้าย'}],
  ['append prompt: woman holding a 35 mm camera',{id:'appendPrompt',value:'woman holding a 35 mm camera'}],
  ['เพิ่มบทพูด เปิดประตูให้หน่อย',{id:'appendSpeech',value:'เปิดประตูให้หน่อย'}],
  ['เพิ่มช็อต',{id:'addShot'}],['group references',{id:'bundle'}],['unbundle',{id:'unbundle'}],
  ['ดูคีย์ลัด',{id:'shortcuts'}],['เปิดการตั้งค่า',{id:'settings'}],
];
for(const [text,action] of phrases){
  assert.deepEqual(localAction(text,all),action,text);
  assert.deepEqual(localAction(text,all.filter(id=>id!==action.id)),undefined,'Unavailable command '+text);
}
for(const text of ['อย่าล็อกกล้อง','do not lock','50 mm 3 sec','999 mm','lens -77 mm','0 m','Set shot duration (seconds)','delete /Users/example']){
  assert.equal(localAction(text,all),undefined,text);
}
assert.deepEqual(localAction('ค้นหา ในป่า',['search']),{id:'search',value:'ในป่า'});
assert.ok(validScope({area:'Camera Lab',commands:['left','goStory','lens']}));
for(const x of [null,{id:'__proto__'},{id:'goCamera',value:'file'},{id:'lens',value:'34'},{id:'lens',value:Infinity},
  {id:'height',value:11},{id:'duration',value:0},{id:'duration',value:61},{id:'aim',path:'x'},{id:'appendStory',value:' '},
  {id:'search',value:'s'.repeat(121)},{id:'appendSpeech',value:'\x00'}]){
  assert.ok(!validAction(x as AgentAction,all));
}
assert.deepEqual(parseWorkspaceReply('Advice only',all),{answer:'Advice only',drafts:[]});
assert.throws(()=>parseWorkspaceReply('{"answer":"Hello","action":{"id":"goEditing"}}',['aim']));
assert.throws(()=>parseWorkspaceReply('{"answer":"OK","script":"run"}',all));
assert.deepEqual(parseWorkspaceReply('{"answer":"OK","action":{"id":"aim"}}',['aim']).action,{id:'aim'});

const event={key:'ถ',code:'Digit5',metaKey:false,ctrlKey:false,altKey:false,shiftKey:false,isComposing:false};
assert.equal(cameraCommand(event),'dolly');
assert.equal(cameraCommand({...event,code:'Numpad4',key:'ArrowLeft'}),undefined);
assert.equal(agentCatalog.match({...event,metaKey:true,shiftKey:true,key:'ษ',code:'KeyK'}),'toggle');
assert.equal(agentCatalog.match({...event,ctrlKey:true,shiftKey:true,key:'K',code:'KeyK'}),'toggle');
assert.equal(agentCatalog.match({...event,metaKey:true,shiftKey:true,key:'K',code:'KeyK',isComposing:true}),undefined);
assert.throws(()=>agentCatalog.update(defaultProfiles.agent,'codex',['S']));
assert.equal(shortcutConflict(defaultProfiles,'camera','K'),undefined);
assert.equal(shortcutConflict(defaultProfiles,'camera','Mod+Shift+K'),'Show / hide Agent window');
assert.equal(shortcutConflict(defaultProfiles,'agent','Mod+G'),'Link selected clips');
const loaded=loadProfiles(key=>key===editorCatalog.storageKey?'{"marker":["Mod+Shift+K","Shift+P"]}':null);
assert.deepEqual(loaded.agent.toggle,[]);
assert.deepEqual(loaded.editor.timelineAgent,[]);
assert.deepEqual(loaded.editor.marker,['Mod+Shift+K','Shift+P']);
assert.equal(cameraCatalog.owner(cameraCatalog.read('{"head":["2"],"zoom":["1"]}'),'2'),'head');

// Exercise the real host protocol with an in-process peer. Project data and
// closures stay on the host, even if callbacks change while a request is open.
const host=createWorkspaceHost();
let link='',modal=false,edits=0;
const studio=(projectId:string)=>host.setRoot({
  area:'Workshop',language:'en',projectId,projectName:projectId,actions:{goStory:()=>{edits++;}},
},()=>{});
const slot=Symbol();
const tools=(target:string):AgentTools=>({
  area:'Camera Lab',label:'Subject',revision:[target],
  actions:{lens:n=>{assert.equal(n,35);edits++;}},
});
const dialog={getClientRects:()=>[1],closest:()=>null} as unknown as HTMLDialogElement;
Object.assign(globalThis,{
  window:{__MEDIAKIE_DESKTOP__:true,__TAURI_INTERNALS__:{invoke:async(name,options)=>{
    assert.equal(name,'open_agent_window');link=options.channel;return true;
  }},setTimeout,clearTimeout},
  document:{querySelectorAll:()=>modal?[dialog]:[]},
});
studio('one');host.set(slot,tools('a'));await host.open();
assert.match(link,/^[0-9a-f]{32}$/);
const peer=new BroadcastChannel(channelName(link));
const messages:AgentMessage[]=[];
peer.onmessage=e=>messages.push(e.data);
const receive=async(type:string)=>{
  for(let tries=0;tries<100;tries++){
    const n=messages.findIndex(m=>m.type===type);
    if(n!==-1)return messages.splice(n,1)[0] as any;
    await delay(12);
  }
  throw Error('No '+type+' from host');
};
const ping=async():Promise<AgentSnapshot>=>{
  messages.length=0;peer.postMessage({type:'ping'});return (await receive('state')).state;
};
const apply=async(target:AgentSnapshot,ok:boolean,action:AgentAction={id:'lens',value:35})=>{
  peer.postMessage({type:'apply',action,revision:actionRevision(target,action.id),projectId:target.projectId,token:'test'});
  assert.equal((await receive('result')).ok,ok);
};
try {
  const first=await ping();
  assert.deepEqual(first.commands,['goStory','lens']);
  assert.ok(!JSON.stringify(first).includes('callback'));
  await apply(first,false,{id:'lens',value:999});
  await apply(first,false,{id:'left'});
  host.set(slot,tools('b'));
  await apply(first,false);
  const next=await ping();
  await apply(next,true);
  await apply(next,false);
  assert.equal(edits,1);
  const beforeDialog=await ping();modal=true;await apply(beforeDialog,false);modal=false;
  const beforeSwitch=await ping();studio('two');await apply(beforeSwitch,false);await apply(beforeSwitch,false,{id:'goStory'});
  const beforeMove=await ping();host.set(slot,tools('c'));await apply(beforeMove,true,{id:'goStory'});
  assert.equal(edits,2);
  let previews=0;
  const s=makeCameraScene({fps:24,ratio:'16:9',resolution:'720p'});
  const camera=(frame:number)=>host.set(slot,{...tools('d'),director:{context:blockoutContext(s,frame,1),preview:()=>{previews++;}}});
  const preview=async(target:AgentSnapshot,ok:boolean)=>{
    peer.postMessage({type:'preview',projectId:target.projectId,revision:target.revision,token:'camera',
      proposal:{kind:'reframe',camera:{mm:35,from:{width:4,orbit:7,height:1.7}}}});
    assert.equal((await receive('result')).ok,ok);
  };
  camera(0);
  const p0=await ping();
  assert.equal(p0.camera.selected.frame,0);
  camera(10);await preview(p0,false);
  const p1=await ping();
  await preview({...p1,projectId:'one'},false);
  await preview(p1,true);await preview(p1,false);
  const p2=await ping();modal=true;await preview(p2,false);modal=false;
  assert.equal(previews,1);assert.equal(edits,2);
  const cue=defaultCue('callout',48,'เลนส์');
  const testMotion=(frame:number,inDialog=false)=>host.set(slot,{area:'Editing',actions:{},revision:[frame],
    motion:{request:{fps:24,frames:48,ratio:'16:9',cues:[]},dialog:inDialog?{current:dialog}:undefined,
      preview:cues=>{assert.deepEqual(cues,[cue]);previews++;}}});
  const propose=async(s:AgentSnapshot,ok:boolean,change={})=>{
    peer.postMessage({type:'motion',token:'motion',revision:s.revision,projectId:s.projectId,cues:[{...cue,...change}]});
    assert.equal((await receive('result')).ok,ok);
  };
  testMotion(0);
  const old=await ping();
  testMotion(1);
  await propose(old,false);
  const motion=await ping();
  assert.ok(motion.motion&&!motion.camera);
  await propose(motion,false,{start:1});
  await propose({...motion,projectId:'wrong'},false);
  await propose(motion,true);await propose(motion,false);
  modal=true;
  await propose(await ping(),false);
  testMotion(1,true);
  const held=await ping();
  assert.ok(held.blocked&&held.motionOnly);
  await apply(held,false,{id:'goStory'});
  await propose(held,true);
  assert.equal(previews,3);assert.equal(edits,2);
  modal=false;
  host.set(slot,undefined);
  const idle=await ping();
  await preview(idle,false);
  assert.deepEqual(idle.commands,['goStory']);assert.equal(idle.area,'Workshop');
  assert.equal(idle.projectId,'two');
}finally{
  host.destroy();peer.close();Reflect.deleteProperty(globalThis,'window');Reflect.deleteProperty(globalThis,'document');
}
console.log('Agent host passed · Thai/English, shortcut migration, context isolation, duplicate, stale, modal and cross-project rejection.');
