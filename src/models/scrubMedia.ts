// While dragging, allow the decoder to finish the current frame. Keep only
// the newest destination and let a release, play or disposal supersede it.
const pending = new WeakMap<HTMLMediaElement, { time: number; resume: () => void }>();

export function cancelMediaScrub(media: HTMLMediaElement) {
  const job = pending.get(media);
  if (!job) return;
  media.removeEventListener('seeked', job.resume);
  media.removeEventListener('loadeddata', job.resume);
  pending.delete(media);
}

export function hasPendingMediaScrub(media: HTMLMediaElement) {
  return pending.has(media);
}

export function seekPreviewMedia(media: HTMLMediaElement, time: number, dragging: boolean) {
  const busy = dragging && media.seeking;
  // WKWebView can accept a seek at loadedmetadata, then report zero in
  // seeked as the first picture arrives. Recheck the latest target once.
  // A release still writes immediately even if an older seek is in flight.
  if (busy || (media.readyState < 2 && time > 0)) {
    const job = pending.get(media);
    if (job) {
      job.time = time;
    } else {
      const next = {
        time,
        resume() {
          if (media.seeking) return;
          cancelMediaScrub(media);
          if (media.paused && media.readyState >= 1 && Math.abs(media.currentTime - next.time) > 0.0001)
            media.currentTime = next.time;
        },
      };
      pending.set(media, next);
      media.addEventListener('seeked', next.resume);
      media.addEventListener('loadeddata', next.resume);
    }
    if (busy) return;
  } else {
    cancelMediaScrub(media);
  }
  if (Math.abs(media.currentTime - time) > 0.0001) media.currentTime = time;
}
