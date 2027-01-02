// Reviewed market IDs, not patterns. Recheck the exact market page, input
// protocol and price before adding an ID. See docs/development/UPDATES.md.
export type KieProtocol='responses'|'messages'|'gemini'|'completions';
export type KiePlanner={
  protocol:KieProtocol;
  path:string;
  input:number;
  output:number;
  images:boolean;
};
export type KieSelection={ids:string[];revision:number};
const planners=new Map<string,KiePlanner>();
function register(protocol:KieProtocol,path:string,ids:string[],input:number,output:number){
  for(const id of ids)planners.set(id,{protocol,path,input,output,images:protocol==='gemini'||protocol==='responses'});
}
const codex='/codex/v1/responses',openai='/openai/v1/responses',claude='/claude/v1/messages';
// Credits per million tokens. No cached-input discounts. Where the market
// quotes a separate cache-write rate, reserve the higher rate for all input.
register('responses',openai,['deepseek-v4-1-flash'],24,95);
register('responses',openai,['kimi-k3'],480,2400);
register('responses',openai,['kimi-k3-1-pro'],320,1600);
register('responses','/grok/v1/responses',['grok-4-5','grok-4-6','grok-4-7'],160,480);
register('responses',codex,['gpt-5-5'],280,1680);
register('responses',codex,['gpt-5-6-sol'],350,1680);
register('responses',codex,['gpt-5-6-terra'],140,672);
register('responses',codex,['gpt-5-6-luna'],25,120);
register('responses',codex,['gpt-6-astra'],700,2800);
register('responses',codex,['gpt-6-1-sol','gpt-6-2-sol'],150,600);
register('responses',codex,['gpt-6-1-terra'],75,300);
register('responses',codex,['gpt-6-2-astra','gpt-6-3-astra'],600,2400);
register('messages',claude,['claude-haiku-4-5'],55,285);
register('messages',claude,['claude-haiku-5-5'],12,60);
register('messages',claude,['claude-opus-4-5','claude-opus-4-6','claude-opus-4-7'],285,1430);
register('messages',claude,['claude-opus-4-8','claude-opus-5'],400,2000);
register('messages',claude,['claude-opus-5-5','claude-opus-5-6'],320,1600);
register('messages',claude,['claude-sonnet-4-5','claude-sonnet-4-6','claude-sonnet-5'],170,855);
register('messages',claude,['claude-sonnet-5-5','claude-sonnet-5-6'],160,800);
register('messages',claude,['claude-fable-5'],800,4000);
register('messages',claude,['claude-fable-5-2'],640,3200);
function completions(id:string,input:number,output:number){
  register('completions','/'+id+'/v1/chat/completions',[id],input,output);
}
completions('gpt-5-2',87.5,700);
completions('gemini-3-pro',100,700);
completions('gemini-3.1-pro',100,700);
function gemini(id:string,input:number,output:number){
  register('gemini','/gemini/v1/models/'+id+':streamGenerateContent',[id],input,output);
  completions(id+'-openai',input,output);
}
// Exclude the expired 50% promotion.
gemini('gemini-3-6-flash',90,450);
gemini('gemini-3-8-flash',90,450);
gemini('gemini-4-argon',160,800);
gemini('gemini-4-carbon',160,800);
gemini('gemini-4-hydrogen',120,600);
gemini('gemini-4-neon',240,1200);

export const kiePlanner=(id:string)=>planners.get(id);
export const kiePlannerIds=[...planners.keys()];
export function validKieSelection(value:unknown):value is KieSelection{
  const data=value as KieSelection;
  return Number.isSafeInteger(data?.revision)&&data.revision>=0&&Array.isArray(data.ids)&&
    data.ids.length<=planners.size&&new Set(data.ids).size===data.ids.length&&data.ids.every(id=>planners.has(id));
}
