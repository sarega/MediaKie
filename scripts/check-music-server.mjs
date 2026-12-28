// Run production HTTP routes in isolated storage with a fetch-only fixture.
// No provider credentials or external network calls; documentation-range IP
// passes the existing public-URL guard and never leaves the process.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
const directory=await mkdtemp(join(tmpdir(),'mediakie-music-http-'));
const port=36100+Math.floor(Math.random()*1000),base='http://127.0.0.1:'+port;
const full=Buffer.from('4d546864000000060000000100604d54726b0000000c00903c4060803c0000ff2f00','hex');
const melody=Buffer.from('4d546864000000060000000100604d54726b0000000400ff2f00','hex');
let server;
try{
 const preload=join(directory,'mock-fetch.cjs');
 await writeFile(preload,`globalThis.fetch=async(url)=>{const u=new URL(String(url));if(u.hostname!=='203.0.113.10')throw Error('Unmocked remote request blocked');if(u.pathname==='/full.mid')return new Response(Buffer.from('${full.toString('hex')}','hex'),{headers:{'content-type':'application/octet-stream'}});if(u.pathname==='/empty.mid')return new Response(Buffer.from('${melody.toString('hex')}','hex'),{headers:{'content-type':'audio/midi'}});return new Response('<html>expired</html>',{headers:{'content-type':'text/html'}});};`);
 server=spawn(process.execPath,['--require',preload,resolve('dist/server.cjs')],{cwd:directory,env:{...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),KIE_API_KEY:'',OPENAI_API_KEY:'',HF_CREDENTIALS:'',HF_API_KEY_ID:'',HF_API_KEY_SECRET:''},stdio:['ignore','pipe','pipe']});
 await new Promise((res,rej)=>{let output='';const timer=setTimeout(()=>rej(Error('Fixture server startup failed '+output)),15000);const onData=b=>{output+=b;if(output.includes('Server running on '+base)){clearTimeout(timer);res();}};server.stdout.on('data',onData);server.stderr.on('data',onData);server.once('exit',code=>{clearTimeout(timer);rej(Error('Fixture server exited '+code+' '+output));});});
 const save=(url)=>fetch(base+'/api/projects/default/library/save-url',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url,type:'midi'})});
 for(const [name,expected] of [['full.mid',full],['empty.mid',melody]]){
  const response=await save('https://203.0.113.10/'+name);assert.equal(response.status,200);
  const {url}=await response.json();assert.match(url,/\.mid$/);assert.match(url,/^\/library\//);
  const bytes=await readFile(join(directory,'data','projects','default','library',url.split('/').at(-1)));assert.deepEqual(bytes,expected);
  const download=await fetch(base+'/api/download?url='+encodeURIComponent(url)+'&filename='+name);
  assert.equal(download.status,200);assert.match(download.headers.get('content-type'),/audio\/midi/);assert.match(download.headers.get('content-disposition'),/\.mid/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),expected);
 }
 const invalid=await save('https://203.0.113.10/expired.mid');assert.equal(invalid.status,422);assert.match((await invalid.json()).error,/valid Standard MIDI/);
 assert.equal((await save('http://127.0.0.1/private.mid')).status,400);
 console.log('Music HTTP regression: verified exact MIDI bytes, local .mid extension, empty melody, download MIME, invalid response rejection and existing private-network guard. No remote calls.');
}finally{
 if(server&&server.exitCode===null){server.kill();await Promise.race([new Promise(resolve=>server.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);}
 await rm(directory,{recursive:true,force:true});
}
