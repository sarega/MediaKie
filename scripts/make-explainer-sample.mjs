// Local acceptance project. Render footage in Camera Lab, approve an Explainer
// through the editor, then export a restored copy without touching a real project.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {build} from 'esbuild';
import {ff,t,el,json,movie,motionArchive} from './check-motion-ui.mjs';
import {driver} from './check-agent-window-ui.mjs';

const out='build/HyperFrames';
const fps=24;

// Compare the pointer against the underlying 3D pixels, not just its input
// coordinates. The brass hub center is surrounded by a dark collar.
async function checkReel(host,dir,library){
  const {clips,overlays}=library.studio.sequence;
  const graphic=overlays[1];
  const points=graphic.motionSource.cues[0].follow.samples.map(([x,y,status])=>{
    assert.equal(status,0);
    return [Math.round(x*12.8),Math.round(y*7.2)];
  });
  const bounds=axis=>points.map(p=>p[axis]);
  const left=Math.floor(Math.min(...bounds(0))/2)*2-16;
  const top=Math.floor(Math.min(...bounds(1))/2)*2-16;
  const w=Math.ceil((Math.max(...bounds(0))-left)/2)*2+16;
  const h=Math.ceil((Math.max(...bounds(1))-top)/2)*2+16;
  async function decode(clip,alpha){
    const asset=library.assets.find(a=>a.id===clip.assetId);
    const response=await fetch(host+asset.url);
    assert.ok(response.ok);
    const file=join(dir,alpha?'pointer.mov':'plate.mp4');
    await writeFile(file,Buffer.from(await response.arrayBuffer()));
    const crop=['crop='+w,h,left,top].join(':');
    const plane=ff('-i',file,'-vf',(alpha?'alphaextract,':'')+crop,
      '-pix_fmt',alpha?'gray':'rgb24','-f','rawvideo','-');
    assert.equal(plane.length,w*h*points.length*(alpha?1:3));
    return plane;
  }
  const plate=await decode(clips[1],false),alpha=await decode(graphic,true);
  let fastest=0,speed=0;
  const track=graphic.motionSource.cues[0].follow.samples;
  for(const [i,[x,y]] of points.entries()){
    const pos=(h*i+y-top)*w+x-left;
    assert.ok(alpha[pos]>100,'Pointer present at '+i);
    const red=d=>plate[(pos+w*d)*3];
    assert.ok(red(0)>135&&red(0)-Math.min(red(7),red(8),red(9))>45,'Over the reel hub at '+i);
    if(i){
      const delta=Math.hypot((track[i][0]-track[i-1][0])*12.8,(track[i][1]-track[i-1][1])*7.2);
      if(delta>speed){speed=delta;fastest=i;}
    }
  }
  console.log('Reel matched the 3D plate and alpha at all '+points.length+' frames including F0, F47, F95 and fastest F'+fastest);
}
const titles=['ภาพเคลื่อนไหวเกิดขึ้นได้อย่างไร','ม้วนฟิล์ม','จำนวนภาพที่ฉาย'];
const speech=[
  'ภาพเคลื่อนไหว เกิดจากภาพนิ่งหลายภาพ ที่ฉายต่อกัน',
  'ภาพแต่ละภาพบนม้วนฟิล์ม เรียกว่า เฟรม',
  'ถ้าฉายยี่สิบสี่เฟรมต่อวินาที สี่วินาทีก็ใช้ภาพถึงเก้าสิบหกภาพ',
];
const lengths=[108,96,144];
const total=lengths.reduce((a,b)=>a+b);
async function narration(dir){
  const files=[];
  for(const [n,text] of speech.entries()){
    const name=join(dir,'read'+n+'.aiff');
    execFileSync('say',['-v','Kanya','-r','190','-o',name,text]);
    const seconds=+execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=nk=1:nw=1',name]);
    assert.ok(seconds>1&&seconds<lengths[n]/fps-.2,'Check the duration of the installed Kanya voice');
    files.push('-i',name);
  }
  const result=join(dir,'Voice.wav');
  const pad=lengths.map((n,i)=>'['+i+':a]aresample=48000,adelay=180:all=1,apad,atrim=end_sample='+(n*2000)+'[v'+i+']').join(';');
  ff(...files,'-filter_complex',pad+';[v0][v1][v2]concat=n=3:v=0:a=1,loudnorm=I=-16:LRA=7:TP=-2',
    '-ar','48000','-c:a','pcm_s16le','-ac','1',result);
  return result;
}
async function footage(host,dir,browser,orbit){
  const end={...orbit.shots[0].end,mm:87,d:4.7,elevation:6,orbit:-9,pan:0,tilt:0,
    truck:0,pedestal:0,railDepth:0,aimDistance:4.7};
  const close={...orbit,id:'example_detail',title:'เครื่องฉายภาพยนตร์',
    ax:-.32,az:2.94,actorMotion:undefined,propMotion:undefined,prop:{...orbit.prop,x:.95,z:2.64},
    shots:[{...orbit.shots[0],id:'example_close',name:'ช็อตเปิด',start:{...end,mm:68,orbit:10},end,
      keys:[],frameCount:lengths[0],fixedPivot:[.95,1.115,2.64]}]};
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
    'import {player} from "./src/components/workshop/view.js";',
    'const p=player(document.createElement("canvas")),s='+JSON.stringify(close)+';',
    'window.frame=n=>{p.render(s,s.shots[0],n/(s.shots[0].frameCount-1),"look");return p.frame(1280)};',
  ].join('\n')},format:'iife',bundle:true,write:false,minify:true});
  const picture=join(dir,'projector.mp4');
  await browser(host+'/#workspace=Video%20Editor',async api=>{
    await api.run(bundle.outputFiles[0].text+';true');
    for(let i=0;i<lengths[0];i++){
      const jpg=await api.run('window.frame('+i+')');
      await writeFile(join(dir,'open-'+i+'.jpg'),Buffer.from(jpg.split(',')[1],'base64'));
    }
  });
  ff('-framerate','24','-i',join(dir,'open-%d.jpg'),'-r','24','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-an',picture);
  return {picture,close};
}

