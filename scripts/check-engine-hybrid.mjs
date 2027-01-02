import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import fs from 'node:fs/promises';
const exec=promisify(execFile);
async function decodedFrame(file,index,alpha=false){
  const filter='select=eq(n\\,'+index+'),'+(alpha?'alphaextract,':'')+'scale=320:180:flags=area,format='+(alpha?'gray':'rgb24');
  const {stdout}=await exec('ffmpeg',['-v','error','-i',file,'-vf',filter,'-frames:v','1','-f','rawvideo','pipe:1'],{encoding:'buffer'});
  assert.equal(stdout.length,320*180*(alpha?1:3));
  return stdout;
}
// Check real output pixels in the opaque parts of the independent alpha
// layer. Merely counting frames would also pass for an empty/late overlay.
async function checkOverlay(movie,underlay,offset,mask){
  const image=await decodedFrame(movie,offset+14),plate=await decodedFrame(underlay,14);
  let marked=0,clear=0,paint=0,background=0;
  for(let i=0;i<mask.length;i++){
    for(let c=3*i;c<3*i+3;c++){
      const delta=Math.abs(image[c]-plate[c]);
      if(mask[i]>180){marked++;paint+=delta;}
      if(mask[i]<5){clear++;background+=delta;}
    }
  }
  assert.ok(marked>120&&clear>20000);
  const foreground=paint/marked,outside=background/clear;
  console.log('Frame',offset+14,'mean change under alpha',foreground.toFixed(2),'outside',outside.toFixed(2));
  assert.ok(foreground>15&&foreground>3*outside);
}
// A local colour pass substitutes for the external Cinema provider. Exercise
// real media import, editorial placement, clip timing, audio mix and export.
export async function hybridTimeline({request,read},root){
  const initial=await read(),ref=initial.assets.find(a=>a.sceneRender?.role==='previs');
  assert.ok(ref&&ref.metadata.duration===2);
  const base='/api/projects/default',file=join(root,'guide.mp4'),mock=join(root,'mock.mp4'),sound=join(root,'foley.wav');
  await fs.writeFile(file,Buffer.from(await (await request(ref.url)).arrayBuffer()));
  await exec('ffmpeg',['-v','error','-i',file,'-vf','eq=contrast=1.1:saturation=0.75,fps=30000/1001',
    '-c:v','libx264','-threads','3','-an',mock]);
  await exec('ffmpeg',['-v','error','-f','lavfi','-i','anoisesrc=color=pink:duration=2:amplitude=0.12:sample_rate=48000:seed=42',sound]);
  async function add(path,name,mime){
    const l=await read();
    const response=await request(base+'/assets/import',{method:'POST',body:await fs.readFile(path),
      headers:{'Content-Type':mime,'x-file-name':name,'x-library-revision':String(l.revision)}});
    return (await response.json()).assets[0];
  }
  const video=await add(mock,'Cinema mock.mp4','video/mp4'),audio=await add(sound,'Foley.wav','audio/wav');
  const data=await read();
  assert.deepEqual(initial.studio,data.studio);
  const sequence=data.studio.sequence;
  // Keep the original shot and approved editable overlay. Append the preview
  // and only the selected mock take, with a new instance of the same overlay.
  sequence.clips.push({id:'guide',assetId:ref.id,start:0,end:2,volume:0,muted:true},
    {id:'cinema',assetId:video.id,start:0,end:2.002,volume:1});
  sequence.overlays.push({...sequence.overlays[0],id:'cinema-overlay',offset:120/sequence.fps});
  sequence.audio.push({id:'cinema-sfx',assetId:audio.id,start:0,end:2,offset:120/sequence.fps,volume:.5,muted:false});
  if(sequence.binAssetIds)sequence.binAssetIds.push(ref.id,video.id,audio.id);
  const json=async(url,body,method='POST')=>await (await request(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
  await json(base+'/studio',{revision:data.revision,studio:data.studio},'PUT');
  const saved=await read();
  assert.deepEqual(saved.sceneSources,initial.sceneSources);
  assert.deepEqual(saved.motionSources,initial.motionSources);
  const target=base+'/sequence/export';
  let job=await json(target,{revision:saved.revision});
  for(let n=0;n<500&&job.status==='rendering';n++){
    await new Promise(r=>setTimeout(r,180));job=await (await request(target+'/'+job.id)).json();
  }
  assert.equal(job.status,'completed',job.error);
  const movie=join(root,'hybrid.mp4');
  await fs.writeFile(movie,Buffer.from(await (await request(job.url)).arrayBuffer()));
  const probe=await exec('ffprobe',['-v','error','-show_streams','-of','json',movie]);
  const streams=JSON.parse(probe.stdout).streams;
  const v=streams.find(s=>s.codec_type==='video'),a=streams.find(s=>s.codec_type==='audio');
  assert.equal(v.nb_frames,'180');assert.equal(v.avg_frame_rate,'30000/1001');assert.equal(a.codec_name,'aac');
  // A colour tag change at the first cut used to drop the preceding frame
  // while the duration still measured exactly 6.006 s.
  const frames=JSON.parse((await exec('ffprobe',['-v','error','-select_streams','v:0',
    '-show_entries','frame=pts_time','-of','json',movie])).stdout).frames;
  assert.equal(frames.length,180);
  for(const [i,f] of frames.entries())assert.ok(Math.abs(Number(f.pts_time)-i*1001/30000)<.000001);
  const alpha=saved.assets.find(a=>a.id===saved.studio.sequence.overlays[0].assetId);
  const alphaFile=join(root,'motion.mov');
  await fs.writeFile(alphaFile,Buffer.from(await (await request(alpha.url)).arrayBuffer()));
  const mask=await decodedFrame(alphaFile,14,true);
  await checkOverlay(movie,join(root,'live.mp4'),0,mask);
  await checkOverlay(movie,mock,120,mask);
  const pcm=await exec('ffmpeg',['-v','error','-i',movie,'-ss','4.5','-t','1','-f','s16le','-ac','1','pipe:1'],{encoding:'buffer'});
  assert.equal(pcm.stdout.length,96000);
  let energy=0;
  for(let i=0;i<pcm.stdout.length;i+=2)energy+=pcm.stdout.readInt16LE(i)**2;
  assert.ok(Math.sqrt(energy/48000)>10);
  console.log('PASS hybrid movie, 180 real frames, original V1, Bloodshot previs, mock Cinema colour pass, editable alpha and audible SFX.');
}
