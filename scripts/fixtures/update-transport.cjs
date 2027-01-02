// Loaded only by the disposable desktop server in check-update-ui.mjs.
const fs=require('node:fs');
const mock=JSON.parse(fs.readFileSync('update-fixture.json','utf8'));
const native=global.fetch;
global.fetch=async(url,options)=>{
  const address=String(url);
  if(address.startsWith('http://127.0.0.1:'))return native(url,options);
  if(address==='https://api.kie.ai/api/v1/models')return Response.json({code:200,data:{models:mock.rows}});
  if(address==='https://kie.ai/')return new Response(mock.menu);
  const pkg=/^https:\/\/registry\.npmjs\.org\/@opencode%2f([a-z0-9-]+)\/latest$/.exec(address)?.[1];
  if(pkg)return Response.json({name:'@opencode/'+pkg,version:pkg==='plugin'?'2.7.0':'2.8.1'});
  if(address.startsWith('https://registry.npmjs.org/@hyperframes%2f'))return Response.json({version:mock.onlyOpenCode?'0.10.87':'0.10.88'});
  if(address==='https://api.github.com/repos/anomalyco/bloodshot/releases/latest')return Response.json({tag_name:'v0.1.2'});
  if(address.includes('credit'))return Response.json({code:200,data:25});
  if(options?.method==='POST')fs.writeFileSync('unexpected-provider-post','1');
  throw Error('Fixture blocks all other external requests.');
};
