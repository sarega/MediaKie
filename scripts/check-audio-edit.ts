import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {editingFixture,fiveTakes} from './editing-fixture';
import {media} from './production-session-fixture';
import {emptyStudio,type ProductionSequence,type SequenceAudio} from '../src/models/assets';
import {storyPlayback,registerHierarchyNode,unpackCompound,placeCompound} from '../src/models/storyHierarchy';
import {directPlaybackPlan} from '../src/models/directPlayback';
import {splitSequence} from '../src/models/sequence';
import {crossfade,reconcileSound,cutWarning,editAudioEdge,soundSlots,syncSound} from '../src/models/audioEdit';
import {validateStudio} from '../src/models/production';
import {frameToAudioSample} from '../src/models/timebase';
import {compSequence} from '../src/models/takeStack';
import {pictureSequence,realtimeMix,pictureWithAudition} from '../src/models/realtimeMix';
import {previewRecipeSignature} from '../src/models/sequencePreview';
import {planPostMix} from '../src/models/postDelivery';
import {processedPCM} from '../providers/timeline-audio';
import {measureMix,renderPostDelivery} from '../providers/post-delivery';
import {applySession,planSession} from '../src/models/sessionCommands';

function near(x:number,y:number,epsilon=0.00001){
  assert.ok(Math.abs(x-y)<epsilon,x+' ≠ '+y);
}
function signature(q:ProductionSequence){
  return previewRecipeSignature(pictureSequence(compSequence(q)));
}

for(const fps of [24,29.97,30,59.94] as const){
  const {q,assets}=editingFixture(fps);
  const {chosen}=fiveTakes(q,assets);
  chosen.clips[1].groupId='linked';
  const before=JSON.stringify(chosen),stamp=signature(chosen);
  const j=editAudioEdge(chosen,assets,'B','head',-6);
  const l=editAudioEdge(j,assets,'B','tail',6);
  assert.equal(JSON.stringify(chosen),before);
  const [a,b,c]=soundSlots(l),shift=frameToAudioSample(6,fps);
  if(fps===24)assert.equal(shift,12000);
  assert.equal(a.end,b.start);
  assert.equal(b.lo-b.start,shift);
  assert.equal(b.end-b.hi,shift);
  assert.equal(c.start,b.end);
  assert.equal(b.clip.groupId,'linked');
  assert.equal(b.clip.bundle,chosen.clips[1].bundle);
  assert.equal(l.audio[0],chosen.audio[0]);
  const projected=compSequence(l);
  const keyed={...l,clips:l.clips.map(c=>c.id==='B'?{...c,volumeKeys:[{time:0,value:.8}]}:c)};
  const original=realtimeMix(compSequence(keyed),assets);
  const audition=realtimeMix(compSequence(pictureWithAudition(keyed,{id:'B',volume:.31})),assets);
  assert.equal(audition.stems,original.stems,'Volume drag reuses J/L decoders.');
  const camera=JSON.parse(audition.stems).findIndex((s:{url:string})=>s.url===assets.find(a=>a.id==='B6')!.url);
  assert.deepEqual(JSON.parse(audition.controls).values[camera],[.31,0,1],'Audition overrides automation on the selected camera take.');
  for(const source of ['dx','B6']){
    const audio=projected.audio.find(a=>a.assetId===source)!;
    near(audio.offset*48000,b.start,1.01);
    near((audio.offset+audio.end-audio.start)*48000,b.end,2);
  }
  assert.equal(projected.clips[1].assetId,'B4');
  const joined=crossfade(l,assets,'B',5,'Equal Power');
  assert.equal(soundSlots(joined)[0].end-soundSlots(joined)[1].start,frameToAudioSample(5,fps));
  const both=crossfade(joined,assets,'C',6,'Linear');
  const split=reconcileSound(both,{...both,clips:splitSequence(both.clips,96/fps,fps)},assets);
  validateStudio({...emptyStudio(),sequence:split},assets);
  assert.equal(split.clips[1].audioEdges.tail,0);assert.equal(split.clips[2].audioEdges.head,0);
  assert.equal(split.clips[3].audioJoin.from,split.clips[2].id);
  assert.equal(split.clips[2].audioJoin,undefined);
  const detached=reconcileSound(both,{...both,clips:both.clips.filter(c=>c.id!=='B')},assets);
  assert.ok(!detached.clips[1].audioJoin);
  const muted={...joined,clips:joined.clips.map(c=>c.id==='B'?{...c,muted:true}:c)};
  assert.ok(!planPostMix(muted,assets).dx.some(a=>a.assetId==='B6'||a.assetId==='dx'));
  const reset=syncSound(joined,assets,'B');
  assert.equal(JSON.stringify(reset),before);
  const faders={...joined,trackStates:{V1:{pan:-45,fader:.3},A1:{department:'SFX' as const}},clips:joined.clips.map(c=>({...c,clipGainDb:4}))};
  for(const test of [j,l,joined,faders,reset]){
    validateStudio({...emptyStudio(),sequence:JSON.parse(JSON.stringify(test))},assets);
    const m=compSequence(test);
    validateStudio({...emptyStudio(),sequence:m},assets);
    assert.equal(JSON.stringify(compSequence(m)),JSON.stringify(m));
    assert.equal(signature(test),stamp);
  }
  assert.ok(directPlaybackPlan(projected,assets).fallback);
  assert.ok(!directPlaybackPlan(projected,assets).layers.some(l=>l.source.id==='B6'));
  const rt=realtimeMix(compSequence(joined),assets),mix=realtimeMix(compSequence(faders),assets);
  assert.notEqual(rt.controls,mix.controls);
  const stem=JSON.parse(rt.stems).find(s=>s.url.endsWith('B6.mp4'));
  assert.equal(stem.track,'V1');assert.equal(stem.mixRamps[0].count,frameToAudioSample(5,fps));
  assert.throws(()=>editAudioEdge(chosen,assets,'B','head',-25),/Not enough/);
  assert.throws(()=>editAudioEdge({...chosen,trackStates:{V1:{locked:true}}},assets,'B','head',-6),/Unlock/);
  const locked={...chosen,clips:chosen.clips.map((c,i)=>i?c:{...c,locked:true})};
  assert.throws(()=>crossfade(locked,assets,'B',6,'Linear'),/Unlock/);
  assert.throws(()=>editAudioEdge(locked,assets,'B','head',6),/Unlock/);
  assert.equal(editAudioEdge(locked,assets,'B','head',6,false).clips[0],locked.clips[0]);
  assert.throws(()=>crossfade(chosen,assets,'B',100,'Linear'),/Not enough|longer/);
  const disabled={...joined,clips:joined.clips.map(c=>c.id==='B'?{...c,disabled:true}:c)};
  assert.ok(!planPostMix(disabled,assets).dx.some(a=>a.assetId==='B6'||a.assetId==='dx'));
  assert.equal(planPostMix({...joined,trackStates:{V1:{muted:true}}},assets).dx.length,0);
}

