import type {Releases} from '../src/models/updateReview';
import {readPack} from './engine-packs';

let cached:Releases|undefined,flight:Promise<Releases>|undefined;
async function release(url:string,field:string){
  try{
    const response=await fetch(url,{signal:AbortSignal.timeout(8000),redirect:'error',credentials:'omit'});
    if(response.ok){
      const tag=(await response.json())[field];
      if(typeof tag==='string'&&/^v?\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(tag))return tag.replace(/^v/,'');
    }
  }catch{/* Registry failures are independent. */}
}
async function inspectReleases():Promise<Releases>{
  const packages=['sdk','core','player','engine','producer','parsers','share','lint'];
  const results=await Promise.all([
    ...packages.map(id=>release('https://registry.npmjs.org/@hyperframes%2f'+id+'/latest','version')),
    release('https://api.github.com/repos/anomalyco/bloodshot/releases/latest','tag_name')
  ]);
  const bloodshot=results.pop(),sdk=results[0];
  const checkedAt=new Date().toISOString();
  return {
    HyperFrames:{version:sdk,checkedAt,partial:!sdk||results.some(v=>v!==sdk),
      components:Object.fromEntries(packages.map((key,i)=>[key,results[i]??'']))},
    Bloodshot:{version:bloodshot,checkedAt},
  };
}
export async function engineUpdates(refresh:boolean,dataDir:string){
  const age=cached?Date.now()-Date.parse(cached.HyperFrames.checkedAt):Infinity;
  const ttl=refresh?15000:cached?.HyperFrames.version&&!cached.HyperFrames.partial&&cached?.Bloodshot.version?3600000:60000;
  if(age>=ttl)await (flight??=inspectReleases().then(data=>cached=data).finally(()=>{flight=undefined;}));
  const installed=await Promise.all(['hyperframes','bloodshot'].map(id=>
    readPack(dataDir,id).then(s=>s?.selected.split('-')[0]).catch(()=>undefined)));
  return {...cached,installed:{HyperFrames:installed[0],Bloodshot:installed[1]}};
}
