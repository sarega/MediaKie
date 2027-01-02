import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {ProductionSequence} from '../src/models/assets';
import {clipDuration,overlayTrackIndex,sequenceLayout,timelineTotalDuration} from '../src/models/sequence';
import {transparentPicture} from '../src/models/sequence';
import {previewRecipe,sequencePreviewProtocol} from '../src/models/sequencePreview';
import {fpsFfmpegString,fpsRational} from '../src/models/timebase';
import type {createPreviewClipCache} from './preview-cache';
import {renderTitlePng} from './title-renderer';

export type RangeMetrics={
  rangeHits?:number;
  rangeMisses?:number;
  rangeEncodedFrames?:number;
  firstRangeFrame?:number;
  firstRangeMs?:number;
  rangeFallback?:string;
};

// One closed GOP per second. A move changes both the vacated and occupied
// windows. Local source positions allow an identical rippled window to move.
export function previewRanges(q:ProductionSequence,inputs:Record<string,string>,scales:number[],width:number,height:number,stage='composite'){
  const {fps}=q;
  const gop=fpsRational(fps).nominal;
  const recipe=previewRecipe(q);
  const end=Math.round(timelineTotalDuration(q)*fps);
  const layout=sequenceLayout(q.clips,fps);
  const layers=layout.map(({offset,duration,transitionInDuration},i)=>{
    const {volume,audioPan,volumeKeys,panKeys,mixer,pitchSemitones,offset:placement,transitionIn,matchPrevious,...clip}=recipe.clips[i];
    return {start:Math.round(offset*fps),length:Math.round(duration*fps),transition:Math.round(transitionInDuration*fps),
      type:transitionIn?.type,picture:[inputs[clip.assetId],clip,scales[i]]};
  });
  const overlays=(recipe.overlays??[]).map(({volume,audioPan,volumeKeys,panKeys,mixer,pitchSemitones,offset,...clip},i)=>({
    offset,length:clipDuration(q.overlays![i],fps),picture:[inputs[clip.assetId],clip,q.overlays![i].transitionIn],
  }));
  const titles=(recipe.titles??[]).map(({offset,...t})=>({offset,length:t.duration,picture:t}));
  const ranges=[];
  for(let start=0;start<end;start+=gop){
    const stop=Math.min(end,start+gop);
    const base=layers.filter(l=>l.start<stop&&l.start+l.length>start).map(l=>[
      l.start-start,l.picture,l.transition&&l.start+l.transition>start?[l.type,l.transition]:null,
    ]);
    const active=(items:{offset:number;length:number;picture:unknown}[])=>items
      .filter(l=>l.offset*fps<stop&&(l.offset+l.length)*fps>start)
      .map(l=>[l.offset*fps-start,l.picture]);
    const key=createHash('sha256').update(JSON.stringify(['range-v1',stage,sequencePreviewProtocol,width,height,fps,
      stop-start,base,active(overlays),active(titles)])).digest('hex');
    ranges.push({start,stop,key});
  }
  return ranges;
}

type Options={
  q:ProductionSequence; inputs:Record<string,string>; scales:number[]; width:number; height:number;
  dir:string; joined?:string; overlayFiles:string[]; encode:string[]; run:(args:string[])=>Promise<void>;
  cache:ReturnType<typeof createPreviewClipCache>; signal:AbortSignal; playhead:number;
  metrics:RangeMetrics; started:number; progress:(n:number)=>void;
  verify:(file:string,frames:number)=>Promise<void>;
};

