// Developer packaging only. Does not install into MediaKie or launch a browser.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {legacyMotionPack,motionPack,verifiedTree} from '../providers/engine-packs';
const previous=process.argv.includes('--previous');
const selected=previous?legacyMotionPack:motionPack;
const base=path.resolve('build/ProductionEngines'),dest=path.join(base,selected.folder);
await fs.mkdir(base,{recursive:true});
const stage=await fs.mkdtemp(path.join(base,'.hf-'));
const source=path.resolve('engines',previous?legacyMotionPack.folder:'hyperframes');
try{
  for(const file of ['package.json','package-lock.json'])await fs.copyFile(path.join(source,file),path.join(stage,file));
  await fs.copyFile('engines/hyperframes/capture.mjs',path.join(stage,'capture.mjs'));
  await fs.copyFile('src/components/motion/motion-frame.js',path.join(stage,'motion-frame.js'));
  await promisify(execFile)('npm',['ci','--ignore-scripts','--no-fund','--no-audit'],{cwd:stage,timeout:180000});
  const normalized=path.join(stage,'payload');
  await fs.mkdir(normalized);
  for(const file of ['package.json','package-lock.json','capture.mjs','motion-frame.js','node_modules'])
    await fs.cp(path.join(stage,file),path.join(normalized,file),{recursive:true,filter:p=>!['.bin','.package-lock.json'].includes(path.basename(p))});
  const tree=await verifiedTree(normalized,selected);
  if(await fs.lstat(dest).catch(()=>null))await verifiedTree(dest,selected);
  else await fs.rename(normalized,dest);
  console.log('Verified offline package',dest,tree);
}finally{await fs.rm(stage,{force:true,recursive:true});}
