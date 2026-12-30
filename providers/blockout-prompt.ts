import { availableKit,propKinds,type BlockoutRequest } from '../src/models/blockout';

const object=(properties:Record<string,unknown>)=>({
  type:'object',additionalProperties:false,properties,required:Object.keys(properties),
});
const text={type:'string'},n={type:'number'},bool={type:'boolean'};
const choice=(values:readonly string[])=>({type:'string',enum:values});
const nullable=(shape:unknown)=>({anyOf:[shape,{type:'null'}]});
// The Studio parser enforces exactly three finite coordinates independently
// of the provider's supported JSON Schema subset.
const xyz={type:'array',items:n};
const view={width:n,height:n,orbit:n};
const lens={mm:n,from:object({...view,anchor:choice(['left','center','right'])}),to:nullable(object(view))};
export const reframeSchema=object(lens);
export const blockoutSchema=object({
  title:text,idea:text,stage:choice(['empty','cinema']),night:bool,
  lead:object({name:text,x:n,z:n}),prop:object({kind:choice(propKinds),x:n,z:n,height:n,yaw:n}),
  objects:{type:'array',items:object({id:text,name:text,kind:choice(availableKit.map(p=>p.kind)),at:xyz,
    end:nullable(xyz),size:nullable(xyz),yaw:n,color:nullable(text)})},
  shots:{type:'array',items:object({name:text,beat:text,seconds:n,subject:text,...lens})},
});

export function blockoutPrompt(context:BlockoutRequest,prompt:string,language:'th'|'en'){
  const reframe=context.kind==='reframe';
  const gate=reframe?context.selected.gate:36;
  const rules=[
    'You are a cinematographer planning editable 3D blocking. Follow only the film direction. No tools, executable code, paths, URLs or external action. Return exactly one JSON object. No markdown.',
    'World units are metres, +Y up. Orbit zero looks down -Z. Positive orbit sees the subject from the right (+X). Keep the action axis and leave lead room. Avoid obstructions. Adapt shot widths to the supplied frame ratio.',
    'Camera fields {"mm":35,"from":{"width":6,"orbit":12,"height":1.6,"anchor":"center"},"to":{"width":5,"orbit":8,"height":1.45}}. Use to:null to hold. Subject lock left, center or right. Lens 14..135 mm. Orbit -180..180 degrees, change <=135 degrees. Width means horizontal world metres at subject. Distance=width*mm/'+gate+' must be 0.4..20 and larger than absolute camera height minus pivot height. Height 0.1..12.',
    ...(reframe?[
      'Revise only the camera path of the supplied shot. The note is pinned to an absolute frame. Keep subject and edit timing. Use start/end pivot heights. Give only mm,from,to as above. Change only requested framing characteristics.',
    ]:[
      'Use '+(language==='th'?'Thai':'English')+' names, title and action. Return {"title":"...","idea":"...","stage":"empty","night":false,"lead":{"name":"...","x":-1,"z":2},"prop":{"kind":"case","x":0,"z":3,"height":0.7,"yaw":0},"objects":[{"id":"car1","kind":"car","name":"...","at":[-4,0,6],"end":[5,0,6],"yaw":90,"size":null,"color":"#ee4737"}],"shots":[{"name":"...","beat":"...","subject":"lead","seconds":2,"mm":28,"from":{"width":10,"orbit":0,"height":3,"anchor":"left"},"to":null}]}.',
      'Stage empty or cinema (facade at z=0.5, keep camera on positive Z side). Required stationary lead (x -2.7..2.7,z 1..3.92, face pivot 1.566) faces required prop (kind '+propKinds.join(', ')+',x -2.4..2.4,z 1.15..3.9,height 0.25..2.7). Keep them apart. Use an additional figure for motion.',
      '0..48 objects. Allowed kind only '+availableKit.map(k=>k.kind).join(', ')+'. Unique short ASCII ids starting with a letter. Never use lead, prop or poster as object ids. Bases at [x,y,z], x -10..10,y 0..6,z -5..14. Optional end uses constant velocity across the WHOLE scene, travel <=10 per axis. Size [width,height,depth] each 0.01..8. Yaw -180..180, cars face +Z, yaw 90 travels right. Use null for no end, default size or default color, otherwise color #RRGGBB.',
      'Unless specified use 3 to 5 distinct shots, 8 to 15 seconds total. Vary scale between context, action, reaction and payoff. 1..24 shots, 0.25..60s each, total <=60s. Subject is lead, prop, poster (cinema only) or object id. Aim at centre of objects. Keep all labels under 60 characters, idea under 500 and beats under 300. No extra fields.',
    ]),
  ].join('\n');
  return {rules,input:JSON.stringify({direction:prompt,context})};
}
