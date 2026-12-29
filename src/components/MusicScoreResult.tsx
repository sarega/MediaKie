import {ui} from '../i18n';
import React,{useState} from 'react';
import {Download,FileMusic,CheckCircle2} from 'lucide-react';
import {inspectMidi,parseMusicScore,scoreDownloads,type ScoreMidiField} from '../models/music';
import type {GenerationLog} from '../types';

const toFile=(name:string,text:string)=>{
 const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
export function MusicScoreResult({log}:{log:GenerationLog;key?:string}){
 const score=parseMusicScore(log.textResult),downloads=scoreDownloads(log);
 const [abcMode,setAbcMode]=useState<'abc'|'abc_melody'>('abc');
 const [inspected,setInspected]=useState<Partial<Record<ScoreMidiField,{info?:ReturnType<typeof inspectMidi>;error?:string;loading?:boolean}>>>({});
 const check=async(field:ScoreMidiField,url:string)=>{
  setInspected(current=>({...current,[field]:{loading:true}}));
  try{
   const response=await fetch('/api/download?url='+encodeURIComponent(url)+'&filename=inspect.mid');
   if(!response.ok)throw Error('MIDI could not be retrieved. The provider link may have expired.');
   const max=16*1024*1024;
   if(Number(response.headers.get('content-length'))>max)throw Error('MIDI file exceeds the 16 MB inspection limit.');
   const reader=response.body?.getReader();
   let bytes:Uint8Array;
   if(reader){const parts:Uint8Array[]=[];let size=0;for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>max){await reader.cancel();throw Error('MIDI file exceeds the 16 MB inspection limit.');}parts.push(part.value);}bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}}else bytes=new Uint8Array(await response.arrayBuffer());
   const info=inspectMidi(bytes);
   setInspected(current=>({...current,[field]:{info}}));
  }catch(e:any){setInspected(current=>({...current,[field]:{error:e.message||'Unable to inspect MIDI'}}));}
 };
 if(!score)return <pre className="whitespace-pre-wrap break-all p-4 text-sm">{log.textResult}</pre>;
 const abc=abcMode==='abc_melody'&&typeof score.abc_melody==='string'?score.abc_melody:score.abc;
 const summary=[typeof score.duration_sec==='number'&&{label:'Recording',value:score.duration_sec.toFixed(1)+' s'},typeof score.bpm==='number'&&{label:'Tempo estimate',value:score.bpm>0?String(score.bpm)+' BPM':'Not detected'},Array.isArray(score.keys)&&score.keys.length>0&&{label:'Key estimate',value:String(score.keys[0]?.key||'Unknown')},Array.isArray(score.chords)&&{label:'Chord segments',value:String(score.chords.length)}].filter(Boolean) as {label:string;value:string}[];
 return <section className="w-full max-w-4xl self-start space-y-4 overflow-y-auto p-3 sm:p-5">
  <h2 className="flex items-center gap-2 text-lg font-semibold"><FileMusic className="h-5 w-5 text-violet-300"/> {ui('Transcribed score')}</h2>
  {summary.length>0&&<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{summary.map(item=><div key={item.label} className="rounded-lg border border-neutral-800 bg-neutral-900 p-3"><div className="text-xs text-neutral-400">{item.label}</div><div className="mt-1 text-sm font-semibold">{item.value}</div></div>)}</div>}
  <div className="space-y-2"><h3 className="text-sm font-medium text-neutral-200">{ui('MIDI files')}</h3>
   {downloads.length===0&&<p className="text-sm text-amber-300">{ui('The provider returned ABC but no valid MIDI URL.')}</p>}
   {downloads.map(item=>{
    const checkResult=inspected[item.field],info=checkResult?.info;return <div key={item.field} className="rounded-lg border border-neutral-800 bg-neutral-900 p-3">
     <div className="flex flex-wrap items-center gap-2"><div className="min-w-0 flex-1"><div className="text-sm font-medium">{item.label}</div><p className="text-xs text-neutral-400">{item.local?<span className="flex items-center gap-1 text-emerald-300"><CheckCircle2 className="h-3 w-3"/>{ui('Saved in project')}</span>:ui('Temporary provider link')}</p></div><button type="button" disabled={checkResult?.loading} onClick={()=>void check(item.field,item.url)} className="rounded-lg border border-neutral-700 px-3 py-2 text-xs disabled:opacity-50">{checkResult?.loading?ui('Checking…'):ui('Inspect MIDI')}</button><a className="flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs text-white" href={'/api/download?url='+encodeURIComponent(item.url)+'&filename='+item.name}><Download className="h-3.5 w-3.5"/> {ui('Download')}</a></div>
     {info&&<p className="mt-2 text-xs text-neutral-300">{ui('SMF format')} {info.format} · {info.trackCount} {info.trackCount===1?ui('track'):ui('tracks')} · {info.noteOns} {ui('note-on events')}{info.noteOns===0?' ' + ui('(no notes)'):''}</p>}
     {checkResult?.error&&<p role="alert" className="mt-2 text-xs text-amber-300">{checkResult.error}</p>}
    </div>;
   })}
   <p className="text-xs text-neutral-400">{ui('Full MIDI includes model-estimated melody, instruments and chord accompaniment. Vocal melody MIDI may be empty for instrumental recordings. MIDI is an estimate, not a verified note-for-note score.')}</p>
   {log.resultStorageError&&<p role="alert" className="text-xs text-amber-300">{log.resultStorageError}</p>}
  </div>
  <div><div className="mb-2 flex flex-wrap items-center gap-2"><h3 className="mr-auto text-sm font-medium">{ui('ABC notation')}</h3>{typeof score.abc_melody==='string'&&<select aria-label={ui('ABC notation version')} value={abcMode} onChange={e=>setAbcMode(e.target.value as typeof abcMode)} className="rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-xs"><option value="abc">{ui('Full score')}</option><option value="abc_melody">{ui('Melody')}</option></select>}<button className="rounded-lg border border-neutral-700 px-3 py-2 text-xs" onClick={()=>navigator.clipboard?.writeText(abc)}>{ui('Copy ABC')}</button><button className="rounded-lg border border-neutral-700 px-3 py-2 text-xs" onClick={()=>toFile(abcMode==='abc'?'score.abc':'melody.abc',abc)}>{ui('Download ABC')}</button></div>
   <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-neutral-800 bg-neutral-950 p-3 text-sm">{abc}</pre>
  </div>
  {(Array.isArray(score.structures)&&score.structures.length>0)&&<div><h3 className="mb-2 text-sm font-medium">{ui('Estimated structure')}</h3><div className="flex flex-wrap gap-2">{score.structures.filter(s=>typeof s?.structure==='string'&&Number.isFinite(s.start)&&Number.isFinite(s.end)).map((s,i)=><span key={i} className="rounded bg-neutral-800 px-2 py-1 text-xs">{s.structure} · {s.start.toFixed(1)}–{s.end.toFixed(1)} {ui('s')}</span>)}</div><p className="mt-1 text-xs text-neutral-500">{ui('Score-derived times are not audio-aligned timestamps.')}</p></div>}
  {Array.isArray(score.warnings)&&score.warnings.filter(w=>typeof w==='string').map((w,i)=><p key={i} className="text-xs text-amber-300">{w}</p>)}
  <button className="rounded-lg border border-neutral-700 px-3 py-2 text-xs" onClick={()=>toFile('score-result.json',log.textResult||'')}>{ui('Download analysis JSON')}</button>
 </section>;
}
