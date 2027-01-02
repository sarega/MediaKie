import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';

// Only the fixture's input copies use this shortcut. Keep the real install,
// scratch-space guard and all hash checks intact. Node 24 on this Mac falls
// back to full copies for COPYFILE_FICLONE even on a single APFS volume.
export async function copyFixtureTree(source,destination){
  if(process.platform!=='darwin')return fs.cp(source,destination,{recursive:true,force:false,errorOnExist:true});
  await fs.mkdir(path.dirname(destination),{recursive:true});
  const existing=await fs.lstat(destination).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(existing)throw Error('The test directory already exists.');
  await promisify(execFile)('/bin/cp',['-cRP',path.resolve(source),path.resolve(destination)],{timeout:60000});
}
