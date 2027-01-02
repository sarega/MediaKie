// Rebuild a disposable project archive with a valid ZIP and file manifest.
// The independently recorded Motion inputs must still match its media.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buffer} from 'node:stream/consumers';
import {fromBufferPromise} from 'yauzl';
import {ZipFile} from 'yazl';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function checkEngineArchive(request,bytes){
  const files=new Map();
  const archive=await fromBufferPromise(bytes,{autoClose:false,strictFileNames:true});
  try{
    for await(const entry of archive.eachEntry()){
      if(entry.fileName.endsWith('/'))continue;
      files.set(entry.fileName,await buffer(await archive.openReadStreamPromise(entry)));
    }
  }finally{archive.close();}
  const manifest=JSON.parse(files.get('archive.json'));
  const data=JSON.parse(files.get('production.json'));
  const input=data.assets.find(a=>a.motionRender?.inputs.length)?.motionRender.inputs[0];
  assert.ok(input);
  const plate=data.assets.find(a=>a.id===input.id);
  const name='library/'+plate.url.split('/').at(-1);
  const original=files.get(name);
  assert.equal(digest(original),input.digest);
  const post=async()=>{
    const zip=new ZipFile();
    files.set('production.json',Buffer.from(JSON.stringify(data)));
    for(const [key,value] of files){
      if(key==='archive.json')continue;
      zip.addBuffer(value,key,{compress:key.endsWith('.json')});
      manifest.files[key]=digest(value);
    }
    zip.addBuffer(Buffer.from(JSON.stringify(manifest)),'archive.json');
    const result=buffer(zip.outputStream);
    zip.end();
    return request('/api/project-archives/import?mode=new',{method:'POST',
      headers:{'Content-Type':'application/zip'},body:await result});
  };
  const changed=Buffer.from(original);
  changed[changed.length-1]^=1;
  files.set(name,changed);
  // A legacy plate may have no catalog digest. The render still has one.
  delete plate.contentDigest;
  await assert.rejects(post(),/400 .*Changed Motion input/);
  plate.contentDigest=digest(changed);
  await assert.rejects(post(),/400 .*Changed Motion input/);
  files.set(name,original);
  delete plate.contentDigest;
  // A checksum can cover a perfectly valid model and a dishonest count.
  const model=data.assets.find(a=>a.sceneRender&&a.sceneModel).sceneModel;
  model.triangles++;
  await assert.rejects(post(),/400 .*Invalid static model manifest/);
  model.triangles--;
  assert.equal((await (await post()).json()).replaced,false);
  console.log('PASS repacked project refused changed Motion inputs and a false GLB triangle count, restored a matching legacy plate.');
}
