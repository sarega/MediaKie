import {ui} from '../i18n';
import {workspaceDialog} from '../ui/workspaceDialog';
import {binIndex,binNameKey} from '../models/mediaBins';
import {applyMediaFilter,parseMediaInstruction,type MediaInstruction} from '../models/mediaPoolAgent';
import {filterPool,indexAsset,initialPoolView} from '../models/mediaPoolView';
import {assetsBase,draftWarning,memberUsage,type Member,type ManagerCatalog,type PlanSeed,type ProjectRef} from './mediaPoolExchange';

export type AgentSearch={sourceId:string;binId:string;request:MediaInstruction;ids:string[];revision:number};
type Options={project:string;revision:number;selected:string[];shared?:boolean;memberships?:Record<string,string[]>;origin?:string};
const load=async(id:string)=>{
  const response=await fetch(assetsBase(id)+'manager');
  const data=await response.json();
  if(!response.ok||!data.projects?.some((p:ProjectRef)=>p.id===id))throw Error(ui('Unable to load project assets.'));
  return data as ManagerCatalog;
};
async function choose(options:ProjectRef[],name:string|undefined,label:string){
  const matches=name?options.filter(p=>binNameKey(p.name)===binNameKey(name)):options;
  if(!matches.length)throw Error(ui('Project not found. Check the project name and try again.'));
  if(matches.length===1)return matches[0].id;
  return workspaceDialog(label,ui('Choose one project to continue.'),'Continue',undefined,'Cancel',{
    label,items:matches.map(p=>[p.id,p.name+' · '+p.id]),
  });
}
function folderId(catalog:ManagerCatalog,path?:string){
  if(!path)return '';
  const tree=binIndex(catalog.bins);
  let id='';
  for(const name of path.split('/')){
    id=tree.byParent.get(id)?.get(binNameKey(name))?.id??'';
    if(!id)throw Error(ui('Folder not found. Refresh the library.'));
  }
  return id;
}
export async function resolveMediaInstruction(text:string,options:Options):Promise<{search:AgentSearch;plan?:PlanSeed}|undefined>{
  const request=parseMediaInstruction(text);
  if(!request)throw Error(ui('This command is not available here right now.'));
  const current=await load(options.project);
  const stale=()=>Error(ui('Selection has changed. Refresh the library.'));
  if(current.projects.find(p=>p.id===options.project)?.revision!==options.revision)throw stale();
  let sourceId=options.project;
  if(request.from||options.shared){
    let candidates=current.projects;
    if(request.selected&&options.shared){
      candidates=candidates.filter(p=>options.selected.every(id=>options.memberships?.[id]?.includes(p.id)));
      if(!candidates.length)throw Error(ui('Choose media with one common source project.'));
      if(options.origin&&candidates.some(p=>p.id===options.origin))candidates=candidates.filter(p=>p.id===options.origin);
    }
    const id=await choose(candidates,request.from,ui('Source'));
    if(!id)return;
    sourceId=id;
  }
  const source=sourceId===options.project?current:await load(sourceId);
  const sourceRef=source.projects.find(p=>p.id===sourceId)!;
  const transfer=request.action==='copy'||request.action==='move';
  const targetId=transfer?await choose(source.projects.filter(p=>p.id!==sourceId),request.to,ui('Destination')):'';
  if(transfer&&!targetId)return;
  const tree=binIndex(source.bins);
  const binId=folderId(source,request.bin);
  const ids=new Set(options.selected);
  const hidden=new Set<string>(JSON.parse(localStorage.getItem('kai:hidden:'+sourceId)||'[]'));
  if(request.selected&&!ids.size)throw Error(ui('Select media first.'));
  const names=new Map(source.projects.map(p=>[p.id,p.name]));
  const incomplete=!!(source.usageIncomplete||draftWarning(source.projects));
  if(incomplete&&request.filter.usage==='free')throw Error(ui('Usage check incomplete'));
  if(request.selected&&options.shared&&options.origin===':unassigned')throw Error(ui('Choose media with one common source project.'));
  const rows=source.assets.map(a=>indexAsset(a,{folder:tree.label(a.binId??''),projects:a.projectIds.map(id=>names.get(id)??id),usage:memberUsage(a,incomplete)}));
  const {matches}=filterPool<Member>(rows,request.query,applyMediaFilter(initialPoolView,request),a=>{
    if(request.selected)return ids.has(options.shared?a.globalAssetId:a.id);
    return !hidden.has(a.id)&&(request.kind==='all'||request.kind===a.kind)&&(!binId||tree.path(a.binId??'').some(b=>b.id===binId));
  });
  if(request.selected&&matches.length!==ids.size)throw stale();
  const chosen=request.excludePresent?matches.filter(a=>!a.projectIds.includes(targetId)):matches;
  const search={sourceId,binId,request,ids:chosen.map(a=>a.id),revision:sourceRef.revision};
  if(!transfer||!targetId)return {search};
  if(!chosen.length)throw Error(ui('No assets match these filters.'));
  const target=targetId===options.project?current:await load(targetId);
  const targetRef=target.projects.find(p=>p.id===targetId)!;
  if(targetRef.revision!==source.projects.find(p=>p.id===targetId)?.revision||
      target.projects.find(p=>p.id===sourceId)?.revision!==sourceRef.revision)throw stale();
  const targetBinId=folderId(target,request.targetBin);
  return {search,plan:{action:request.action==='copy'?'copy':'move',sourceId,targetId,sourceBinId:binId,targetBinId,
    assetIds:search.ids,revision:sourceRef.revision,targetRevision:targetRef.revision,fromAgent:true,instruction:text}};
}
