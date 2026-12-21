import { guideRecipe } from '../../src/models/macMonitor';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { SequenceEditor } from '../../src/components/SequenceEditor';
import { emptyStudio, type ProductionAsset } from '../../src/models/assets';
import { emptyPlan, validPlan } from '../../src/models/shooting';

export async function guides(api: string) {
  const fixture = (window as any).fixture;
  const samples: Record<string, number[]> = {};
  const m = ((window as any).metrics = { step: 'import guides', samples, summary: {}, error: '', done: false });
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  window.addEventListener('error',e=>{m.error=e.message;});
  try {
    const motion = fixture.assets[0];
    const plan = emptyPlan(30);
    function track(label: string, asset: ProductionAsset, from: number, to: number) {
      plan.tracks.push({ id: label, label, role: 'Other', color: '#abcdef', mute: false, solo: false, locked: false,
        regions: [{ id: 'r'+label, kind: 'media', assetIds: [asset.id], inFrame: from*30, outFrame: to*30,
          sourceIn: 0, sourceDuration: asset.metadata.duration, usage: 'preview' }] });
    }
    for (const name of ['bed.m4a','voice.m4a','Anna.png','David.png','Mary.png','A.png','B.png']) {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;
      context.fillText(name,20,50);
      const audio = name.endsWith('m4a');
      const body = audio ? await (await fetch('/'+name)).blob() : await new Promise<Blob>(resolve => canvas.toBlob(b=>resolve(b!)));
      const res = await fetch(api+'/assets/import',{method:'POST',body,headers:{'Content-Type':body.type || 'audio/mp4','X-File-Name':name,'X-Library-Revision':String(fixture.revision)}});
      if(!res.ok) throw Error('Import '+name+' '+res.status);
      const {assets,revision} = await res.json();
      Object.assign(fixture,{assets,revision});
    }
    const find = (name:string):ProductionAsset=>fixture.assets.find((a:ProductionAsset)=>a.name===name);
    track('Anna',find('Anna.png'),0,300);
    track('David',find('David.png'),30,120);
    track('Mary',find('Mary.png'),120,240);
    track('A',find('A.png'),0,120);
    track('B',find('B.png'),120,240);
    track('A2',find('A.png'),240,300);
    track('bed',find('bed.m4a'),0,300);
    track('motion',motion,115,125);
    track('voice',find('voice.m4a'),125,130);
    if (!validPlan(plan,30,fixture.assets)) throw Error('Invalid plan');
    const studio=emptyStudio();
    studio.sequence={...studio.sequence,fps:30,shooting:plan};
    const saved=await fetch(api+'/studio',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({studio,revision:fixture.revision})});
    if(!saved.ok)throw Error('Save failed '+saved.status);
    const data=await (await fetch(api+'/production')).json();
    const root=createRoot(document.getElementById('root')!);
    flushSync(()=>root.render(<SequenceEditor {...fixture} revision={data.revision} startShooting sequence={data.studio.sequence} onChange={()=>{}}/>));
    const input=document.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')!;
    const monitor=document.querySelector<HTMLElement>('[data-testid="shooting-monitor"]')!;
    function seek(t:number){
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,String(t));
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    for(const [time,expected] of [[119,'Anna,David,A'],[120,'Anna,Mary,B'],[240,'Anna,A'],[114,'Anna,David,A']] as const){
      seek(time);
      await wait(300);
      const names=Array.from(monitor.querySelectorAll('img'),el=>el.alt.replace('.png','')).join(',');
      if(names!==expected)throw Error('At '+time+' found '+names);
    }
    const native = (window as any).nativeTest;
    if(!native)document.querySelector<HTMLButtonElement>('[aria-label="Native guides"]')?.click();
    await wait(80);
    document.querySelector<HTMLButtonElement>('[aria-label="Play timeline"]')!.click();
    const started=performance.now();
    const sources=[['bed',find('bed.m4a'),0,300],['motion',motion,115,125],['voice',find('voice.m4a'),125,130]] as const;
    let visibleSamples=0;
    let prev=-1, lastPts=-1, red=0, blue=0, wrong=0;
    const missing:Record<string,number>={};
    while(Number(input.value)<130.2){
      await wait(12);
      if(performance.now()-started>25000 || (performance.now()-started>3500 && Number(input.value)===114))throw Error('Stall at '+input.value+' '+Array.from(monitor.querySelectorAll('video'),v=>[v.currentTime,v.paused,v.readyState,v.dataset.guideStart,v.isConnected]).join(' ')+' '+!!document.querySelector('[aria-label="Pause timeline"]'));
      const t=Number(input.value);
      if(t===prev)continue;
      prev=t;
      m.step='guides '+Math.floor(t);
      if(native){
        const player=monitor.querySelector<HTMLElement>('[data-testid="mac-guide-monitor"]');
        if(!player || monitor.querySelector('video'))throw Error('No native guide at '+t);
        if(t>115.1 && t<124.9 && JSON.parse(player.dataset.rect || '{}').w>0)visibleSamples++;
        if(!player.dataset.sample)continue;
        const [clock,pts,r,g,b]=JSON.parse(player.dataset.sample);
        if(pts===lastPts)continue;
        lastPts=pts;
        if(pts>=115 && pts<125){
          if(pts<120 && r>150 && b<80)red++;
          else if(pts>=120 && b>150 && r<80)blue++;
          else wrong++;
          (samples.motion??=[]).push(Math.round((pts-clock)*1000));
        }
        continue;
      }
      for(const [label,asset,start,end] of sources){
        if(t<start||t>=end)continue;
        const video=Array.from(monitor.querySelectorAll('video')).find(v=>v.getAttribute('src')===asset.url);
        if(!video||video.paused||video.readyState<2||video.seeking){
          missing[label]=(missing[label]||0)+1;
          continue;
        }
        (samples[label]??=[]).push(Math.round((video.currentTime-(t-start))*1000));
      }
    }
    document.querySelector<HTMLButtonElement>('[aria-label="Pause timeline"]')!.click();
    const summary:Record<string,unknown>={missing, elapsedMs:Math.round(performance.now()-started)};
    if(native){
      const assets=new Map<string,ProductionAsset>(fixture.assets.map((a:ProductionAsset)=>[a.id,a]));
      const clips=JSON.parse(guideRecipe(data.studio.sequence.shooting,assets,300,data.studio.sequence.ratio)!);
      Object.assign(summary,{red,blue,wrong,visibleSamples,clips:clips.map(({url,...rest}:any)=>({
        ...rest,file:fixture.assets.find((a:ProductionAsset)=>a.url===url).name
      }))});
    }
    for(const [label] of sources){
      if(native && label!=='motion')continue;
      const a=samples[label]?.map(Math.abs).sort((a,b)=>a-b);
      if(!a?.length)throw Error('No advancing '+label);
      summary[label]={n:a.length,p95Ms:a[Math.ceil(a.length*.95)-1],maxMs:a.at(-1),overOneFrame:a.filter(n=>n>1000/30).length};
    }
    m.summary=summary;
    m.done=true;
  } catch(e){m.error=String(e);}
}
