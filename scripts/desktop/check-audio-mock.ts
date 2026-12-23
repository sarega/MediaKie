// Run with node --import tsx scripts/desktop/check-audio-mock.ts.
// Use the production preparation handler, local FFmpeg and a disposable cache.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {installRetime} from '../../providers/desktop-audio';
import {emptyStudio,type ProductionAsset,type ProductionSequence} from '../../src/models/assets';
import {pictureSequence,realtimeMix} from '../../src/models/realtimeMix';
import {previewRecipeSignature} from '../../src/models/sequencePreview';

const temp=await fs.mkdtemp(path.join(tmpdir(),'mk-audio-mock-'));
const cache=path.join(temp,'desktop-audio');
const run=promisify(execFile);
const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg';
try {
  const source=path.join(temp,'stereo.wav');
  await run(ffmpeg,['-v','error','-f','lavfi','-i','aevalsrc=0.2*sin(440*PI*t)|0.3*sin(1760*PI*t):s=44100:d=4',source]);
  const silent=path.join(temp,'empty.mp4');
  await run(ffmpeg,['-v','error','-f','lavfi','-i','color=black:s=32x32:d=1',silent]);
  let handler:Function;
  installRetime({post:(_:string,h:Function)=>{handler=h;}} as any,temp,
    url=>url==='tone'?source:url==='silent'?silent:null);
  const prepare=async(entries:unknown[],expected=200)=>{
    let status=0,keys:(string|null)[]=[];
    await handler({body:{mixer:true,entries}},{
      once:()=>{},sendStatus:(n:number)=>status=n,
      json:(result:{keys:(string|null)[]})=>{status=200;keys=result.keys;},
    });
    assert.equal(status,expected);
    return keys;
  };
  const tone={url:'tone',start:0,duration:1,rate:1,eq:'bass'};
  const [key,duplicate,mute]=await prepare([tone,tone,{...tone,url:'silent'}]);
  assert.ok(key&&key===duplicate&&mute===null);
  const output=path.join(cache,key);
  const good=await fs.readFile(output);
  assert.equal(good.length,192000);
  assert.ok(good.some(v=>v>0));
  for(const n of [0,4,191999]){
    await fs.truncate(output,n);
    assert.deepEqual(await prepare([tone]),[key]);
    assert.ok((await fs.readFile(output)).equals(good),'Corrupt PCM must be rebuilt');
  }
  const [voice]=await prepare([{...tone,eq:'voice'}]);
  assert.ok(voice&&voice!==key&&!(await fs.readFile(path.join(cache,voice))).equals(good));
  for(const rate of [.5,1,2.5]){
    const duration=25/24;
    const [id]=await prepare([{...tone,rate,duration}]);
    assert.equal((await fs.stat(path.join(cache,id!))).size,4*Math.round(duration*48000));
  }
  // Reusing one 4s source 800 times exceeds 512 MiB only if double-counted.
  const repeated=await prepare(Array.from({length:800},()=>({...tone,duration:4})));
  assert.equal(repeated.length,800);
  assert.equal(new Set(repeated).size,1);
  const halves=[{...tone,start:0,duration:1.5},{...tone,start:1.5,duration:2.5}];
  const fileCount=(await fs.readdir(cache)).length;
  let split:any;
  await handler({body:{mixer:true,slices:true,entries:halves}},{once:()=>{},json:(r:any)=>split=r});
  assert.deepEqual(split.keys,[repeated[0],repeated[0]]);
  assert.deepEqual(split.slices,[{skip:0,frames:192000},{skip:72000,frames:192000}]);
  assert.equal((await fs.readdir(cache)).length,fileCount,'Split must not encode new stems');
  await prepare([{...tone,duration:3000}],413);
  await prepare([{...tone,duration:0}],400);
  await fs.unlink(source);
  await prepare([tone],422);
  assert.ok((await fs.readdir(cache)).every(name=>name.endsWith('.pcm')));
  console.log('PCM 44.1→48 kHz, EQ, retime, silent video, truncation recovery, shared stems, budget and missing media passed.');

  const assets=['v','ov','bed','dialogue'].map((id,i)=>({id,kind:i<2?'video':'audio',url:id})) as ProductionAsset[];
  const clips=assets.map(a=>({id:a.id,assetId:a.id,start:0,end:2,volume:1,offset:0,muted:false}));
  const sequence:ProductionSequence={...emptyStudio().sequence,clips:[clips[0]],overlays:[clips[1]],
    audio:[{...clips[2],track:0,eqPreset:'bass'},{...clips[3],track:1,eqPreset:'voice'}],
    titles:[{id:'title',text:'Mix',offset:0,duration:1,style:'center-title'}],audioMix:{duckMusicUnderVoice:true}};
  const initial=realtimeMix(sequence,assets);
  for(const [index,track] of ['V1','V2','A1','A2'].entries()){
    const solo={...sequence,trackStates:{[track]:{solo:true}}};
    const mix=realtimeMix(solo,assets);
    assert.deepEqual(JSON.parse(mix.controls).values,clips.map((_,i)=>[i===index?1:0,0]));
    assert.equal(mix.stems,initial.stems);
    assert.equal(previewRecipeSignature(pictureSequence(solo)),previewRecipeSignature(pictureSequence(sequence)));
    const both={...sequence,trackStates:{[track]:{solo:true,muted:true}}};
    assert.deepEqual(JSON.parse(realtimeMix(both,assets).controls).values,clips.map(()=>[0,0]));
  }
  console.log('V1/V2/A1/A2 solo, mute priority and picture stability passed.');
} finally {
  await fs.rm(temp,{recursive:true,force:true});
}
