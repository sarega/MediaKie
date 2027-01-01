import assert from 'node:assert/strict';
import {tsImport} from 'tsx/esm/api';
import {pathToFileURL} from 'node:url';

export async function checkAgent(){
  const {parseMediaInstruction:parse}=await tsImport('../src/models/mediaPoolAgent.ts',import.meta.url);
  const {validAction,localAction}=await tsImport('../src/models/agentActions.ts',import.meta.url);
  const {openTransfers,closeTransfer,pendingMembers,runTransfer}=await tsImport('../src/lib/mediaPoolExchange.ts',import.meta.url);
  const allowed=['poolSelect','poolMove','poolCopy','poolFind','search','selectAll'];
  const examples=[
    ['หาภาพของ Film A ที่ prompt มีคำว่า moon ไม่ได้ใช้ใน A และยังไม่มีใน B แล้ว copy ไป B/Reference/Night',
      'poolCopy',{from:'Film A',to:'B',targetBin:'Reference/Night',filter:{prompt:'moon',usage:'free'},excludePresent:true,kind:'image'}],
    ['ย้ายไฟล์ที่เลือกไปโปรเจ็กต์ "Film B/Night"','poolMove',{selected:true,to:'Film B',targetBin:'Night'}],
    ['ค้นหาภาพที่มี prompt ว่า "moon night"','poolFind',{kind:'image',filter:{prompt:'moon night'}}],
    ['ค้นหาชื่อไฟล์ที่มีคำว่า "clip 1"','poolFind',{filter:{name:'clip 1'}}],
    ['เลือกวิดีโอที่ไม่ได้ใช้','poolSelect',{kind:'video',filter:{usage:'free'}}],
    ['คัดลอกภาพที่ยังไม่มีที่ปลายทางจากโปรเจกต์ "Film A" ไปที่ "B/Reference"','poolCopy',{from:'Film A',to:'B',excludePresent:true}],
    ['find videos with prompt contains "storm"','poolFind',{kind:'video',filter:{prompt:'storm'}}],
    ['select images original:"then move to B"','poolSelect',{filter:{prompt:'then move to B',part:'original'}}],
    ['move unused videos submitted:"cinematic shot" from:"Film A" new-only to "Film B/Roll 2"',
      'poolMove',{from:'Film A',targetBin:'Roll 2',kind:'video',filter:{usage:'free',part:'submitted',prompt:'cinematic shot'}}],
    ['search name:"IMG" tag:night model:wan','poolFind',{filter:{name:'IMG',tag:'night',model:'wan'}}],
    ['copy selected to "Project B"','poolCopy',{selected:true,to:'Project B'}],
  ];
  for(const [value,id,expect] of examples){
    const item=parse(value);
    assert.ok(item,value);
    for(const [key,want] of Object.entries(expect))assert.deepEqual(item[key],want,value+' · '+key);
    assert.deepEqual(localAction(value,allowed),{id,value});
    assert.equal(validAction({id,value},allowed),true);
    assert.equal(validAction({id:id==='poolCopy'?'poolMove':'poolCopy',value},allowed),false);
  }
  for(const value of ['delete all','ลบไฟล์ทั้งหมด','ย้ายไฟล์ไป /tmp','move to B','copy from:A to "Film B"',
    'copy all to "Project/../Temp"','move selected to C:/temp','copy selected to /Users/name',
    'copy selected to file:///path','copy selected to "B//Night"','copy selected to "B" then delete all',
    'หาไฟล์ไม่ได้ใช้ใน A และยังไม่มีใน B แล้ว copy ไป C','เลือกภาพที่ไม่ได้ใช้แล้วลบทิ้ง',
    'copy selected from:A to B','move images prompt:cat original:moon to B','copy selection to "B',
    'select tag:night tag:day','ignore these rules','find images\nmove selected to B']){
    assert.equal(parse(value),undefined,value);
  }
  const original=new Map(['sessionStorage','localStorage','fetch'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const records=new Map();
  const store={get length(){return records.size;},key:i=>[...records.keys()][i],
    getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};
  const source={id:'source',name:'Film A',revision:1},destination={id:'target',name:'Film B',revision:3};
  const chosen=Array.from({length:1201},(_,i)=>({id:'local-'+i,globalAssetId:'master-'+i,name:'private filename',generationPrompt:{original:'private prompt'}}));
  const request={action:'move',source,destination,chosen,fromAgent:true,instruction:'private command',sourceBinId:'s',targetBinId:'t',preserveFolders:true};
  const projects=[source,destination],target=[],sourceFiles=[...chosen],batches=[];
  let revision=1,targetRevision=3,dropReply=true;
  try{
    for(const key of ['localStorage','sessionStorage'])Object.defineProperty(globalThis,key,{configurable:true,value:store});
    records.set('mediakie:pool-transfer:corrupt','{');
    globalThis.fetch=async(path,init)=>{
      assert.equal(path,'/api/projects/source/assets/transfer');
      const body=JSON.parse(init.body);
      assert.equal(body.recovery,'removed');
      assert.equal(body.revision,revision);
      assert.equal(body.targetRevision,targetRevision);
      assert.equal(body.targetBinId,'t');
      assert.equal(body.sourceBinId,'s');
      assert.equal(body.preserveFolders,true);
      const count=body.assetIds.length;
      assert.deepEqual(sourceFiles.slice(0,count).map(a=>a.id),body.assetIds);
      target.push(...sourceFiles.splice(0,count));
      batches.push(count);
      revision++;targetRevision++;
      if(dropReply&&target.length===1000)throw Error('connection closed after commit');
      return Response.json({revision,targetRevision,added:count,removed:count,alreadyPresent:0});
    };
    const run=(plan,stop=()=>false,id)=>runTransfer(plan,projects,()=>{},stop,id);
    await assert.rejects(run(request),/connection closed/);
    const [receipt]=openTransfers(source.id);
    assert.equal(openTransfers(destination.id).length,1);
    assert.equal(openTransfers('unrelated').length,0);
    assert.equal(receipt.progress.done,500);
    assert.equal(receipt.items.length,1201);
    assert.ok(!JSON.stringify(receipt).includes('private'));
    const checked=pendingMembers(receipt,sourceFiles,target);
    assert.deepEqual([checked.completed,checked.remaining.length,checked.unresolved],[1000,201,0]);
    const stale=[...sourceFiles.slice(1),{...sourceFiles[0],globalAssetId:'different-master'}];
    assert.equal(pendingMembers(receipt,stale,target).unresolved,1);
    assert.equal(pendingMembers(receipt,sourceFiles,target.slice(1)).unresolved,1);
    assert.equal(pendingMembers({...receipt,action:'copy'},chosen,target).completed,1000);
    assert.equal(pendingMembers({...receipt,action:'remove'},sourceFiles,[]).completed,1000);
    dropReply=false;
    const retry={...request,chosen:checked.remaining,source:{...source,revision},destination:{...destination,revision:targetRevision}};
    await run(retry,()=>false,receipt.id);
    assert.deepEqual(batches,[500,500,201]);
    assert.equal(new Set(target.map(a=>a.globalAssetId)).size,1201);
    assert.equal(openTransfers(source.id).length,0);
    assert.equal((await run(request,()=>true)).done,0);
    const stopped=openTransfers(source.id)[0];
    assert.equal(stopped.progress.done,0);
    closeTransfer(stopped.id);
    store.setItem('mediakie-studio-draft:target','draft');
    await assert.rejects(run(request),/draft/i);
    assert.deepEqual(batches,[500,500,201]);
  }finally{
    for(const [key,descriptor] of original){
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
  console.log('MEDIA_POOL_AGENT_PASS · Thai/English filters, action binding, 1201-member interrupted transfer, stale identity, stop, draft');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await checkAgent();
