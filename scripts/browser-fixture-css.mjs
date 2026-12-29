import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';

// Browser fixtures run from file:// in a temporary folder. Keep the same
// font files as the built application without looking for /assets on disk.
export async function browserFixtureCss() {
  const directory = 'dist/assets';
  const files = await readdir(directory);
  const css = (await Promise.all(files.filter(name => name.endsWith('.css'))
    .map(name => readFile(join(directory, name), 'utf8')))).join('\n').replace(/@import url\([^;]+;?/g, '');
  const fonts = new Map();
  const pattern = /url\((["']?)\/assets\/([\w.-]+\.woff2)\1\)/g;
  for (const [, , name] of css.matchAll(pattern)) {
    if (!fonts.has(name)) fonts.set(name, await readFile(join(directory, name), 'base64'));
  }
  return css.replace(pattern, (_, quote, name) => 'url("data:font/woff2;base64,' + fonts.get(name) + '")');
}
