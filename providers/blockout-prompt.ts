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
const directionFields={
  visible:nullable(bool),size:nullable(xyz),facing:nullable(choice(['once','camera','manual'])),
  action:nullable(object({kind:choice(['jump','fall','floor']),frame:nullable(n),height:n,duration:n})),
  marks:{type:'array',items:object({frame:n,at:nullable(xyz),rotation:nullable(xyz),pose:nullable(choice(['stand','sit','lie','run']))})},
};
export const objectSchema=object(directionFields);
export const blockoutSchema=object({
  title:text,idea:text,stage:choice(['empty','cinema']),night:bool,
  lead:object({name:text,x:n,z:n}),prop:object({kind:choice(propKinds),x:n,z:n,height:n,yaw:n}),
  objects:{type:'array',items:object({id:text,name:text,kind:choice(availableKit.map(p=>p.kind)),at:xyz,
    end:nullable(xyz),size:nullable(xyz),yaw:n,color:nullable(text)})},
  shots:{type:'array',items:object({name:text,beat:text,seconds:n,subject:text,...lens})},
  staging:nullable({type:'array',items:object({subject:text,direction:object({...directionFields,
    facing:nullable(choice(['camera','manual']))})})}),
});

const objectRules=[
  'Object direction example {"visible":null,"size":null,"facing":null,"action":null,"marks":[{"frame":0,"at":[0,2,3],"rotation":[-10,90,25],"pose":null}]}. Null fields keep existing values. visible is for showing or hiding an object for the whole scene. Include only changes requested by the director.',
  'At most 64 marks in strictly increasing integer scene frames. Times are zero-based absolute frames, never shot-relative. at is [x,clearance above ground,z] metres, x,z within -60..60, clearance 0..60. rotation is absolute [pitch,yaw,roll] in degrees, YXZ order. Forward +Z, negative pitch climbs, yaw 90 faces +X. Use unwrapped angles for continuous turns. For a banking aircraft animate all axes and altitude.',
  'Size [width,standing height,depth] metres, each 0.01..8. Scale the whole scene duration proportionally unless one dimension is specified. Only human poses stand, sit, lie, run. Use a held pose and animate position for motion.',
  'For continuous camera-facing use facing camera, to change yaw while following use manual. Keep facing null when changing only pitch or roll. Jump/fall use action {"kind":"jump","frame":null,"height":0.8,"duration":20} with height in metres and duration in whole frames. Use a start frame or null for the current frame. Leave no position marks inside the action. Fall from current height, or from specified height if grounded. Snap to floor uses {"kind":"floor","frame":null,"height":0,"duration":0}. Use marks:[] if just adjusting size, facing or action.',
].join('\n');
export function blockoutPrompt(context:BlockoutRequest,prompt:string,language:'th'|'en'){
  if(context.kind==='object')return {
    rules:[
      'Propose one editable blocking change to the selected object. Return one JSON object only. No code, tools, files, identifiers, camera edits or edits to other objects.',
      'Use selected.frame for a single change and selected.end as the last valid frame. For one-time face camera use facing once. When selected.up is Z the user sees Blender axes [X,-Z,Y]. Convert displayed instructions back to saved [X,Y,Z], always +Y up. The supplied numeric values are in saved coordinates.',
      objectRules,
    ].join('\n'),input:JSON.stringify({direction:prompt,context}),
  };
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
      'Stage empty or cinema (facade at z=0.5, keep camera on positive Z side). Required initial lead (x -2.7..2.7,z 1..3.92, face pivot 1.566) initially faces prop (kind '+propKinds.join(', ')+',x -2.4..2.4,z 1.15..3.9,height 0.25..2.7). Keep them apart.',
      'Add staging:null for simple scenes or staging:[{"subject":"lead","direction":...}] for choreography. Use each valid subject once. Mark frames 0 through round(total seconds * fps)-1. Actions with frame null begin at frame 0. Use plane for aircraft. Set visible false for lead or prop in staging when they are unused in the scene. Use facing camera or manual only in a draft.',
      objectRules,
      '0..48 objects. Allowed kind only '+availableKit.map(k=>k.kind).join(', ')+'. Unique short ASCII ids starting with a letter. Never use lead, prop or poster as object ids. Bases at [x,y,z], x -10..10,y 0..6,z -5..14. Optional end uses constant velocity across the WHOLE scene, travel <=10 per axis. Size [width,height,depth] each 0.01..8. Yaw -180..180, cars face +Z, yaw 90 travels right. Use null for no end, default size or default color, otherwise color #RRGGBB.',
      'Unless specified use 3 to 5 distinct shots, 8 to 15 seconds total. Vary scale between context, action, reaction and payoff. 1..24 shots, 0.25..60s each, total <=60s. Subject is lead, prop, poster (cinema only) or object id. Aim at centre of objects. Keep all labels under 60 characters, idea under 500 and beats under 300. No extra fields.',
    ]),
  ].join('\n');
  return {rules,input:JSON.stringify({direction:prompt,context})};
}
