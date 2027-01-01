import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {nativeShell} from '../components/agent/agentBridge';
import {ui} from '../i18n';
import type {AppTheme} from '../types';
import layout from './studioMenu.json';

export type HelpTopic = 'manual' | 'projectGuides' | 'searchManual';
export type HelpRequest = {topic: HelpTopic};
type MenuActions = Partial<Record<string, () => void>>;
const guides = new Set(['manual', 'projectGuides', 'searchManual']);

// Menu commands use callbacks from the active render. Never synthesize a key
// (the focused editor, text field and global shortcuts may all own that key).
export function useStudioMenu(actions: MenuActions, theme: AppTheme, blocked: boolean, isBlocked: () => boolean) {
  const invoke = nativeShell();
  const [ready, setReady] = useState(false);
  const latest = useRef(actions);
  useLayoutEffect(() => {latest.current = actions;});

  const entries: Record<string, [string, boolean]> = {};
  if (invoke) {
    for (const group of [...Object.keys(layout), 'Edit', 'Window']) {
      if (group !== 'Application') entries[group] = [ui(group), true];
    }
    for (const [id, label] of Object.values(layout).flat()) {
      if (!id) continue;
      const text = id === 'appearance' && theme === 'light' ? ui('Switch to dark theme') : ui(label);
      entries[id] = [text, !!actions[id] && (!blocked || guides.has(id))];
    }
  }
  const signature = JSON.stringify(entries);
  useEffect(() => {
    if (!invoke) return;
    let live = true;
    const sync = async (initial: boolean) => {
      try {
        const command = await invoke('sync_studio_menu', {entries: initial ? JSON.parse(signature) : null});
        if (!live) return;
        setReady(true);
        if (typeof command !== 'string' || !Object.hasOwn(latest.current, command)) return;
        // Subtools also open modal editors without rerendering the whole app.
        if (!guides.has(command) && isBlocked()) return;
        latest.current[command]?.();
      } catch {
        // Older shells and browser sessions retain all on-screen controls.
        if (live) setReady(false);
      }
    };
    const receive = () => void sync(false);
    window.addEventListener('mediakie:menu', receive);
    void sync(true);
    return () => {
      live = false;
      window.removeEventListener('mediakie:menu', receive);
    };
  }, [signature, invoke, isBlocked]);
  return ready;
}
