import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {clockWav} from './check-story-ui.mjs';

const ffmpeg=(...args)=>execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-loglevel','error','-nostdin',...args]);
export async function sourceFixtures(dir){
  const audio=join(dir,'clock.wav'),movie=join(dir,'colors.mp4');
  // A dual-mono test file avoids the intentional -3 dB mono-to-stereo mix.
  const mono=clockWav(),stereo=Buffer.alloc(44+2*(mono.length-44));
  mono.copy(stereo,0,0,44);
  stereo.writeUInt32LE(stereo.length-8,4);stereo.writeUInt16LE(2,22);stereo.writeUInt32LE(192000,28);
  stereo.writeUInt16LE(4,32);stereo.writeUInt32LE(stereo.length-44,40);
  for(let i=0;i<(mono.length-44)/2;i++){
    stereo.writeInt16LE(mono.readInt16LE(44+2*i),44+i*4);
    stereo.writeInt16LE(mono.readInt16LE(44+2*i),46+i*4);
  }
  await writeFile(audio,stereo);
  ffmpeg('-f','lavfi','-i','color=c=red:r=24:s=96x54:d=2','-f','lavfi','-i','color=c=blue:r=24:s=96x54:d=2',
    '-i',audio,'-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]','-map','2:a',
    '-t','4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',movie);
  return {audio,movie};
}
export async function uploadSource(endpoint,file,type){
  const {revision}=await(await fetch(endpoint+'/production')).json();
  const request=await fetch(endpoint+'/assets/import',{method:'POST',body:await readFile(file),headers:{
    'X-File-Name':encodeURIComponent(file.split('/').at(-1)),'Content-Type':type,'X-Library-Revision':String(revision)}});
  assert.equal(request.status,200);return (await request.json()).assets[0].id;
}
export async function checkWorkshopMedia(host,project,dir,library){
  const send=async(sample,part,revision=library.revision,error=0,header=true)=>{
    const r=await fetch(host+project+'/sequence/workshop-source',{method:'POST',headers:{
      'Content-Type':'application/json',...(header?{'X-MediaKie-Workshop':'1'}:{})},body:JSON.stringify({sample,part,revision})});
    if(error){assert.equal(r.status,error);return;}
    if(!r.ok)throw Error(part+' '+JSON.stringify(sample)+' '+(await r.text()).slice(-360));
    const temp=join(dir,part+(part==='movie'?'.mp4':part==='audio'?'.wav':'.png'));
    await writeFile(temp,Buffer.from(await r.arrayBuffer()));
    const pixels=part==='audio'?null:ffmpeg('-i',temp,'-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-');
    const red=pixels&&Array.from({length:pixels.length/3},(_,i)=>pixels[i*3]>pixels[i*3+2]);
    const info=JSON.parse(execFileSync(process.env.FFPROBE_PATH||'ffprobe',['-v','error','-show_entries',
      'stream=codec_type,duration_ts,sample_rate,channels','-of','json',temp]));
    const ids=r.headers.get('X-Workshop-Sources').split(',');
    return {temp,ids,red,streams:info.streams};
  };
  const v1={origin:'v1',fps:29.97,mode:'clip',from:2,to:8,camera:false};
  await send(v1,'movie',library.revision-1,409);
  await send(v1,'movie',library.revision,400,false);
  await send({...v1,id:'leak'},'movie',library.revision,400);
  await send(v1,'audio',library.revision,400);
  await send({...v1,from:-1},'movie',library.revision,400);
  const range=await send(v1,'movie');
  assert.deepEqual(range.red,[false,true,false,false,false,true]);
  assert.equal(range.streams.length,1);
  assert.deepEqual(range.ids,library.studio.sequence.clips.slice(0,3).map(c=>c.assetId));
  assert.deepEqual((await send({...v1,mode:'pair'},'head')).red,[false]);
  assert.deepEqual((await send({...v1,mode:'pair'},'tail')).red,[true]);
  assert.deepEqual((await send({...v1,mode:'frame',from:3,to:4},'head')).red,[true]);
  assert.deepEqual(await(await fetch(host+project+'/production')).json(),library);

  const created=await(await fetch(host+'/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Media checks'})})).json();
  project='/api/projects/'+created.project.id;
  const endpoint=host+project;
  const {movie,audio}=await sourceFixtures(dir);
  const videoId=await uploadSource(endpoint,movie,'video/mp4');
  const audioId=await uploadSource(endpoint,audio,'audio/wav');
  const data=await(await fetch(endpoint+'/production')).json();
  const studio=structuredClone(library.studio);
  const q=studio.sequence;
  const cue={id:'line',assetId:audioId,muted:false,volume:1,start:1,end:3,offset:2};
  const save=await fetch(endpoint+'/studio',{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:data.revision,studio:{brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],
      sequence:{fps:24,resolution:'720p',ratio:q.ratio,clips:[],titles:[],overlays:[],audio:[cue]}}})});
  if(!save.ok)throw Error((await save.text()).slice(0,220));
  library=await save.json();
  const source={origin:'library',id:videoId,fps:24,mode:'pair',from:47,to:49,camera:false};
  assert.deepEqual((await send(source,'head')).red,[true]);
  assert.deepEqual((await send(source,'tail')).red,[false]);
  const clip={...source,mode:'clip',camera:true,from:40,to:56};
  const picture=await send(clip,'movie');
  assert.equal(picture.streams.length,1);
  assert.deepEqual(picture.red,Array.from({length:16},(_,i)=>i<8));
  const track=await send(clip,'audio');
  assert.deepEqual(track.streams,[{codec_type:'audio',sample_rate:'48000',channels:2,duration_ts:32000}]);
  await send({...clip,camera:false},'audio',library.revision,400);
  await send({...clip,id:'bad'},'movie',library.revision,400);
  const span={origin:'library',mode:'sound',id:audioId,from:123457,to:135333,camera:false};
  const sound=await send(span,'audio');
  assert.equal(sound.streams[0].duration_ts,span.to-span.from);
  const pcm=ffmpeg('-i',sound.temp,'-ac','1','-ar','48000','-f','s16le','-');
  const actor=await send({...span,id:cue.id,origin:'cue',from:span.from+48000,to:span.to+48000},'audio');
  assert.equal(actor.streams[0].duration_ts,span.to-span.from);
  const cuePcm=ffmpeg('-i',actor.temp,'-ac','1','-ar','48000','-f','s16le','-');
  const wav=clockWav();
  for(let i=0;i<pcm.length/2;i++){
    const expected=wav.readInt16LE(44+(i+span.from)*2);
    assert.ok(Math.abs(pcm.readInt16LE(i*2)-expected)===0,'PCM clock '+i);
    assert.ok(Math.abs(cuePcm.readInt16LE(i*2)-expected)===0,'Cue clock '+i);
  }
  console.log('Reference media passed · saved V1 across three clips, exclusive end at 29.97 fps, single frame, picture only, optional camera sound and exact 48 kHz Library/cue samples.');
}
