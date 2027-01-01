import type {ProductionAsset, SharedAsset,MediaLocation,SharedLibrary} from './assets';
import type {GenerationLog} from '../types';
import {assetDate,assetFilename} from './librarySort';
import {generationPrompt} from './assetPrompt';

export const sortFields=[
  ['created','Creation time'],['added','Added to project'],['modified','Modified'],['name','Name'],
  ['filename','File name'],['path','Folder path'],['folderDate','Bin creation time'],['type','Media type'],['extension','Extension'],
  ['size','File size'],['duration','Duration'],['resolution','Resolution'],['model','Model'],
  ['usage','Usage'],['prompt','Prompt'],['tags','Tags'],['uses','Project count'],['order','Manual order'],
] as const;
export type PoolSort=typeof sortFields[number][0];
export const groupFields=[['','No grouping'],['path','Folder'],['project','Project'],['type','Media type'],
  ['day','Creation date'],['model','Model'],['usage','Usage']] as const;
export const usageFields=[['','All usage'],['used','In use'],['free','Unused here'],['member','In project'],['missing','Missing media'],
  ['unknown','Usage check incomplete'],['protected','Protected'],['unassigned','No project'],['shared','Multiple projects'],['duplicate','Duplicate content'],['linked','Linked']] as const;
export type Usage=typeof usageFields[number][0];
export const initialPoolView={
  name:'',prompt:'',part:'all',promptPresence:'',tag:'',model:'',start:'',end:'',any:false,
  usage:'' as Usage,group:'' as typeof groupFields[number][0],
  primary:'created' as PoolSort,desc:true,secondary:'name' as PoolSort,secondaryDesc:false,
  list:false,size:208,listSize:48,
};
export type PoolView=typeof initialPoolView;
export function formatPoolBytes(n?:number){
  if(n==null||!Number.isFinite(n)||n<0)return '';
  if(n<1024)return n+' B';
  if(n<1024**2)return (n/1024).toFixed(1)+' KB';
  if(n<1024**3)return (n/1024**2).toFixed(2)+' MB';
  return (n/1024**3).toFixed(2)+' GB';
}
export type PoolFacts={
  folder?:string;folderDate?:string;addedAt?:string;projects?:string[];usage?:Usage;locations?:MediaLocation[];
  log?:GenerationLog;groupLabel?:string;masterId?:string;
};
export type IndexedAsset<T extends ProductionAsset=ProductionAsset>=ReturnType<typeof indexAsset<T>>;
const normalize=(value:string)=>value.normalize('NFC').toLowerCase();
// The general search supports several terms and explicit phrases. Name and
// prompt filters are literal, so "Cam A" cannot match the A inside "Cam B".
const words=(query:string)=>Array.from(normalize(query.trim()).matchAll(/"([^"]+)"|[^\s"]+/gu),m=>m[1]??m[0]);
const phrase=(query:string)=>normalize(query.trim()).replace(/^"(.+)"$/u,'$1');
const contains=(haystack:string,terms:string[])=>terms.every(term=>haystack.includes(term));
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
function localDate(time:number){
  if(!Number.isFinite(time))return '';
  const d=new Date(time);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
export function indexAsset<T extends ProductionAsset>(a:T,facts:PoolFacts={}){
  const {log}=facts;
  const prompt=a.generationPrompt??(log?generationPrompt(log):undefined);
  const original=normalize(prompt?.original||'');
  const submitted=normalize(prompt?.submitted||'');
  const direction=normalize(prompt?.direction||'');
  const prompts=[original,submitted,direction].join(' ').trim();
  const filename=a.originalFilename||assetFilename(a);
  const aliases=(facts.locations??[]).flatMap(x=>[x.name,x.filename]);
  const names=normalize([a.name,filename,assetFilename(a),...aliases].join('\n'));
  const tags=normalize(a.tags.join(' '));
  const model=a.modelName||log?.modelName||'';
  const created=Date.parse(assetDate(a,log));
  const path=facts.folder??'';
  const projects=facts.projects;
  const usage:Usage=facts.usage??(a.keep?'protected':'unknown');
  const values:Record<PoolSort,string|number|undefined>={
    name:a.name,filename,created,modified:Date.parse(a.modifiedAt??''),added:Date.parse(facts.addedAt??a.addedAt??''),folderDate:Date.parse(facts.folderDate??''),model,
    usage,prompt:prompts,tags,order:a.poolOrder,path,type:a.kind,size:a.metadata.bytes,duration:a.metadata.duration,uses:projects?.length,
    resolution:a.metadata.width&&a.metadata.height?a.metadata.width*a.metadata.height:undefined,
    extension:filename.includes('.')?filename.split('.').pop():undefined,
  };
  const text=normalize([names,prompts,model,tags,a.kind,a.source,a.role,path,...(projects??[]),
    (a as unknown as SharedAsset).originProjectName,log?.prompt,log?.enhancedPrompt].join(' '));
  return {asset:a,groupLabel:facts.groupLabel,masterId:facts.masterId??a.id,original,submitted,direction,prompts,model:normalize(model),names,tags,values,text,day:localDate(created),usage,projects};
}
const missing=(value:unknown)=>value==null||value===''||typeof value==='number'&&!Number.isFinite(value);
const compare=(a:string|number,b:string|number,desc:boolean)=>{
  if(missing(a)||missing(b))return Number(missing(a))-Number(missing(b));
  return (desc?-1:1)*(typeof a==='number'&&typeof b==='number'?a-b:collator.compare(String(a),String(b)));
};
export function filterPool<T extends ProductionAsset>(rows:IndexedAsset<T>[],search:string,view:PoolView,scope:(a:T)=>boolean=()=>true){
  const terms=words(search),name=phrase(view.name),prompt=phrase(view.prompt),model=words(view.model),tag=words(view.tag);
  const checks:((r:IndexedAsset<T>)=>boolean)[]=[];
  if(name.length)checks.push(r=>r.names.includes(name));
  if(prompt.length)checks.push(r=>view.part==='original'?r.original.includes(prompt):view.part==='submitted'?r.submitted.includes(prompt):
    view.part==='direction'?r.direction.includes(prompt):r.original.includes(prompt)||r.submitted.includes(prompt)||r.direction.includes(prompt));
  if(model.length)checks.push(r=>contains(r.model,model));
  if(tag.length)checks.push(r=>contains(r.tags,tag));
  if(view.promptPresence)checks.push(r=>!!r.prompts===(view.promptPresence==='with'));
  if(view.start||view.end)checks.push(r=>!!r.day&&(!view.start||r.day>=view.start)&&(!view.end||r.day<=view.end));
  if(view.usage==='duplicate'){
    const seen=new Map<string,string>(),dup=new Set<string>();
    for(const {asset:a,masterId} of rows)if(a.contentDigest){
      if(seen.has(a.contentDigest)&&seen.get(a.contentDigest)!==masterId)dup.add(a.contentDigest);
      seen.set(a.contentDigest,masterId);
    }
    checks.push(r=>!!r.asset.contentDigest&&dup.has(r.asset.contentDigest));
  }else if(view.usage==='shared')checks.push(r=>(r.projects?.length??0)>1);
  else if(view.usage==='protected')checks.push(r=>!!r.asset.keep||r.usage==='protected');
  else if(view.usage)checks.push(r=>r.usage===view.usage);
  const groupName=(r:IndexedAsset<T>)=>{
    if(r.groupLabel)return r.groupLabel;
    switch(view.group){
      case 'project':return r.projects?.join(' · ')||'No project';
      case 'usage':return usageFields.find(x=>x[0]===r.usage)?.[1]??'Usage check incomplete';
      case 'day':return r.day||'Unknown';
      case 'path':return String(r.values.path||'Project root');
      case 'model':return String(r.values.model||'Unknown');
      case 'type':return r.asset.kind;
      default:return '';
    }
  };
  const visible=rows.filter(r=>scope(r.asset)&&contains(r.text,terms)&&(!checks.length||
    (view.any?checks.some(check=>check(r)):checks.every(check=>check(r)))));
  const groupNames=new Map<string,string>();
  // Sort groups once, then rows. A numeric collator can compare distinct
  // labels (Roll 1 and Roll 01) as equal. Never interleave their contents.
  const ranks=new Map<string,number>();
  if(view.group){
    const keys=new Map<string,string|number>();
    const matchesGroup=(sort:PoolSort)=>view.group===sort||view.group==='path'&&sort==='folderDate'||
      view.group==='day'&&sort==='created';
    const order=matchesGroup(view.primary)?view.primary:matchesGroup(view.secondary)?view.secondary:null;
    const descending=order===view.primary?view.desc:order===view.secondary?view.secondaryDesc:false;
    for(const r of visible){
      const label=groupName(r);
      groupNames.set(r.asset.id,label);
      if(!keys.has(label))keys.set(label,order==='folderDate'?r.values.folderDate:order==='created'?r.day:label);
    }
    [...keys.keys()].sort((a,b)=>compare(keys.get(a)!,keys.get(b)!,descending)||
      collator.compare(a,b)||a.localeCompare(b)).forEach((label,i)=>ranks.set(label,i));
  }
  const rank=(r:IndexedAsset<T>)=>ranks.get(groupNames.get(r.asset.id)!)!;
  visible.sort((a,b)=>
    (view.group?rank(a)-rank(b):0)||
    compare(a.values[view.primary],b.values[view.primary],view.desc)||
    compare(a.values[view.secondary],b.values[view.secondary],view.secondaryDesc)||
    (a.asset.outputIndex??0)-(b.asset.outputIndex??0)||a.asset.id.localeCompare(b.asset.id));
  return {matches:visible.map(r=>r.asset),groupNames};
}


// In a project/folder view each membership needs its own selection identity.
// Mutations and previews always go back through the unique master.
export interface SharedRow extends SharedAsset {master?:SharedAsset;memberProject?:string}
export const masterOf=(row:SharedRow)=>row.master??row;
export function sharedPoolRows(data:SharedLibrary,names:Map<string,string>,origin:string,group:PoolView['group'],rootLabel:string){
  const repeated=new Set<string>(),seen=new Set<string>();
  for(const name of names.values()){if(seen.has(name))repeated.add(name);seen.add(name);}
  const projectName=(id:string)=>{
    const label=names.get(id)??id;
    return repeated.has(label)?label+' · '+id:label;
  };
  const rows:IndexedAsset<SharedRow>[]=[];
  for(const a of data.assets){
    const ids=data.memberships?.[a.id]??[];
    const projects=ids.map(projectName);
    const locations=data.locations?.[a.id]??[];
    const here=origin==='all'?locations:locations.filter(l=>l.projectId===origin);
    const usage=(keep:boolean):Usage=>!a.available?'missing':keep?'protected':
      data.usageIncomplete||!data.memberships?'unknown':ids.length?'member':'unassigned';
    const split=group==='project'||group==='path';
    if(split&&here.length){
      for(const [i,l] of here.entries()){
        const project=projectName(l.projectId);
        const path=l.path||rootLabel;
        const row:SharedRow={...a,id:JSON.stringify([a.id,l.projectId,l.assetId??i]),master:a,memberProject:l.projectId,
          name:l.name,originalFilename:l.filename??a.originalFilename,keep:l.keep,poolOrder:l.poolOrder,modifiedAt:l.modifiedAt,addedAt:l.addedAt};
        rows.push(indexAsset(row,{projects,masterId:a.id,usage:usage(!!l.keep),locations:[{...l,name:a.name,filename:a.originalFilename}],
          folder:path,folderDate:l.folderDate,addedAt:l.addedAt,groupLabel:group==='project'?project:project+' / '+path}));
      }
    }else{
      const paths=[...new Set(here.map(l=>l.path||rootLabel))];
      const addedAt=here.map(l=>l.addedAt).filter(Boolean).sort().at(-1);
      const representative=here.length===1?{...a,addedAt,modifiedAt:here[0].modifiedAt,poolOrder:here[0].poolOrder}:addedAt?{...a,addedAt}:a;
      rows.push(indexAsset<SharedRow>(representative,{projects,locations:here,folder:paths.join(' · '),usage:usage(here.some(l=>l.keep)),
        addedAt,folderDate:here.map(l=>l.folderDate).filter(Boolean).sort().at(-1),
        groupLabel:split&&!ids.length?'No project':undefined}));
    }
  }
  return rows;
}
