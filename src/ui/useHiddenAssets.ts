import { useState } from 'react';

// Visibility is a local preference, independent of the saved timeline.
export function useHiddenAssets(scope: string) {
  const key = 'kai:hidden:' + scope;
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
    catch { return new Set(); }
  });
  const [showing, setShowing] = useState(false);
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id); else next.add(id);
    try { localStorage.setItem(key, JSON.stringify([...next])); } catch { /* session only */ }
    setHidden(next);
  };
  return { showing, setShowing, toggle, matches: (id: string) => hidden.has(id) === showing };
}
