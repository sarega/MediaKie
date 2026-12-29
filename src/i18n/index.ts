import { useLayoutEffect, useSyncExternalStore } from 'react';
import thai from './th.json';

// Only presentation strings go through these catalogs. Project content,
// route names, option values and the provider protocol stay language-neutral.
type Catalog = Readonly<Record<string, string>>;
const catalogs = {
  en: { name: 'English', messages: {} as Catalog },
  th: { name: 'ไทย', messages: thai as Catalog },
};
export type Language = keyof typeof catalogs;
export const languages = (Object.keys(catalogs) as Language[]).map((id) => ({ id, name: catalogs[id].name }));
const storageKey = 'kie_interface_language';
function readLanguage(): Language {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && Object.hasOwn(catalogs, saved)) return saved as Language;
  } catch {
    /* Storage may be unavailable in a private browser context. */
  }
  return typeof navigator !== 'undefined' && /^th\b/i.test(navigator.language) ? 'th' : 'en';
}
let active = readLanguage();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => active;
export function useLanguage() {
  const language = useSyncExternalStore(subscribe, snapshot, snapshot);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return language;
}
export function previewLanguage(language: Language) {
  if (active === language || !Object.hasOwn(catalogs, language)) return;
  active = language;
  for (const notify of listeners) notify();
}

type DesktopShell = Window & {
  __MEDIAKIE_DESKTOP__?: boolean;
  __TAURI_INTERNALS__?: { invoke: (command: string, args?: { language: Language }) => Promise<unknown> };
};
function desktopInvoke() {
  const shell = typeof window !== 'undefined' ? (window as DesktopShell) : undefined;
  return shell?.__MEDIAKIE_DESKTOP__ ? shell.__TAURI_INTERNALS__?.invoke : undefined;
}

function mirrorDesktopLanguage(language: Language) {
  try {
    if (localStorage.getItem(storageKey) !== language) localStorage.setItem(storageKey, language);
  } catch {
    // The desktop preference is available even when WebKit storage is full.
  }
}

// WebKit may close before its local storage reaches disk. Read the device preference
// before the first render and retain the previous browser choice on older installs.
export async function restoreDesktopLanguage() {
  const invoke = desktopInvoke();
  if (!invoke) return;
  try {
    const saved = await invoke('get_interface_language');
    if (typeof saved !== 'string' || !Object.hasOwn(catalogs, saved)) return;
    previewLanguage(saved as Language);
    mirrorDesktopLanguage(saved as Language);
  } catch {
    // Keep the previous browser setting or system default.
  }
}

export async function saveLanguage(language: Language) {
  const invoke = desktopInvoke();
  try {
    if (invoke) await invoke('save_interface_language', { language });
    else localStorage.setItem(storageKey, language);
  } catch {
    throw new Error(ui('Could not save settings.'));
  }
  if (invoke) mirrorDesktopLanguage(language);
  previewLanguage(language);
}

// A single-pass substitution leaves literal braces and dollar signs inside
// filenames, actor names and other parameters untouched.
export function translate(language: Language, source: string, ...values: unknown[]): string {
  const messages = catalogs[language].messages;
  const translated = Object.hasOwn(messages, source) ? messages[source] : source;
  if (!values.length) return translated;
  return translated.replace(/\{(\d+)\}/g, (literal, index) =>
    Number(index) < values.length ? String(values[Number(index)]) : literal,
  );
}

export function uiDate(value: string | number, dateOnly = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return ui('Date unavailable');
  const locale = active === 'th' ? 'th-TH' : active;
  return dateOnly ? date.toLocaleDateString(locale) : date.toLocaleString(locale);
}

export function ui(source: string, ...values: unknown[]): string {
  return translate(active, source, ...values);
}
