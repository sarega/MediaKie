import { useState } from 'react';

// Visibility is a local preference, independent of the saved timeline.
export function useHiddenAssets(scope: string) {
  const key = 'kai:hidden:' + scope;
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
    catch { return new Set(); }
  });
  const [showing, setShowing] = useState(false);
  const setHiddenFor = (ids: readonly string[], value: boolean) => {
    const next = new Set(hidden);
    for (const id of ids) {
      if (value) next.add(id); else next.delete(id);
    }
    try { localStorage.setItem(key, JSON.stringify([...next])); } catch { /* session only */ }
    setHidden(next);
  };
  const toggle = (id: string) => setHiddenFor([id], !hidden.has(id));
  return { hidden, showing, setShowing, toggle, setHiddenFor, matches: (id: string) => hidden.has(id) === showing };
}
