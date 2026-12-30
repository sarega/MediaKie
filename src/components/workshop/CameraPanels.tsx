import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Diamond, Film, PanelRight, RotateCcw } from 'lucide-react';
import { ui } from '../../i18n';
import { cameraLayoutKey, panelGap, readCameraLayout, resolveCameraLayout, type CameraPanel } from '../../models/cameraLayout';
import { EditorPanelDivider } from '../EditorPanelDivider';

function initialLayout() {
  try { return readCameraLayout(JSON.parse(localStorage.getItem(cameraLayoutKey))); }
  catch { return readCameraLayout(); }
}

export function useCameraPanels(expanded: boolean, clean: boolean, object=false) {
  const ref = useRef<HTMLElement>(null);
  const [graph, setGraph] = useState(false);
  const [prefs, setPrefs] = useState(initialLayout);
  const [bounds, setBounds] = useState({ width: 1280, height: 720, stacked: false });
  useLayoutEffect(() => {
    const main = ref.current;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const next = { width: Math.floor(width), height: Math.floor(height), stacked: getComputedStyle(main).display === 'flex' };
      setBounds(old => old.width === next.width && old.height === next.height && old.stacked === next.stacked ? old : next);
    });
    observer.observe(main);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    try { localStorage.setItem(cameraLayoutKey, JSON.stringify(prefs)); }
    catch { /* Continue with the current window's settings in private mode. */ }
  }, [prefs]);

  const layout = resolveCameraLayout(bounds, prefs, graph&&!object, expanded, clean);
  const { keys, animatic, inspector } = layout;
  const stacked = bounds.stacked && !expanded && !clean;
  const style = {
    '--lab-side': (inspector.visible ? inspector.value : 0) + 'px',
    '--lab-board': animatic.value + 'px',
    '--lab-keys': keys.value + 'px',
    '--lab-gap': panelGap + 'px',
    '--lab-editor-height': layout.editorHeight + 'px',
    '--lab-min-height': layout.minHeight + 'px',
  } as React.CSSProperties;

  const reset=()=>setPrefs(readCameraLayout());
  const controls = (
    <div role="group" aria-label={ui('Camera panels')} className="lab-panels">
      {([
        ['keys', Diamond, ui('Keyframes'), ui('Show keyframes'), ui('Hide keyframes')],
        ['animatic', Film, ui('Animatic'), ui('Show Animatic'), ui('Hide Animatic')],
        ['inspector', PanelRight, ui('Shot inspector'), ui('Show shot inspector'), ui('Hide shot inspector')],
      ] as const).map(([id, Glyph, name, open, close]) => {
        if (expanded && id !== 'keys') return null;
        const visible = layout[id].visible;
        return (
          <button key={id} type="button" data-lab-toggle={id} aria-expanded={visible}
            aria-controls={'lab-' + id} aria-label={visible ? close : open} data-tip=""
            onClick={() => setPrefs(p => ({ ...p, hidden: { ...p.hidden, [id]: visible } }))}>
            <Glyph aria-hidden size={15}/><span>{name}</span>
          </button>
        );
      })}
      {!expanded && <button type="button" data-lab-reset aria-label={ui('Reset layout')} data-tip=""
        onClick={reset}><RotateCcw aria-hidden size={15}/></button>}
    </div>
  );
  function divider(id: CameraPanel) {
    const { visible, value, size, min, max } = layout[id];
    if (!visible) return null;
    const label = id === 'keys' ? ui('Resize keyframes') : id === 'animatic' ? ui('Resize Animatic') : ui('Resize shot inspector');
    const change = (n?: number) => setPrefs(p => ({ ...p, sizes: { ...p.sizes, [size]: n } }));
    return <EditorPanelDivider data-lab-resize={id} aria-controls={'lab-' + id} label={label}
      orientation={id === 'inspector' && !stacked ? 'vertical' : 'horizontal'}
      direction={id === 'inspector' && stacked ? 1 : -1} min={min} max={max} value={value}
      onChange={change} onReset={() => change()} />;
  }
  const showInspector=()=>setPrefs(p=>({...p,hidden:{...p.hidden,inspector:false}}));
  return { ...layout, ref, style, controls, reset, divider, graph, setGraph, stacked,showInspector };
}
