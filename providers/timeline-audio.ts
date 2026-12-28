import {combineStrips,gainAt} from '../src/models/audioEdit';
import type {SequenceClip,TrackState} from '../src/models/assets';
import {envelope} from './automation-expression';
import path from 'node:path';
import type {ProductionSequence, SequenceAudio, AudioEqPreset} from '../src/models/assets';
import {clipSpeed} from '../src/models/sequence';
import {audioBus,audible,audioTrackKey} from '../src/models/sessionPlayback';
import {sample,type Span} from '../src/models/productionSession';
import {tempoAndPitch} from './tempo';

type Input = {args:string[]; filter:string};
type Overlay = {file:string; offset:number; volume:number};
const format='aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';
const delay=(offset:number)=>offset>0?`,adelay=${Math.round(offset*48000)}S:all=1`:'';
export function panFilter(value=0){
  const p=value/100;
  return p?`,aformat=channel_layouts=stereo,pan=stereo|c0=${1-Math.max(p,0)}*c0|c1=${1+Math.min(p,0)}*c1`:'';
}
export function audioGain(c:Pick<SequenceClip,'volumeKeys'|'panKeys'|'audioPan'|'clipGainDb'|'mixRamps'|'submix'>,volume:number,strip?:TrackState){
  strip=combineStrips(c.submix,strip);
  const factor=gainAt(c,strip);
  if(!volume||!factor)return 'volume=0';
  if(!c.volumeKeys?.length&&!c.panKeys?.length&&!c.mixRamps?.length)return 'volume='+(volume*factor)+panFilter(c.audioPan)+panFilter(strip?.pan);
  const ramps=(c.mixRamps??[]).map(r=>{
    const t='clip((n-('+r.at+'))/'+r.count+',0,1)';
    const x=r.out?'(1-'+t+')':t;
    return r.curve==='Linear'?x:'sin(PI/2*'+x+')';
  });
  const gain=[envelope(c.volumeKeys,volume),factor,...ramps].join('*'),pan=envelope(c.panKeys,c.audioPan??0);
  return format+",aeval=exprs='val(0)*"+gain+"*(1-max(0,"+pan+"/100))|val(1)*"+gain+"*(1+min(0,"+pan+"/100))':c=stereo"+panFilter(strip?.pan);
}
export const eq=(preset?:AudioEqPreset)=>{
  if(preset==='voice')return 'highpass=f=100,equalizer=f=3000:t=q:w=1.2:g=4,';
  if(preset==='bass')return 'equalizer=f=90:t=q:w=1.0:g=5,';
  if(preset==='radio')return 'highpass=f=350,lowpass=f=3200,';
  return '';
};
export function processedPCM(rate:number,duration:number,pitch:number,preset?:AudioEqPreset){
  // Source crop, rate, EQ and padding are identical in Mac preparation and
  // export. Fades / gain / pan are then applied by each sample mixer.
  return 'aresample=48000,atrim=end_sample='+sample(duration*rate)+',asetpts=PTS-STARTPTS,'+
    tempoAndPitch(rate,pitch)+eq(preset)+'aresample=48000,apad,atrim=end_sample='+sample(duration)+',asetpts=N/SR/TB';
}
export function source(a:SequenceAudio,file:string,strip?:TrackState):Input {
  const sourceSpan=a.end-a.start;
  const speed=clipSpeed(a);
  const outSpan=sourceSpan/speed;
  const pitch=a.pitchSemitones??0;
  const fi=Math.min(outSpan,Math.max(0,a.fadeIn??0)),fo=Math.min(outSpan,Math.max(0,a.fadeOut??0));
  const fades=(fi?`afade=t=in:st=0:d=${fi},`:'')+(fo?`afade=t=out:st=${Math.max(0,outSpan-fo)}:d=${fo},`:'');
  return {args:['-ss',String(a.start),'-protocol_whitelist','file,pipe','-i',file],
    filter:`${processedPCM(speed,outSpan,pitch,a.eqPreset)},${fades}${audioGain(a,a.volumeKeys?.length?1:a.volume,strip)},${format}${delay(a.offset)}`};
}
export function bus(inputs:Input[],args:string[],filters:string[],first:number,name:string){
  const labels=inputs.map(({args:input,filter},i)=>{
    args.push(...input);
    const label=`[${name}${i}]`;
    filters.push(`[${first+i}:a]${filter}${label}`);
    return label;
  });
  const mix=inputs.length===1?'anull':`amix=inputs=${inputs.length}:duration=longest:dropout_transition=0:normalize=0`;
  filters.push(labels.join('')+mix+'['+name+']');
}

