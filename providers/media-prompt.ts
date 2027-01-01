import fs from 'node:fs/promises';
import {crc32,inflateSync} from 'node:zlib';
import type {ProductionAsset} from '../src/models/assets';

type Prompt=ProductionAsset['generationPrompt'];
const text=(value:unknown)=>typeof value==='string'&&value.length<=48000&&!value.includes('\0')?value.trim():'';

// Accept explicit prompt fields only. Never expose an entire workflow,
// provider settings, comments, arbitrary EXIF data or a private source path.
function explicitPrompt(value:unknown){
  const raw=text(value);
  if(!raw||!raw.startsWith('{')&&!raw.startsWith('['))return raw;
  try{
    const object=JSON.parse(raw);
    if(!object||typeof object!=='object'||Array.isArray(object))return '';
    const prompt=text(object.prompt)||text(object.positive_prompt);
    if(prompt)return prompt;
    const parts=new Set<string>();
    for(const node of Object.values(object) as any[]){
      const input=node?.inputs?.positive;
      if(!Array.isArray(input)||!['string','number'].includes(typeof input[0]))continue;
      const source=object[input[0]];
      if(source?.class_type!=='CLIPTextEncode')continue;
      const part=text(source.inputs?.text);
      if(part)parts.add(part);
    }
    return text([...parts].join('\n'));
  }catch{return '';}
}
export function promptFromTags(tags:unknown):Prompt{
  if(!tags||typeof tags!=='object')return;
  const fields=new Map(Object.entries(tags).map(([name,value])=>[name.toLowerCase().replace(/[ -]/g,'_'),value]));
  const original=explicitPrompt(fields.get('original_prompt'))||explicitPrompt(fields.get('prompt'))||
    explicitPrompt(fields.get('generation_prompt'))||explicitPrompt(fields.get('positive_prompt'))||
    text(fields.get('parameters')).split(/\r?\n(?:Negative prompt|Steps):/i)[0].trim();
  const submitted=explicitPrompt(fields.get('submitted_prompt')),direction=text(fields.get('shot_direction'));
  if(original||submitted||direction)return {original,...(submitted&&{submitted}),...(direction&&{direction})};
}

// Seek over compressed pixels. Check CRC and bound chunk count, I/O and
// inflation even if the PNG came from an untrusted external volume.
export async function describePng(file:string):Promise<Pick<ProductionAsset,'metadata'|'generationPrompt'>>{
  const f=await fs.open(file,'r');
  try{
    // Read the dimensions here as well, avoiding a subprocess per still.
    const ihdr=Buffer.alloc(33);
    if((await f.read(ihdr,0,33,0)).bytesRead!==33||ihdr.readUInt32BE(8)!==13||
      ihdr.toString('ascii',12,16)!=='IHDR'||crc32(ihdr.subarray(12,29))!==ihdr.readUInt32BE(29))
      throw Error('Invalid PNG header');
    const width=ihdr.readUInt32BE(16),height=ihdr.readUInt32BE(20);
    if(!width||!height)throw Error('Invalid PNG dimensions');
    const metadata={mimeType:'image/png',bytes:(await f.stat()).size,width,height,codec:'png'};
    let offset=33,budget=256*1024;
    const header=Buffer.alloc(8);
    const tags:Record<string,string>=Object.create(null);
    for(let i=0;i<512&&budget>0;i++){
      if((await f.read(header,0,8,offset)).bytesRead!==8)break;
      const length=header.readUInt32BE(),type=header.toString('ascii',4);
      if(type==='IEND')break;
      offset+=12+length;
      if(length>budget||!['tEXt','iTXt','zTXt'].includes(type))continue;
      budget-=length;
      const chunk=Buffer.alloc(length+8);
      if((await f.read(chunk,0,chunk.length,offset-chunk.length)).bytesRead!==chunk.length)break;
      if(crc32(chunk.subarray(0,-4))!==chunk.readUInt32BE(length+4))continue;
      const bytes=chunk.subarray(4,-4);
      const end=bytes.indexOf(0);
      if(end<=0||end>79)continue;
      const key=bytes.toString('latin1',0,end).toLowerCase().replace(/[ -]/g,'_');
      if(!['positive_prompt','original_prompt','prompt','generation_prompt','submitted_prompt','shot_direction','parameters'].includes(key))continue;
      let payload=bytes.subarray(end+1),compressed=type==='zTXt';
      if(type==='iTXt'){
        if(payload.length<4||payload[0]>1||payload[1]!==0)continue;
        compressed=payload[0]===1;
        const lang=payload.indexOf(0,2),translation=payload.indexOf(0,lang+1);
        if(lang<2||translation<=lang)continue;
        payload=payload.subarray(translation+1);
      }else if(type==='zTXt'){
        if(payload[0]!==0)continue;
        payload=payload.subarray(1);
      }
      try{
        const content=compressed?inflateSync(payload,{maxOutputLength:Math.min(192*1024,budget)}):payload;
        if(compressed)budget-=content.length;
        const utf=content.toString('utf8');
        tags[key]=type!=='iTXt'&&utf.includes('\uFFFD')?content.toString('latin1'):utf;
      }catch{} // Ignore invalid or oversized text while keeping valid media.
    }
    const generationPrompt=promptFromTags(tags);
    return {metadata,...(generationPrompt&&{generationPrompt})};
  }finally{await f.close();}
}
