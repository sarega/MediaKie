import assert from 'node:assert/strict';
import { analyzeSoundCues, cueSchema } from '../providers/sound-cues';
import { emptyStudio } from '../src/models/assets';
import { valueAt } from '../src/models/automation';
import { pictureSequence, realtimeMix } from '../src/models/realtimeMix';
import { previewRecipeSignature } from '../src/models/sequencePreview';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { sample } from '../src/models/productionSession';
import { matchingStems, planSound, soundStale } from '../src/models/soundPlan';
import {
  cueFrameIndices, cueRange, cueReply, makeSoundSheet, parseCueFile, readCueReply, seedCuePrompt,
  soundCameraInputs, soundProxy, soundSheetStale, validSoundSheet, type CueReply,
} from '../src/models/soundCues';
import { compSequence } from '../src/models/takeStack';
import { media, pilotAssets, span } from './production-session-fixture';

const assets = [...pilotAssets];
let q = emptyStudio().sequence;
function run(cmd: SessionCommand) {
  const plan = planSession(q, assets, cmd);
  q = applySession(q, plan);
  return plan;
}
run({op: 'shot.add', assetId: 'camera', range: span(0, 4)});
run({op: 'shot.add', assetId: 'angle', range: span(4, 8)});
run({op: 'audio.add', assetId: 'rain', offset: 0, department: 'Ambience'});
run({op: 'audio.add', assetId: 'A', offset: 0, department: 'Dialogue'});
q.clips[0].volumeKeys = [{time: 0, value: .8, curve: 'Ease In'}, {time: 4, value: .15}];
q.clips[0].muted = true;
const range = span(2, 6);
const sheet = makeSoundSheet(q, assets, { range, engine: 'openai', originalAudio: true, direction: '  ฟังรอยตัด  ' });
assert(validSoundSheet(sheet));
const monitorChanges = structuredClone(q);
delete monitorChanges.clips[0].muted;
monitorChanges.clips[1].muted = true;
monitorChanges.clips[1].volume = .3;
assert(!soundSheetStale(monitorChanges, sheet), 'Monitor levels should not invalidate a raw V1 analysis');
assert.equal(sheet.direction, 'ฟังรอยตัด');
const proxy = soundProxy(q, range, true);
assert.deepEqual(proxy.clips.map(c => [c.assetId, c.start, c.end, c.muted]),
  [['camera', 2, 4, false], ['angle', 0, 2, false]]);
