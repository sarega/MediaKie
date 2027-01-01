import type {ProductionAsset} from './assets';
import {artKinds,characterParts,hybridTasks,lookFields,scopes,type HybridProduction,type HybridTicket} from './hybridData';
import {SUPPORTED_FPS} from './timebase';

const string=(s:unknown,max=4000):s is string=>typeof s==='string'&&s.length<=max;
const id=(s:unknown)=>string(s,200)&&!!s.trim()&&!/[\x00-\x1f]/.test(s);
const optional=(s:unknown)=>s===undefined||id(s);
const frame=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=86400*60;
const range=(r:unknown)=>Array.isArray(r)&&r.length===2&&r.every(frame)&&r[1]>r[0];
const plain=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v);
const anchor=(v:any)=>v&&id(v.cueId)&&id(v.cueAssetId)&&Number.isFinite(v.cueTime)&&v.cueTime>=0&&
  Number.isFinite(v.cueRate)&&v.cueRate>0&&Number.isFinite(v.cueStart)&&v.cueStart>=0;
const dates=(v:any)=>id(v.id)&&string(v.createdAt,64)&&Number.isFinite(Date.parse(v.createdAt));
const named=(v:any)=>dates(v)&&id(v.series)&&frame(v.version)&&v.version>0&&string(v.name,180)&&v.name.trim();
const fields=(v:any,names:readonly string[],test:(s:any)=>boolean)=>plain(v)&&
  Object.entries(v).every(([key,s])=>names.includes(key)&&test(s));
