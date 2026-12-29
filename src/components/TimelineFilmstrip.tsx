import {ui} from '../i18n';
import React from 'react';
import type {ProductionAsset, SequenceClip} from '../models/assets';
import {clipFlipTransform, clipSourceTime, clipSpeed, timelineFilmstrip, timelineTimecode} from '../models/sequence';
import {TimelineFrameImage} from './TimelineFrameImage';

type Props = {
  clip: SequenceClip;
  offset: number;
  zoom: number;
  fps: number;
  viewport: {left: number; width: number};
  desktop: boolean;
  assets: ProductionAsset[];
  sources: SequenceClip[];
  previewUrl?: string;
};

// The rendered clip-frame API is indexed by V1 only. A stacked clip always
// samples its own media, even when a different track covers it in the viewer.
export const TimelineFilmstrip = React.memo(function TimelineFilmstrip({
  clip, offset, zoom, fps, viewport, desktop, assets, sources, previewUrl,
}: Props) {
  const tiles = timelineFilmstrip(clip, offset, zoom, fps, viewport);
  if (!tiles.length) return null;
  const parts = clip.takeStack ? sources.filter(c => c.takePart?.clipId === clip.id) : [];
  const index = previewUrl ? sources.findIndex(c => c.id === clip.id) : -1;
  const step = Math.max(1, Math.round(72 * fps / zoom)) / fps * clipSpeed(clip);
  const level = step >= 5 ? 5 : step >= 1 ? 1 : step >= .25 ? .25 : 0;

  return <span className="absolute inset-x-0 bottom-0 top-5 overflow-hidden" data-testid="timeline-filmstrip">
    {tiles.map(tile => {
      let part = clip, frame = tile.frame;
      for (const segment of parts) {
        if (frame < segment.takePart.frames) {
          part = segment;
          break;
        }
        frame -= segment.takePart.frames;
      }
      const media = assets.find(a => a.id === part.assetId);
      if (!media) return null;
      const localTime = (part === clip ? tile.frame : frame) / fps;
      const source = clipSourceTime(part, localTime, fps);
      const local = /^\/(library|projects|shared-library)\//.test(media.url);
      const clipIndex = previewUrl && part !== clip ? sources.indexOf(part) : index;
      const mixed = !!previewUrl && clipIndex >= 0;
      const time = desktop && !mixed && level ? Math.max(part.start, Math.floor(source / level) * level) : source;
      const mode = desktop ? (level ? '&tile=1' : '&tile=frame') : '';
      const endpoint = mixed
        ? previewUrl.replace(/\/media$/, '/clip-frame') + '?clip=' + clipIndex + '&time=' + localTime.toFixed(6)
        : local ? '/api/media/frame?url=' + encodeURIComponent(media.url) + '&time=' + time.toFixed(6) + mode : undefined;
      return <span key={tile.frame+'-'+source.toFixed(6)} data-frame-time={tile.timelineTime}
        data-source-time={source} data-frame-endpoint={endpoint} data-frame-asset={media.id}
        title={ui('Timeline {0} · Source {1} s', timelineTimecode(tile.timelineTime,fps), source.toFixed(3))}
        className="absolute inset-y-0 overflow-hidden border-r border-black/60 bg-neutral-800"
        style={{left:tile.left,width:tile.width}}>
        {media.kind==='image'
          ? <img src={media.url} alt="" draggable={false} style={{transform:clipFlipTransform(part)}} className="absolute inset-0 h-full w-full object-cover"/>
          : <TimelineFrameImage key={media.url} endpoint={endpoint} videoUrl={media.url} time={time}
              transform={clipFlipTransform(part)} transformedEndpoint={mixed}/>}
      </span>;
    })}
  </span>;
});