assert.equal(proxy.audio.length, 0);
assert(proxy.clips.every(c => !c.bundle && !c.volumeKeys && !c.audioEdges && !c.cameraAudio));
assert(soundProxy(q, range).clips.every(c => c.muted));
assert.throws(() => makeSoundSheet(q, assets, { ...sheet, engine: 'kie' }), /still/);
assert.throws(() => makeSoundSheet(q, assets, { ...sheet, range: span(0, 61) }), /60 seconds/);
assert.throws(() => soundProxy({...q, clips: [q.clips[0], {...q.clips[1], offset: 5}]}, range), /gaps/);
assert.throws(() => soundProxy({...q, clips: [{...q.clips[0], speed: 2}]}, span(.1,1)), /1×/);
assert.deepEqual(cueFrameIndices(sample(.01), 24), [0]);
assert.equal(cueFrameIndices(sample(60), 24).length, 12);
assert.equal(cueFrameIndices(sample(60), 24).at(-1), 1439);
run({op: 'sound.prepare', sheet});
assert.throws(() => run({op: 'sound.prepare', sheet}), /already/);
assert.throws(() => run({op: 'sound.prepare', sheet: {...sheet, id:'new', picture:'bad'}}), /picture changed/);
const reply: CueReply = {jobId: sheet.id, cues: [
  {start: 1.5, end: 2.5, department: 'Dialogue', text:'รอก่อน'},
  {start: 0, end: .75, department: 'Foley', text:'shoe on wood'},
]};
assert.deepEqual(parseCueFile(JSON.stringify(reply)), reply);
assert.throws(() => parseCueFile('x'.repeat(150000)), /large/);
for (const bad of [
  { ...reply, jobId: 'different' }, {...reply, commands: []}, {...reply, cues: Array(33).fill(reply.cues[0])},
  ...[{start: -1}, {end: 4.01}, {end: NaN}, {start: '0'}, {start: 2.5}, {text:' '}, {text:'x'.repeat(451)},
    {department:'Music'}, {command:'delete'}].map(p => ({...reply, cues:[{...reply.cues[0], ...p}]})),
]) assert.throws(() => readCueReply(bad,sheet));
const parsed = readCueReply(reply, sheet);
assert.deepEqual(cueRange(sheet, parsed[1]), span(3.5, 4.5));
assert.match(seedCuePrompt(parsed), /1\.500s–2\.500s Dialogue: "รอก่อน"/);
run({op: 'sound.cues', reply, report:{frames:8, heard:true}});
assert.throws(() => run({op: 'sound.cues', reply}), /already/);
parsed[1].text = 'รอเดี๋ยว';
run({op:'sound.cues', reply:cueReply(sheet,parsed), edit:true});
assert.equal(q.session.soundSheets[0].cues[1].text, 'รอเดี๋ยว');
assert.equal(q.session.soundSheets[0].report.frames,8);
const attach: SessionCommand = {op:'sound.attach',assetId:'B',sheetId:sheet.id,cueIndex:1,department:'Dialogue',replaceCamera:true};
const old = structuredClone(q);
const locked = {...q, clips:[q.clips[0], {...q.clips[1], locked:true}]};
assert.throws(() => planSession(locked,assets,attach), /Unlock/);
assert.deepEqual(q, old);
const key = (sequence: typeof q) => previewRecipeSignature(pictureSequence(compSequence(sequence)));
const placed = run(attach);
assert.equal(q.audio.at(-1).offset, 3.5);
assert.equal(q.audio.at(-1).end, 1);
assert.equal(q.audio.at(-1).cue.text, 'รอเดี๋ยว');
assert.equal(q.audio.at(-1).fadeIn, .005);
assert.equal(valueAt(q.clips[0], 'volume', 3.75), 0);
assert.equal(valueAt(q.clips[1], 'volume', .25), 0);
assert.equal(valueAt(q.clips[1], 'volume', 1), old.clips[1].volume);
assert(Math.abs(valueAt(q.clips[0], 'volume', 2) - valueAt(old.clips[0], 'volume', 2)) < 1e-5);
assert.equal(key(q),key(old));
assert.notEqual(realtimeMix(compSequence(q),assets).stems,realtimeMix(compSequence(old),assets).stems);
assert(!soundSheetStale(q, sheet));
assert.throws(() => run(attach), /already/);
q = applySession(q, placed, true);
assert.deepEqual(q, old);
assert.throws(() => run({...attach,cueIndex:10}), /cue/);
const changed = {...q, clips:[q.clips[0], {...q.clips[1], flipX:true}]};
assert(soundSheetStale(changed, sheet));
assert.throws(() => planSession(changed,assets,attach), /changed/);
const localRange = span(2.25, 3);
const request = planSound(q,assets,{
  sheetId:sheet.id,range:localRange,offset:localRange.from,mode:'effects',voice:'',duration:.75,
  department:'Foley',text:'shoe on wood',
});
assert.throws(() => planSound(q,assets,{...request,range:span(1,2),offset:sample(1)}),/exceeds/);
assert(soundStale(changed,request));
run({op:'sound.request',request});
assert.throws(() => run({op:'sound.forget',id:sheet.id}), /linked/);
assets.push({...media('effect','audio',1),generationLogId:request.id});
run({op:'sound.place',assetId:'effect',id:request.id,department:'Foley',asTake:false,replaceCamera:true});
assert.equal(q.audio.at(-1).offset,2.25);
assert.equal(q.audio.at(-1).end,.75);
for (const t of [.25, 2, 3.1, 3.5, 3.99])
  assert(Math.abs(valueAt(old.clips[0],'volume',t) - valueAt(q.clips[0],'volume',t)) < 1e-5);
assert.equal(key(q), key(old));
assert(!soundStale(q, request));

const fit = planSession(old, assets, {...attach, fit:true,assetId:'fx',cueIndex:0});
const fitted = applySession(old,fit);
const fittedClip = fitted.audio.at(-1);
assert.equal(fittedClip.speed, 1/.75);
assert.equal(fittedClip.end, 1);
assert.equal(fittedClip.offset,2);
assert.equal(compSequence(fitted).audio.find(a => a.assetId==='fx').speed,1/.75);
const subFrame = {from:sample(3)+121,to:sample(5)+322};
const parts = soundCameraInputs(old,subFrame);
assert.equal(sample(parts[0].start),subFrame.from);
assert.equal(sample(parts[1].offset),sample(4)-subFrame.from);
assert.equal(sample(parts[1].end),subFrame.to-sample(4));
const cameraRequest = planSound(q,assets,{
  range,offset:range.from,mode:'voice',voice:'EXAVITQu4vr4xnSDxMaL',text:'',duration:0,department:'Dialogue',
});
assert.equal(cameraRequest.duration,4);
assert.deepEqual(cameraRequest.sourceIds,['camera','angle']);
assert(!cameraRequest.sourceId && cameraRequest.picture);
assert.throws(()=>planSound(q,assets,{...cameraRequest,sourceId:'A'}), /stem/);
const split = planSound(q,assets,{...cameraRequest,mode:'stems',voice:'',text:'Separate dialogue and effects.'});
run({op:'sound.request',request:split});
assets.push({...media('clean','audio',4),generationLogId:split.id});
assert.equal(matchingStems(q,assets,range)[0].id,'clean');
assert.equal(matchingStems(q,assets,span(2,5)).length,0);
const speech = planSound(q,assets,{...cameraRequest,sourceId:'clean'});
assert.deepEqual(speech.sourceIds,['clean']);
assert(!speech.picture);
assert.throws(()=>planSound(q,assets,{...speech,range:span(2,5)}), /stem/);
assert.throws(()=>planSound(q,assets,{...split,range:span(2,3)}),/2–360/);
const minimum = planSound(q,assets,{...request,range:span(2.25,2.5),duration:.5});
assert.equal(minimum.duration,.5);
assert.throws(()=>planSound(q,assets,{...minimum,duration:.6}), /fit/);

