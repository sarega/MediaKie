import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio,type ProductionLibrary,type SharedAsset} from '../src/models/assets';
const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==';
const original={id:'old',name:'Original clip',kind:'image' as const,role:'other' as const,tags:[],url:img,source:'imported' as const,createdAt:new Date().toISOString(),metadata:{}};
const master:SharedAsset={...original,id:'shared-fixture',globalAssetId:'shared-fixture',name:'Hero from other project',role:'character',originAssetId:'hero',originProjectId:'other',originProjectName:'Film One',available:true};
let data:ProductionLibrary={schemaVersion:1,revision:1,assets:[original],studio:emptyStudio()};
data.studio!.sequence.clips.push({id:'clip',assetId:original.id,start:0,end:3,volume:1});

localStorage.setItem('mediakie-background-preview','0');
globalThis.fetch=async(url,init)=>{
 const path=String(url);
 if(path.endsWith('/production'))return Response.json(data);
 if(path.endsWith('/api/shared-library'))return Response.json({assets:[master],warnings:[]});
 if(path.endsWith('/assets/attach-shared')){
  const ids=JSON.parse(String(init?.body)).assetIds;
  if(ids[0]!==master.id)throw Error('Wrong master selection');
  data={...data,revision:data.revision+1,assets:[...data.assets,{...master,id:'linked-hero'}]};
  return Response.json({...data,attached:{[master.id]:'linked-hero'}});
 }
 if(path.endsWith('/studio')){
  const body=JSON.parse(String(init?.body));
  if(body.revision!==data.revision)return Response.json({error:'Conflict'},{status:409});
  data={...data,studio:body.studio,revision:data.revision+1};return Response.json(data);
 }
 if(path.endsWith('/api/model-manager'))return Response.json({disabledIds:[]});
 return Response.json({error:'No fixture'},{status:404});
};
const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
const btn=(label:string,scope:ParentNode=host)=>Array.from(scope.querySelectorAll('button')).find(b=>b.textContent?.trim()===label&&!b.disabled);
const wait=async(test:()=>unknown,message:string)=>{for(let i=0;i<220;i++){if(test())return;await new Promise(r=>setTimeout(r,20));}throw Error(message);};
const click=async(label:string,scope:ParentNode=host)=>{await wait(()=>btn(label,scope),'Missing '+label);btn(label,scope)!.click();};
const render=(editOnly:boolean)=>root.render(<div key={editOnly?'editor':'studio'}><ProductionStudio projectId="fixture-shared" logs={[]} editOnly={editOnly} onGenerate={async()=>{throw Error('Unexpected generation');}}/></div>);
(async()=>{
 render(true);
 await click('Browse Shared Library');
 const dialog=host.querySelector('dialog')!;
 await wait(()=>dialog.textContent?.includes('Film One'),'Catalog origin project missing');
 await click('Add to project',dialog);
 await wait(()=>data.assets.some(a=>a.id==='linked-hero'),'Asset not attached to project');
 await click('Close',dialog);
 await click('+ New edit');
 const name=document.querySelector<HTMLInputElement>('dialog[open] input[aria-label="Session name"]')!;
 name.value='Trailer edit';
 await click('Create',document);

 await wait(()=>data.studio?.activeSequence?.name==='Trailer edit','New edit not saved');
 if(data.studio?.sequence.clips.length!==0||data.studio.savedSequences?.[0].sequence.clips.length!==1)throw Error('New edit modified old timeline');
 if(host.querySelector('[data-testid="bin-remove-asset"]'))throw Error('New session did not start empty');
 await click('+ New shooting');
 await click('Create',document);
 await wait(()=>host.querySelector('button[aria-pressed="true"]')&&btn('Shooting')?.ariaPressed==='true','Shooting mode missing');
 await wait(()=>data.studio?.activeSequence?.name.startsWith('Shooting'),'Shooting not saved');
 if(data.studio!.sequence.shooting?.tracks.length||data.studio!.sequence.binAssetIds?.length)throw Error('Shooting inherited tracks or assets');
 const select=host.querySelector<HTMLSelectElement>('select[aria-label="Editing timeline"]')!;
 select.value='main';select.dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>data.studio?.activeSequence?.id==='main','Timeline switch not saved');
 if(data.studio!.sequence.clips[0]?.assetId!=='old')throw Error('Original timeline was lost');
 render(false);
 await click('References');
 await click('+ Add');
 await wait(()=>host.querySelector('input[aria-label="Search reference images"]'),'Reference sheet not created');
 await click('Save project');
 await wait(()=>data.studio?.referenceSheets?.length===1,'Reference sheet not persisted');
 root.unmount();document.body.textContent='SHARED_UI_PASS';
})().catch(error=>{document.body.textContent='SHARED_UI_FAIL '+error.message;});
