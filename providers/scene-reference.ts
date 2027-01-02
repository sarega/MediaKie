import type {Express} from 'express';
import {localSceneVideo,invalidPrevis} from '../src/models/sceneCinema';
import {fields} from '../src/models/motionData';
import {guardLocalEngine} from './motion-sources';
import {projectScope,type EngineStore} from './engine-jobs';
import {projectInput} from './engine-media';
import {extractFullResFramePng} from './thumbnails';
import {failure} from './engine-worker';

// This action prepares local references for an editable Video form. It never
// submits a generation or grants the planner access to a media URL.
export function installSceneReference(app:Express,d:EngineStore,
  archive:(id:string,bytes:Buffer,mime:string)=>Promise<string>){
  app.post('/api/projects/:projectId/production/scene-reference',async(req,res)=>{
    try{
      guardLocalEngine(req,res);
      const id=d.projectId(req.params.projectId),b=req.body;
      if(!d.desktop||!id||!fields(b,['projectId','revision','assetId','digest','mode'])||b.projectId!==id||
        !['reference','frames'].includes(b.mode))throw failure(invalidPrevis);
      const scope=await projectScope(d,id);
      const result=await d.lock(id,async()=>{
        const lib=await d.read(id),a=lib.assets.find(item=>item.id===b.assetId);
        if(!a||!localSceneVideo(a,id)||a.contentDigest!==b.digest)throw failure(invalidPrevis);
        if(lib.revision!==b.revision||await projectScope(d,id)!==scope)throw failure('Project changed. Review the source again.',409);
        const input=await projectInput(d,id,a,250*1024*1024);
        if(b.mode==='reference')return {assetId:a.id,digest:input.digest};
        const pictures:Buffer[]=[];
        for(const last of [false,true]){
          const {buffer,width,height}=await extractFullResFramePng(input.file,last?a.metadata.duration:0,{lastFrame:last});
          if(width!==a.metadata.width||height!==a.metadata.height||buffer.length>16*1024*1024)throw failure(invalidPrevis);
          pictures.push(buffer);
        }
        if(res.destroyed||await projectScope(d,id)!==scope||(await projectInput(d,id,a,250*1024*1024)).digest!==input.digest)
          throw failure(invalidPrevis,409);
        const frames=await Promise.all(pictures.map(bytes=>archive(id,bytes,'image/png')));
        return {assetId:a.id,digest:input.digest,frames};
      });
      res.json(result);
    }catch(e:any){if(!res.destroyed)res.status(e.status||422).json({error:e.status?e.message:invalidPrevis});}
  });
}
