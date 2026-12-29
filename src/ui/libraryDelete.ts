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
export function confirmLibraryDelete(from:From,names:string[]) {
  return workspaceDialog(names.length===1 ? ui('Delete “{0}”?',names[0]) : ui('Delete {0} selected assets?',names.length),
    'This permanently removes the selected media from the locations below. Copies in other projects stay intact. If any selection is in use, nothing is deleted.',
    'Delete',undefined,'Cancel',{label:'Delete from',items:[
      ['both','This project and Shared Library'],
      [from,from==='project'?'This project only':'Shared Library only'],
    ]});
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
  const response=await fetch(base+'/assets/trash',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:project.revision,scope,
      ...(from==='shared'?{sharedAssetIds:ids}:{assetIds:ids})}),
  });
  const result=await response.json().catch(()=>null);
  if(!result)throw new Error('Library deletion is unavailable. Quit and reopen the updated app.');
  if(!response.ok)throw new Error(result.error||'Unable to delete the selected media');
  return result;
}

export function deletionStatus(result:LibraryDeleteResult) {
  const locations=[result.removedCount?ui('this project ({0})',result.removedCount):'',
    result.sharedRemovedCount?ui('Shared Library ({0})',result.sharedRemovedCount):''].filter(Boolean);
  const message=ui('Deleted from {0}. Other projects are unchanged.',locations.join(' '+ui('and')+' '));
  return result.cleanupPending?message+' '+ui('Some temporary files could not be cleared.'):message;
}
