import {fields,line} from './motionData';

// Copy and a small choice of treatments are the entire planner vocabulary.
// Placement, clock, asset resolution, SDK operations and rendering stay local.
export const layouts=['center','lower-third','stacked'] as const;
export const entrances=['rise','slide','still'] as const;
export type MotionBriefPlan={
  version:1;headline:string;subtitle:string;outro:string;accent:string;
  layout:typeof layouts[number];entrance:typeof entrances[number];
};
export const unsafeMotionText=/(?:[a-z][a-z0-9+.-]*:\/\/|\b(?:file|data|javascript|vbscript):|(?:^|[\s"'(<>=:,])(?:(?:~|\.{1,2})?[\\/](?=\S)|[a-z]:[\\/](?=\S))|\\\\|<\/?[a-z][^>]*>)/i;
export function validBriefPlan(p:any):p is MotionBriefPlan{
  return fields(p,['version','headline','subtitle','outro','accent','layout','entrance'])&&p.version===1&&
    [p.headline,p.subtitle,p.outro].every(s=>line(s,100)&&!unsafeMotionText.test(s)&&s===s.trim())&&
    !!p.headline&&!!p.subtitle&&p.headline!==p.subtitle&&
    typeof p.accent==='string'&&/^#[\da-f]{6}$/i.test(p.accent)&&layouts.includes(p.layout)&&entrances.includes(p.entrance);
}
