import {mapTrackMentions} from './sceneRules';
import type {Binding} from './shooting';
import {shortTrackName} from './editorLabels';
import type {MediaManifestEntry} from './shootingCompiler';

// A reference can appear in several segments, and preview and submission can
// use different trims of the same asset. Preserve the compiler's actual slots.
export function shotInputs(manifest: MediaManifestEntry[], prompt: string, mediaTracks: string[]) {
  const included = manifest.filter(m => m.status === 'included');
  const unused = manifest.filter(m => m.status !== 'included');
  const counts = {image: 0, video: 0, audio: 0};
  for (const slot of included) counts[slot.kind]++;

  const skipped: string[] = [];
  const sent = new Set(included.flatMap(m => m.trackLabels.map(n => n.trim().toLowerCase())));
  const names = [...mediaTracks, ...manifest.flatMap(m => m.trackLabels)];
  if (!names.some(n => shortTrackName(n).toLowerCase() === 'animatic')) names.push('Animatic');
  const seen = new Set<string>();
  mapTrackMentions(prompt, names, (mention, key) => {
    if ((!key || !sent.has(key)) && !seen.has(mention.toLowerCase())) skipped.push(mention);
    seen.add(mention.toLowerCase());
    return mention;
  });
  return {included, unused, counts, skipped};
}

// Require the same trim that the compiler lists. A single source can be
// recut on the same track, and stills are deduplicated across the entire shot.
export function previewBinding(entry: MediaManifestEntry, bindings: Binding[], frame: number) {
  if (entry.status !== 'preview-only') return;
  const matches = bindings.filter(({track, region, sourceIn, sourceOut}) =>
    entry.trackLabels.includes(track.label) && region.kind === 'media' && region.usage === 'preview' &&
    region.assetIds.includes(entry.assetId) && (entry.kind === 'image' ||
      (Math.abs(sourceIn-entry.sourceIn)<0.00051 && Math.abs(sourceOut-entry.sourceOut)<0.00051)));
  return matches.find(({region}) => region.inFrame <= frame && frame < region.outFrame) || matches[0];
}
