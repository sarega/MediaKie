import {isDec28Transcription} from './dec28';
import type {AIModel} from '../types';
import type {Workflow} from './workflows';

export type StudioSection = 'image'|'video'|'audio'|'music'|'3d';
export type SavedModelSelection = {modelKey:string;workflow:Workflow};
type StorageLike = Pick<Storage,'getItem'|'setItem'>;

const PREFERENCES_KEY='kie_project_model_preferences';
export const FAVORITES_KEY='kie_favorite_models';
export const modelKey=(model:Pick<AIModel,'category'|'id'>)=>`${model.category}:${model.id}`;
export const sectionForModel=(model:Pick<AIModel,'category'|'musicWorkflow'> & {id?:string}):StudioSection=>model.musicWorkflow||/^ace-music-v1-flash\/(score-transcribe|song-generate)$/.test(model.id||'')?'music':model.category==='image-to-3d'?'3d':(model.category==='text-to-audio'||isDec28Transcription(model.id||''))?'audio':model.category.includes('video')?'video':'image';

const isMusicSelection=(value:SavedModelSelection)=>['text-to-music','score-transcription'].includes(value.workflow)||/^text-to-(?:audio|text):ace-music-v1-flash\//.test(value.modelKey);
const readJson=<T>(storage:StorageLike,key:string,fallback:T):T=>{try{return JSON.parse(storage.getItem(key)||'') as T;}catch{return fallback;}};
export const savedSelection=(storage:StorageLike,projectId:string,section:StudioSection):SavedModelSelection|undefined=>{
 const selections=readJson<Record<string,Partial<Record<StudioSection,SavedModelSelection>>>>(storage,PREFERENCES_KEY,{})[projectId];
 // Old versions stored 3D selections under Image. Read without overwriting other saved preferences.
 const legacy=selections?.image?.modelKey.startsWith('image-to-3d:')?selections.image:undefined;
 const legacyMusic=selections?.audio&&isMusicSelection(selections.audio)?selections.audio:undefined;
 return section==='music'?selections?.music??legacyMusic:section==='audio'&&legacyMusic?undefined:section==='3d'?selections?.['3d']??legacy:section==='image'&&legacy?undefined:selections?.[section];
};
export const rememberSelection=(storage:StorageLike,projectId:string,section:StudioSection,value:SavedModelSelection)=>{const all=readJson<Record<string,Partial<Record<StudioSection,SavedModelSelection>>>>(storage,PREFERENCES_KEY,{});const prior=all[projectId];const legacy=prior?.image?.modelKey.startsWith('image-to-3d:')?prior.image:undefined;const legacyMusic=prior?.audio&&isMusicSelection(prior.audio)?prior.audio:undefined;all[projectId]={...prior,...(legacy&&!prior?.['3d']?{'3d':legacy}:{}),...(legacyMusic&&!prior?.music?{music:legacyMusic}:{}),[section]:value};storage.setItem(PREFERENCES_KEY,JSON.stringify(all));};
export const favoriteModels=(storage:StorageLike)=>new Set(readJson<string[]>(storage,FAVORITES_KEY,[]));
export const toggleFavoriteModel=(storage:StorageLike,key:string)=>{const favorites=favoriteModels(storage);favorites.has(key)?favorites.delete(key):favorites.add(key);storage.setItem(FAVORITES_KEY,JSON.stringify([...favorites]));return favorites;};
