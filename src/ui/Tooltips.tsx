import React, {useEffect, useLayoutEffect, useState} from 'react';
import {createPortal} from 'react-dom';

// Icon-only buttons reuse their accessible name. Other controls can opt
// in with data-tip="" or provide a longer hint. Respect native titles.
// Portals keep the tooltip outside clipped toolbars and inside modal dialogs.
export function Tooltips() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const bubble = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer: number | undefined;
    let target: HTMLElement | null = null;
    const hide = () => {
      if (!target) return;
      window.clearTimeout(timer);
      target = null;
      setAnchor(null);
    };
    const show = (event: PointerEvent | FocusEvent) => {
      if ('pointerType' in event && (event.pointerType === 'touch' || event.buttons)) return;
      const next = event.target instanceof Element ?
        event.target.closest<HTMLElement>('[data-tip], button[aria-label]:not([title])') : null;
      if (!next || next === target || (event.type === 'focusin' && !(event.target instanceof Element && event.target.matches(':focus-visible')))) return;
      if (!next.hasAttribute('data-tip') && (next.textContent?.trim() || !next.querySelector(':scope > svg'))) return;
      hide();
      target = next;
      timer = window.setTimeout(() => {
        if (next.isConnected && next.getClientRects().length) setAnchor(next);
      }, event.type === 'focusin' ? 80 : 380);
    };
    const leave = (event: PointerEvent | FocusEvent) => {
      if (target && event.target instanceof Node && target.contains(event.target) &&
          !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) hide();
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') hide();
    };
    document.addEventListener('pointerover', show, true);
    document.addEventListener('pointerout', leave, true);
    document.addEventListener('focusin', show);
    document.addEventListener('focusout', leave);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', dismiss, true);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', show, true);
      document.removeEventListener('pointerout', leave, true);
      document.removeEventListener('focusin', show);
      document.removeEventListener('focusout', leave);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', dismiss, true);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);
  const id = React.useId();
  const hint = anchor?.dataset.tip || anchor?.getAttribute('aria-label');
  useLayoutEffect(() => {
    const tip = bubble.current;
    if (!anchor || !tip) return;
    const describedBy = anchor.getAttribute('aria-describedby');
    const extraHint = hint !== anchor.getAttribute('aria-label') && hint !== anchor.getAttribute('aria-description') &&
      hint !== anchor.textContent?.trim();
    if (extraHint) anchor.setAttribute('aria-describedby', [describedBy, id].filter(Boolean).join(' '));
    const r = anchor.getBoundingClientRect();
    const {width, height} = tip.getBoundingClientRect();
    const side = anchor.closest('.studio-nav') && r.right + width + 16 <= innerWidth;
    const x = side ? r.right + 8 : r.left + (r.width - width) / 2;
    const y = side ? r.top + (r.height - height) / 2 :
      r.bottom + height + 16 <= innerHeight ? r.bottom + 8 : r.top - height - 8;
    tip.style.left = Math.max(8, Math.min(x, innerWidth - width - 8)) + 'px';
    tip.style.top = Math.max(8, Math.min(y, innerHeight - height - 8)) + 'px';
    const observer = new ResizeObserver(() => {
      if (!anchor.getClientRects().length) setAnchor(null);
    });
    observer.observe(anchor);
    return () => {
      observer.disconnect();
      if (extraHint) {
        if (describedBy) anchor.setAttribute('aria-describedby', describedBy);
        else anchor.removeAttribute('aria-describedby');
      }
    };
  }, [anchor, hint, id]);
  return anchor && hint ? createPortal(
    <div id={id} className="studio-tip" role="tooltip" ref={bubble}>{hint}</div>,
    anchor.closest('dialog') || document.body,
  ) : null;
}