// Start a batch at the beginning of any in-flight dissolve so xfade sees
// its original phase. Decode only the clips that feed this batch.
function transitionInputs(o:Options,start:number,stop:number,args:string[],filters:string[]){
  const {fps}=o.q;
  const layout=sequenceLayout(o.q.clips,fps).map((item,i)=>({
    index:i,from:Math.round(item.offset*fps),to:Math.round((item.offset+item.duration)*fps),
    overlap:Math.round(item.transitionInDuration*fps),type:item.clip.transitionIn?.type,
  }));
  let origin=start,end=stop;
  for(const {from,overlap} of layout){
    if(from<start&&start<from+overlap)origin=from;
    if(from<stop&&stop<from+overlap)end=from+overlap;
  }
  let cursor=origin,count=0;
  const append=(source:string,skip:number,length:number,overlap=0,type='crossfade')=>{
    const fpsStr=fpsFfmpegString(fps);
    args.push('-threads','2','-ss',String(skip/fps),'-i',source);
    const id=count++;
    filters.push(`[${id}:v]fps=${fpsStr},trim=end_frame=${length},setpts=PTS-STARTPTS,format=yuv420p[s${id}]`);
    if(id){
      const xfadeType=type==='crossfade'?'fade':type==='zoomblur'?'zoomin':type;
      const join=overlap
        ?`xfade=transition=${xfadeType}:duration=${overlap/fps}:offset=${(cursor-origin-overlap)/fps}`
        :'concat=n=2:v=1:a=0';
      filters.push(`[chain${id-1}][s${id}]${join},fps=${fpsStr}[chain${id}]`);
    }else filters.push('[s0]null[chain0]');
    cursor+=length-overlap;
  };
  for(const item of layout){
    if(item.to<=origin||item.from>=end)continue;
    if(item.from>cursor)append(path.join(o.dir,`gap-in-${item.index}.mp4`),Math.max(0,origin-(layout[item.index-1]?.to??0)),item.from-cursor);
    const from=Math.max(origin,item.from);
    append(path.join(o.dir,`clip-${item.index}.mp4`),(from-item.from),Math.min(end,item.to)-from,cursor-from,item.type);
  }
  if(cursor<end){
    const next=layout.find(l=>l.from>=end)!;
    append(path.join(o.dir,`gap-in-${next.index}.mp4`),(cursor-(layout[next.index-1]?.to??0)),end-cursor);
  }
  filters.push(`[chain${count-1}]trim=start_frame=${start-origin}:end_frame=${stop-origin},setpts=PTS-STARTPTS[v1]`);
}

