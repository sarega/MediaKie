const starts = ['first_frame_image_url','first_frame_url','start_frame_url','veo_start_frame_url','image_urls','image_url','image_input','input_urls'];
const ends = ['last_frame_image_url','last_frame_url','end_frame_url','veo_end_frame_url','end_image_url','tail_image_url'];
const single = (v:unknown) => Array.isArray(v) ? (v.length===1?v[0]:undefined) : v;

// Single references (earlier still or continuation) also use the reviewed PNG.
export function referenceFrameKey(params:Record<string,unknown>,url:string){
  const key=starts.find(k=>single(params[k])===url);
  if(!url||!key)throw Error('This model cannot bind the selected image. Choose an image input model.');
  return key;
}
export function verifyReferenceUpload(key:string,payload:Record<string,unknown>){
  const url=single(payload[key]);
  if(!starts.includes(key)||typeof url!=='string'||!/^https?:\/\//i.test(url))
    throw Error('Could not verify the reference upload. No generation submitted.');
  return {first:key,verified:true};
}

export function gapFrameKeys(params:Record<string,unknown>,start:string,end:string){
  const first=starts.find(k=>single(params[k])===start);
  const last=ends.find(k=>single(params[k])===end);
  if(!start||!end||!first||!last)throw Error('This model cannot send both selected frames. Choose a first/last frame model.');
  return [first,last];
}

export function verifyGapUpload(keys:string[],payload:Record<string,unknown>,original:Record<string,unknown>){
  if(keys.length!==2||!starts.includes(keys[0])||!ends.includes(keys[1]))throw Error('Invalid gap frame mapping.');
  const urls=keys.map(k=>single(payload[k]));
  if(urls.some(url=>typeof url!=='string'||!/^https?:\/\//i.test(url))||
    (urls[0]===urls[1]&&single(original[keys[0]])!==single(original[keys[1]])))
    throw Error('Could not verify both frame uploads. No generation submitted.');
  return {first:keys[0],last:keys[1],verified:true};
}

// Web Crypto is unavailable on some LAN HTTP clients. Keep URL validation there.
export async function gapDigest(blob:Blob){
  if(!globalThis.crypto?.subtle)return undefined;
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function verifyGapBytes(blob:Blob,expected?:string){
  if(expected&&await gapDigest(blob)!==expected)throw Error('Frame changed since preview. Review both frames before generating.');
}