const abort = new AbortController().signal;
const response = {
  status:'completed',
  output:[
    {type:'video_read_call',call_id:'read'},
    {type:'video_read_call_output',call_id:'read',output:{frames:[{timestamp_seconds:0},{timestamp_seconds:2}], audio:{start_seconds:0}}},
    {type:'video_read_call_output',call_id:'other',output:{frames:[{timestamp_seconds:.5}]}},
    {type:'message',content:[{type:'output_text',text:JSON.stringify(reply)}]},
  ],
  usage:{input_tokens:812,output_tokens:57},
};
let deleted = 0;
function fake(data: any, cleanup = true): typeof fetch {
  return async(url, init) => {
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer dummy');
    if (init.method === 'DELETE') {
      deleted++;
      assert.equal(url,'https://api.openai.com/v1/files/file-demo');
      return Response.json({deleted:cleanup}, {status:cleanup?200:500});
    }
    if (init.body instanceof FormData) {
      assert.equal(url,'https://api.openai.com/v1/files');
      assert.equal((init.body.get('file') as Blob).type, 'video/mp4');
      assert.equal(init.body.get('purpose'),'user_data');
      assert.equal(init.body.get('expires_after[seconds]'),'3600');
      return Response.json({id:'file-demo'});
    }
    const body=JSON.parse(String(init.body));
    assert.equal(url,'https://api.openai.com/v1/responses');
    assert.equal(body.model,'gpt-6.3-astra');
    assert.equal(body.store,false);
    assert.deepEqual(body.tools,[{type:'video_read',execution:'server'}]);
    assert.deepEqual(body.input[0].content[0],{type:'input_video_reference',execution:'server',file_id:'file-demo'});
    assert.equal(body.text.format.strict,true);
    assert.deepEqual(body.text.format.schema,cueSchema);
    assert(!JSON.stringify(body).includes('/library/'));
    return Response.json(data);
  };
}
const analyze = (data:unknown,remove=true) => analyzeSoundCues(sheet,24,Buffer.from('test'),'dummy',abort,fake(data,remove));
const good = await analyze(response);
assert.deepEqual(good.report,{frames:2,heard:true,inputTokens:812,outputTokens:57});
assert.deepEqual(good.reply, cueReply(sheet, readCueReply(reply,sheet)));
assert.equal((await analyze(response,false)).report.cleanupPending,true);
await assert.rejects(analyze({output:response.output.slice(-1)}),/did not read/);
await assert.rejects(analyze({output:[{type:'message',content:[{type:'refusal'}]}]}),/declined/);
await assert.rejects(analyze({status:'incomplete'}),/did not complete/);
await assert.rejects(analyze({error:{message:'dummy'}}),/analysis failed/);
assert.equal(deleted,6);
const kie = {...sheet, engine:'kie' as const, originalAudio:false};
const jpeg = Buffer.from([0xff,0xd8,0xff]);
const result = await analyzeSoundCues(kie,24,jpeg,'dummy',abort,async(url,init)=>{
  if(init.body instanceof FormData) {
    assert.equal((init.body.get('file') as Blob).type,'image/jpeg');
    return Response.json({code:200,data:{downloadUrl:'https://fixture.invalid/frames.jpg'}});
  }
  const body=JSON.parse(String(init.body));
  assert.equal(body.model,'gpt-6-3-astra');
  assert.equal(url,'https://api.kie.ai/codex/v1/responses');
  assert.equal(body.input[0].content[0].type,'input_image');
  assert.match(body.input[0].content[1].text,/0\.000, 0\.583/);
  return new Response('data: '+JSON.stringify({type:'response.completed',response})+'\n\ndata: [DONE]');
});
assert.equal(result.report.frames,8);
assert.equal(result.report.heard,false);
await assert.rejects(analyzeSoundCues(kie,24,jpeg,'dummy',abort,async()=>Response.json({code:401})),/key/);
await assert.rejects(analyzeSoundCues(kie,24,Buffer.from('mp4'),'dummy',abort,async()=>{throw Error('unexpected');}),/JPEG|contact sheet/);
console.log('Sound cues passed · cut-aware scopes, timed edits, reversible ADR, picture cache, Astra and Kie fixtures.');
