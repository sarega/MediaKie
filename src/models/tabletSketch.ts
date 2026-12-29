import {DESIGN_HEIGHT,DESIGN_WIDTH,MAX_POINTS,MAX_STROKES,type DesignStroke} from './workshopDesign';
export type SketchBatch={id:string;strokes:DesignStroke[]};
export type TabletSession={id:string;url:string;host:string;expires:number;match?:string;approved:boolean;
  pending:SketchBatch[];lastSeen:number;remaining:number};
export const BATCH_MAX=50;
export function normalizeBatch(value:unknown):SketchBatch{
  const b=value as SketchBatch;
  if(!b||typeof b.id!=='string'||!/^[0-9a-f]{32}$/.test(b.id)||!Array.isArray(b.strokes)||
    !b.strokes.length||b.strokes.length>BATCH_MAX)throw Error('Invalid stroke batch.');
  const strokes=b.strokes.map((s):DesignStroke=>{
    if(!s||typeof s.color!=='string'||!/^#[0-9a-f]{6}$/i.test(s.color)||!Number.isInteger(s.size)||
      s.size<1||s.size>80||!Array.isArray(s.points)||s.points.length<2||s.points.length%2||s.points.length>2*MAX_POINTS||
      s.points.some((v,i)=>!Number.isInteger(v)||v<0||v>(i%2?DESIGN_HEIGHT:DESIGN_WIDTH)))throw Error('Invalid stroke batch.');
    return {size:s.size,color:s.color,points:s.points.slice()};
  });
  return {id:b.id,strokes};
}
// An accepted batch is a single undo step. Retrying a lost acknowledgment
// cannot reapply a stroke even after the draft has been saved and reopened.
export function addTabletBatch(strokes:DesignStroke[],entry:SketchBatch):DesignStroke[]{
  const batch=normalizeBatch(entry);
  const seen=new Set(strokes.map(s=>s.tabletId).filter(Boolean));
  const incoming=batch.strokes.map((s,i)=>({...s,tabletId:batch.id+'-'+i}));
  if(incoming.some(s=>seen.has(s.tabletId)))return strokes;
  if(strokes.length+incoming.length>MAX_STROKES)throw Error('Not enough room for this batch. Remove some strokes or start a new draft.');
  return [...strokes,...incoming];
}
