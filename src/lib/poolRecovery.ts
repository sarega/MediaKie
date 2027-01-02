import {ui} from '../i18n';
import type {ProductionAsset} from '../models/assets';
import type {PurgeScope} from '../models/poolRecovery';
import {formatPoolBytes} from '../models/mediaPoolView';
import {workspaceDialog} from '../ui/workspaceDialog';
import {poolPost} from './mediaPoolQueue';

// The server checks committed documents under its writer locks. Unsaved
// browser and desktop drafts must be checked in the client as well.
export function checkPoolDrafts(){
  for(const storage of [localStorage,sessionStorage]){
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);
      if(key?.startsWith('mediakie-studio-draft:')&&storage.getItem(key))
        throw Error(ui('Save open Studio drafts before removing media.'));
    }
  }
}
const names=(assets:ProductionAsset[])=>assets.slice(0,5).map(a=>a.name).join(' · ')+(assets.length>5?' …':'');
export async function moveToTrash(base:string,scope:'project'|'shared',assets:ProductionAsset[],revision:number,reviewed=false){
  if(!assets.length)return;
  checkPoolDrafts();
  const message=scope==='project'?ui('The selected entries leave this project. Other projects keep their media. You can restore from Trash.'):
    ui('These unassigned files will be hidden from All projects. You can restore them from Trash.');
  if(!reviewed&&!await workspaceDialog(ui('Move {0} items to Trash?',assets.length),names(assets)+' — '+message,'Move to Trash'))return;
  checkPoolDrafts();
  const body={scope,assetIds:assets.map(a=>a.id),revision};
  try{return await poolPost(base,'trash',body);}
  catch(error:any){
    // No recoverable file. This is the only irreversible case in the
    // context menu, and the server checks the location again on confirmation.
    if(error.status!==410||assets.length!==1)throw error;
    if(!await workspaceDialog('Missing media',ui('“{0}” has no recoverable file. Remove only this entry? This skips Trash.',assets[0].name),'Delete'))return;
    checkPoolDrafts();
    return {...await poolPost(base,'trash',{...body,confirmMissing:true}),missingOnly:true};
  }
}
export const trashNotice=(result:{missingOnly?:boolean},count:number)=>result.missingOnly
  ?ui('Missing entry removed. No media files were deleted.'):ui('Moved {0} items to Trash.',count);
export async function purgePool(base:string,scope:PurgeScope,assets:ProductionAsset[],revision:number,version?:string){
  if(!assets.length)return;
  checkPoolDrafts();
  const payload={scope,assetIds:assets.map(a=>a.id),revision,version};
  const preview=await poolPost(base,'purge',payload);
  if(!preview.token||preview.count!==assets.length)throw Error(ui('Selection has changed. Refresh the library.'));
  const size=formatPoolBytes(preview.bytes);
  const label=scope==='project'?ui('This removes the project entries and their masters.'):scope==='trash'?
    ui('This also removes the selected recovery records.'):ui('This permanently removes unassigned masters.');
  if(!await workspaceDialog(ui('Permanently delete {0} files?',preview.masters),
    [names(assets),label,ui('Estimated space released {0}. No undo. Archives and backups stay unchanged.',size)].join(' '),'Delete permanently'))return;
  checkPoolDrafts();
  const result=await poolPost(base,'purge',{...payload,token:preview.token,confirm:'DELETE'});
  return ui('Permanently deleted {0} files.',result.removed)+(result.cleanupPending?' '+ui('Some temporary files could not be cleared.'):'');
}
