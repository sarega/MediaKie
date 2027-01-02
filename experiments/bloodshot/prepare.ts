// Offline review step only. The caller explicitly picks a JSON file inside
// the pilot folder. Agent/model output can never select a program or output path.
import {mkdir,writeFile,readFile,mkdtemp,open,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,join,sep,basename} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {devicePlan,fromPlan,fromCamera,fromAgentCamera,engine,shotSource,templateDigest} from './shot';
import {exampleTake,templatePath} from './sample';
import {profiles} from './media';

const root=resolve('build/Bloodshot-Pilot');
async function readInput(file:string) {
  const name=resolve(root,file);
  if(!name.startsWith(root+sep)||!name.endsWith('.json')||await realpath(name)!==name)
    throw Error('Choose a regular JSON file inside build/Bloodshot-Pilot.');
  const handle=await open(name,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const info=await handle.stat();
    if(!info.isFile()||info.size<2||info.size>1024*1024)throw Error('Expected a JSON document up to 1 MiB.');
    return JSON.parse(await handle.readFile('utf8'));
  }finally{await handle.close();}
}

export async function prepare(args:string[]){
  const {values}=parseArgs({args,strict:true,allowPositionals:false,options:{
    brief:{type:'string'},plan:{type:'string'},camera:{type:'string'},reframe:{type:'string'},
  }});
  const {brief,plan,camera,reframe}=values;
  if([brief,plan,camera].filter(v=>v!==undefined).length>1)throw Error('Choose one brief, plan or camera scene.');
  await mkdir(root,{recursive:true,mode:0o700});
  if(await realpath(root)!==root)throw Error('Use the original pilot directory.');
  const selected=brief!==undefined?{plan:devicePlan(brief)}:
    plan!==undefined?{plan:await readInput(plan)}:
    camera!==undefined?{scene:fromCamera(await readInput(camera))}:exampleTake();
  const original='scene' in selected?selected.scene:fromPlan(selected.plan);
  const edit=reframe===undefined?undefined:await readInput(reframe);
  const scene=reframe===undefined?original:fromAgentCamera(original,JSON.stringify(edit));
  const result=shotSource(scene,await readFile(templatePath,'utf8'));
  const info={
    engine,templateDigest,sourceHash:result.sourceHash,frames:result.frames,
    fps:scene.fps,ratio:scene.ratio,shotId:scene.shots[0].id,
    input:camera!==undefined?'Camera Lab':plan!==undefined?'Reviewed plan':brief!==undefined?'Device':'Device sample + reviewed camera',
    reframe:edit,profiles,
  };
  const dir=await mkdtemp(join(root,'review-'+info.sourceHash.slice(0,12)+'-'));
  const save=(file:string,data:unknown)=>writeFile(join(dir,file),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n',
    {flag:'wx',mode:0o600});
  await save('coast.blood',result.source);
  await save('Camera.previs.json',result.camera);
  if('plan' in selected)await save('Plan.json',selected.plan);
  await save('Review.json',info);
  return {directory:basename(dir),...info};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  console.log(JSON.stringify(await prepare(process.argv.slice(2)),null,2));
