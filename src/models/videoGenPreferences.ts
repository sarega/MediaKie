// A generation preference belongs to the device, independent of the project raster.
// Keep the original preference when a model offers only higher resolutions.
const key = 'mediakie:ai-gen-resolution';
export function videoResolutionPreference() {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

export function rememberVideoResolution(value: string) {
  if (!value) return;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* keep in-memory selection */
  }
}

export function videoResolution(
  choices: readonly string[],
  fallback?: string,
  saved = videoResolutionPreference(),
) {
  const match = (value?: string) => choices.find((item) => item.toLowerCase() === value?.toLowerCase());
  return match(saved) ?? match(fallback) ?? choices[0] ?? fallback ?? '';
}
