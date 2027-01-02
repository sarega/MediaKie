// Real captures of typed charts and diagrams. The saturated thumbnail is a
// local fixture so we can check its pixels after decoding the approved movie.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import path from 'node:path';
import {promisify} from 'node:util';
import {hashFile} from '../providers/engine-files';
import {validateMovie} from '../providers/engine-media';
import {trustedMediaTools} from '../providers/engine-worker';
import {briefSection} from '../src/models/motionBrief';
import {composeLayers} from '../src/models/motionComposition';
import {motionFormat} from '../src/models/motionDocument';
import {fpsExact,fpsRational,SUPPORTED_FPS} from '../src/models/timebase';
import type {fixture} from './engine-fixture';

export async function motionRateMatrix(f:Awaited<ReturnType<typeof fixture>>,stamp:string){
  const {d,media,json,read,save,wait}=f;
  const before=await read(),tools=await trustedMediaTools(),exec=promisify(execFile);
  const still=path.join(media,'pixel.png'),plate=path.join(media,'plate.png');
  for(const [file,col] of [[still,'0xff00ff'],[plate,'0x0055dd']])
    await exec(tools.ffmpeg,['-v','error','-f','lavfi','-i','color=c='+col+':size=168x168','-frames:v','1',file]);
  const marker=await hashFile(still),blue=await hashFile(plate);
  const route='motion-render',frames=17;
  for(const [i,fps] of SUPPORTED_FPS.entries()){
    const lib=structuredClone(before),q=lib.studio.sequence;
    const portrait=i%2===0,ratio=portrait?'9:16':'1:1';
    const frameSize=portrait?{width:360,height:640}:{width:512,height:512};
    Object.assign(q,{fps,ratio,frameSize});
    lib.assets.push(...[still,plate].map((file,k)=>({
      id:k?'plate':'photo',name:path.basename(file),kind:'image' as const,role:'other' as const,tags:[],
      createdAt:new Date().toISOString(),source:'imported' as const,url:d.libraryUrl('p',path.basename(file)),
      contentDigest:k?blue:marker,metadata:{width:168,height:168,mimeType:'image/png'}
    })));
    await save(lib);
    const copy=portrait?'bars "ผู้เข้าชม" "คน"\nเชียงใหม่,24\nกรุงเทพ,12':'diagram "Journey"\nBegin\nMove\nArrive';
    const section=briefSection(copy,fps,ratio,frames);
    section.cues=await composeLayers({fps,ratio,frames,cues:section.cues});
    assert.equal(section.cues[1].kind,portrait?'bars':'diagram');
    section.cues[1].image={assetId:'photo',name:'Marker'};
    if(!portrait)section.picture={kind:'media',assetId:'plate',inFrame:0};
    const document={version:1,name:section.title,...motionFormat(q),rows:[section]};
    const saved=await json('motion-sources',{projectId:'p',revision:lib.revision,source:null,sequenceId:'main',document},'PUT');
    assert.deepEqual(saved.studio,lib.studio);
    const source=saved.motionSources[0],{num,den}=fpsRational(fps);
    let current=saved;
    for(const profile of ['webm','movie','alpha']){
      const intent={id:source.id,revision:1,rowId:section.id,profile};
      const job=await wait(route,await json(route+'/jobs',{projectId:'p',revision:current.revision,stamp,intent}));
      assert.deepEqual(await read(),current);
      const url=route+'/jobs/'+job.id;
      const {asset,library}=await json(url+'/save',{revision:current.revision});
      assert.deepEqual(library.studio,lib.studio);assert.deepEqual(library.motionSources,saved.motionSources);
      assert.deepEqual(library.assets.slice(1),current.assets);
      assert.equal(asset.metadata.codec,profile==='webm'?'vp9':profile==='alpha'?'prores':'h264');
      assert.equal(library.revision,current.revision+1);
      current=library;
      assert.equal(asset.motionRender.frames,frames);assert.deepEqual(asset.motionRender.fps,{num,den});
      assert.ok(Math.abs(asset.metadata.duration-frames/fpsExact(fps))<1e-7);
      assert.equal(asset.metadata.width,frameSize.width);assert.equal(asset.metadata.height,frameSize.height);
      assert.deepEqual(asset.motionRender.inputs.map(v=>v.digest).sort(),(portrait?[marker]:[marker,blue]).sort());
      const movie=d.resolveFile(asset.url,'p');
      const {stdout}=await exec(tools.ffmpeg,['-v','error','-i',movie,'-vf','select=eq(n\\,11),format=rgb24',
        '-frames:v','1','-f','rawvideo','pipe:1'],{encoding:'buffer',maxBuffer:2*1024*1024});
      assert.equal(stdout.length,frameSize.width*frameSize.height*3);
      let pixels=0,background=0;
      for(let n=0;n<stdout.length;n+=3){
        if(stdout[n]>160&&stdout[n+1]<85&&stdout[n+2]>150)pixels++;
        if(stdout[n]<38&&stdout[n+1]>50&&stdout[n+1]<120&&stdout[n+2]>160)background++;
      }
      assert.ok(pixels>12,'Missing approved thumbnail at '+fps);
      if(!portrait&&profile==='movie')assert.ok(background>1000,'Missing still plate');
      if(profile==='webm'&&fps===59.94){
        const shifted=path.join(f.dataDir,'shifted.webm');
        await exec(tools.ffmpeg,['-v','error','-i',movie,'-c:v','copy','-bsf:v',
          'setts=pts=PTS+2*eq(N\\,5):dts=DTS+2*eq(N\\,5)',shifted]);
        const work={dir:f.dataDir,signal:new AbortController().signal,progress:()=>{}};
        await assert.rejects(validateMovie(tools,work,shifted,{...frameSize,rate:{num,den},frames,codec:'vp9'}),
          /different length, frame rate or format/);
        await assert.rejects(validateMovie(tools,work,movie,{...frameSize,rate:{num:60,den:1},frames,codec:'vp9'}),
          /different length, frame rate or format/);
        console.log('PASS rejected one shifted WebM frame and mismatched 60 fps');
      }
      await json(url,{},'DELETE');
      console.log('PASS decoded',profile,ratio,num+'/'+den,frames,'frames, thumbnail pixels',pixels);
    }
  }
  await save(before);
}
