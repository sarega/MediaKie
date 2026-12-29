import {ui} from '../../i18n';
import React, { useEffect, useRef, useState } from 'react';
import type { Span } from '../../models/productionSession';
import { renderShotSource } from '../../models/sessionSubmit';
import { btn, hint, time, useSession } from './controls';

export function CameraSound({range}: {range: Span}) {
  const { projectId, sequence, revision, flush, notice } = useSession();
  const inflight = useRef<AbortController>();
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState('');
  useEffect(() => {
    setUrl('');
    setLoading(false);
    return () => inflight.current?.abort();
  }, [projectId, sequence, range.from, range.to]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  async function listen() {
    inflight.current?.abort();
    const control = new AbortController();
    inflight.current = control;
    setLoading(true);
    try {
      const saved = await flush?.();
      if (control.signal.aborted) return;
      const wav = await renderShotSource(projectId, saved?.revision ?? revision, sequence, undefined, 'audio', control.signal, range);
      if (!control.signal.aborted) setUrl(URL.createObjectURL(wav));
    } catch (e) {
      if (!control.signal.aborted) notice(e.message);
    } finally {
      if (!control.signal.aborted) setLoading(false);
    }
  }
  return (
    <div className="space-y-1 border-l-2 border-amber-400 pl-2">
      <p className={hint}>{ui('Original V1 audio ·')} {time(range.from)}–{time(range.to)}{ui('. Includes muted camera sound. Only this audio is sent. Check for background voices first.')}</p>
      {url ? <audio className="h-9 w-full" aria-label={ui('Camera audio preview')} controls src={url} /> :
        <button className={btn} disabled={loading} onClick={() => void listen()}>
          {loading ? ui('Preparing…') : ui('Listen to source locally')}
        </button>}
    </div>
  );
}