// Keep the sidechain and program mix in independent graphs. Neither branch
// can block the other when a voice clip ends before the music or vice versa.
export const sidechain='sidechaincompress=threshold=0.04:ratio=6:attack=40:release=350:level_sc=1:detection=rms:link=average:knee=2.82842712474619';
export function duckArguments(music:Input[],voice:Input[],total:number,file:string){
  const filters:string[]=[],args:string[]=[];
  bus(music,args,filters,0,'music');
  bus(voice,args,filters,music.length,'voice');
  // Terminate after compression. If either input signals EOF on the final
  // packet first, sidechaincompress can otherwise discard the other tail.
  const target=sample(total);
  const feed='apad,atrim=end_sample='+(target+8192)+',asetnsamples=n=1024:p=1,asetpts=N/SR/TB';
  filters.push('[voice]'+feed+'[sc]','[music]'+feed+'[mx]',
    '[mx][sc]'+sidechain+',atrim=end_sample='+target+'[ducked]');
  return [...args,'-filter_complex',filters.join(';'),'-map','[ducked]','-c:a','pcm_f32le',file];
}
export function planTimelineAudio(q:ProductionSequence,files:Map<string,string>,overlays:Overlay[],total:number,temporary:string){
  const tracks=q.audio.filter(a=>audible(a,q)&&a.offset<total);
  const music:Input[]=[],voice:Input[]=[],effects:Input[]=[];
  for(const a of tracks)[effects,music,voice][audioBus(a,q)].push(source(a,files.get(a.assetId)!,q.trackStates?.[audioTrackKey(a)]));
  const duck:string[]=[];
  let inputs=[...music,...voice];
  if(q.audioMix?.duckMusicUnderVoice&&music.length&&voice.length){
    const file=path.join(temporary,'ducked-music.caf');
    duck.push(...duckArguments(music,voice,total,file));
    inputs=[{args:['-i',file],filter:'asetpts=PTS-STARTPTS,'+format},...voice];
  }
  inputs.push(...effects);
  for(const a of overlays)inputs.push({args:['-i',a.file],filter:`asetpts=PTS-STARTPTS,volume=${a.volume},${format}${delay(a.offset)}`});
  const mix:string[]=[];
  const loudness='loudnorm=I=-14:TP=-1.5:LRA=11';
  if(inputs.length){
    const filters:string[]=[];
    bus([{args:[],filter:'asetpts=PTS-STARTPTS,'+format},...inputs],mix,filters,1,'program');
    filters.push('[program]alimiter=limit=0.95:level=false:latency=1'+(q.audioMix?.normalizeLoudness?','+loudness:'')+'[audio]');
    mix.push('-filter_complex',filters.join(';'),'-map','0:v:0','-map','[audio]');
  }else{
    mix.push('-map','0:v:0','-map','1:a:0');
    mix.push('-af','alimiter=limit=0.95:level=false:latency=1'+(q.audioMix?.normalizeLoudness?','+loudness:''));
  }
  return {duck,mix};
}

// No embedded picture tracks or delivery processing in the radio monitor.
// Pad silence at the end of a beat, then crop the mixed performance once.
export function radioArguments(audio:SequenceAudio[],files:Map<string,string>,range:Span,file:string,q?:ProductionSequence){
  const args=['-nostdin','-v','error','-filter_complex_threads','2'];
  const filters:string[]=[];
  bus(audio.map(a=>source(a,files.get(a.assetId)!,q?.trackStates?.[audioTrackKey(a)])),args,filters,0,'scene');
  filters.push('[scene]apad,atrim=start_sample='+range.from+':end_sample='+range.to+',asetpts=PTS-STARTPTS[portion]');
  return [...args,'-filter_complex',filters.join(';'),'-map','[portion]','-ar','48000','-ac','2','-c:a','pcm_s16le',file];
}
