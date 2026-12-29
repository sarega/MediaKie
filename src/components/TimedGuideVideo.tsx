import { useLayoutEffect, useRef } from 'react';

// The timeline owns time. Keep the decoder moving between ticks, but always
// park on the requested reference frame after scrubbing or pausing.
export function TimedGuideVideo({
  src,
  time,
  playing,
  fps,
  className,
}: {
  src: string;
  time: number;
  playing: boolean;
  fps: number;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    function sync() {
      if (!playing) el.pause();
      if (!el.readyState) return;
      const target = Math.max(0, Math.min(time, el.duration - 0.5 / fps));
      const parked = !playing || time >= el.duration;
      if (Math.abs(el.currentTime - target) > (parked ? 0.45 / fps : 0.1)) {
        if (parked || !el.seeking) el.currentTime = target;
      }
      if (!parked && el.paused) void el.play().catch(() => {});
    }
    sync();
    el.addEventListener('loadedmetadata', sync);
    return () => el.removeEventListener('loadedmetadata', sync);
  }, [time, playing, fps, src]);
  return <video key={src} ref={ref} src={src} muted playsInline preload="auto" className={className} />;
}
