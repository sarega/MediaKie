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
    const fps: 24 | 25 | 30 = (window as any).guideFps || 30;
    const motion = fixture.assets[0];
    const plan = emptyPlan(fps);
    function track(label: string, asset: ProductionAsset, from: number, to: number) {
      plan.tracks.push({ id: label, label, role: 'Other', color: '#abcdef', mute: false, solo: false, locked: false,
        regions: [{ id: 'r'+label, kind: 'media', assetIds: [asset.id], inFrame: from*fps, outFrame: to*fps,
          sourceIn: 0, sourceDuration: asset.metadata.duration, usage: 'preview' }] });
    }
    const overlapping = !!(window as any).overlappingGuides;
    const three = overlapping && (window as any).guideVideos===3;
    const imports = ['bed.m4a','voice.m4a','Anna.png','David.png','Mary.png','A.png','B.png'];
    if (overlapping) imports.push('overlap.mp4');
    for (const name of imports) {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;
      context.fillText(name,20,50);
      const audio = name.endsWith('m4a');
      const body = audio || name.endsWith('.mp4') || (window as any).sceneMaterial ? await (await fetch('/'+name)).blob() : await new Promise<Blob>(resolve => canvas.toBlob(b=>resolve(b!)));
      const res = await fetch(api+'/assets/import',{method:'POST',body,headers:{'Content-Type':body.type || 'audio/mp4','X-File-Name':name,'X-Library-Revision':String(fixture.revision)}});
      if(!res.ok) throw Error('Import '+name+' '+res.status+' '+(await res.text()).slice(0,140));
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
    if (overlapping) track('overlap',find('overlap.mp4'),118,123);
    if (three) {
      track('third',find('overlap.mp4'),119,121);
      const region=plan.tracks.at(-1)!.regions[0];
      if(region.kind==='media')region.sourceIn=2;
    }
    if (!validPlan(plan,fps,fixture.assets)) throw Error('Invalid plan');
    const studio=emptyStudio();
    studio.sequence={...studio.sequence,fps,shooting:plan};
    const saved=await fetch(api+'/studio',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({studio,revision:fixture.revision})});
    if(!saved.ok)throw Error('Save failed '+saved.status);
    const data=await (await fetch(api+'/production')).json();
    const root=createRoot(document.getElementById('root')!);
    function render(sequence: typeof data.studio.sequence) {
      root.render(<SequenceEditor {...fixture} revision={data.revision} startShooting sequence={sequence} onChange={render}/>);
    }
    flushSync(()=>render(data.studio.sequence));
    let input=document.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')!;
    let monitor=document.querySelector<HTMLElement>('[data-testid="shooting-monitor"]')!;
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
    if ((window as any).sceneMaterial) {
      const mode = (label:string)=>Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.trim()===label);
      mode('Editing')!.click();
      await wait(200);
      if (document.querySelector('[data-testid="shooting-monitor"]')) throw Error('Editing switch failed');
      mode('Shooting')!.click();
      await wait(200);
      const restored=document.querySelector('[data-testid="shooting-monitor"]');
      if (!restored || Array.from(restored.querySelectorAll('img'),el=>el.alt.replace('.png','')).join(',')!=='Anna,David,A')
        throw Error('Shooting references changed after switching mode');
      // Switching modes remounts the guide monitor, but keeps the timeline.
      monitor=restored as HTMLElement;
      input=document.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')!;
      if(Number(input.value)!==114) throw Error('Mode switch moved the playhead');
    }
    const full = (window as any).fullGuides;
    if(full){
      seek(0);
      await wait(350);
      if(Number(input.value)!==0)throw Error('Did not rewind');
    }
    const native = (window as any).nativeTest;
    if(!native)document.querySelector<HTMLButtonElement>('[aria-label="Native guides"]')?.click();
    await wait(80);
    document.querySelector<HTMLButtonElement>('[aria-label="Play timeline"]')!.click();
    const started=performance.now();
    const sources: [string, ProductionAsset, number, number][] = [['bed',find('bed.m4a'),0,300],['motion',motion,115,125],['voice',find('voice.m4a'),125,130]];
    if (overlapping) sources.push(['overlap',find('overlap.mp4'),118,123]);
    if (three) sources.push(['third',find('overlap.mp4'),119,121]);
    const frameErrors: {guide:string;pts:number;actual:number;expected:number}[]=[];
    let overlapObservations = 0;
    const advancing = new Map<string,number>();
    let visibleSamples=0;
    let prev=-1, lastPts=-1, red=0, blue=0, wrong=0;
    const missing:Record<string,number>={};
    const transitions: {t:number;names:string;elapsedMs:number}[]=[];
    let observations=0, maxGapFrames=0, unloaded=0, previousNames='', progress=started;
    while(Number(input.value)<(full?300:130.2)){
      await wait(12);
      if(performance.now()-progress>4000 || performance.now()-started>(full?325000:25000) || (!full && performance.now()-started>3500 && Number(input.value)===114))throw Error('Stall at '+input.value+' '+Array.from(monitor.querySelectorAll('video'),v=>[v.currentTime,v.paused,v.readyState,v.dataset.guideStart,v.isConnected]).join(' ')+' '+!!document.querySelector('[aria-label="Pause timeline"]'));
      const t=Number(input.value);
      if(t===prev)continue;
      progress=performance.now();
      if(full){
        if(t<prev)throw Error('Playhead reversed at '+t);
        if(prev>=0)maxGapFrames=Math.max(maxGapFrames,Math.round((t-prev)*fps));
        if(t>=300)break;
        const expected=t<30||t>=240?'Anna,A':t<120?'Anna,David,A':'Anna,Mary,B';
        const images=Array.from(monitor.querySelectorAll('img'));
        const names=images.map(el=>el.alt.replace('.png','')).join(',');
        if(names!==expected)throw Error('Wrong references '+names+' at '+t);
        if(images.some(el=>!el.complete||!el.naturalWidth))unloaded++;
        if(names!==previousNames)transitions.push({t,names,elapsedMs:Math.round(progress-started)});
        previousNames=names;
        observations++;
      }
      prev=t;
      m.step='guides '+Math.floor(t);
      if(native){
        const player=monitor.querySelector<HTMLElement>('[data-testid="mac-guide-monitor"]');
        if(!player || monitor.querySelector('video'))throw Error('No native guide at '+t);
        if(t>115.1 && t<124.9 && JSON.parse(player.dataset.rect || '{}').w>0)visibleSamples++;
        if(overlapping) {
          if(!player.dataset.tileSample) continue;
          const [clock,pts,...tiles]=JSON.parse(player.dataset.tileSample);
          if (pts===lastPts) continue;
          lastPts=pts;
          const lag=Math.round((pts-clock)*1000);
          const expectedSlots=[{name:'motion',start:115,end:125,source:0,rate:30},
            {name:'overlap',start:118,end:123,source:0,rate:25},
            ...(three?[{name:'third',start:119,end:121,source:2,rate:25}]:[])];
          let simultaneous=0;
          for (const [slot,{name,start,end,source,rate}] of expectedSlots.entries()) {
            const [r,g,b,lo,hi]=tiles.slice(slot*5,slot*5+5);
            if(pts<start-1e-6 || pts>=end-1e-6) {
              if(pts>=115 && pts<125 && Math.max(r,g,b)>15)wrong++;
              continue;
            }
            const target=(pts-start+source)*rate;
            const actual=lo+256*hi;
            const expected=Math.floor(target+1e-6);
            // Mixed-rate decoder may select an adjacent source sample. A full
            // source frame of additional error is never accepted for 30 fps.
            if(Math.abs(actual-expected)>(rate===fps?0:1)) frameErrors.push({guide:name,pts,actual,expected});
            if(name==='motion') {
              if(pts<120-1e-6 && r>150 && b<80)red++;
              else if(pts>=120-1e-6 && b>150 && r<80)blue++;
              else wrong++;
            } else if(g<150 || b>80)wrong++;
            (samples[name]??=[]).push(lag);
            simultaneous++;
          }
          if(simultaneous>=2)overlapObservations++;
          continue;
        }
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
      if (overlapping && monitor.querySelector('[data-testid="mac-guide-monitor"]'))
        throw Error('Overlapping guides unexpectedly use the single native surface');
      let simultaneous = 0;
      for(const [label,asset,start,end] of sources){
        if(t<start||t>=end)continue;
        const video=Array.from(monitor.querySelectorAll('video')).find(v=>v.getAttribute('src')===asset.url);
        if(!video||video.paused||video.readyState<2||video.seeking){
          missing[label]=(missing[label]||0)+1;
          continue;
        }
        (samples[label]??=[]).push(Math.round((video.currentTime-(t-start))*1000));
        if (overlapping && (label==='motion' || label==='overlap') && t>=118.5 && t<122.5) {
          if (video.currentTime > (advancing.get(label) ?? -1)) simultaneous++;
          advancing.set(label,video.currentTime);
        }
      }
      if (simultaneous===2) overlapObservations++;
    }
    if(!full)document.querySelector<HTMLButtonElement>('[aria-label="Pause timeline"]')!.click();
    const summary:Record<string,unknown>={fps, missing, elapsedMs:Math.round(performance.now()-started)};
    if((window as any).sceneMaterial) summary.modeRoundTrip=true;
    if(overlapping) Object.assign(summary,{overlapObservations,frameErrors,videoCount:three?3:2});
    if(native){
      const assets=new Map<string,ProductionAsset>(fixture.assets.map((a:ProductionAsset)=>[a.id,a]));
      const clips=JSON.parse(guideRecipe(data.studio.sequence.shooting,assets,data.studio.sequence.ratio)!.json);
      Object.assign(summary,{red,blue,wrong,visibleSamples,clips:clips.map(({url,...rest}:any)=>({
        ...rest,file:fixture.assets.find((a:ProductionAsset)=>a.url===url).name
      }))});
    }
    for(const [label] of sources){
      if(native && label!=='motion' && !(overlapping && (label==='overlap'||label==='third')))continue;
      const a=samples[label]?.map(Math.abs).sort((a,b)=>a-b);
      if(!a?.length)throw Error('No advancing '+label);
      summary[label]={n:a.length,p95Ms:a[Math.ceil(a.length*.95)-1],maxMs:a.at(-1),overOneFrame:a.filter(n=>n>1000/fps).length};
    }
    if(full){
      await wait(200);
      if(transitions.length!==4||Number(input.value)!==300||!document.querySelector('[aria-label="Play timeline"]'))throw Error('Incomplete session');
      Object.assign(summary,{transitions,observations,maxGapFrames,unloaded,stoppedAt:Number(input.value)});
    }else if(native){
      const player=()=>monitor.querySelector<HTMLElement>('[data-testid="mac-guide-monitor"]');
      const click=async (label:string)=>{
        const button=document.querySelector<HTMLButtonElement>('button[aria-label="'+label+'"]');
        if(!button||button.disabled)throw Error('Missing '+label);
        button.click();
        await wait(100);
      };
      async function advance(to:number,nativeUntil=Infinity){
        const until=performance.now()+3000;
        let last=Number(input.value);
        while(last<to){
          await wait(20);
          if((Number(input.value)<nativeUntil && !player()) || Number(input.value)<last || performance.now()>until)throw Error('Native transport failed '+m.step+' '+input.value);
          last=Number(input.value);
        }
        return last;
      }
      m.step='pause and resume';
      await wait(150);
      const paused=Number(input.value);
      await wait(300);
      if(player()||paused!==Number(input.value))throw Error('Pause did not hold');
      await click('Play timeline');
      summary.resume=await advance(paused+.3);
      await click('Pause timeline');
      seek(118);
      await wait(250);
      await click('Play timeline');
      await advance(118.3);
      const original=player();
      for(const muted of [true,false]){
        m.step='monitor mute '+muted;
        const before=Number(input.value);
        await click('Monitor mute');
        await advance(before+.3);
        if(player()!==original||player()?.dataset.muted!==String(muted))throw Error('Mute state mismatch');
      }
      summary.monitorMuteRoundTrip=true;
      if(overlapping) {
        await click('Pause timeline');
        seek(119);
        const pausedSources:Array<[string,number]>=[['motion',4],['overlap',1],...(three?[['third',2] as [string,number]]:[])];
        const deadline=performance.now()+4000;
        for(const [guide,expected] of pausedSources) {
          while(true) {
            const v=monitor.querySelector<HTMLVideoElement>(`[data-reference-region="r${guide}"] video`);
            if(v && v.paused && !v.seeking && v.readyState>=2 && Math.abs(v.currentTime-expected)<.001)break;
            if(performance.now()>deadline)throw Error('Paused guide frame unavailable '+guide);
            await wait(25);
          }
        }
        summary.overlapPausedSeek=true;
        await click('Play timeline');
        await advance(119.3);
        if(!monitor.querySelector(`[data-guide-tiles="${three?3:2}"]`))throw Error('Missing tiled surface after seek');
        document.querySelector<HTMLButtonElement>('button[title="overlap"]')!.click();
        await wait(120);
        await click('Mute reference');
        await advance(Number(input.value)+.4);
        if(three ? !monitor.querySelector('[data-guide-tiles="2"]') : monitor.querySelector('[data-guide-tiles]'))throw Error('Muted video still occupies tile');
        await click('Mute reference');
        await advance(Number(input.value)+.4);
        if(!monitor.querySelector(`[data-guide-tiles="${three?3:2}"]`))throw Error('Unmuted video tile missing');
        await click('Pause timeline');
        summary.overlapMuteRoundTrip=true;
        seek(119);
        await wait(200);
        await click('Solo reference');
        await click('Play timeline');
        await advance(119.4);
        if(monitor.querySelector('[data-guide-tiles]') || monitor.querySelector('img') || !monitor.querySelector('[data-native-guide]'))
          throw Error('Solo did not isolate the selected guide');
        await click('Pause timeline');
        await click('Solo reference');
        summary.overlapSoloRoundTrip=true;
      } else {
        m.step='track mute';
        document.querySelector<HTMLButtonElement>('button[title="motion"]')!.click();
        await wait(120);
        await click('Mute reference');
        summary.audioOnly=await advance(Number(input.value)+.5);
        if(monitor.querySelector('[data-native-guide]'))throw Error('Motion remained after mute');
        await click('Mute reference');
        await advance(Number(input.value)+.4);
        if(!monitor.querySelector('[data-native-guide]'))throw Error('Motion not restored');
        await click('Pause timeline');
        seek(124.5);
        await wait(200);
        m.step='solo motion and tail';
        await click('Solo reference');
        await click('Play timeline');
        await advance(124.8);
        if(monitor.querySelector('img')||!monitor.querySelector('[data-native-guide]'))throw Error('Invalid solo');
        summary.soloTail=await advance(125.5,125);
        if(player())throw Error("Native player retained in empty tail");
        await click('Pause timeline');
        seek(299.5);
        await wait(200);
        m.step='automatic end';
        await click('Play timeline');
        await advance(299.7,125);
        await wait(900);
        if(player()||Number(input.value)!==300||!document.querySelector('[aria-label="Play timeline"]'))throw Error('End failed '+input.value);
        summary.stoppedAt=Number(input.value);
      }
    }
    m.summary=summary;
    m.done=true;
  } catch(e){m.error=String(e);}
}