export async function makeExplainerSample(host,dir,browser){
  await mkdir(out,{recursive:true});process.env.WORKSHOP_SNAPSHOTS=out;
  const project=host+'/api/projects/default';
  const read=()=>json(project+'/production');
  const upload=async(file,name,type)=>{
    const r=await fetch(project+'/assets/import',{method:'POST',body:await readFile(file),
      headers:{'Content-Type':type,'x-file-name':name,'x-library-revision':String((await read()).revision)}});
    assert.ok(r.ok,await r.clone().text());
    return (await r.json()).assets.find(a=>a.name===name).id;
  };
  await json(project,{name:'HyperFrames · จากฟิล์มสู่ภาพเคลื่อนไหว'},'PATCH');
  const orbit=JSON.parse(await readFile('docs/virtual-production/v3/Orbit.previs.json','utf8')).scene;
  const master=await upload(await narration(dir),'Narration.wav','audio/wav');
  const {picture,close}=await footage(host,dir,browser,orbit);
  const original=await upload(picture,'Projector.mp4','video/mp4');
  const scenes=[{id:'intro',title:'จากฟิล์มสู่ภาพเคลื่อนไหว',notes:''}];
  const shots=titles.map((title,i)=>({
    id:'shot'+i,sceneId:'intro',title,action:title,camera:'',lighting:'',dialogue:speech[i],
    duration:lengths[i]/fps,referenceAssetIds:[],modelId:'',category:'',settings:{},
    ...(!i&&{approvedAssetId:original}),
  }));
  const storyboard={version:1,decisions:[],scenes:[{sceneId:'intro',fps,active:'A',links:[],
    cuts:{A:shots.map((s,i)=>({shotId:s.id,frames:lengths[i]})),B:[]},
    cameras:[{shotId:'shot1',sceneId:orbit.id,cameraId:orbit.shots[0].id}],
    beats:shots.map((s,i)=>{
      const from=lengths.slice(0,i).reduce((n,k)=>n+k,0)*2000;
      return {id:'beat'+i,shotIds:[s.id],title:s.title,from,to:from+lengths[i]*2000};
    }),master:{assetId:master,startSample:0},
  }]};
  const studio={brief:scenes[0].title,look:'',defaultReferenceAssetIds:[],scenes,shots,storyboard,
    sequence:{fps,ratio:'16:9',resolution:'720p',clips:[],audio:[]},
    workshop:{version:1,activeId:orbit.id,scenes:[orbit,close]}};
  await json(project+'/studio',{studio,revision:(await read()).revision},'PUT');
  console.log('Footage, storyboard and 48 kHz Thai narration prepared');
  await browser(host+'/#workspace=Video%20Editor',async api=>{
    const {until,click,set,run,snap}=driver(api);
    const row=n=>'[data-ex-row="'+n+'"]';
    const kind=k=>'[data-motion-kind="'+k+'"]';
    try{
      await api.size(1440,900);
      await click(t('open-explainer'));await click('[data-seed="story"]');
      await set('[aria-label="Timeline name"]','จากฟิล์มสู่ภาพเคลื่อนไหว');
      assert.equal(await run(el(t('ex-picture'))+'.value'),'m:'+original);
      assert.equal(await run(el(t('ex-audio'))+'.value'),master);
      await click(t('ex-motion'));await click(kind('lower-third'));
      await set('[aria-label="Second line"]','จากภาพนิ่งสู่จอภาพยนตร์');
      await set('[aria-label="Accent color"]','#52e0be');
      await click(row(1));
      await until(el(t('explainer-stage'))+'?.dataset.ready==="true"',25000);
      await click(kind('callout'));
      await click(t('motion-track-tab'));await set(t('motion-follow'),'3d');
      await set(t('motion-object'),'prop');
      await set(t('motion-anchor'),'Left reel');
      const grip=el('[data-motion-handle="anchor"]');
      await until(grip);
      const [x,y,tx,ty]=await run('(()=>{const e='+grip+',a=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return [a.left+a.width/2,a.top+a.height/2,p.left+p.width*.55,p.top+p.height*.17]})()');
      for(const [type,a,b,buttons] of [['mouseMoved',x,y,0],['mousePressed',x,y,1],['mouseMoved',tx,ty,1],['mouseReleased',tx,ty,0]]){
        await api.cmd('Input.dispatchMouseEvent',{type,x:a,y:b,button:'left',buttons,clickCount:1});
        await api.wait(65);
      }
      await api.wait(420);
      await snap('Tracking');
      await click(row(2));await click(kind('bars'));
      for(let i=0;i<3;i++){
        const n=[1,2,4][i];
        await set('[data-row-label="'+i+'"]',n+' วินาที');
        await set('[data-row-value="'+i+'"]',n*24);
      }
      await set('[aria-label="Unit"]','เฟรม');
      await set('[aria-label="Data source"]','อัตราฉาย 24 เฟรมต่อวินาที');
      await set('[aria-label="Accent color"]','#52e0be');
      await set('[aria-label="Graphic size"]',119);
      await api.wait(280);await snap('Chart');
      await click(t('ex-create'));
      await until('!'+el(t('explainer'))+'||'+el('.ex-dialog footer [role=alert]'),300000);
      assert.equal(await run(el('.ex-dialog footer [role=alert]')+'?.textContent'),undefined);
      const q=(await read()).studio.sequence;
      assert.equal(q.explainer.completed.length,6);
      assert.deepEqual(q.audio.map(a=>a.start),[0,4.5,8.5]);
      assert.equal(q.overlays[1].motionSource.cues[0].follow.samples.length,96);
      assert.deepEqual(q.overlays[2].motionSource.cues[0].data.rows.map(r=>r.value),[24,48,96]);
      await run('localStorage.setItem("kie_interface_language","th");window.wasEnglish=true');
      await api.cmd('Page.reload');
      await until('!window.wasEnglish && document.documentElement.lang==="th"');
      await run('document.documentElement.dataset.theme="light"');
      await click(t('open-explainer'));await click(row(1));await click(t('ex-motion'));
      await click(t('motion-track-tab'));
      await until(el(t('explainer-stage'))+'?.dataset.ready==="true"');
      await api.wait(540);await snap('Tracking-TH');
      await click(row(2));await api.wait(460);await snap('Chart-TH');await click(t('ex-create'));
      const zip=await motionArchive(project);
      const restore=await fetch(host+'/api/project-archives/import?mode=new',{method:'POST',headers:{'Content-Type':'application/zip'},body:zip});
      assert.equal(restore.status,200,await restore.clone().text());
      const imported=host+'/api/projects/'+(await restore.json()).project.id;
      const copy=await json(imported+'/production');
      assert.deepEqual(copy.studio.sequence,q);
      await checkReel(host,dir,copy);
      console.log('Restored editable sequence, sources and 3D anchors from ZIP');
      const result=await movie(imported,host,dir,copy.revision,'Explainer');
      const pixels=ff('-i',result,'-vf','scale=128:72','-pix_fmt','rgb24','-f','rawvideo','-');
      assert.equal(pixels.length,total*128*72*3);
      const voice=ff('-i',result,'-vn','-ar','48000','-ac','1','-f','s16le','-');
      for(let i=0,from=0;i<3;i++){
        const to=from+lengths[i]*2000;
        let peak=0;
        for(let s=from;s<to;s++)peak=Math.max(peak,Math.abs(voice.readInt16LE(s*2)));
        assert.ok(peak>4500,'Voice present in shot '+(i+1));from=to;
      }
      await writeFile(join(out,'Explainer.kaiproject.zip'),zip);
      await writeFile(join(out,'Explainer.mp4'),await readFile(result));
      console.log('Explainer · '+total+' frames, Thai narration on all three shots, moving reel and chart verified in '+out);
    }catch(e){
      await snap('Explainer-error');
      console.log(await run('document.querySelector(".mt-dialog")?.innerText||document.body.innerText.slice(-650)'));
      throw e;
    }
  });
}
