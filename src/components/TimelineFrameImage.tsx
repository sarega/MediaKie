import {ui} from '../i18n';
import React, { useEffect, useState } from 'react';
import { browserFrame } from '../models/browserFrame';
import { hasTile, nearbyTile, rememberTile, scheduleTile } from '../models/filmstripQueue';
export function TimelineFrameImage({
  endpoint,
  videoUrl,
  time,
  transform,
  transformedEndpoint = false,
}: {
  key?: string;
  endpoint?: string;
  videoUrl: string;
  time: number;
  transform?: string;
  transformedEndpoint?: boolean;
}) {
  const [fallback, setFallback] = useState<string | null>(null);
  const [serverFailed, setServerFailed] = useState(!endpoint);
  const [failed, setFailed] = useState(false);
  const precise = endpoint?.endsWith('&tile=frame');
  const [visible, setVisible] = useState(() => !precise || hasTile(endpoint!));
  const [placeholder, setPlaceholder] = useState(() => (precise && !visible ? nearbyTile(videoUrl, time) : undefined));
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!precise || hasTile(endpoint!)) {
      setVisible(true);
      return;
    }
    return scheduleTile(videoUrl, time, () => setVisible(true));
  }, [videoUrl, time, precise, endpoint]);
  useEffect(() => {
    setServerFailed(!endpoint);
    setFallback(null);
    setFailed(false);
  }, [endpoint, videoUrl, time]);
  useEffect(() => {
    if (!serverFailed) return;
    const controller = new AbortController();
    void browserFrame(videoUrl, time, controller.signal)
      .then((url) => {
        if (!controller.signal.aborted) setFallback(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [serverFailed, videoUrl, time]);
  const src = serverFailed ? fallback : visible ? endpoint : undefined;
  const imgTransform = serverFailed || !transformedEndpoint ? transform : undefined;
  return (
    <>
      {loadedSrc && loadedSrc !== src && (
        <img
          src={loadedSrc}
          style={{ transform: imgTransform }}
          draggable={false}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {!loadedSrc && placeholder && !failed && (
        <span
          aria-hidden
          className="absolute inset-0 bg-cover bg-center opacity-40 blur-sm"
          style={{ backgroundImage: 'url("' + placeholder + '")', transform }}
        />
      )}
      {!loadedSrc && (
        <span className="absolute inset-0 flex items-center justify-center text-[9px] text-neutral-500">
          {failed ? ui('Unavailable') : '…'}
        </span>
      )}
      {src && (
        <img
          src={src}
          style={{ transform: imgTransform }}
          draggable={false}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onLoad={() => {
            setLoadedSrc(src);
            if (placeholder) setPlaceholder(undefined);
            if (!serverFailed && endpoint?.includes('&tile=')) rememberTile(endpoint, videoUrl, time);
          }}
          onError={() => {
            if (serverFailed) setFailed(true);
            else setServerFailed(true);
          }}
        />
      )}
    </>
  );
}
