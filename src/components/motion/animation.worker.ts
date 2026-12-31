import {animationVm} from './animationVm';

let runtime:ReturnType<typeof animationVm>;
self.onmessage=async({data:{id,settings,frame}})=>{
  try{
    if(settings)runtime=animationVm(settings);
    const render=await runtime;
    self.postMessage({id,commands:render(frame)});
  }catch(e){self.postMessage({id,error:String(e?.message||'Check the animation JavaScript.').slice(0,150)});}
};
