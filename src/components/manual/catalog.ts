import {ui,type Language} from '../../i18n';
import contents from '../../../manual/contents.json';
import examples from '../../../manual/examples.json';

// This module is loaded only on the first Help request. Vite includes the
// text in that chunk and emits image URLs without fetching the screenshots.
const docs = import.meta.glob<string>('../../../manual/{th,en}/*.md', {
  eager:true, import:'default', query:'?raw',
});
const pictures = import.meta.glob<string>('../../../manual/images/*.png', {
  eager:true, import:'default', query:'?url',
});
export const picture = (src:string) =>
  /^\.\.\/images\/[a-z0-9-]+\.png$/.test(src) ? pictures['../../../manual/'+src.slice(3)] : undefined;

type Sample = {file:string; bytes:number; sha256:string};
export const filename = (file:string) => file.split('/').pop()!;
export const samplePath = (file:string) => '/manual/examples/'+encodeURIComponent(filename(file));
export const projectSection = 'Project Guides';

function read(id:string, lang:Language) {
  const source = docs['../../../manual/'+lang+'/'+id+'.md'].trim();
  const [heading, ...rest] = source.split('\n');
  const body = rest.join('\n').trim();
  const title = heading.replace(/^#\s+/, '');
  const plain = body.replace(/^```prompt-[a-z-]+$/gm,'').replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/[*#`|]/g,'').replace(/\s+/g,' ').trim();
  return {title,body,plain};
}

export const chapters = Object.entries(contents).flatMap(([section,ids])=>ids.map(id=>({
  id,section,th:read(id,'th'),en:read(id,'en'),
  samples:(examples as Record<string, Sample[]>)[id] ?? [],
})));
export type Chapter = typeof chapters[number];
export const findChapter = (id:string) => chapters.find(c=>c.id===id);

// Both languages are indexed. The English button name is often what the
// filmmaker remembers, even while reading the Thai edition.
export function searchChapters(query:string, lang:Language) {
  const terms=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const alt = lang==='th'?'en':'th';
  const matches = [];
  for (const chapter of chapters) {
    const title = (chapter[lang].title+' '+chapter[alt].title+' '+chapter.id).toLowerCase();
    const text = chapter[lang].plain;
    const content = text.toLowerCase();
    const other = chapter[alt].plain;
    const all = [title,content,other,chapter.section,ui(chapter.section),...chapter.samples.map(s=>filename(s.file))].join(' ').toLowerCase();
    if (!terms.every(term=>all.includes(term))) continue;
    const term = terms.find(t=>!title.includes(t)&&content.includes(t)) ?? terms[0];
    const excerpt = content.includes(term)||title.includes(term)?text:other;
    const i = Math.max(0,excerpt.toLowerCase().indexOf(term)-27);
    matches.push({chapter, score:terms.filter(t=>title.includes(t)).length,
      snippet:(i?'…':'')+excerpt.slice(i,i+100)+(excerpt.length>i+100?'…':'')});
  }
  return matches.sort((a,b)=>b.score-a.score);
}
