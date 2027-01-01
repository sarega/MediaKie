import {tsImport} from 'tsx/esm/api';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export function triangle(){
  const json=JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],
    bufferViews:[{buffer:0,byteLength:36}],buffers:[{byteLength:36}]});
  const text=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4,' '));
  const glb=Buffer.alloc(28+text.length+36);
  glb.write('glTF');glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);
  glb.writeUInt32LE(text.length,12);glb.write('JSON',16);text.copy(glb,20);
  glb.writeUInt32LE(36,20+text.length);glb.write('BIN\0',24+text.length);
  glb.writeFloatLE(1,28+text.length+12);
  glb.writeFloatLE(1,28+text.length+28);
  return glb;
}
export async function checkFormats({create,catalog,stage,pool,base,json,api,temp}){
  const {mediaAccept,mediaContentType}=await tsImport('../src/lib/mediaPoolImport.ts',import.meta.url);
  const project=await create('Camera card formats');
  const ff=(file,...args)=>execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i',...args,path.join(temp,file)]);
  ff('room.aif','anullsrc=r=48000:cl=stereo','-t','0.1','-f','aiff');
  ff('still.tif','color=red:s=64x48:d=0.1','-frames:v','1','-pix_fmt','rgb24','-c:v','tiff');
  ff('rushes.mkv','color=blue:s=64x48:d=0.2','-c:v','libx264');
  const samples=[['still.tif','image'],['rushes.mkv','video'],['room.aif','audio'],['triangle.glb','archive']];
  if(process.platform==='darwin'&&process.argv.includes('--heic')){
    ff('base.png','color=red:s=64x48:d=0.1','-frames:v','1');
    execFileSync('/usr/bin/sips',['-s','format','heic',path.join(temp,'base.png'),'--out',path.join(temp,'mobile.heic')]);
    samples.push(['mobile.heic','image']);
  }
  const items=[],files=new Map();
  for(const [name] of samples){
    const body=name.endsWith('.glb')?triangle():await readFile(path.join(temp,name));
    const mime=mediaContentType(new File([],name.toUpperCase()));
    assert.ok(mediaAccept.split(',').includes('.'+name.split('.').at(-1)));
    assert.notEqual(mime,'application/octet-stream');
    files.set(name,body);
    items.push({token:await stage(project,name,body,mime),path:['Inbox']});
  }
  await stage(project,'cut.glb',triangle().subarray(0,24),'model/gltf-binary',422);
  await stage(project,'fake.heic',triangle(),'image/heic',422);
  await pool(project,'import',{revision:(await catalog(project)).revision,items});
  const archive=await json(api(project)+'/archive',{});
  const restored=await json('/api/project-archives/'+archive.file+'/restore',{});
  const recovered=await catalog(restored.project.id);
  assert.equal(recovered.assets.length,samples.length);
  for(const [name,kind] of samples){
    const asset=recovered.assets.find(a=>a.originalFilename===name);
    assert.equal(asset.kind,kind);
    assert.deepEqual(Buffer.from(await (await fetch(base+asset.url)).arrayBuffer()),files.get(name));
    if(name==='still.tif'||name==='rushes.mkv'){
      const poster=await fetch(base+'/api/media/thumbnail?pool=192&url='+encodeURIComponent(asset.url));
      assert.equal(poster.status,200);
      assert.ok((await poster.arrayBuffer()).byteLength>40);
    }
  }
  console.log('PASS picker, signature checks, archived media and byte-for-byte restore',samples.map(x=>x[0]).join(', '));
}
