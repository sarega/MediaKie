import assert from 'node:assert/strict';
import {emptyStudio,type ProductionLibrary,type ProductionShot} from '../src/models/assets';
import {prepareProductionSoundHandoff,validProductionSoundDraft} from '../src/models/productionSoundHandoff';
import type {ProductionMediaProposal} from '../src/models/productionTools';
import {planSound} from '../src/models/soundPlan';
import {sample} from '../src/models/productionSession';
import {applySession,planSession} from '../src/models/sessionCommands';
import {submitSound} from '../src/models/sessionSubmit';
import {elevenSound} from '../providers/session-sound';

const p:ProductionMediaProposal={id:'proposal-'+'a'.repeat(64),projectId:'film',baseRevision:5,
  mediaKind:'sound',prompt:'กิ่งไม้ไหวและเสียงฝนเบา ๆ',assetIds:[],
  status:'review-required',budget:'review-required'};
const shot:ProductionShot={id:'shot',sceneId:'scene',title:'Garden',action:'Leaves',camera:'Wide',
  lighting:'Day',dialogue:'',duration:3,referenceAssetIds:[],modelId:'',category:'',settings:{}};
const studio=emptyStudio();
studio.activeSequence={id:'edit_1',name:'Edit'};
studio.shots=[shot];
studio.sequence.clips=[{id:'clip',assetId:'plate',shotId:shot.id,start:0,end:3,offset:2,volume:1}];
const library:ProductionLibrary={schemaVersion:1,revision:5,studio,assets:[{id:'plate',name:'Plate',kind:'video',role:'other',url:'/projects/film/library/plate.mp4',tags:[],source:'generated',createdAt:'',metadata:{duration:3}}]};
const snapshot=structuredClone(library);
const prepare=(value:unknown=p,lib=library)=>prepareProductionSoundHandoff(value,'film',lib);
const validate=(value:unknown,revision=5,sequenceId='edit_1',sequence=studio.sequence):boolean=>validProductionSoundDraft(value,'film',revision,sequenceId,sequence);
const draft=prepare();
assert.equal(draft.duration,4);
assert.equal(draft.text,p.prompt);
assert.equal(draft.department,'Foley');
assert.equal(draft.offset,undefined);
assert.equal(draft.sequenceId,'edit_1');
assert(validate(draft));
assert(Object.isFrozen(draft));
assert.equal(prepare({...p,duration:12.3}).duration,12.3);
assert.equal(prepare(p,{schemaVersion:1,revision:5,assets:[]}).sequenceId,'main');
const targeted=prepare({...p,shotId:'shot'});
assert.equal(targeted.clipId,'clip');assert.equal(targeted.offset,2);assert.equal(targeted.duration,3);
assert(validate(targeted));
assert.equal(prepare({...p,shotId:'shot',duration:1.5}).duration,1.5);
assert.throws(()=>prepare({...p,shotId:'shot',duration:4}),/project changed/i);
assert.throws(()=>prepare({...p,shotId:'none'}),/project changed/i);
assert.throws(()=>prepare({...p,shotId:'shot'},{...library,studio:{...studio,sequence:{...studio.sequence,clips:[]}}}),/project changed/i);
assert.throws(()=>prepare({...p,shotId:'shot'},{...library,studio:{...studio,sequence:{...studio.sequence,clips:[...studio.sequence.clips,{...studio.sequence.clips[0],id:'clip2'}]}}}),/project changed/i);
assert.throws(()=>prepare({...p,projectId:'other'}),/project changed/i);
assert.throws(()=>prepare({...p,baseRevision:4}),/project changed/i);
for(const duration of [0.1,30.1,100])assert.throws(()=>prepare({...p,duration}),/Sound effects need/);
for(const prompt of ['a'.repeat(451),'sample /etc/passwd','file:///private/secret.txt','C:\\private\\file','https://example.invalid',''])assert.throws(()=>prepare({...p,prompt}));
assert.throws(()=>prepare({...p,assetIds:['plate']}),/unsupported project media/);
assert.throws(()=>prepare({...p,modelId:'override'}),/unsupported project media/);
assert.throws(()=>prepare({...p,path:'/private'}),/Review the production proposal/);
assert(!validate({...draft,command:'generate'}));
assert(!validate({...draft,consent:true}));
assert(!validate({...draft,projectId:'other'}));
assert(!validate(draft,6));
assert(!validate(draft,5,'other-edit'));
assert(!validate({...targeted,offset:1}));
assert(!validate(targeted,5,'edit_1',{...studio.sequence,clips:[{...studio.sequence.clips[0],offset:4}]}));
assert.deepEqual(library,snapshot);

// Production handoff remains read-only. Only the ordinary Sound Studio
// review creates a canonical SoundRequest; provider submission is separate.
const request=planSound(studio.sequence,library.assets,{mode:'effects',text:targeted.text,
  voice:'',duration:targeted.duration,department:targeted.department,offset:sample(targeted.offset)});
assert.equal(request.model,'eleven_text_to_sound_v2');
assert.equal(request.mode,'effects');
assert.deepEqual(request.sourceIds,[]);
assert.match(request.cost,/USD/);
assert.equal(request.offset,sample(2));
const saved=applySession(studio.sequence,planSession(studio.sequence,library.assets,{op:'sound.request',request}));
const wavFixture={id:'fixture-audio',name:'Fixture effects',kind:'audio' as const,role:'other' as const,
  url:'/projects/film/library/fixture.wav',tags:['sound-studio'],source:'generated' as const,createdAt:'',generationLogId:request.id,metadata:{duration:request.duration}};
const fetchBefore=globalThis.fetch;
let saves=0,providerCalls=0,apiCalls=0,refreshed:ProductionLibrary|undefined;
try{
  globalThis.fetch=async(url,init)=>{
    apiCalls++;
    assert.equal(String(url),'/api/projects/film/sequence/sound');
    assert.equal(init?.method,'POST');
    assert.deepEqual(JSON.parse(String(init?.body)),{revision:6,requestId:request.id,confirm:request.id});
    const mock=await elevenSound(request,'fixture-only',undefined,async(provider,req)=>{
      providerCalls++;
      assert.equal(String(provider),'https://api.elevenlabs.io/v1/sound-generation');
      assert.deepEqual(JSON.parse(String(req?.body)),{text:p.prompt,duration_seconds:3,model_id:'eleven_text_to_sound_v2'});
      return new Response('fixture audio',{headers:{'Content-Type':'audio/wav'}});
    });
    assert.equal(mock.toString(),'fixture audio');
    return Response.json({...library,revision:7,studio:{...studio,sequence:saved},assets:[...library.assets,wavFixture]});
  };
  const input={project:'film',request,save:async()=>{saves++;return {...library,revision:6,studio:{...studio,sequence:saved}};},
    current:()=>saved,refresh:(data:ProductionLibrary)=>{refreshed=data;}};
  await assert.rejects(submitSound({...input,confirmed:false}),/Confirm/);
  assert.equal(saves,0);assert.equal(apiCalls,0);assert.equal(providerCalls,0);
  await submitSound({...input,confirmed:true});
  assert.equal(saves,1);assert.equal(apiCalls,1);assert.equal(providerCalls,1);
  assert.equal(refreshed?.assets.at(-1)?.generationLogId,request.id);
  assert.equal(refreshed?.revision,7);
}finally{globalThis.fetch=fetchBefore;}
assert.deepEqual(library,snapshot);
console.log('Production Sound handoff: editable SFX prompt/duration and unique current-timeline shot; stale, refs and paths denied; explicit cost confirmation before existing sound API; mocked ElevenLabs result refreshed in Library. No paid calls.');
