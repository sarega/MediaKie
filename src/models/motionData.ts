import type {ProductionAsset,ProductionStudio} from './assets';
import type {MotionCue,MotionSource} from './motion';

export const dataKinds=['steps','bars','diagram'] as const;
export type DataKind=typeof dataKinds[number];
export type MotionRow={label:string;value:number|null};
export type MotionData={rows:MotionRow[];unit:string;source:string};
export type MotionImage={assetId:string;name:string};
export const MAX_ROWS=6;
export const isData=(kind:string):kind is DataKind=>(dataKinds as readonly string[]).includes(kind);
export const fields=(o:any,names:string[])=>o&&typeof o==='object'&&!Array.isArray(o)&&
  Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k));
export const integer=(v:any,lo:number,hi:number)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
export const line=(v:any,max:number)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
export const identifier=(v:any)=>line(v,200)&&!!v.trim();
const numeric=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=999999999&&
  /^-?\d+(?:\.\d{1,4})?$/.test(String(v));

export function exampleData(kind:DataKind,thai=false):MotionData{
  const bars=kind==='bars';
  const names=bars?['A','B','C']:thai?['เตรียม','สร้าง','ตรวจ']:['Prepare','Create','Review'];
  return {unit:bars?'%':'',source:bars?(thai?'ตัวอย่าง':'Example'):'',
    rows:names.map((label,i)=>({label,value:bars?[24,62,38][i]:null}))};
}

export function dataIssue(kind:string,d:any){
  if(!isData(kind))return d===undefined?'':'Unexpected table.';
  if(!fields(d,['rows','unit','source'])||!Array.isArray(d.rows)||d.rows.length<2||d.rows.length>MAX_ROWS)
    return 'Use 2–6 rows.';
  const bars=kind==='bars';
  if(!line(d.unit,12)||(!bars&&d.unit)||bars&&!d.unit.trim())return 'Enter one unit for all values.';
  if(!line(d.source,80)||bars&&!d.source.trim())return 'Add the data source.';
  for(const r of d.rows){
    if(!fields(r,['label','value'])||!line(r.label,48)||!r.label.trim())return 'Check row labels.';
    if(bars?!numeric(r.value):r.value!==null)return 'Enter numbers with up to four decimals.';
  }
  return '';
}
export function validImage(v:any):v is MotionImage{
  return fields(v,['assetId','name'])&&identifier(v.assetId)&&line(v.name,200)&&!!v.name.trim();
}

// Clipboard data stays local. A third column can repeat the same unit. Never
// accept a partial read, guess a missing value, or turn an empty cell into zero.
export function parseMotionRows(input:string,kind:DataKind,previous:MotionData):MotionData{
  if(!input.trim()||input.length>4096)throw Error('Use 2–6 rows.');
  const lines=input.replace(/\r/g,'').replace(/\n+$/,'').split('\n');
  const units=new Set<string>();
  const bars=kind==='bars';
  const rows=lines.map(line=>{
    const parts=(bars?line.split(line.includes('\t')?'\t':','):[line]).map(v=>v.trim());
    if(bars&&(parts.length<2||parts.length>3||!/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(parts[1])))
      throw Error('Paste a label and a number on each line.');
    if(parts[2])units.add(parts[2]);
    return {label:parts[0],value:bars?Number(parts[1]):null};
  });
  if(units.size>1)throw Error('Enter one unit for all values.');
  const data={...previous,rows,unit:bars?[...units][0]||previous.unit:''};
  const issue=dataIssue(kind,{...data,unit:bars?data.unit||'1':'',source:data.source||'1'});
  if(issue)throw Error(issue);
  return data;
}

export function motionImages(studio:ProductionStudio|undefined,assets:ProductionAsset[],shotId?:string){
  const shot=studio?.shots.find(s=>s.id===shotId);
  const sheets=new Set([...(shot?.inheritReferences===false?[]:studio?.defaultReferenceSheetIds??[]),...shot?.referenceSheetIds??[]]);
  const refs=new Set([...(shot?.referenceAssetIds??[]),...(shot?.inheritReferences===false?[]:studio?.defaultReferenceAssetIds??[]),
    ...(studio?.referenceSheets??[]).filter(s=>sheets.has(s.id)).flatMap(s=>s.assetIds)]);
  return assets.filter(a=>a.kind==='image').sort((a,b)=>Number(refs.has(b.id))-Number(refs.has(a.id)));
}

export function motionRevisions(source?:MotionSource){
  return source?[source,...source.history].flatMap(r=>r.cues):[];
}
export function cueAssetIds(cues:MotionCue[]){
  return cues.flatMap(c=>[c.image?.assetId,c.sync?.voice?.assetId].filter(Boolean));
}
export function explainerAssetIds(plan?:import('./explainer').ExplainerPlan):string[]{
  return (plan?.rows??[]).flatMap(row=>[
    ...(row.picture.kind==='media'?[row.picture.assetId]:[]),...(row.voice?[row.voice.assetId]:[]),...cueAssetIds(row.cues),
  ]);
}
export function motionAssetIds(source?:MotionSource):string[]{
  return cueAssetIds(motionRevisions(source));
}
export function validMotionMedia(cues:MotionCue[],assets:Map<string,ProductionAsset>){
  return cues.every(c=>(!c.image||assets.get(c.image.assetId)?.kind==='image')&&
    (!c.sync?.voice||['audio','video'].includes(assets.get(c.sync.voice.assetId)?.kind)));
}
