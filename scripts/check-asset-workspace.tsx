import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionLibrary} from '../src/components/ProductionLibrary';
import {ProjectManager} from '../src/components/ProjectManager';
import {ProjectArchives} from '../src/components/ProjectArchives';
const item={id:'hero',kind:'image',role:'character',name:'Hero',createdAt:new Date().toISOString(),url:'/shared-library/hero.png',available:true,originProjectName:'Film',originProjectId:'old',metadata:{},tags:[],source:'imported'};
const archive={file:'example.zip',files:2,bytes:1500,createdAt:item.createdAt,name:'Film'};
let master=true,shows=0,deleted=false,removed=false,restored=false,stored=false;
let imports=0;
const project=()=>({schemaVersion:1,revision:deleted?2:1,
  assets:deleted?[]:[{...item,id:'project-hero',globalAssetId:item.id,url:'/library/hero.png'}]});
window.fetch=async(url,options)=>{
  const path=String(url);
  if(path==='/api/project-archives/inspect')return Response.json({
    name:'Five Takes',hasChecksum:true,files:15,assets:11,generations:0,sessions:6,warnings:[],missingMedia:[],
    pool:{bins:4,collections:2,protected:5,prompts:8,cameraTakes:3},
    existingMatch:imports?null:{id:'b',name:'Alpha',matchBy:'name',reviewVersion:'approved'},
    shooting:{tracks:3,referenceBundles:2,bundles:6,drafts:0,takes:0,versions:0,prompts:0},
    editing:{currentSources:5,takeSources:5,comps:4,bundlePrompts:4,takeDrafts:1,bundleVersions:1},
  });
  if(path==='/api/project-archives/import?mode=new'){
    imports++;
    return Response.json({project:{id:'copy',name:'Five Takes'},replaced:false});
  }
  if(path==='/api/project-overview')return Response.json({items:[{id:'b',assets:1,external:1,generations:0,sessions:1}]});
  if(path==='/api/projects/b/assets/manager'||path==='/api/projects/a/assets/manager')return Response.json({
    projects:[{id:'b',name:'Alpha',revision:2},{id:'c',name:'Other',revision:1},{id:'a',name:'Zulu',revision:1}],assets:[],
  });
  if(path==='/api/projects/b/consolidate')return Response.json({copied:1});
  if(path==='/api/shared-library')return Response.json({
    assets:master?[item]:[],warnings:[],memberships:{hero:deleted?[]:['fixture']},
  });
  if(path.endsWith('/production'))return Response.json(project());
  if(path==='/api/projects/fixture/assets/transfer'){
    const body=JSON.parse(String(options?.body));
    if(options?.method!=='POST'||body.action!=='remove'||body.assetIds?.join(',')!=='project-hero'||body.revision!==1||body.targetProjectId)
      throw Error('Incorrect project removal');
    deleted=true;
    return Response.json({project:project(),added:0,removed:1,alreadyPresent:0});
  }
  if(path.endsWith('/pool/trash')){
    const body=JSON.parse(String(options?.body));
    if(!deleted||body.scope!=='shared'||body.assetIds?.join(',')!=='hero'||body.revision!==2)
      throw Error('Shared deletion must only delete unassigned media');
    master=false;
    return Response.json({...project(),logs:[],changedLogIds:[],removedCount:0,sharedRemovedCount:1});
  }
  if(new URL(path,window.location.href).pathname==='/api/reveal-file'){shows++;return Response.json({ok:true});}
  if(path==='/api/project-archives')return Response.json({items:stored?[archive]:[]});
  if(path.endsWith('/archive')){stored=true;return Response.json(archive);}
  if(path.endsWith('/remove-original')){removed=true;return Response.json({removed:true});}
  if(path.endsWith('/restore')){restored=true;return Response.json({project:{id:'restored'}});}
  return Response.json({error:'Unexpected request '+path},{status:404});
};
const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
const button=(name:string,scope:ParentNode=host)=>[...scope.querySelectorAll('button')].find(b=>b.textContent?.trim()===name&&!b.disabled);
const wait=async(test:()=>unknown,label:string)=>{for(let i=0;i<120;i++){if(test())return;await new Promise(r=>setTimeout(r,15));}throw Error(label);};
const click=async(name:string,scope:ParentNode=host)=>{await wait(()=>button(name,scope),'Missing '+name);button(name,scope)!.click();};
const modal=async(name:string)=>{await wait(()=>document.querySelector('dialog[open]'),'Missing confirmation');await click(name,document.querySelector('dialog[open]')!);};
(async()=>{
 root.render(<ProductionLibrary projectId="fixture" logs={[]} onHistoryChanged={()=>{}} onUse={()=>{}}/>);
 for(const tab of ['This project','All projects']){
   await click(tab);
   await click(/Win/.test(navigator.platform)?'Show in Explorer':'Reveal in Finder');
   await click('Hide');await wait(()=>!button('Hide'),'Asset remained visible');
   await click('Hidden assets');await click('Unhide');await click('Back to assets');
   await wait(()=>button('Hide'),'Unhide failed');
   if(tab==='All projects'){
     await click('Move to Trash');await modal('Cancel');if(!master)throw Error('Cancel removed master');
     await click('Move to Trash');await modal('Move to Trash');await wait(()=>!master,'Delete master failed');
   }else{
     const remove=host.querySelector<HTMLButtonElement>('[data-testid="library-remove-asset"]')!;
     remove.click();
     await modal('Cancel');if(deleted||!master)throw Error('Cancel changed project membership');
     remove.click();
     await modal('Remove from project');
     await wait(()=>deleted&&!host.querySelector('[data-testid="library-remove-asset"]'),'Project removal failed');
     if(!master)throw Error('Project removal deleted the master');
   }
 }
 if(shows!==2)throw Error('Reveal did not call the server');
 const render=(key:string)=>root.render(<div key={key}><ProjectArchives target={{id:'fixture',name:'Film'}} clearTarget={()=>{}} onChanged={async()=>{}}/></div>);
 render('keep');await modal('Keep original');await wait(()=>host.textContent?.includes('Original kept'),'Keep failed');
 if(removed)throw Error('Unexpected removal');
 render('remove');await modal('Remove original');await wait(()=>removed,'Remove failed');
 await click('Restore');await wait(()=>restored,'Restore failed');
 const projects=['Zulu','Alpha'].map((name,i)=>({name,id:i?'b':'a',createdAt:item.createdAt,updatedAt:item.createdAt}));
 const noop=()=>{};
 root.render(<ProjectManager projects={projects} current="a" create={noop} open={noop} rename={noop} backup={noop} clear={noop} changed={async()=>{}} consolidated={async()=>{}}/>);
 await wait(()=>host.textContent?.includes('1 linked file'),'Missing project counts');
 const manage=host.querySelector<HTMLButtonElement>('[data-testid="project-manage-assets"][data-project-id="b"]');
 if(!manage)throw Error('Missing cross-project asset manager entry');
 manage.click();
 await wait(()=>host.querySelector<HTMLSelectElement>('[data-testid="manager-source"]')?.value==='b'&&
   host.querySelector<HTMLSelectElement>('[data-testid="manager-target"]')?.value==='a','Project card did not open against the active project');
 host.querySelector<HTMLButtonElement>('[data-testid="manager-close"]')!.click();
 await wait(()=>!host.querySelector('[data-testid="asset-manager"]'),'Asset manager did not close');
 await click('Grid');
 await wait(()=>button('Grid')?.getAttribute('aria-pressed')==='true','Grid view unavailable');
 const sort=host.querySelector<HTMLSelectElement>('select[aria-label="Sort projects and archives"]')!;
 sort.value='name';sort.dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>host.querySelector('article')?.textContent?.includes('Alpha'),'Project sorting failed');
 const search=host.querySelector<HTMLInputElement>('input[type=search]')!;
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(search,'ALP');
 search.dispatchEvent(new Event('input',{bubbles:true}));
 await wait(()=>host.querySelectorAll('article').length===1&&!button('Restore'),'Project and archive search failed');
 await click('Consolidate');await wait(()=>host.textContent?.includes('Copied and verified'),'Consolidate action failed');
 const choose=()=>{
   const field=host.querySelector<HTMLInputElement>('input[type="file"][accept*=".zip"]')!;
   const transfer=new DataTransfer();
   transfer.items.add(new File(['fixture'],'trial.zip',{type:'application/zip'}));
   field.files=transfer.files;
   field.dispatchEvent(new Event('change',{bubbles:true}));
 };
 const summary=()=>['4 bins','2 collections','5 protected','8 with prompts','3 camera takes','2 Reference Bundles','6 Shot Bundles','5 Take sources in current timeline','4 Comps','1 Take draft','4 Bundle prompts','1 Bundle version']
   .every(s=>host.textContent?.includes(s));
 choose();
 await wait(()=>button('Confirm Import')&&summary(),'Missing Library Take and Bundle counts');
 if(imports||host.textContent?.includes('0 generated take'))throw Error('Import lost confirmation or misreported takes');
 await click('Update Existing “Alpha”');
 await wait(()=>button('Confirm Update')&&host.textContent?.includes('verified copy of the current project'),'Update risk and snapshot missing');
 await click('Import as New Project (keep existing)');
 await click('Confirm Import');
 const ready=()=>button('Import Project…')&&host.textContent?.includes('Imported “Five Takes” into Workspace.')&&summary();
 await wait(()=>imports===1&&ready(),'Missing post-import counts');
 choose();
 await wait(()=>imports===2&&ready(),'Direct import lost Library and Bundle counts');
 root.unmount();document.body.textContent='ASSET_WORKSPACE_PASS';
})().catch(error=>{document.body.textContent='ASSET_WORKSPACE_FAIL '+error.message;});
