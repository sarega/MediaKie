// Music-specific result processing. Keep audio/song and structured score
// provider categories stable; MIDI files are never treated as audio players.
import type {GenerationLog} from '../types';
export const scoreModelId='ace-music-v1-flash/score-transcribe';
export const scoreMidiFields=['full_mid_url','melody_mid_url'] as const;
export type ScoreMidiField=typeof scoreMidiFields[number];
export type MidiFiles=Partial<Record<ScoreMidiField,string>>;
export const isScoreModel=(id:string)=>id===scoreModelId;
export const isMusicOutputUrl=(url:unknown):url is string=>typeof url==='string'&&(/^https?:\/\/[^\s]+$/i.test(url)||/^\/(library|projects|shared-library)\//.test(url));
export function parseMusicScore(value:unknown):Record<string,any>|undefined{
 try{
  const data=typeof value==='string'?JSON.parse(value):value;
  const score=data?.resultObject;
  return score&&typeof score==='object'&&typeof score.abc==='string'?score:undefined;
 }catch{return undefined;}
}
export async function archiveScoreMidi(textResult:string,prior:MidiFiles|undefined,save:(url:string)=>Promise<string>){
 const result=parseMusicScore(textResult),files:MidiFiles={...prior},failed:ScoreMidiField[]=[];
 for(const field of scoreMidiFields){
  const url=result?.[field];
  if(files[field]&&files[field]!.startsWith('/'))continue;
  if(!isMusicOutputUrl(url)||!/^https?:\/\//i.test(url))continue;
  try{
   const saved=await save(url);
   if(/^\/(library|projects|shared-library)\//.test(saved))files[field]=saved;
   else failed.push(field);
  }catch{failed.push(field);}
 }
 return {scoreFiles:files,mediaUrls:[...new Set(Object.values(files).filter(Boolean))],resultStorageError:failed.length?'One or more MIDI files could not be saved locally. Download the provider links before they expire; a retry does not submit another generation.':undefined};
}
export function scoreDownloads(log:Pick<GenerationLog,'textResult'|'scoreFiles'>){
 const score=parseMusicScore(log.textResult);
 return scoreMidiFields.flatMap(field=>{
  const local=log.scoreFiles?.[field];
  const url=local||score?.[field];
  return isMusicOutputUrl(url)&&(local||/^https?:\/\//i.test(url))?[{field,url,local:Boolean(local),name:field==='full_mid_url'?'full-score.mid':'melody.mid',label:field==='full_mid_url'?'Full MIDI':'Vocal melody MIDI'}]:[];
 });
}
// Validate Standard MIDI File chunks and count note-on events without
// interpreting or reconstructing the composition. A melody-only MIDI may be empty.
export function inspectMidi(bytes:Uint8Array){
 const bad=()=>{throw new Error('Invalid or unsupported Standard MIDI File.');};
 if(bytes.byteLength<14||bytes.byteLength>16*1024*1024)bad();
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const tag=(i:number)=>String.fromCharCode(...bytes.subarray(i,i+4));
 if(tag(0)!=='MThd'||view.getUint32(4)!==6)bad();
 const format=view.getUint16(8),trackCount=view.getUint16(10),division=view.getUint16(12);
 if(format>2||!trackCount||format===0&&trackCount!==1||!division)bad();
 if(division&0x8000){const frame=256-(division>>8);if(![24,25,29,30].includes(frame)||!(division&255))bad();}
 let pos=14,noteOns=0;const tracks:number[]=[];
 for(let t=0;t<trackCount;t++){
  if(pos+8>bytes.length||tag(pos)!=='MTrk')bad();
  const end=pos+8+view.getUint32(pos+4);pos+=8;
  if(end>bytes.length)bad();
  const next=()=>{if(pos>=end)bad();return bytes[pos++];};
  const vlq=()=>{let n=0;for(let i=0;i<4;i++){const b=next();n=(n<<7)|(b&127);if(!(b&128))return n;}return bad() as never;};
  let status=0,notes=0,eot=false;
  while(pos<end){
   vlq();let b=next(),first:number|undefined;
   if(b<128){if(status<0x80||status>=0xf0)bad();first=b;b=status;}
   if(b===0xff){status=0;const type=next(),length=vlq();if(pos+length>end)bad();pos+=length;if(type===0x2f){if(length!==0||pos!==end)bad();eot=true;break;}}
   else if(b===0xf0||b===0xf7){status=0;const length=vlq();if(pos+length>end)bad();pos+=length;}
   else if(b>=0x80&&b<=0xef){
    status=b;const cmd=b&0xf0,a=first??next();if(a>=128)bad();
    if(cmd!==0xc0&&cmd!==0xd0){const v=next();if(v>=128)bad();if(cmd===0x90&&v>0)notes++;}
   }else bad();
  }
  if(!eot||pos!==end)bad();tracks.push(notes);noteOns+=notes;
 }
 if(pos!==bytes.length)bad();
 return {format,trackCount,division,noteOns,tracks};
}
