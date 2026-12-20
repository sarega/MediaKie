// Group frame requests before WebKit splits them across its per-host connections.
// Only retain URLs of tiles that have loaded. The browser owns the decoded images.
type Tile = { time: number; reveal: () => void; batch?: AbortController };
const waiting = new Map<string, Set<Tile>>();
const recent = new Map<string, { source: string; time: number }>();
export const hasTile = (endpoint: string) => recent.has(endpoint);
export function rememberTile(endpoint: string, source: string, time: number) {
  recent.delete(endpoint);
  recent.set(endpoint, { source, time });
  if (recent.size > 512) recent.delete(recent.keys().next().value!);
}
export function nearbyTile(source: string, time: number) {
  let distance = 1.01;
  let found: string | undefined;
  for (const [url, tile] of recent) {
    const delta = Math.abs(time - tile.time);
    if (tile.source === source && delta < distance) {
      distance = delta;
      found = url;
    }
  }
  return found;
}
export function scheduleTile(source: string, time: number, reveal: () => void) {
  let group = waiting.get(source);
  if (!group) {
    group = new Set();
    waiting.set(source, group);
    const pending = group;
    window.setTimeout(() => {
      waiting.delete(source);
      if (!pending.size) return;
      const times = [...new Set([...pending].map((t) => t.time))].sort((a, b) => a - b);
      if (times.length >= 5 && times.length <= 48 && times.at(-1)! - times[0] <= 4) {
        const controller = new AbortController();
        for (const tile of pending) tile.batch = controller;
        // A failed or cancelled prefetch never blocks normal image requests.
        void fetch('/api/desktop/filmstrip', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: source, times }),
        }).catch(() => {});
      }
      for (const tile of pending) tile.reveal();
    }, 24);
  }
  const tile: Tile = { time, reveal };
  group.add(tile);
  return () => {
    group.delete(tile);
    if (!group.size) tile.batch?.abort();
  };
}
