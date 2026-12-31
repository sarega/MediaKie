import {Parser} from 'htmlparser2';
import {fields} from './motionData';

// Source is saved verbatim in the editable plan, never assigned to srcdoc or innerHTML.
// Parse a small offline HTML scene graph that can be rasterized identically on seek and export.
export type AnimationPicture={kind:'animation';html:string;js:string};
export type SceneNode={id:string;tag:string;textContent:string;style:Record<string,string>};
export const sceneError='Use one <main> with a <canvas> and optional text or shape layers.';
export const sourceLimit=24000;
const key=/^[a-zA-Z][\w-]{0,47}$/;
const props=new Set(['background','background-color','opacity','width','height','left','top','transform','color',
  'text-align','font-size','font-weight','border-radius','position','display']);
function parseStyle(css:string){
  const style:Record<string,string>={};
  for(const entry of css.split(';')){
    if(!entry.trim())continue;
    const [name,value,...extra]=entry.split(':').map(t=>t.trim());
    if(!props.has(name)||!value||extra.length||value.length>160||!/^[-+,.%#\w\s()]+$/.test(value)||/url\s*\(/i.test(value))
      throw Error('Unsupported animation style. Use offline colors and simple layout.');
    style[name.replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]=value;
  }
  return style;
}

export function parseScene(html:string):SceneNode[]{
  if(typeof html!=='string'||html.length>8000)throw Error(sceneError);
  const result:SceneNode[]=[];
  let depth=0,canvas=false;
  const parser=new Parser({
    onopentag(tag,attrs){
      const main=depth===0&&!result.length&&tag==='main';
      if(!main&&(depth!==1||!['canvas','h1','h2','p','span','div','strong'].includes(tag)))throw Error(sceneError);
      if(Object.keys(attrs).some(a=>!['id','style','class'].includes(a)&&
        !(main&&['data-composition-id','data-duration','data-width','data-height'].includes(a))&&
        !(tag==='canvas'&&['width','height','data-start','data-duration','data-track-index'].includes(a))))throw Error(sceneError);
      const id=attrs.id??(main?'root':tag==='canvas'?'scene':'node'+result.length);
      if(!key.test(id)||result.some(n=>n.id===id)||result.length>=50)throw Error('Use unique layer IDs.');
      if(tag==='canvas'){
        if(canvas)throw Error(sceneError);
        canvas=true;
      }
      result.push({tag,id,style:parseStyle(attrs.style??''),textContent:''});
      depth++;
    },
    ontext(text){
      const node=result.at(-1);
      if(depth!==2||node?.tag==='canvas'){if(text.trim())throw Error(sceneError);return;}
      node.textContent+=text;
      if(node.textContent.length>500)throw Error('Shorten the animation label.');
    },
    onclosetag(_tag,implied){if(implied)throw Error(sceneError);depth--;},
    onprocessinginstruction(){throw Error(sceneError);},
  },{decodeEntities:true,recognizeSelfClosing:true});
  parser.end(html);
  if(depth||!canvas)throw Error(sceneError);
  return result;
}
export function validAnimation(p:any):p is AnimationPicture{
  if(!fields(p,['kind','html','js'])||p.kind!=='animation'||typeof p.js!=='string'||
    !p.js.trim()||p.js.length>sourceLimit||p.js.includes('\0'))return false;
  try{parseScene(p.html);return true;}catch{return false;}
}
export const exampleScene:AnimationPicture={
  kind:'animation',
  html:'<main style="background:#102439"><canvas id="scene"></canvas><h1 id="title" style="top:25%">Motion</h1></main>',
  js:'function draw(ctx,t){\n  const x = width * (0.15 + 0.7 * progress);\n  ctx.fillStyle = "#70e8ca";\n  ctx.beginPath();\n  ctx.arc(x, height * 0.6, height * 0.085, 0, Math.PI * 2);\n  ctx.fill();\n}',
};
