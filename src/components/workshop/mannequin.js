// Static blocking poses. Feet, knees, hips, elbows and wrists are joined in
// the sagittal plane, so the silhouette also holds up in a side view.
export function posedParts(p, pose) {
  const {w,h,d,color} = p;
  const list = [];
  const skin = p.kit === 'figure' ? 0xb8c5ce : 0xe2aa7b;
  const ink = 0x243749, dark = 0x182335;
  const kid = p.kit === 'child', sit = pose === 'sit', lie = pose === 'lie';
  const span = w * (p.shoulders ?? 1);
  const leg = (kid ? .90 : 1) * (1 + ((p.legs ?? 1) - 1) * .45);
  // Landmarks are expressed in fractions of standing height. Forward is +Z.
  const hip = sit ? [.289*leg,-.12*leg] : lie ? [.477,0] : [.42*leg,-.035];
  const torso = sit ? -.055 : lie ? 0 : .32;
  const trunk = (length) => [hip[0] + length*Math.cos(torso), hip[1] + length*Math.sin(torso)];
  const shoulder = trunk(.303), head = trunk(kid ? .399 : .429);
  function part(kind,c,x,[y,z],a,b,e,pitch=0) {
    list.push({kind,color:c,x,y:y*h,z:z*h,w:a,h:b,d:e,pitch,roll:0});
  }
  const joint = (c,x,at,r) => part(2,c,x,at,r,r,r);
  function link(c,x,a,b,diameter) {
    const y=b[0]-a[0],z=b[1]-a[1];
    part(1,c,x,[(a[0]+b[0])/2,(a[1]+b[1])/2],diameter,h*Math.hypot(y,z),diameter,Math.atan2(z,y));
  }
  for (const sign of [-1,1]) {
    const front = sign === 1;
    const knee = sit ? [.28*leg,.114*leg] : lie ? [.265,0] :
      front ? [.36*leg,.179*leg] : [.238*leg,-.18*leg];
    const foot = sit ? [.055,.118*leg] : lie ? [.055,0] :
      front ? [.147*leg,.214*leg] : [.055,-.291*leg];
    const x = sign*w*.162;
    link(ink,x,hip,knee,w*.225);
    joint(ink,x,knee,w*.21);
    link(ink,x,knee,foot,w*.177);
    part(0,dark,x,[foot[0]-.022,foot[1]+.027],w*.24,h*.066,d*.72,sit||lie?0:front?-.16:.45);
    const side=sign*span*.397;
    const elbow = sit ? [hip[0]+.146,hip[1]+.044] : lie ? [.612,0] :
      front ? [shoulder[0]-.139,shoulder[1]-.116] : [shoulder[0]-.137,shoulder[1]+.112];
    const wrist = sit ? [hip[0]+.064,hip[1]+.18] : lie ? [.447,.015] :
      front ? [elbow[0]-.117,elbow[1]+.121] : [elbow[0]+.104,elbow[1]+.13];
    joint(color,side,shoulder,span*.211);
    link(color,side,shoulder,elbow,w*.194);
    joint(color,side,elbow,w*.186);
    link(skin,side,elbow,wrist,w*.151);
    joint(skin,side,wrist,w*.181);
  }
  part(2,ink,0,hip,w*.61,h*.147,d*.80);
  part(2,color,0,trunk(.17),span*.737,h*.388,d*.84,torso);
  link(skin,0,shoulder,head,w*.184);
  const r=h*(kid?.097:.079);
  part(2,skin,0,head,r*1.55,r*2,r*1.69);
  part(2,dark,0,[head[0]+.034,head[1]-.012],r*1.61,r*1.31,r*1.61);
  part(2,skin,0,[head[0]-.01,head[1]+r*.84/h],r*.33,r*.32,r*.31);
  for (const side of [-1,1])
    part(2,dark,side*r*.32,[head[0]+.003,head[1]+r*.76/h],r*.135,r*.135,r*.135);
  // Rotate the entire resting figure onto its back with the head at -Z.
  if (lie) for (const q of list) {
    [q.y,q.z]=[q.z+d/2,h/2-q.y];
    q.pitch-=Math.PI/2;
  }
  return list;
}
