import {ui} from '../i18n';

type NativeWindow=Window&{
  __MEDIAKIE_DESKTOP__?:boolean;
  __MK_AV__?:boolean;
  __TAURI_INTERNALS__?:{invoke:(name:string,body:Record<string,unknown>)=>Promise<boolean>};
};
const native=()=>window as NativeWindow;
export const poolDesktop=()=>!!(native().__MEDIAKIE_DESKTOP__&&native().__TAURI_INTERNALS__?.invoke);
export const finderAvailable=()=>poolDesktop()&&native().__MK_AV__===true;
export async function chooseFinderMedia(){
  const ticket=crypto.randomUUID().replaceAll('-','');
  const labels=[ui('Drop files or folders from Finder'),ui('Review the selection before copying. Originals stay in place.'),
    ui('Choose files and folders…'),ui('Paste from Finder'),ui('Cancel'),ui('Copy files or folders in Finder first.'),ui('Import from Finder')];
  const accepted=await native().__TAURI_INTERNALS__!.invoke('pool_import_from_finder',{ticket,labels});
  return accepted?ticket:null;
}
export async function choosePoolDirectory(purpose:'link'|'relink'|'export'){
  const title=purpose==='export'?ui('Export to folder'):purpose==='link'?ui('Link external folder'):ui('Relink folder');
  const ticket=crypto.randomUUID().replaceAll('-','');
  const accepted=await native().__TAURI_INTERNALS__!.invoke('choose_pool_folder',{purpose,ticket,title});
  return accepted?ticket:null;
}
