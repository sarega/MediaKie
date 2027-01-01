// Read-only inventory. A video-shaped field indicates a candidate, not
// evidence of motion transfer. Only the compiled routes have request tests.
import {MODEL_REGISTRY,type RegistryModel} from '../src/models/registry';
import {listShootingCapabilities,resolveShootingRegistryModel} from '../src/models/shootingModels';
import {videoTask} from '../src/models/shootingVideoRoutes';

const caps=listShootingCapabilities('video');
const models=MODEL_REGISTRY.filter(m=>m.category.endsWith('-video'));
const name=(m:RegistryModel)=>m.logicalId;
const linked=caps.flatMap(c=>{
  const models=[resolveShootingRegistryModel(c),resolveShootingRegistryModel(c,{reference_image_urls:['image_1']})];
  return [...new Set(models.map(name))].map(id=>({id,c}));
});
const inputTypes=(m:RegistryModel)=>{
  const keys=new Set(m.params.filter(p=>p.type==='file').map(p=>p.key));
  if(m.supportsVideoUpload)keys.add(m.videoInputKey||'video_urls');
  if(m.supportsImageUpload)keys.add(m.imageInputKey||'image_urls');
  return [...keys];
};
const classify=(m:RegistryModel,keys:string[])=>{
  if(m.unavailableReason)return 'unavailable';
  const routes=linked.filter(row=>row.id===name(m));
  if(routes.length)return routes.some(r=>r.c.maxVideos)?'shooting-clip':'shooting-images';
  if(m.params.some(p=>/^(draft_task_id|task_id|taskId)$/.test(p.key)))return 'task-id';
  if(caps.some(c=>c.registryModelId===m.id))return 'other-mode';
  if(keys.some(k=>/video/.test(k))||m.params.some(p=>p.type==='file'&&p.accept?.includes('video/')))
    return 'video-field';
  return 'no-video-field';
};
const rows=models.map(m=>{
  const keys=inputTypes(m);
  const routes=linked.filter(row=>row.id===name(m)).map(row=>row.c);
  return [m.name,m.category,m.logicalId,m.mappings.map(p=>p.provider+'/'+p.modelId).join(' | '),
    classify(m,keys),keys.join(' | '),[...new Set(routes.flatMap(r=>r.supportsFirstLast?[videoTask(r),'frames']:[videoTask(r)]))].join(' | '),
    routes.map(r=>r.logicalId).join(' | '),m.unavailableReason??'',m.mappings[0].source??''];
});
const fields=['Model','Category','Registry ID','Provider / API model','Status','File fields','Shooting tasks','Shooting choices','Reason','Catalog link'];
const csv=(values:string[])=>values.map(s=>'"'+s.replaceAll('"','""')+'"').join(',');
process.stdout.write('\uFEFF'+[fields,...rows].map(csv).join('\n')+'\n');