const root=await fs.mkdtemp(path.join(os.tmpdir(),'kai-audio-edit-'));
const ffmpeg=process.env.FFMPEG_PATH||(existsSync('/opt/homebrew/bin/ffmpeg')?'/opt/homebrew/bin/ffmpeg':'ffmpeg');
const files=new Map<string,string>();
const signals={flat:'0.25',inverse:'-0.25',dx:'0.18*sin(2*PI*600*t)',fx:'0.08*sin(2*PI*280*t)',mx:'0.18*sin(2*PI*920*t)',guide:'0.5'};
const assets=Object.keys(signals).map(id=>media(id,'audio',3));
const clip=(id:string,assetId:string,offset:number,track=0):SequenceAudio=>({id,assetId,offset,track,start:.5,end:1.5,muted:false,volume:1});
const sequence=(...audio:SequenceAudio[]):ProductionSequence=>({...emptyStudio().sequence,fps:24,audio,audioTrackCount:4});
async function render(q:ProductionSequence){
  validateStudio({...emptyStudio(),sequence:q},assets);
  const result=await renderPostDelivery({sequence:q,assets,files,projectId:'test',outputDir:root,includeMaster:false});
  const get=(stem:string)=>{
    const buf=execFileSync(ffmpeg,['-v','error','-i',path.join(root,stem+'.wav'),'-f','f32le','-']);
    return new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
  };
  return {manifest:result.manifest,get};
}
try{
  for(const [id,signal] of Object.entries(signals)){
    const file=path.join(root,id+'.wav');
    execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','aevalsrc='+signal+'|'+signal+':s=48000:d=3','-c:a','pcm_f32le',file]);
    files.set(id,file);
  }
  const q=sequence(clip('a','flat',0),{...clip('b','flat',1),start:1.5,end:2.5});
  const [a,b]=soundSlots(q);
  assert.match(cutWarning(a,b,'Equal Power'),/3.01/);
  const odd=crossfade(q,assets,'b',5,'Linear');
  odd.trackStates={A1:{fader:.5,pan:-50,department:'SFX'}};
  const master={...emptyStudio().sequence,fps:24 as const,trackStates:{A1:{fader:.75,pan:25}}};
  const base=registerHierarchyNode(registerHierarchyNode({...emptyStudio(),activeSequence:{id:'master',name:'Master'},
    sequence:master,savedSequences:[{id:'scene',name:'Test Scene',sequence:odd}]},'master','story'),'scene','scene');
  const {studio,placement}=placeCompound(base,{parentSequenceId:'master',childSequenceId:'scene',offsetFrames:0});
  const unpacked=unpackCompound(studio,placement.id);
  validateStudio(studio,assets);validateStudio(unpacked,assets);
  assert.equal(unpacked.sequence.audio[1].audioJoin.from,unpacked.sequence.audio[0].id);
  for(const test of [studio,unpacked]){
    const flat=storyPlayback(test);
    assert.equal(planPostMix(flat,assets,{resolved:flat}).fx.length,2);
    const rt=realtimeMix(flat,assets),stems=JSON.parse(rt.stems),control=JSON.parse(rt.controls).values[0];
    assert.equal(Math.round(stems[0].duration*48000),53000);
    assert.equal(Math.round(stems[1].offset*48000),43000);
    near(control[0]*(1-Math.max(0,control[1]/100)),.5*.75*.75);
    near(control[0]*(1+Math.min(0,control[1]/100)),.5*.75*.5);
    const samples=(await render(flat)).get('stem-FX');
    for(const t of [2000,43000,47999,48000,52999,53000,88000]){
      near(samples[t*2],.25*.5*.75*.75);near(samples[t*2+1],.25*.5*.75*.5);
    }
  }
  const result:number[]=[];
  for(const curve of ['Linear','Equal Power'] as const){
    for(const inverse of [false,true]){
      const joined=crossfade(q,assets,'b',6,curve);
      if(inverse)joined.audio[1]={...joined.audio[1],assetId:'inverse'};
      const {get}=await render(joined),pcm=get('full-mix-pre-master');
      near(pcm[47999*2-12000],.25);
      near(pcm[48000*2+12000],inverse?-.25:.25);
      const midpoint=pcm[48000*2];
      near(midpoint,inverse?0:.25*(curve==='Linear'?1:Math.SQRT2));
      result.push(midpoint);
    }
  }
  const stereo=sequence({...clip('gain','flat',0),clipGainDb:6,audioPan:50,volume:.6});
  stereo.trackStates={A1:{fader:.5,pan:-25}};
  const stereoMix=await render(stereo);
  const pcm=stereoMix.get('full-mix-pre-master');
  const level=.25*10**(.3)*.6*.5;
  near(pcm[500],level*.5);near(pcm[501],level*.75);
  const live=JSON.parse(realtimeMix(stereo,assets).controls).values[0];
  near(live[0]*(1-Math.max(0,live[1]/100))*.25,pcm[500]);
  near(live[0]*(1+Math.min(0,live[1]/100))*.25,pcm[501]);
  const four=sequence(clip('voice','dx',0),clip('rain','fx',0,1),clip('music','mx',0,2),
    {...clip('off','flat',0,3),disabled:true},{...clip('silent','flat',0,1),muted:true});
  four.trackStates={A1:{department:'Dialogue'},A2:{department:'Ambience'},A3:{department:'Music'},A4:{department:'SFX'}};
  four.audioMix={duckMusicUnderVoice:true,normalizeLoudness:true};
  const withGuide=applySession(four,planSession(four,assets,{op:'audio.add',assetId:'guide',department:'Dialogue',offset:0,guide:true}));
  const mix=await render(withGuide);
  assert.equal(mix.manifest.ducked,true);assert.equal(mix.manifest.excludedGuides.length,1);
  assert.deepEqual(mix.manifest.routing.DX,['voice']);
  assert.deepEqual(mix.manifest.routing.FX,['rain']);
  assert.deepEqual(mix.manifest.routing.MX,['music']);
  const [dx,fx,mx,me,full]=['stem-DX','stem-FX','stem-MX','stem-ME','full-mix-pre-master'].map(mix.get);
  let max=0;
  for(let i=0;i<full.length;i+=2){
    near(me[i],fx[i]+mx[i]);near(full[i],dx[i]+fx[i]+mx[i]);
    if(i>=48000)max=Math.max(max,Math.abs(mx[i]));
  }
  assert.ok(max>0&&max<.13,'Sidechain did not attenuate music: '+max);
  const solo=planPostMix({...withGuide,trackStates:{...four.trackStates,A2:{department:'SFX',solo:true}}},assets);
  assert.equal(solo.fx.length,1);assert.equal(solo.dx.length+solo.mx.length,0);
  const readings=await measureMix(compSequence(withGuide),assets,files,root,new AbortController().signal,{from:0,to:48000});
  assert.equal(readings.ducked,true);assert.deepEqual(Object.keys(readings.strips).sort(),['A1','A2','A3','Master']);
  near(readings.strips.A1.peak!,20*Math.log10(.18),.15);
  assert.ok(readings.strips.Master.lufs!> -22&&readings.strips.Master.lufs!< -8);
  const short=await measureMix(stereo,assets,files,root,new AbortController().signal,{from:100,to:16000});
  assert.equal(short.strips.A1.lufs,null);
  if(process.platform==='darwin'){
    const binary=path.join(root,'native-check');
    execFileSync('clang',['-fobjc-arc','-framework','AVFoundation','-framework','Foundation','-framework','CoreMedia',
      'scripts/desktop/check-mixer.m','-o',binary]);
    execFileSync(binary,[],{stdio:'inherit'});
    const compare=async(q:ProductionSequence,name:string,tolerance:number)=>{
      const rendered=await render(q),reference=rendered.get('full-mix-pre-master');
      const mix=realtimeMix(compSequence(q),assets);
      const entries=JSON.parse(mix.stems).map((s:any,i:number)=>{
        const pcm=path.join(root,'stem-'+i+'.pcm');
        const id=assets.find(a=>a.url===s.url)!.id;
        execFileSync(ffmpeg,['-y','-v','error','-ss',String(s.start),'-i',files.get(id)!,
          '-af',processedPCM(s.rate,s.duration,s.pitch,s.eq),'-ar','48000','-ac','2','-f','s16le',pcm]);
        return {...s,pcm,frames:Math.round(s.duration*48000)};
      });
      const spec=path.join(root,'compare.json');
      await fs.writeFile(spec,JSON.stringify({entries,controls:JSON.parse(mix.controls),count:reference.length/2}));
      const output=execFileSync(binary,[],{env:{...process.env,MK_PCM_FIXTURE:spec},maxBuffer:8000000});
      const actual=new Float32Array(output.buffer,output.byteOffset,output.length/4);
      assert.equal(actual.length,reference.length);
      let worst=0,energy=0,location=0;
      for(let i=0;i<actual.length;i++){
        const d=Math.abs(reference[i]-actual[i]);
        if(d>worst){worst=d;location=i;}
        energy+=d*d;
      }
      const rms=Math.sqrt(energy/actual.length);
      console.log('Native vs FFmpeg PCM',name,{count:actual.length,worst,rms,sample:Math.floor(location/2)});
      assert.ok(worst<tolerance,name+' PCM mismatch');
    };
    const independent=sequence({...clip('left','dx',0),clipGainDb:1,fadeIn:.05,
      volumeKeys:[{time:0,value:.4,curve:[.12,.18,.57,.88]},{time:1,value:1}]},
      {...clip('right','fx',1),panKeys:[{time:0,value:30,curve:'Ease Out'},{time:1,value:-40}],fadeOut:.12});
    independent.trackStates={A1:{fader:.9,pan:18,department:'Dialogue'}};
    const early=editAudioEdge(independent,assets,'right','head',-6);
    await compare(crossfade(early,assets,'right',5,'Equal Power'),'J + 5f Equal Power + automation',.0001);
    await compare(crossfade(editAudioEdge(independent,assets,'right','head',6),assets,'right',6,'Linear'),'L + 6f Linear + automation',.0001);
    await compare(sequence({...clip('retime','dx',0),speed:1.25,pitchSemitones:-2,eqPreset:'voice',fadeIn:.05,fadeOut:.08}),
      'speed / pitch / EQ / fades',.0001);
    await compare(withGuide,'DX / FX / ducked MX',.0001);
    await compare({...withGuide,audio:withGuide.audio.map(a=>a.id==='voice'?{...a,audioPan:100,end:1.1}:a)},
      'hard right voice + release',.0001);
  }
  console.log('E5 • 6 frames at 24 fps = 12000 samples. J/L, comp, linked edits, locks, preview, Linear / Equal Power ±phase, strip controls, DX + FX + MX = pre-master, M&E, duck, Guide, solo, meters passed.',{result,max,readings:readings.strips});
}finally{await fs.rm(root,{recursive:true,force:true});}
