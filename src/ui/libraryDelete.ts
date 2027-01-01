import {bundleAssetIds, studioAssetIds, type ProductionLibrary, type ProductionStudio, type SharedAsset} from '../models/assets';
import type {GenerationLog} from '../types';
import {ui} from '../i18n';
import {workspaceDialog} from './workspaceDialog';

export type LibraryDeleteResult=ProductionLibrary & {
  logs:GenerationLog[];
  changedLogIds:string[];
  removedCount:number;
  sharedRemovedCount:number;
  cleanupPending?:boolean;
};

type From='project'|'shared';
export async function confirmLibraryDelete(from:From,names:string[]) {
  const question=from==='project'
    ? workspaceDialog(ui('Remove {0} from this project?',names.length===1?names[0]:names.length),
        'Only the project entry will be removed. Media and generation history are kept.', 'Remove from project')
    : workspaceDialog(names.length===1 ? ui('Delete “{0}”?',names[0]) : ui('Delete {0} selected assets?',names.length),
        'Permanently delete unassigned media? Items still in a project are protected.', 'Delete');
  return (await question) ? from : null;
}

export async function deleteLibraryAssets(projectId:string, from:From, ids:string[], scope:string, project?:ProductionLibrary, masters:SharedAsset[]=[]):Promise<LibraryDeleteResult> {
  const base='/api/projects/'+encodeURIComponent(projectId);
  if(!project){
    const response=await fetch(base+'/production');
    const body=await response.json();
    if(!response.ok)throw new Error(body.error||'Unable to check project assets');
    project=body as ProductionLibrary;
  }
  // The server checks saved sequences. Protect an editor draft still waiting for autosave, too.
  const store=(window as any).__MEDIAKIE_DESKTOP__?localStorage:sessionStorage;
  const draft:ProductionStudio|undefined=JSON.parse(store.getItem('mediakie-studio-draft:'+projectId)||'null')?.studio;
  if(draft){
    const selected=new Set(ids);
    const used=new Set([...studioAssetIds(draft),...bundleAssetIds(draft)]);
    const originals=new Set(masters.filter(a=>a.originProjectId===projectId&&selected.has(a.id)).map(a=>a.originAssetId));
    const affected=scope!=='shared'&&project.assets.some(a=>used.has(a.id)&&(from==='project'?selected.has(a.id):selected.has(a.globalAssetId||'')||originals.has(a.id))) ||
      (scope!=='project'&&draft.shootingTakes?.snapshots.some(s=>s.bundle?.sharedAssetIds?.some(id=>selected.has(id))));
    if(affected)throw new Error('Media is used in an unsaved Studio draft. Remove it there and save first.');
  }
  if(from==='project'){
    const response=await fetch(base+'/assets/transfer',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'remove',recovery:'removed',assetIds:ids,revision:project.revision}),
    });
    const result=await response.json().catch(()=>null);
    if(!response.ok||!result?.project)throw new Error(result?.error||ui('Unable to update project assets.'));
    return {...result.project,logs:[],changedLogIds:[],removedCount:result.removed,sharedRemovedCount:0,cleanupPending:result.cleanupPending};
  }
  const response=await fetch(base+'/assets/trash',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:project.revision,scope,
      sharedAssetIds:ids}),
  });
  const result=await response.json().catch(()=>null);
  if(!result)throw new Error('Library deletion is unavailable. Quit and reopen the updated app.');
  if(!response.ok)throw new Error(result.error||'Unable to delete the selected media');
  return result;
}

export function deletionStatus(result:LibraryDeleteResult) {
  if(result.removedCount&&!result.sharedRemovedCount)
    return ui('Removed {0} from this project. Media and history were kept.',result.removedCount);
  const locations=[result.removedCount?ui('this project ({0})',result.removedCount):'',
    result.sharedRemovedCount?ui('Shared Library ({0})',result.sharedRemovedCount):''].filter(Boolean);
  const message=ui('Deleted from {0}. Other projects are unchanged.',locations.join(' '+ui('and')+' '));
  return result.cleanupPending?message+' '+ui('Some temporary files could not be cleared.'):message;
}
