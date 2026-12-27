import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { cancelMediaScrub, seekPreviewMedia } from '../models/scrubMedia';

// The unrendered canvas can have a base, transition and multiple overlays.
// Each decoder has its own source time, including after metadata loads.
export function ScrubVideo({
  time,
  scrubbing,
  ...props
}: ComponentPropsWithoutRef<'video'> & { time: number; scrubbing: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    const video = ref.current!;
    return () => cancelMediaScrub(video);
  }, [props.src]);
  useLayoutEffect(() => {
    const video = ref.current!;
    if (video.readyState >= 1) seekPreviewMedia(video, time, scrubbing);
  }, [props.src, time, scrubbing]);
  return (
    <video
      {...props}
      ref={ref}
      muted
      playsInline
      onLoadedMetadata={(event) => seekPreviewMedia(event.currentTarget, time, scrubbing)}
    />
  );
}
