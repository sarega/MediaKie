import {Parser} from 'htmlparser2';
import type {KieCatalogModel} from '../src/models/kieCatalog';

type Highlight='new'|'soon';
type Listing=Map<string,Highlight>;
// Read the public menu badges only. Never follow links, execute page content,
// or pass account credentials to the public website.
export function extractHighlights(html:string):Listing{
  const result:Listing=new Map();
  let slug='',text='';
  const parser=new Parser({
    onopentag(tag,attributes){
      if(tag!=='a')return;
      text='';
      slug=/^(?:https:\/\/kie\.ai)?\/([a-z0-9-]{1,96})\/?(?:\?model=[a-zA-Z0-9%._/-]{1,220})?$/.exec(attributes.href??'')?.[1]??'';
    },
    ontext(s){if(slug&&text.length<180)text+=s;},
    onclosetag(tag){
      if(tag!=='a')return;
      if(slug&&/New\s*$/.test(text)&&text.length<180)result.set(slug,/Coming Soon/i.test(text)?'soon':'new');
      slug='';
    },
  });
  parser.end(html);
  return result;
}
let cached:{at:number;data:Listing}|undefined;
export async function publicHighlights(refresh=false){
  const age=Date.now()-(cached?.at??0);
  if(cached&&age<(refresh?30000:3600000))return cached.data;
  try{
    const response=await fetch('https://kie.ai/',{redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!response.ok||!response.body)return;
    const parts:Buffer[]=[];
    let bytes=0;
    for await(const part of response.body as any){
      if((bytes+=part.byteLength)>4*1024*1024)return;
      parts.push(Buffer.from(part));
    }
    const data=extractHighlights(Buffer.concat(parts).toString());
    if(!data.size)return;
    cached={at:Date.now(),data};
    return data;
  }catch{return undefined;}
}
const aliases:Record<string,string>={'qwen3-5':'qwen-image-3-5','muse/image-2-0':'muse-image-2','muse/video-2-0':'muse-video-2'};
export function applyHighlights(models:KieCatalogModel[],badges?:Listing){
  if(!badges)return;
  for(const m of models){
    const family=m.id.split('/')[0];
    const badge=badges.get(m.id)??badges.get(aliases[m.id]??aliases[family]??family);
    if(badge)m.badge=badge;
  }
}
