// Presentation only. Keep original names for searching, tooltips, prompts and project files.
export function shotDisplayName(name: string) {
  return name.replace(/^(?:Scene|ฉาก(?:ที่)?)\s*\d+\s*·\s*(?:\d+\s*·\s*)?(?=(?:Shot|ช็อต)\s*\d+\s*·)/i, '');
}

export function shortTrackName(label: string) {
  return label.split(/\s+·\s+/, 1)[0].trim() || label;
}
