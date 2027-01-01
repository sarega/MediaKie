import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {basename} from 'node:path';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Markdown} from 'markdown-to-jsx/react';
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const toc=await json('manual/contents.json');
const samples=await json('manual/examples.json');
const menu=await json('src/ui/studioMenu.json');
const th=await json('src/i18n/th.json');
const ids=Object.values(toc).flat();
assert.equal(new Set(ids).size,ids.length,'duplicate guide');
assert.deepEqual(Object.keys(samples),toc['Project Guides']);
const images=new Set();
const commands=new Set();
for (const section of ['Edit','Window',...Object.keys(toc),...Object.keys(menu)]) {
  if (section!=='Application') assert.ok(th[section],section);
}
for(const [id,label] of Object.values(menu).flat()){
  if(!id)continue;
  assert(!commands.has(id)&&th[label],id+' / '+label);
  commands.add(id);
}
for(const action of ['manual','projectGuides','searchManual','settings','shortcuts','goEditing','goShooting'])assert(commands.has(action));
for (const lang of ['th','en']) {
  const dir='manual/'+lang;
  assert.deepEqual((await readdir(dir)).filter(f=>f.endsWith('.md')).sort(),ids.map(i=>i+'.md').sort());
  for (const id of ids) {
    const filename=dir+'/'+id+'.md';
    const source=await readFile(filename,'utf8');
    assert.match(source,/^# .+\n\n[^#\n].+\n\n/,filename);
    assert.doesNotMatch(source,/\b(?:https?|javascript|file|data):\/|[\x00-\x08]|\/Users\/|\/private\/|\bbuild\/|\.app\b|[<](?:script|iframe|style|object|svg|form)\b/i,filename);
    const html=renderToStaticMarkup(createElement(Markdown,{options:{forceBlock:true,disableParsingRawHTML:true,disableAutoLink:true}},source));
    assert.equal((html.match(/<h1\b/g)||[]).length,1,filename);
    assert.doesNotMatch(html,/<(?:input|iframe|script|object|embed|svg|style)\b/i,filename);
    if(source.includes('|---'))assert.ok(html.includes('<table'),filename);
    for (const [,attr,dest] of html.matchAll(/<(img|a)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) {
      if(attr==='img'){
        assert.match(dest,/^\.\.\/images\/[a-z0-9-]+\.png$/,filename);
        images.add(basename(dest));
      }else assert.ok(ids.some(i=>dest===i+'.md'),filename+' → '+dest);
    }
  }
}
assert.deepEqual([...images].sort(),(await readdir('manual/images')).filter(f=>f.endsWith('.png')).sort());
const installed=new Set(await readdir('manual/examples').catch(()=>[]));
let available=0;
for (const {file,sha256,bytes} of Object.values(samples).flat()){
  const name=basename(file);
  assert.match(name,/^[a-zA-Z0-9-]+\.(?:mp4|kaiproject\.zip)$/);
  if(!installed.has(name)&&!process.argv.includes('--examples'))continue;
  const payload=await readFile('manual/examples/'+name);
  assert.equal(payload.length,bytes,name);
  assert.equal(createHash('sha256').update(payload).digest('hex'),sha256,name);
  available++;
}
console.log('Manual OK · '+ids.length+' chapters × 2 languages · '+images.size+' figures · '+commands.size+' menu commands · '+available+' verified examples');
