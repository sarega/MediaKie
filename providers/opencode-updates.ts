import type {Express} from 'express';
import {openCodePackages,stableVersion,type OpenCodeFeed,type OpenCodeLocal,type OpenCodePackage} from '../src/models/openCodeUpdates';
import {guardLocalEngine} from './motion-sources';
import {inspectOpenCodeCLI,OPENCODE_RUNTIME_CERTIFIED} from './opencode-harness';
import {TRUSTED_SDK_CERTIFIED} from './opencode-trusted-sdk';
import {readTrustedLocal} from './opencode-trusted-settings';

const native=process.platform==='darwin'&&['arm64','x64'].includes(process.arch)?'cli-darwin-'+process.arch:'';
const packages=openCodePackages.filter(name=>!name.startsWith('cli-')||name===native);
async function latest(name:OpenCodePackage){
  try{
    const response=await fetch('https://registry.npmjs.org/@opencode%2f'+name+'/latest',{
      signal:AbortSignal.timeout(8000),credentials:'omit',redirect:'error'
    });
    if(!response.ok||!response.body){await response.body?.cancel();return;}
    const parts:Buffer[]=[];
    let bytes=0;
    for await(const chunk of response.body as any){
      if((bytes+=chunk.byteLength)>256*1024)return;
      parts.push(Buffer.from(chunk));
    }
    const data=JSON.parse(Buffer.concat(parts).toString());
    if(data?.name==='@opencode/'+name&&stableVersion(data.version))return data.version;
  }catch{/* The other package checks still complete. */}
}
let cached:OpenCodeFeed|undefined,flight:Promise<OpenCodeFeed>|undefined;
export async function openCodeUpdates(refresh=false){
  const ttl=refresh?15000:packages.every(id=>cached?.[id]?.version)?3600000:60000;
  if(cached&&Date.now()-Date.parse(cached.cli.checkedAt)<ttl)return cached;
  return flight??=(async()=>{
    const versions=await Promise.all(packages.map(latest));
    const checkedAt=new Date().toISOString();
    return cached=Object.fromEntries(packages.map((name,i)=>[name,{version:versions[i],checkedAt}])) as OpenCodeFeed;
  })().finally(()=>{flight=undefined;});
}
export function installOpenCodeUpdates(app:Express,dataDir:string){
  app.get('/api/providers/opencode-updates',async(req,res)=>{
    res.set('Cache-Control','no-store');
    res.json(await openCodeUpdates(req.query.refresh==='1'));
  });
  // Private file/consent state is never part of the public registry feed.
  app.get('/api/providers/opencode-runtime',async(req,res)=>{
    try{
      guardLocalEngine(req,res);
      const [cli,permission]=await Promise.all([inspectOpenCodeCLI(dataDir),readTrustedLocal(dataDir)]);
      const status:OpenCodeLocal={cli,cliCertified:OPENCODE_RUNTIME_CERTIFIED,sdkCertified:TRUSTED_SDK_CERTIFIED,
        trusted:permission.issue?'invalid':permission.enabled?'on':'off',checkedAt:new Date().toISOString()};
      res.json(status);
    }catch(e:any){res.status(e.status===403?403:503).json({error:'Local OpenCode status unavailable.'});}
  });
}