export async function renderPreviewRanges(o:Options){
  const {q,dir,width,height,metrics,signal}=o;
  const {fps}=q;
  const ranges=previewRanges(q,o.inputs,o.scales,width,height,o.joined?'composite':'transition');
  const focus=Math.max(0,Math.min(ranges.length-1,Math.floor(o.playhead)));
  const order=ranges.map((_,i)=>i).sort((a,b)=>Math.abs(a-focus)-Math.abs(b-focus));
  const prefix=o.joined?'range':'transition';
  const file=(i:number)=>path.join(dir,`${prefix}-${i}.mp4`);
  const ready=new Set<number>();
  const misses:number[]=[];
  metrics.rangeHits=metrics.rangeMisses=metrics.rangeEncodedFrames=0;
  const done=(i:number)=>{
    ready.add(i);
    if(i===focus){
      metrics.firstRangeFrame=ranges[i].start;
      metrics.firstRangeMs=Date.now()-o.started;
    }
    o.progress(ready.size/ranges.length);
  };
  // Resolve the playhead before scanning thousands of files. Hold restored
  // files in the job directory until the final mux, independent of eviction.
  const lookup=async(i:number)=>{
    signal.throwIfAborted();
    if(await o.cache.restore(ranges[i].key,file(i))){metrics.rangeHits++;done(i);}
    else {metrics.rangeMisses++;misses.push(i);}
  };
  const layout=sequenceLayout(q.clips,fps);
  const overlays=[...(q.overlays??[])].sort((a,b)=>overlayTrackIndex(a)-overlayTrackIndex(b));
  const common=['-y','-v','error','-nostdin','-xerror'];
  const pngs=new Set<number>();
  const renderBatch=async(i:number)=>{
    signal.throwIfAborted();
    // Group adjacent misses into a single decode/encode pass, but deliver
    // the playhead window first when seeking into the middle of a cold job.
    let lo=i,hi=i;
    const limit=i===focus?1:60;
    while(lo>0&&!ready.has(lo-1)&&hi-lo+1<limit)lo--;
    while(hi+1<ranges.length&&!ready.has(hi+1)&&hi-lo+1<limit)hi++;
    const start=ranges[lo].start,stop=ranges[hi].stop;
    const frames=stop-start;
    const fpsStr=fpsFfmpegString(fps);
    const gop=fpsRational(fps).nominal;
    const args=[...common,'-filter_complex_threads','2'];
    const filters:string[]=[];
    if(o.joined){
      // As in full compositing, preserve the frame clock across colour
      // metadata changes within the already conformed V1 intermediate.
      args.push('-ss',String(start/fps),'-reinit_filter','0','-i',o.joined);
      filters.push(`[0:v]fps=${fpsStr},setpts=PTS-STARTPTS,format=yuv420p[v1]`);
    }else transitionInputs(o,start,stop,args,filters);
    let base='v1',index=0;
    function layer(source:string,offset:number,length:number,fi=0,fo=0,opacity=1,png=false){
      const from=Math.ceil(offset*fps-1e-7),to=Math.ceil((offset+length)*fps-1e-7);
      if(from>=stop||to<=start)return;
      const skip=Math.max(0,start-from);
      if(png)args.push('-loop','1','-framerate',fpsStr,'-t',String(frames/fps));
      else args.push('-ss',String(skip/fps));
      args.push('-i',source);
      const id=++index;
      const steps=[`fps=${fpsStr}`,`setpts=PTS-STARTPTS+${skip}`,'format=yuva420p'];
      if(fi)steps.push(`fade=t=in:st=0:d=${Math.min(fi,length)}:alpha=1`);
      if(fo)steps.push(`fade=t=out:st=${Math.max(0,length-fo)}:d=${Math.min(fo,length)}:alpha=1`);
      if(opacity<0.999)steps.push(`colorchannelmixer=aa=${opacity}`);
      steps.push(`setpts=PTS+(${from-start})`);
      filters.push(`[${id}:v]${steps.join(',')}[l${id}]`);
      filters.push(`[${base}][l${id}]overlay=eof_action=pass:enable='between(n,${from-start},${to-start-1})'[b${id}]`);
      base='b'+id;
    }
    const under=overlays.some(v=>overlayTrackIndex(v)<0);
    if(under){
      filters.push(`color=black:s=${width}x${height}:r=${fpsStr}:d=${frames/fps}[black]`);
      base='black';
      overlays.forEach((v,j)=>{if(overlayTrackIndex(v)<0)layer(o.overlayFiles[j],v.offset,clipDuration(v,fps),v.fadeIn,v.fadeOut,v.visualKeys?.opacity?.length?1:v.opacity);});
      const visible=layout.filter(l=>!l.clip.disabled&&!transparentPicture(l.clip)&&l.offset*fps<stop&&(l.offset+l.duration)*fps>start)
        .map(l=>`between(n,${Math.round(l.offset*fps)-start},${Math.round((l.offset+l.duration)*fps)-start-1})`);
      filters.push(`[${base}][v1]overlay=eof_action=pass:enable='${visible.join('+')||'0'}'[main]`);
      base='main';
    }
    overlays.forEach((v,j)=>{if(overlayTrackIndex(v)>=0)layer(o.overlayFiles[j],v.offset,clipDuration(v,fps),v.fadeIn,v.fadeOut,v.visualKeys?.opacity?.length?1:v.opacity);});
    for(const [j,t] of (q.titles??[]).entries()){
      if(t.offset*fps>=stop||(t.offset+t.duration)*fps<=start)continue;
      signal.throwIfAborted();
      const png=path.join(dir,`range-title-${j}.png`);
      if(!pngs.has(j)){
        if(!await renderTitlePng(t,width,height,png))throw Error('Title raster unavailable');
        pngs.add(j);
      }
      layer(png,t.offset,t.duration,t.fadeIn,t.fadeOut,1,true);
    }
    await o.run([...args,'-filter_complex',filters.join(';'),'-map',`[${base}]`,'-an','-frames:v',String(frames),
      ...o.encode,'-threads','2','-g',String(gop),'-sc_threshold','0','-f','segment','-segment_time',String(gop/fps),
      '-reset_timestamps','1','-segment_start_number',String(lo),path.join(dir,`${prefix}-%d.mp4`)]);
    metrics.rangeEncodedFrames+=frames;
    for(let j=lo;j<=hi;j++)done(j);
  };
  await lookup(focus);
  if(!ready.has(focus))await renderBatch(focus);
  for(const i of order.slice(1))await lookup(i);
  for(const i of misses)if(!ready.has(i))await renderBatch(i);
  const list=path.join(dir,`${prefix}.txt`),output=path.join(dir,`${prefix}.mp4`);
  await fs.writeFile(list,ranges.map((_,i)=>`file '${prefix}-${i}.mp4'`).join('\n'));
  await o.run([...common,'-f','concat','-safe','1','-i',list,'-map','0:v','-c','copy',output]);
  await o.verify(output,ranges.at(-1)!.stop);
  for(const i of misses){
    signal.throwIfAborted();
    await o.cache.remember(ranges[i].key,file(i)).catch(()=>{});
  }
  return output;
}