const list=(values:unknown,test:(s:any)=>boolean,limit=80)=>Array.isArray(values)&&values.length<=limit&&values.every(test);
export function validHybridTicket(v:HybridTicket){
  return !!v&&id(v.owner)&&(v.kind==='build'?characterParts.includes(v.part):
    ['frame','clip'].includes(v.kind)&&optional(v.trialId)&&optional(v.stillId));
}
export function validHybrid(h:HybridProduction,assets:ProductionAsset[]){
  if(!h||h.version!==1)return false;
  const media=new Map(assets.map(a=>[a.id,a]));
  const picture=(v:string)=>media.get(v)?.kind==='image';
  const video=(v:string)=>media.get(v)?.kind==='video';
  const ids=new Set<string>();
  const versions=new Set<string>();
  for(const key of ['art','looks','builds','shots','trials','decisions','placements','cues'] as const){
    if(!Array.isArray(h[key])||h[key].length>3000)return false;
    for(const v of h[key]){
      if(!v||!id(v.id)||ids.has(v.id))return false;
      ids.add(v.id);
      if('version' in v){
        const key=v.series+'@'+v.version;
        if(!named(v)||versions.has(key))return false;
        versions.add(key);
      }
    }
  }
  if(!h.art.every(a=>named(a)&&artKinds.includes(a.kind)&&string(a.note)&&
    plain(a.files)&&Object.entries(a.files).every(([k,v])=>characterParts.includes(k as any)&&(k==='turn'?video(v):picture(v)))&&
    (a.kind==='actor'||Object.keys(a.files).length>0)&&list(a.generated,k=>characterParts.includes(k)&&!!a.files[k],5)&&
    optional(a.buildId)&&optional(a.from)&&(a.angles===undefined||list(a.angles,picture,12))&&(a.kind!=='actor'||a.grants&&
      [a.grants.image,a.grants.voice,a.grants.performance].every(b=>typeof b==='boolean'))))return false;
  if(!h.looks.every(l=>named(l)&&l.scope&&scopes.includes(l.scope.kind)&&
    (l.scope.kind==='project'||id(l.scope.sequenceId))&&(l.scope.kind!=='scene'||id(l.scope.sceneId))&&
    (l.scope.kind!=='shot'||id(l.scope.shotId))&&(l.scope.kind!=='range'||range(l.scope.range)&&SUPPORTED_FPS.includes(l.scope.fps))&&
    fields(l.values,lookFields,s=>string(s,1000))&&(l.images===undefined||list(l.images,picture,12))))return false;
  if(!h.builds.every(b=>dates(b)&&id(b.series)&&string(b.name,180)&&!!b.name.trim()&&string(b.description)&&
    (b.baseId?picture(b.baseId):!!b.description.trim())&&id(b.imageModel)&&id(b.textModel)&&id(b.turnModel)))return false;
  const art=new Map(h.art.map(a=>[a.id,a.kind]));
  const looks=new Set(h.looks.map(l=>l.id));
  if(!h.shots.every(s=>named(s)&&id(s.sequenceId)&&optional(s.sceneId)&&optional(s.shotId)&&range(s.range)&&SUPPORTED_FPS.includes(s.fps)&&
    ['keep','replace','ai','location'].includes(s.intent)&&hybridTasks.includes(s.task)&&
    (s.intent==='ai'?s.source===undefined:!!s.source&&video(s.source.assetId)&&Number.isFinite(s.source.sourceIn)&&s.source.sourceIn>=0&&s.source.duration>0&&
      Number.isFinite(s.source.duration)&&s.source.duration<=86400&&optional(s.source.takeId)&&
      (s.source.cueId===undefined||anchor(s.source)))&&
    (s.includeTurn===undefined||typeof s.includeTurn==='boolean')&&
    (s.compositionId===undefined||s.intent==='ai'&&picture(s.compositionId))&&
    (s.characterView===undefined||['base','face','body'].includes(s.characterView))&&
    (!s.characterView&&!s.includeTurn||h.art.some(a=>a.id===s.character&&(!s.characterView||a.files[s.characterView])&&(!s.includeTurn||a.files.turn)))&&
    artKinds.every(k=>s[k]===undefined||art.get(s[k])===k)&&(!s.environmentView||picture(s.environmentView))&&
    string(s.subject,500)&&string(s.protect,1000)&&
    [s.crowd,s.occlusion,s.reidentified,s.useTracks,s.frameOnly].every(v=>typeof v==='boolean')&&
    fields(s.performance,['pose','expression','hands','camera'],v=>string(v,800))&&string(s.direction)&&
    s.look&&fields(s.look.values,lookFields,v=>string(v,1000))&&fields(s.look.origins,[...lookFields,'images'],v=>looks.has(v))&&
    list(s.look.images,picture,12)&&list(s.look.ids,v=>looks.has(v),7)&&id(s.model)&&id(s.resolution)&&optional(s.audioId)&&frame(s.frameAt)&&
    s.frameAt<s.range[1]-s.range[0]&&(!s.stillId||picture(s.stillId))&&(s.sourceReviewed===undefined||typeof s.sourceReviewed==='boolean')))return false;
  const shots=new Set(h.shots.map(v=>v.id));
  const decisions=new Set(h.decisions.map(v=>v.id));
  return h.trials.every(t=>dates(t)&&shots.has(t.shot)&&(!t.stillId||picture(t.stillId))&&picture(t.approvedId)&&optional(t.requestId))&&
    h.decisions.every(d=>dates(d)&&shots.has(d.shot)&&video(d.assetId)&&optional(d.requestId)&&
      (d.sourceIn===undefined||Number.isFinite(d.sourceIn)&&d.sourceIn>=0)&&
      (!d.trialId||h.trials.some(t=>t.shot===d.shot&&t.id===d.trialId))&&
      ['live','converted','ai'].includes(d.source)&&['selected','rejected'].includes(d.status)&&string(d.note)&&list(d.checks,v=>string(v,80),12))&&
    h.placements.every(p=>dates(p)&&decisions.has(p.decisionId)&&id(p.clipId)&&id(p.sequenceId)&&video(p.originalAssetId))&&
    h.cues.every(c=>id(c.sequenceId)&&id(c.audioId)&&frame(c.from)&&frame(c.to)&&c.from<c.to&&SUPPORTED_FPS.includes(c.fps)&&
      anchor(c.anchor)&&c.audioId===c.anchor.cueId&&
      ['solo','duet','dialogue','instrumental'].includes(c.part)&&string(c.singer,180)&&string(c.character,180)&&typeof c.offscreen==='boolean');
}
