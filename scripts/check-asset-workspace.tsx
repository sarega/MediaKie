import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionLibrary} from '../src/components/ProductionLibrary';
import {ProjectArchives} from '../src/components/ProjectArchives';
const item={id:'hero',kind:'image',role:'character',name:'Hero',createdAt:new Date().toISOString(),url:'/shared-library/hero.png',available:true,originProjectName:'Film',originProjectId:'old',metadata:{},tags:[],source:'imported'};
const archive={file:'example.zip',files:2,bytes:1500,createdAt:item.createdAt,name:'Film'};
let master=true,shows=0,deleted=false,removed=false,restored=false,stored=false;
window.fetch=async(url,options)=>{
  const path=String(url);
  if(path==='/api/shared-library')return Response.json({assets:master?[item]:[],warnings:[]});
  if(path==='/api/shared-library/hero'&&options?.method==='DELETE'){master=false;return Response.json({removed:true});}
  if(path.endsWith('/production'))return Response.json({schemaVersion:1,revision:1,assets:[{...item,url:'/library/hero.png'}]});
  if(path.endsWith('/assets/delete-many')){deleted=true;return Response.json({schemaVersion:1,revision:2,assets:[],logs:[]});}
  if(path==='/api/reveal-file'){shows++;return Response.json({ok:true});}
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
 for(const tab of ['All projects','This project']){
   await click(tab);
   await click(/Win/.test(navigator.platform)?'Show in Explorer':'Reveal in Finder');
   await click('Hide');await wait(()=>!button('Hide'),'Asset remained visible');
   await click('Hidden assets');await click('Unhide');await click('Back to assets');
   await wait(()=>button('Hide'),'Unhide failed');
   if(tab==='All projects'){
     await click('Delete');await modal('Cancel');if(!master)throw Error('Cancel removed master');
     await click('Delete');await modal('Delete');await wait(()=>!master,'Delete master failed');
   }else{
     host.querySelector<HTMLButtonElement>('[data-testid="library-remove-asset"]')!.click();
     await modal('Delete');await wait(()=>deleted,'Delete project asset failed');
   }
 }
 if(shows!==2)throw Error('Reveal did not call the server');
 const render=(key:string)=>root.render(<div key={key}><ProjectArchives target={{id:'fixture',name:'Film'}} clearTarget={()=>{}} onChanged={async()=>{}}/></div>);
 render('keep');await modal('Keep original');await wait(()=>host.textContent?.includes('Original kept'),'Keep failed');
 if(removed)throw Error('Unexpected removal');
 render('remove');await modal('Remove original');await wait(()=>removed,'Remove failed');
 await click('Restore');await wait(()=>restored,'Restore failed');
 root.unmount();document.body.textContent='ASSET_WORKSPACE_PASS';
})().catch(error=>{document.body.textContent='ASSET_WORKSPACE_FAIL '+error.message;});
