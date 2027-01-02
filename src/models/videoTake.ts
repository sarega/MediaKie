import type {ProductionLibrary,ProductionSequence} from './assets';
import {editableRows,validExplainerRows,type ExplainerRow} from './explainer';
import {validPresetSpec,type PresetSpec} from './productionScene';
import {validNarrator,type Narrator} from './narration';
import {validProductionDirector,type ProductionDirectorBrief} from './productionDirector';
import {SUPPORTED_FPS} from './timebase';
import {projectFormatError} from './projectFormat';

export type CanvasKind='Explainer Video'|'3D Video';
export type FilmSource={
  format:Pick<ProductionSequence,'fps'|'ratio'|'resolution'|'frameSize'>;
  rows:ExplainerRow[];brief?:ProductionDirectorBrief;narrator?:Narrator;
};
export type TakeDraft={kind:CanvasKind;title:string;prompt:string;answer:string;film?:FilmSource;scene?:PresetSpec};
export type TakeInfo={id:string;session:string;parent?:string;number:number;createdAt:string;title:string;kind:CanvasKind};
export type VideoTake=TakeDraft&TakeInfo;
export function filmFromTimeline(sequence:ProductionSequence):FilmSource{
  const {fps,ratio,resolution,frameSize,explainer}=sequence;
  return {format:{fps,ratio,resolution,frameSize},rows:editableRows(sequence),brief:explainer.director,narrator:explainer.narrator};
}
export function validTake(d:TakeDraft,library:ProductionLibrary){
  if(!d||typeof d.title!=='string'||!d.title.trim()||d.title.length>200||
    typeof d.prompt!=='string'||d.prompt.length>24000||typeof d.answer!=='string'||d.answer.length>6000)return false;
  if(d.kind==='3D Video')return !d.film&&validPresetSpec(d.scene);
  const f=d.film;
  return d.kind==='Explainer Video'&&!d.scene&&f?.format&&
    Object.keys(f).every(k=>['rows','format','brief','narrator'].includes(k))&&
    Object.keys(f.format).every(k=>['fps','resolution','ratio','frameSize'].includes(k))&&
    SUPPORTED_FPS.includes(f.format.fps)&&!projectFormatError(f.format)&&
    (!f.narrator||validNarrator(f.narrator))&&(!f.brief||validProductionDirector(f.brief))&&
    validExplainerRows({rows:f.rows,fps:f.format.fps,completed:[]},new Map(library.assets.map(a=>[a.id,a])));
}
