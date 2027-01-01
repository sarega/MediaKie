import assert from 'node:assert/strict';
import {crc32,deflateSync} from 'node:zlib';
import {tsImport} from 'tsx/esm/api';
import {createHash} from 'node:crypto';

function chunk(type,bytes){
  const buf=Buffer.alloc(12+bytes.length);
  buf.writeUInt32BE(bytes.length);
  buf.write(type,4);
  bytes.copy(buf,8);
  buf.writeUInt32BE(crc32(buf.subarray(4,-4)),buf.length-4);
  return buf;
}
export async function checkEmbedded({create,catalog,stage,pool,png}){
  const {pickedMedia}=await tsImport('../src/lib/mediaPoolImport.ts',import.meta.url);
  const {readSidecar,writeSidecar}=await tsImport('../src/models/poolSidecar.ts',import.meta.url);
  const {promptFromTags}=await tsImport('../providers/media-prompt.ts',import.meta.url);
  const file=relative=>{
    const row=new File([''],relative.split('/').at(-1));
    Object.defineProperty(row,'webkitRelativePath',{value:relative});
    return row;
  };
  const batch=pickedMedia(['Card/A/c.png.json','Card/B/c.png','Card/A/c.png'].map(file));
  assert.equal(batch.files.length,2);
  assert.equal(batch.folders.length,3);
  assert.equal(batch.files[0].sidecar,undefined);
  assert.equal(batch.files[1].sidecar.webkitRelativePath,'Card/A/c.png.json');
  const images=[
    chunk('iTXt',Buffer.from('Prompt\0\0\0th\0\0ทะเลสาบในหมอก')),
    chunk('tEXt',Buffer.from('parameters\0A lighthouse\nNegative prompt: watermark\nSteps: 23')),
    chunk('zTXt',Buffer.concat([Buffer.from('prompt\0\0'),deflateSync(JSON.stringify({
      '2':{inputs:{text:'positive text'},class_type:'CLIPTextEncode'},
      '3':{inputs:{text:'not the prompt'},class_type:'CLIPTextEncode'},
      '4':{inputs:{positive:['2',0],negative:['3',0]}},other:'omit this',
    }))])),
    chunk('tEXt',Buffer.from('description\0unrelated metadata')),
    chunk('tEXt',Buffer.from('prompt\0damaged')),
    chunk('zTXt',Buffer.concat([Buffer.from('prompt\0\0'),deflateSync(Buffer.alloc(300000,65))])),
  ].map((tag,i)=>{
    if(i===4)tag[tag.length-1]^=1;
    return Buffer.concat([png.subarray(0,33),tag,png.subarray(33)]);
  });
  const id=await create('Embedded text');
  const items=await Promise.all(images.map(async(bytes,i)=>({token:await stage(id,'embed-'+i+'.png',bytes)})));
  const prompt={original:'พรอมต์ต้นฉบับ',submitted:'Approved prompt',direction:'Dolly right'};
  const hash=createHash('sha256').update(png).digest('hex');
  const fields={name:'Night',createdAt:'2026-02-14T01:02:03.000Z',tags:['cinema'],role:'location',generationPrompt:prompt};
  const sidecar={...writeSidecar(fields,hash),id:'fake',url:'fake',binId:'fake',keep:true,globalAssetId:'fake',metadata:{bytes:900}};
  assert.deepEqual(readSidecar(sidecar,hash),fields);
  assert.equal(readSidecar(sidecar,'other'),undefined);
  assert.deepEqual(promptFromTags({PROMPT:'real',comment:'private'}),{original:'real'});
  items.push({token:await stage(id,'matching.png'),sidecar},{token:await stage(id,'other.png'),sidecar:{...sidecar,sha256:'mismatch'}});
  await pool(id,'import',{items,revision:(await catalog(id)).revision,skipDuplicates:false});
  const data=await catalog(id);
  const saved=name=>data.assets.find(a=>a.originalFilename===name);
  assert.deepEqual(images.map((_,i)=>saved('embed-'+i+'.png').generationPrompt?.original),[
    'ทะเลสาบในหมอก','A lighthouse','positive text',undefined,undefined,undefined,
  ]);
  const matched=saved('matching.png');
  assert.deepEqual(matched.generationPrompt,prompt);
  assert.equal(matched.role,fields.role);
  assert.equal(matched.metadata.bytes,png.length);
  assert.equal(matched.keep,undefined);
  assert.equal(matched.binId,'');
  assert(!JSON.stringify(matched).includes('fake'));
  assert.equal(saved('other.png').generationPrompt,undefined);
  console.log('PASS original/submitted/direction, PNG iTXt, tEXt, compressed prompt, invalid chunks, same-name folder pairs and sidecar identity checks.');
}
