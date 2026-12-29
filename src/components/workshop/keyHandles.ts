// Two keys one frame apart can share the same 24px touch target. Pick by
// marker position instead of DOM order without shrinking the hit area.
export function nearestHandle(
  event: { target: EventTarget; clientX: number; clientY: number },
  selector: string,
) {
  const hit = (event.target as Element).closest<HTMLButtonElement>(selector);
  if (!hit) return null;
  const { clientX: x, clientY: y } = event;
  let nearest = hit,
    distance = Infinity;
  for (const button of document.elementsFromPoint(x, y)) {
    if (
      !(button instanceof HTMLButtonElement) ||
      button.parentElement !== hit.parentElement ||
      !button.matches(selector)
    )
      continue;
    const r = button.getBoundingClientRect();
    const d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2);
    if (d < distance) {
      nearest = button;
      distance = d;
    }
  }
  return nearest;
}
