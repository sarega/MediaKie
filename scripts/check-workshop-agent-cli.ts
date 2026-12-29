// Optional protocol smoke test with installed CLI binaries and a loopback-only
// model fixture. No login data, user settings, actual project or paid request.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { promises as fs, accessSync, constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { toolLocations, runCli, globalInstructionsStamp } from '../providers/workshop-agent-cli';

const fixture = {answer:'Local test only',drafts:[{
  label:'Test outlines',layout:'keep',look:'warm',moon:null,lines:[{points:[60,40,210,180],color:'#123456',size:3}],
}]};
const jpeg='data:image/jpeg;base64,'+execFileSync(process.env.FFMPEG_PATH||'ffmpeg',[
  '-v','error','-f','lavfi','-i','color=red:s=32x32:d=1','-frames:v','1','-c:v','mjpeg','-f','image2pipe','-',
]).toString('base64');
const dir=await fs.mkdtemp(join(tmpdir(),'agent-cli-test-'));
const calls:any[]=[];
let toolName='',draft=false;
const server=createServer(async(req,res)=>{
  const parts:Buffer[]=[];
  for await(const part of req) parts.push(part);
  const url=req.url.split('?')[0];
  if(url.endsWith('/models')) {res.setHeader('content-type','application/json');res.end('{"data":[]}');return;}
  if(!url.endsWith('/responses') && !url.endsWith('/messages')) {res.writeHead(404);res.end('{}');return;}
  const body=JSON.parse(Buffer.concat(parts).toString());
  const tools=(body.tools||[]).map((t:any)=>t.name??t.type);
  const content=JSON.stringify(body.input||body.messages);
  calls.push({url,tools,sent:content.includes('artist-test'),image:content.includes('image/jpeg'),hasSchema:!!body.text?.format?.schema||!!body.output_config?.format,
    custom:JSON.stringify(body).match(/fixture-private[\w-]+/g)||[]});
  console.log(toolName,calls.at(-1));
  const text=draft ? JSON.stringify(fixture) : fixture.answer;
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
  const event=(obj:any)=>res.write('event: '+obj.type+'\ndata: '+JSON.stringify(obj)+'\n\n');
  if(url.endsWith('/responses')) {
    const response={id:'resp_fixture',object:'response',created_at:Date.now()/1000|0,model:body.model};
    const message={id:'msg_fixture',type:'message',role:'assistant',content:[{type:'output_text',text,annotations:[]}]};
    event({type:'response.created',response:{...response,status:'in_progress',output:[]}});
    event({type:'response.output_item.added',output_index:0,item:{...message,content:[]}});
    event({type:'response.output_text.delta',item_id:message.id,output_index:0,content_index:0,delta:text});
    event({type:'response.output_item.done',output_index:0,item:message});
    event({type:'response.completed',response:{...response,status:'completed',output:[message],usage:{input_tokens:20,output_tokens:6,total_tokens:26}}});
  } else {
    const structured=tools.includes('StructuredOutput') && draft;
    event({type:'message_start',message:{id:'msg_fixture',type:'message',role:'assistant',content:[],model:body.model,stop_reason:null,stop_sequence:null,usage:{input_tokens:30,output_tokens:1}}});
    event({type:'content_block_start',index:0,content_block:structured?{type:'tool_use',id:'toolu_123',name:'StructuredOutput',input:{}}:{type:'text',text:''}});
    event({type:'content_block_delta',index:0,delta:structured?{type:'input_json_delta',partial_json:text}:{type:'text_delta',text}});
    event({type:'content_block_stop',index:0});
    event({type:'message_delta',delta:{stop_reason:structured?'tool_use':'end_turn',stop_sequence:null},usage:{output_tokens:20}});
    event({type:'message_stop'});
  }
  res.end();
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+(server.address() as any).port;
try {
  for(const tool of ['codex','claude'] as const) {
    if(process.argv[2] && process.argv[2]!==tool)continue;
    toolName=tool;
    const binary=toolLocations(tool).find(p=>{try{accessSync(p,constants.X_OK);return true;}catch{return false;}});
    assert.ok(binary,'Install '+tool+' for this optional smoke test.');
    const home=join(dir,tool);
    await fs.mkdir(home);
    assert.equal(await globalInstructionsStamp(home),'');
    await fs.writeFile(join(home,'AGENTS.md'),'fixture-private-instruction');
    assert.ok(await globalInstructionsStamp(home));
    await fs.writeFile(join(home,'CLAUDE.md'),'fixture-private-claude');
    await fs.mkdir(join(home,'skills','private-skill'),{recursive:true});
    await fs.writeFile(join(home,'skills','private-skill','SKILL.md'),'---\nname: private-skill\ndescription: fixture-private-skill\n---\n');
    // Isolate all CLI state and make outbound provider endpoints unreachable.
    // Only static fixture arguments are set here, never user data.
    const extra=tool==='codex'?[
      '-c','model_provider="test"','-c','model_providers.test={name="fixture",base_url="'+base+'/v1",wire_api="responses",supports_websockets=false,request_max_retries=0,stream_max_retries=0}',
      '-c','model="gpt-5.4"','-c','model_verbosity="low"',
    ]:[];
    const script=join(home,'run');
    const quote=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'";
    await fs.writeFile(script,[
      '#!/bin/sh',
      'export HOME='+quote(home)+' CODEX_HOME='+quote(home)+' CLAUDE_CONFIG_DIR='+quote(home),
      'export OPENAI_BASE_URL='+base+'/v1 ANTHROPIC_BASE_URL='+base+' ANTHROPIC_API_KEY=fixture-only',
      'export HTTP_PROXY=http://127.0.0.1:1 HTTPS_PROXY=http://127.0.0.1:1 NO_PROXY=127.0.0.1',
      'export DISABLE_TELEMETRY=1 DISABLE_ERROR_REPORTING=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1',
      'exec '+[binary,...extra].map(quote).join(' ')+' "$@"',
    ].join('\n'),{mode:0o700});
    for(const mode of ['chat','draft'] as const) {
      draft=mode==='draft';
      const count=calls.length;
      const answer=await runCli(tool,script,{
        mode,images:draft?[jpeg]:[],text:'artist-test',instructions:'Return the requested content.',signal:AbortSignal.timeout(35000),
      });
      assert.equal(draft?JSON.parse(answer.text).answer:answer.text,fixture.answer);
      const sent=calls.slice(count).filter(c=>c.sent);
      assert.equal(sent.length,1);
      assert.equal(sent[0].image,draft);
      assert.ok(sent[0].tools.every((t:string)=>['message_user','StructuredOutput','DeferredToolPlaceholder'].includes(t)),sent[0].tools.join(','));
      // Only Codex's own global instructions can be injected outside the
      // brief. Their presence must be detected and disclosed at review.
      assert.deepEqual(sent[0].custom,tool==='codex' && mode==='chat'?['fixture-private-instruction']:[]);
      await fs.writeFile(join(home,'AGENTS.md'),'');
      assert.equal(await globalInstructionsStamp(home),'');
      console.log(tool,mode,'passed with synthetic model response');
    }
  }
} finally {
  server.closeAllConnections();
  server.close();
  await fs.rm(dir,{recursive:true,force:true});
}
