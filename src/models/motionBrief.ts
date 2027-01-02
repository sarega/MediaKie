import {unsafeMotionText,validBriefPlan,type MotionBriefPlan} from './motionBriefPlan';
import {defaultCue,validCues,type MotionCue} from './motion';
import {localMotion} from './motionAgent';
import {newSection,type ExplainerRow} from './explainer';
import type {SequenceFps} from './timebase';
import type {ProjectRatio} from './projectFormat';

export const explicitMotion=/^(?:bars?|bar chart|steps?|diagram|flow|title|lower[\s-]*third|call\s*out|arrow|text|กราฟ|ขั้นตอน|แผนภาพ|แถบชื่อ|ป้าย|ลูกศร|ข้อความ|ไตเติล)\s*["“]/i;
const clean=(s:string)=>s?.replace(/\s+/g,' ').trim().replace(/^[“"]|[”"]$/g,'').slice(0,100)||'';
const palette:[RegExp,string][]=[
  [/\b(?:blue|ocean|cool)\b|น้ำเงิน|สีฟ้า|ทะเล/i,'#62b8ff'],
  [/\b(?:forest|green|nature)\b|สีเขียว|ธรรมชาติ|ป่า/i,'#56dfb1'],
  [/\b(?:pink|rose|magenta)\b|ชมพู/i,'#fa93c2'],
  [/\b(?:red|scarlet)\b|สีแดง/i,'#ff615b'],
  [/\b(?:white|monochrome)\b|ขาวดำ|สีขาว/i,'#ffffff']
];

// Literal quotes, labelled copy and script lines take priority over direction.
// A one-line subject is split at a clause or word boundary. No invented facts,
// CTA, chart values or inferred descriptions of a reference image.
export function localBriefPlan(brief:string):MotionBriefPlan|undefined{
  const copy=[...brief.matchAll(/["“]([^"”\n]+)["”]/g)].map(m=>clean(m[1])).filter(Boolean);
  const lines=brief.split(/\n+|\s*\|\s*|\s+[–—-]\s+|[。！？]|[.!?]\s+/u)
    .map(s=>clean(s.replace(/^\s*(?:title|headline|subtitle|lower third|intro|outro|end|หัวเรื่อง|ชื่อเรื่อง|หัวข้อ|คำโปรย|คำบรรยาย|ปิดท้าย|สรุป)\s*[:：]\s*/i,''))).filter(Boolean);
  const theme=brief.match(/#[\da-f]{6}\b/i)?.[0]??palette.find(([match])=>match.test(brief))?.[1]??'#f7bd57';
  const text=lines.filter(s=>! /^(?:style|color|colour|palette|direction|สไตล์|โทนสี|สี)\s*[:：]/i.test(s));
  let [headline,subtitle,outro]=copy.length?copy:text;
  if(!headline)return;
  if(!copy.length){
    headline=clean(headline.replace(/^(?:.*?\b(?:about|for|featuring|called|titled)\s+|.*?(?:เกี่ยวกับ|ชื่อว่า|เรื่อง|สำหรับ)\s*)/i,'')
      .replace(/^(?:(?:create|design|make|an?|the|cinematic|animated|short|motion|graphics?|video|intro|opener)\s+)+/i,'')
      .replace(/^(?:ช่วย|ทำ|สร้าง|ออกแบบ|คลิป|ไตเติล|อินโทร|เปิดตัว|เปิดเรื่อง|โมชั่น|\s)+/,'')
      .replace(/\s+(?:with (?:a |an )?(?:blue|gold|soft|warm|slow|slide|fade)|โทนสี|ใช้สี|สไตล์).*$/i,''));
  }
  if(!headline)return;
  if(!subtitle&&copy.length===1){
    const supporting=text.find(s=>!s.includes(headline)&&!s.includes('"')&&!s.includes('“'));
    subtitle=supporting;
  }
  if(!subtitle&&!copy.length){
    const chunks=headline.split(/\s*[,，:：;]\s*|\s+(?:and|then|in|at|from|with)\s+|\s*(?:จากนั้น|ต่อด้วย)\s*/i).filter(Boolean);
    if(chunks.length>1){headline=chunks[0];subtitle=clean(chunks.slice(1).join(' · '));}
    else{
      const words=headline.split(/\s+/);
      if(words.length>=3){
        const split=Math.ceil(words.length/2);
        headline=words.slice(0,split).join(' ');subtitle=words.slice(split).join(' ');
      }
    }
  }
  if(!subtitle){
    // A single name or phrase stays intact. Use an editable chapter label,
    // not an invented slogan, location, statistic or credit.
    subtitle=/[ก-๙]/.test(brief)?'บทนำ':'Introduction';
  }
  const plan:MotionBriefPlan={version:1,headline,subtitle,outro:outro??'',accent:theme,
    layout:/lower[ -]?third|แถบชื่อ|แถบล่าง/i.test(brief)?'lower-third':
      /stacked|poster|โปสเตอร์|แนวตั้ง/i.test(brief)?'stacked':'center',
    entrance:/still|static|อยู่นิ่ง/i.test(brief)?'still':/slide|from (the )?left|เลื่อน|จากซ้าย/i.test(brief)?'slide':'rise'};
  return validBriefPlan(plan)?plan:undefined;
}

export function briefLayers(plan:MotionBriefPlan,frames:number):MotionCue[]{
  if(!validBriefPlan(plan)||frames<4)throw Error('Could not compose layers.');
  const {headline,subtitle,outro,accent,layout,entrance}=plan;
  const cut=outro?Math.max(3,Math.floor(frames*.72)):frames;
  const start=Math.floor(cut*.23);
  const y=layout==='stacked'?33:41;
  const title:MotionCue={...defaultCue('title',cut,headline),color:accent,y,
    size:headline.length>42?73:layout==='stacked'?116:98};
  if(entrance!=='still'){
    title.end={x:50,y,ease:'out'};
    if(entrance==='slide')title.x=36;
    else title.y+=10;
  }
  const lower=layout==='lower-third';
  const sub={...defaultCue(lower?'lower-third':'text',cut-start,subtitle),color:accent,
    size:lower?86:72,start,y:lower?80:62};
  return [title,sub,...(outro?[{...defaultCue('title',frames-cut,outro),start:cut,color:accent,size:85}]:[])];
}

// Parse the same local chart/diagram syntax as the existing Explainer. Keep
// numerical input verbatim and never fill in demonstration data on failure.
export function briefSection(text:string,fps:SequenceFps,ratio:ProjectRatio,frames?:number,plan?:MotionBriefPlan):ExplainerRow{
  if(!text.trim()||text.length>4000||unsafeMotionText.test(text))throw Error('Could not compose layers.');
  const row=newSection(text,fps,frames);
  if(!plan&&explicitMotion.test(text.trim())){
    const cues=localMotion(text,{fps,ratio,frames:row.frames,cues:[]});
    if(!cues?.length)throw Error('Check the Motion command and its data rows.');
    row.cues=cues;
  }else{
    const design=plan??localBriefPlan(text);
    if(!design)throw Error('Could not compose layers.');
    row.cues=briefLayers(design,row.frames);
  }
  if(!validCues(row.cues,row.frames))throw Error('Could not compose layers.');
  row.title=row.cues[0].text||row.title;
  return row;
}
