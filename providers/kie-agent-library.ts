import type {Express} from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {guardLocalEngine} from './motion-sources';
import {DEFAULT_PROMPT_LLM_CONFIG} from './prompt-enhancer';
import {kiePlanner,validKieSelection,type KieSelection} from '../src/models/kieAgentModels';

const file='kie-agent-models.json';
async function read(dataDir:string,name:string){
  try{return JSON.parse(await fs.readFile(path.join(dataDir,name),'utf8'));}
  catch(e:any){if(e.code!=='ENOENT')throw e;}
}
export async function readKieSelection(dataDir:string):Promise<KieSelection>{
  const saved=await read(dataDir,file);
  if(saved!==undefined){
    if(!validKieSelection(saved))throw Error('Check the Agent model library.');
    return {revision:saved.revision,ids:saved.ids};
  }
  // Import only the existing known defaults until the user edits the
  // library. Never write the separate Prompt Enhancer config here.
  const config={...DEFAULT_PROMPT_LLM_CONFIG,...await read(dataDir,'prompt-llm.json')};
  const ids=[config.kieDeepseekModel,config.kieGeminiModel].filter(id=>kiePlanner(id));
  return {revision:0,ids:[...new Set<string>(ids)]};
}
export function installKieSelection(app:Express,dataDir:string){
  const endpoint='/api/providers/kie/agent-models';
  let writing=false;
  app.get(endpoint,async(req,res)=>{
    try{
      guardLocalEngine(req,res);
      res.setHeader('Cache-Control','no-store');
      res.json(await readKieSelection(dataDir));
    }catch(e:any){res.status(e.status||422).json({error:'Cannot read the Agent model library.'});}
  });
  app.post(endpoint,async(req,res)=>{
    let owned=false;
    try{
      guardLocalEngine(req,res);
      const data=req.body;
      if(!validKieSelection(data)||Object.keys(data).length!==2)return void res.status(400).json({error:'Check the selected models.'});
      if(writing)return void res.status(409).json({error:'The library changed. Reload and try again.'});
      writing=owned=true;
      const prev=await readKieSelection(dataDir);
      if(prev.revision!==data.revision)return void res.status(409).json({error:'The library changed. Reload and try again.'});
      const next={revision:prev.revision+1,ids:data.ids};
      const temp=path.join(dataDir,file+'.'+randomUUID());
      try{
        await fs.writeFile(temp,JSON.stringify(next),{flag:'wx',mode:0o600});
        await fs.rename(temp,path.join(dataDir,file));
      }finally{await fs.unlink(temp).catch(()=>{});}
      res.json(next);
    }catch(e:any){res.status(e.status||422).json({error:'Cannot save the Agent model library.'});}
    finally{if(owned)writing=false;}
  });
}
