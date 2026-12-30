// A portable, offline handoff sample made with the actual Camera Lab and Editing UI.
// All server writes, including the ZIP round trip, target the disposable fixture.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {build} from 'esbuild';
import {ff,t,el,json,movie,motionArchive} from './check-motion-ui.mjs';
import {driver} from './check-agent-window-ui.mjs';
const out='build/Motion-Phase-1';
export async function makeMotionSample(host,dir,browser){
  const frames=join(dir,'orbit');
  await mkdir(out,{recursive:true});
  process.env.WORKSHOP_SNAPSHOTS=out;
  const data=JSON.parse(await readFile('docs/virtual-production/v3/Orbit.previs.json','utf8')).scene;
  await mkdir(frames,{recursive:true});
  assert.equal(data.shots[0].frameCount,96);
  assert.equal(data.fps,24);
  const end={...data.shots[0].end,mm:94,d:4.7,elevation:6,orbit:-9,pan:0,tilt:0,truck:0,pedestal:0,railDepth:0,aimDistance:4.7};
  const close={...data,id:'motion_detail',title:'เครื่องฉายภาพยนตร์ · ช็อตใกล้',
    ax:-.32,az:2.94,actorMotion:undefined,propMotion:undefined,prop:{...data.prop,x:.95,z:2.64},
    shots:[{...data.shots[0],id:'motion_close',name:'เลนส์และม้วนฟิล์ม',start:end,end,keys:[],frameCount:120,fixedPivot:[.95,1.115,2.64]}]};
  const workshop={version:1,activeId:data.id,scenes:[data,close]};
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
    'import {player} from "./src/components/workshop/view.js";',
    'const p=player(document.createElement("canvas")), s='+JSON.stringify(data)+';',
    'const close='+JSON.stringify(close)+';',
    'window.makeFrame=(n)=>{const scene=n===96?close:s;p.render(scene,scene.shots[0],n===96?0:n/95,"look");return p.frame(1280)}',
  ].join('\n')},format:'iife',bundle:true,write:false,minify:true});
  await browser(host+'/#workspace=Video%20Editor',async api=>{
    await api.run(bundle.outputFiles[0].text+';true');
    for(let n=0;n<=96;n++){
      const file=join(frames,'shot-'+n+'.jpg');
      const jpg=await api.run('window.makeFrame('+n+')');
      await writeFile(file,Buffer.from(jpg.split(',')[1],'base64'));
    }
  });
  const project=host+'/api/projects/default';
  const read=()=>json(project+'/production');
  await json(project,{name:'Motion · เครื่องฉายภาพยนตร์'},'PATCH');
  const path=join(dir,'Projector.mp4');
  ff('-framerate','24','-start_number','0','-i',join(frames,'shot-%d.jpg'),
    '-vf','tpad=stop_mode=clone:stop=119','-r','24','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-an',path);
  const upload=await fetch(project+'/assets/import',{method:'POST',body:await readFile(path),
    headers:{'Content-Type':'video/mp4','x-file-name':'Projector.mp4','x-library-revision':String((await read()).revision)}});
  assert.ok(upload.ok,await upload.clone().text());
  const {assets,revision}=await upload.json();
  const base={id:'wide',assetId:assets[0].id,start:0,end:4,volume:1};
  const sequence={fps:24,ratio:'16:9',resolution:'720p',audio:[],clips:[base,{...base,id:'detail',start:4,end:9}]};
  await json(project+'/studio',{revision,studio:{brief:'รู้จักเครื่องฉายภาพยนตร์',look:'',scenes:[],shots:[],defaultReferenceAssetIds:[],sequence,workshop}},'PUT');
  await browser(host+'/#workspace=Video%20Editor',async api=>{
    const {until,click,set,run,snap}=driver(api);
    const editor=t('motion-editor');
    const open=async id=>{
      await click('[data-clip-id="'+id+'"]');
      await click(t('open-motion'));
      await until(el(editor)+' && !'+el(t('motion-play'))+'.disabled');
    };
    const apply=async()=>{
      await click(t('motion-apply'));
      await until('!'+el(editor)+' || '+el(editor+' [role=alert]'),90000);
      const warning=await run(el(editor+' [role=alert]')+'?.textContent');
      assert.equal(warning,undefined,warning);
    };
    const field=async(name,value)=>{
      const q=editor+' input[aria-label="'+name+'"]';
      await run(el(q)+'.focus()');
      await set(q,value);
      await run(el(q)+'.blur()');await api.wait(140);
      assert.equal(await run(el(q)+'.value'),String(value));
    };
    async function drag(key,x,y){
      const e=el('[data-motion-handle="'+key+'"]');
      const [ax,ay,bx,by]=await run('(()=>{const e='+e+',r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,p.left+p.width*'+x+'/100,p.top+p.height*'+y+'/100]})()');
      for(const [type,tx,ty,buttons] of [['mouseMoved',ax,ay,0],['mousePressed',ax,ay,1],['mouseMoved',bx,by,1],['mouseReleased',bx,by,0]]){
        await api.cmd('Input.dispatchMouseEvent',{type,x:tx,y:ty,button:'left',buttons,clickCount:1});
        await api.wait(55);
      }
    }
    try{
      await open('wide');
      await click('[data-motion-kind="lower-third"]');
      await set(t('motion-text'),'เครื่องฉายภาพยนตร์');
      await field('Second line','รู้จักม้วนฟิล์มและเลนส์ฉายภาพ');
      await field('Duration',80);
      await field('Start frame',8);
      await apply();
      const first=await read();
      assert.equal(first.studio.sequence.overlays[0].motionSource.frames,96);
      const head=first.studio.sequence.overlays[0].motionSource.cues[0];
      assert.deepEqual([head.start,head.duration],[8,80]);
      await open('detail');
      await click('[data-motion-kind="callout"]');
      await set(t('motion-text'),'ม้วนฟิล์ม');
      await field('Start frame',6);
      await drag('anchor',18,27);await drag('tip',39,46);
      await click(editor+' [aria-label="Add cue"]');
      await set(t('motion-text'),'เลนส์ฉายภาพ');
      await field('Start frame',50);
      await set(editor+' input[type=color]','#47e6ce');
      await drag('anchor',84,42);await drag('tip',70,72);
      await set(t('motion-playhead'),80);
      await api.wait(500);
      await snap('Motion-Editor');
      await apply();
      const final=await read();
      const layers=final.studio.sequence.overlays;
      assert.equal(layers.length,2);
      assert.equal(layers[1].motionSource.cues[1].color,'#47e6ce');
      assert.equal(layers[1].offset,4);assert.equal(layers[1].motionSource.frames,120);
      assert.deepEqual(layers[1].motionSource.cues.map(c=>[c.start,c.x,c.y,c.toX,c.toY]),[[6,18,27,39,46],[50,84,42,70,72]]);
      // Reopen the saved overlay in the other locale. The UI switches,
      // while the editable Thai content and frame positions stay intact.
      await run('localStorage.setItem("kie_interface_language","th");window.waitingForReload=true');
      await api.cmd('Page.reload');
      await until('!window.waitingForReload && document.documentElement.lang==="th"');
      await until('document.querySelectorAll("[data-motion-version]").length===2');
      await run('document.documentElement.dataset.theme="light"');
      const savedClip=el('[data-clip-id="'+layers[1].id+'"]');
      await run(savedClip+'.dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
      await until(el(editor)+' && !'+el(t('motion-play'))+'.disabled');
      await set(editor+' .mt-cues select','1');
      await set(t('motion-playhead'),80);
      await until(el(t('motion-text'))+'.value==="เลนส์ฉายภาพ" && '+el(t('motion-apply'))+'.textContent.includes("ใช้")');
      await api.wait(450);
      await snap('Motion-Editor-TH');
      await click(t('motion-cancel'));
      assert.deepEqual((await read()).studio.sequence.overlays,layers);
      const zip=await motionArchive(project);
      const restore=await fetch(host+'/api/project-archives/import?mode=new',{method:'POST',headers:{'Content-Type':'application/zip'},body:zip});
      assert.equal(restore.status,200,await restore.clone().text());
      const copyURL=host+'/api/projects/'+(await restore.json()).project.id;
      const copy=await json(copyURL+'/production');
      assert.deepEqual(copy.studio.sequence.overlays,layers);
      assert.equal(copy.studio.workshop.scenes.length,2);
      const output=await movie(copyURL,host,dir,copy.revision,'Motion');
      const pixels=ff('-i',output,'-vf','scale=160:90','-pix_fmt','rgb24','-f','rawvideo','-');
      assert.equal(pixels.length,216*160*90*3);
      await writeFile(join(out,'Motion.kaiproject.zip'),zip);
      await writeFile(join(out,'Motion.mp4'),await readFile(output));
      console.log('Motion · two Camera Lab scenes, three cues, 216 frames from a restored ZIP in '+out);
    }catch(e){await snap('motion-failed');console.log(await run('document.querySelector(".mt-dialog")?.innerText||document.body.innerText.slice(-650)'));throw e;}
  });
}
