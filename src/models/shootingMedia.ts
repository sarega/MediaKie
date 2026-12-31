import type {ProductionAsset} from './assets';
import type {TakeSnapshot} from './shootingTakes';
import {getShootingCapability} from './shootingModels';
import {wan30Media} from './wan30';

type Slot = TakeSnapshot['manifest'][number];

function needsPreparation(slot: Slot, asset: ProductionAsset) {
  // A full 92/24 s render recorded as 3.833 should use the untouched file.
  if (slot.sourceIn > 0 || !asset.metadata.duration ||
    Math.abs(slot.sourceOut - asset.metadata.duration) > 0.001) return true;
  const mime = asset.metadata.mimeType?.split(';')[0].toLowerCase();
  if (slot.kind === 'audio') return mime ? !['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/wave'].includes(mime)
    : !/\.(wav|mp3)(?:$|[?#])/i.test(asset.url);
  return mime ? !['video/mp4','video/quicktime'].includes(mime) : !/\.(mp4|mov)(?:$|[?#])/i.test(asset.url);
}

// Provider URLs carry no edit points. Verify the entire frozen input list
// before preparing any cuts, preserving the order of Image1/Video1/Audio1.
export async function prepareTakeMedia(
  snapshot: TakeSnapshot, assets: ProductionAsset[], params: Record<string,unknown>,
  prepare: (slotId:string) => Promise<string>,
) {
  const cap=getShootingCapability(snapshot.modelId);
  if (!cap) throw Error('Shooting model unavailable.');
  if (cap.modality!=='video') return params;
  const inputs=snapshot.manifest.filter(m=>m.status==='included');
  const frames=inputs.filter(m=>m.roleSlot!=='reference');
  const refs=inputs.filter(m=>m.roleSlot==='reference');
  if (frames.length && refs.length) throw Error('Use either Reference or Start + End.');
  const byId=new Map(assets.map(a=>[a.id,a]));
  const result={...params};
  const pending: Array<{urls:string[], index:number, slot:Slot}>=[];
  for (const side of ['first','last'] as const) {
    const slot=frames.find(m=>m.roleSlot===side);
    const expected=slot && byId.get(slot.assetId);
    if (slot && (!expected?.url || expected.kind!=='image') ||
        (params[side+'_frame_url'] || undefined) !== expected?.url)
      throw Error('Check the start and end frames.');
  }
  for (const kind of ['image','video','audio'] as const) {
    const slots=refs.filter(m=>m.kind===kind);
    const key='reference_'+kind+'_urls';
    const urls=params[key]??[];
    if (!Array.isArray(urls) || urls.length!==slots.length) throw Error('Check the '+kind+' references before generating.');
    if (!slots.length) continue;
    const resolved=urls.slice();
    result[key]=resolved;
    for (const [index,slot] of slots.entries()) {
      const asset=byId.get(slot.assetId);
      if (!asset?.url || asset.kind!==kind || asset.url!==urls[index])
        throw Error('Check the '+kind+' references before generating.');
      if (kind==='image') continue;
      const tooLarge = snapshot.modelId==='wan/3-0-video' && asset.metadata.bytes>wan30Media[kind].maxMB*1_000_000;
      if (tooLarge || needsPreparation(slot,asset)) pending.push({urls:resolved,index,slot});
    }
  }
  for (const {urls,index,slot} of pending) {
    const url=await prepare(slot.slotId);
    if (!url) throw Error('Could not prepare the selected '+slot.kind+' range.');
    urls[index]=url;
  }
  return result;
}
