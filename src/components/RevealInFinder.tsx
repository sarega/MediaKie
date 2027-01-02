import {ui} from '../i18n';
import React from 'react';
import { FolderOpen } from 'lucide-react';

export function normalizeLocalLibraryUrl(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  let pathname = url;
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      if (typeof window !== 'undefined' && parsed.origin !== window.location.origin) {
        return null;
      }
      pathname = parsed.pathname;
    } catch {
      return null;
    }
  } else {
    pathname = url.split(/[?#]/)[0];
  }
  return /^\/(?:shared-library\/|library\/|projects\/[^/]+\/library\/)/.test(pathname) ? pathname : null;
}

export function RevealInFinder({
  url,
  projectId,
  className,
  compact,
  onChoose,
}: {
  url: string;
  projectId: string;
  className?: string;
  compact?: boolean;
  onChoose?: () => void;
}) {
  const localPath = normalizeLocalLibraryUrl(url);
  if (!localPath) return null;
  const label = /Win/.test(navigator.platform) ? ui('Show in Explorer') : ui('Reveal in Finder');
  const reveal = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onChoose?.();
    try {
      const apiUrl = new URL('/api/reveal-file', window.location.href).toString();
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: localPath, projectId }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to reveal file in Finder.');
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : ui('Unable to reveal file in Finder.'));
    }
  };
  return (
    <button
      type="button"
      role={onChoose?'menuitem':undefined}
      className={className}
      data-tip={compact ? '' : undefined}
      aria-label={label}
      onClick={(event) => void reveal(event)}
    >
      <FolderOpen size={compact ? 16 : 14} className="shrink-0" aria-hidden="true" />
      <span className={compact ? 'sr-only' : undefined}>{label}</span>
    </button>
  );
}
