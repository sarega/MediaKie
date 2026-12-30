// Low-cost blocking geometry. Every component shares one base pivot,
// one travel vector and one selection ID, including the negative spaces
// between the legs of a chair and the opening of a door.
import { posedParts } from './mannequin.js';
export function partList(p,pose='stand') {
  if (pose !== 'stand') return posedParts(p,pose);
  const list=[], c=p.color, dark=0x26303e, steel=0x95a4b0, glass=0x668ba1, light=0xede9d9;
  const shade=((c&0xfefefe)>>1)+((c&0xfcfcfc)>>2);
  const {w,h,d}=p;
  const part=(kind,color,x,y,z,a,b,e,pitch=0,roll=0)=>{
    list.push({kind,color,x,y,z,w:a,h:b,d:e,pitch,roll});
  };
  const box=(...args)=>part(0,...args);
  const oval=(...args)=>part(2,...args);
  const tube=(...args)=>part(1,...args);
  const sides=[-1,1];
  const feet=(top,thickness=.055)=>{
    for(const i of sides)for(const j of sides)
      box(shade,i*w*.423,top*.5,j*d*.399,Math.min(w*.135,thickness),top,Math.min(d*.14,thickness));
  };
  switch(p.kit) {
    case 'figure': case 'woman': case 'man': case 'child': case 'gnm': {
      const kid=p.kit==='child', plain=p.kit==='figure', skin=plain?shade:0xdba580;
      const leg=h*(kid?.42:.473)*(1+((p.legs??1)-1)*.66);
      const head=h*(kid?.215:.16),neck=h-head*1.17;
      const chest=neck-leg, span=(p.shoulders??1)*(p.kit==='man'?.70:p.kit==='woman'?.61:.65)*w;
      const bodyZ=d*.018;
      for(const sign of sides){
        const x=sign*w*.166;
        box(dark,x,h*.029,d*.08,w*.239,h*.058,d*.68);
        tube(dark,x,leg*.31,0,w*.188,leg*.465,d*.33);
        oval(dark,x,leg*.536,d*.032,w*.197,.105*leg,d*.375);
        tube(dark,x,leg*.776,0,w*.227,.48*leg,d*.415);
        const armX=sign*(span*.5+w*.051);
        oval(c,armX,neck-chest*.163,0,w*.219,chest*.29,d*.52);
        tube(c,armX,neck-chest*.406,0,w*.186,chest*.444,d*.371,0,sign*.045);
        oval(shade,armX,neck-chest*.605,0,w*.19,chest*.16,d*.36);
        tube(skin,armX,neck-chest*.817,d*.056,w*.148,chest*.409,d*.313,-.18);
        oval(skin,armX,neck-chest*1.11,d*.126,w*.146,.218*chest,d*.26);
      }
      oval(dark,0,leg,0,w*.583,chest*.38,d*.69);
      oval(c,0,leg+chest*.47,bodyZ,span*.94,chest*1.16,d*.78);
      tube(c,0,leg+chest*.299,bodyZ,span*.858,chest*.608,d*.728);
      tube(skin,0,neck-.035*head,0,w*.19,head*.535,d*.38);
      oval(skin,0,h-head*.54,d*.05,head*.739,.98*head,d*.746);
      if(!plain) {
        oval(dark,0,h-head*.33,-d*.027,head*.78,.65*head,d*.806);
        if(p.kit==='woman')oval(dark,0,h-head*.48,-d*.39,head*.41,head*.51,d*.22);
        oval(skin,0,h-head*.649,d*.417,head*.13,head*.132,d*.115);
        for(const sign of sides)oval(dark,sign*head*.148,h-head*.546,d*.39,head*.062,head*.052,d*.041);
      }
      break;
    }
    case 'table': case 'desk':
      feet(h*.92);
      box(c,0,h*.952,0,w,h*.096,d);
      if(p.kit==='desk'){
        box(shade,-.31*w,h*.486,0,w*.28,h*.848,d*.92);
        for(let i=0;i<3;i++){
          box(c,-.31*w,h*(.213+.275*i),d*.47,w*.26,h*.252,d*.044);
          box(steel,-.31*w,h*(.279+.275*i),d*.51,w*.112,h*.031,d*.036);
        }
        box(shade,0,h*.66,-d*.4,w*.85,h*.44,d*.043);
      }
      break;
    case 'chair':
      feet(h*.48,.048);
      box(c,0,.507*h,0,w,.075*h,d);
      for(const sign of sides)box(shade,w*.419*sign,h*.756,-d*.422,w*.094,h*.486,d*.084);
      box(c,0,h*.891,-.432*d,w*.93,h*.218,d*.111);
      break;
    case 'sofa':
      feet(.135*h,.108);
      box(shade,0,h*.252,0,w*.989,h*.29,d*.981);
      box(c,0,.641*h,-d*.364,w*.99,h*.718,d*.273);
      for(const i of sides){
        box(c,i*w*.45,h*.471,d*.07,w*.10,h*.42,d*.835);
        box(c,i*w*.199,h*.428,d*.12,w*.394,h*.223,d*.746);
        box(shade,i*w*.199,h*.738,-d*.195,w*.39,h*.433,d*.144,-.13);
      }
      break;
    case 'bed':
      feet(h*.191,.092);
      box(shade,0,h*.268,0,w,h*.22,d);
      box(shade,0,h*.603,-d*.468,w,h*.794,d*.064);
      box(light,0,h*.483,0,w*.955,h*.257,d*.895);
      box(c,0,h*.533,d*.154,w*.985,h*.18,d*.639);
      box(0xd5dde0,0,h*.653,-d*.106,w*.996,h*.055,d*.112);
      for(const i of sides)oval(light,i*w*.242,h*.634,-d*.308,w*.417,h*.196,d*.225);
      break;
    case 'window': case 'door': {
      const window=p.kit==='window';
      for(const i of sides)box(c,w*.46*i,h*.5,0,w*.08,h,d);
      box(c,0,h*.973,0,w,h*.054,d);
      if(window){
        box(c,0,h*.031,0,w,h*.062,d);
        box(shade,0,h*.5,0,w*.038,h*.9,d*.6);
        box(shade,0,h*.5,0,w*.856,h*.042,d*.6);
      }else{
        box(shade,0,h*.481,0,w*.82,h*.93,d*.4);
        for(const i of sides)box(c,0,h*(.487+i*.216),d*.219,w*.61,h*.348,d*.08);
        oval(0xffd064,w*.309,h*.46,d*.37,w*.075,h*.036,d*.54);
      }
      break;
    }
    case 'house': {
      box(light,0,h*.343,0,w*.903,h*.686,d*.91);
      const angle=Math.atan2(h*.283,w*.49), width=Math.hypot(w*.49,h*.283);
      for(const i of sides){
        box(c,w*.245*i,h*.825,0,width,h*.048,d,0,-angle*i);
        box(glass,w*.277*i,h*.4,d*.46,w*.205,h*.204,d*.014);
        box(dark,w*.277*i,h*.401,d*.47,w*.01,h*.216,d*.012);
        box(c,w*.277*i,h*.527,d*.465,w*.245,h*.025,d*.057);
      }
      for(let i=0;i<12;i++)box(shade,0,h*(.686+i*.0228),0,w*.903*(1-i/12),h*.024,d*.907);
      box(shade,0,h*.228,d*.46,w*.174,h*.456,d*.018);
      break;
    }
    case 'plane':
      // The nose, canopy and swept wings make pitch and bank legible even
      // in the IDs pass. Keep the same +Z forward convention as the cars.
      oval(c,0,h*.37,0,w*.143,h*.55,d);
      oval(dark,0,h*.56,d*.17,w*.109,h*.41,d*.31);
      oval(glass,0,h*.60,d*.192,w*.10,h*.375,d*.255);
      tube(steel,0,h*.37,-d*.429,w*.092,d*.104,h*.385,Math.PI/2);
      tube(dark,0,h*.37,-d*.494,w*.075,d*.012,h*.31,Math.PI/2);
      for(const i of sides){
        part(i<0?4:5,c,i*w*.261,h*.306,d*.037,w*.45,h*.078,d*.352);
        box(light,i*w*.488,h*.365,-d*.164,w*.024,h*.048,d*.095);
        box(shade,i*w*.133,h*.358,-d*.375,w*.19,h*.062,d*.123);
        box(c,i*w*.06,h*.688,-d*.355,w*.018,h*.635,d*.115,-.30,-i*.22);
        box(light,i*w*.09,h*.958,-d*.373,w*.017,h*.066,d*.103,-.30,-i*.22);
        oval(steel,i*w*.178,h*.153,d*.002,w*.064,h*.306,d*.255);
      }
      break;
    case 'car':
      box(c,0,h*.386,0,w*.99,h*.378,d*.963);
      box(c,0,h*.59,0,w*.956,h*.14,d*.882);
      box(glass,0,h*.758,-d*.036,w*.867,h*.395,d*.481);
      box(c,0,h*.971,-d*.052,w*.824,h*.058,d*.389);
      for(const i of sides){
        box(glass,0,h*.78,d*(i*.232-.036),w*.823,h*.356,d*.092,-i*.6);
        box(c,i*w*.434,h*.791,-d*.04,w*.036,h*.339,d*.038);
        box(0xffedbd,i*w*.342,h*.48,d*.485,w*.179,h*.11,d*.019);
        box(0xe65343,i*w*.352,h*.49,-d*.48,w*.167,h*.128,d*.014);
        box(steel,0,h*.311,i*d*.485,w*.934,h*.07,d*.03);
        for(const j of sides){
          tube(0x1c2330,i*w*.45,h*.218,j*d*.306,h*.436,w*.126,h*.436,0,Math.PI/2);
          tube(steel,i*w*.515,h*.218,j*d*.306,h*.243,w*.019,h*.243,0,Math.PI/2);
        }
      }
      box(dark,0,h*.433,d*.489,w*.399,h*.136,d*.019);
      break;
    case 'road':
      box(c,0,h*.45,0,w,h*.9,d);
      for(const i of sides)box(light,i*w*.454,h*.95,0,w*.02,h*.1,d);
      for(let i=0;i<4;i++)box(0xffda78,0,h*.95,d*(i*.25-.375),w*.023,h*.10,d*.129);
      break;
    default:part(p.shape===4?0:p.shape,c,0,h*.5,0,w,h,p.shape===0||p.shape===4?d:w);
  }
  return list;
}
