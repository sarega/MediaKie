import type {CameraSession,CameraSlate} from '../../models/cameraTake';

export type Network={name:string;address:string};
export type CameraStats={rtt?:number;dropped?:number};
export type LiveStatus={phase:'idle'|'starting'|'recording'|'saving'|'saved'|'error'|'countdown'|'rehearsal';
  ready:boolean;audio:boolean;ms:number;limit:30|45;hybrid?:boolean;count?:number};
export async function cameraRequest(project:string,action:string,extra:object={}){
  const res=await fetch('/api/projects/'+encodeURIComponent(project)+'/camera',{
    method:'POST',headers:{'X-MediaKie-Camera':'1','Content-Type':'application/json'},
    body:JSON.stringify({action,...extra}),keepalive:action==='close'});
  const value=await res.json().catch(()=>({}));
  if(!res.ok||value.error)throw Error(value.error||'Camera connection failed.');
  return value;
}

type Events={
  update:(room:CameraSession)=>void;
  ended:(transfer?:CameraSession['transfer'])=>void;
  receive:(stream:MediaStream)=>void;
  decoded:()=>void;
  quality:(value:CameraStats)=>void;
  lost:()=>void;
  failed:(message:string)=>void;
  current:()=>LiveStatus;
  command:(start:boolean)=>void;
};

// The control channel belongs to this one approved peer. No project data,
// timeline audio, file URLs or computer camera tracks flow back to the phone.
export class PhoneBridge{
  stats:CameraStats={};
  private armRequest?:{id:string;complete:(success:boolean)=>void};
  private completion?:()=>Promise<unknown>;
  keepTransfer(task:()=>Promise<unknown>){this.completion=task;}
  private async finishBackground(){
    try{
      await this.request('finish-transfer');
      for(let count=0;count<180;count++){
        await new Promise(done=>setTimeout(done,1000));
        const {transfer}=await this.request('pulse');
        if(transfer?.phase==='received'){
          await new Promise(done=>setTimeout(done,2000));
          break;
        }
        if(transfer?.phase==='failed')break;
      }
    }catch{}finally{
      void this.request('close').catch(()=>{});
      // A successful sender may already have closed the room after its receipt.
      await this.completion?.().catch(()=>{});
    }
  }
  private activeTake='';
  private transmit(data:object){
    if(this.channel?.readyState!=='open')throw Error('Check the phone and try the camera again.');
    this.channel.send(JSON.stringify(data));
  }
  async arm(slate:CameraSlate){
    if(this.stopped||this.armRequest||this.activeTake||this.channel?.readyState!=='open')
      throw Error('Check the phone and try the camera again.');
    const message=await this.request('arm',{slate});
    await new Promise<void>((resolve,reject)=>{
      const timeout=setTimeout(()=>this.armRequest?.complete(false),9000);
      this.activeTake=slate.id;
      this.armRequest={id:slate.id,complete:ok=>{
        clearTimeout(timeout);this.armRequest=undefined;
        if(ok){resolve();return;}
        this.end(true);reject(Error('Phone recording unavailable. Check the transfer or choose Live.'));
      }};
      try{this.transmit({kind:'arm',...message});}catch{this.armRequest.complete(false);}
    });
  }
  begin(){
    if(this.activeTake)try{this.transmit({kind:'go',id:this.activeTake});}catch{}
  }
  end(interrupted=false){
    if(!this.activeTake)return;
    try{this.transmit({kind:'end',id:this.activeTake,interrupted});}catch{}
    this.activeTake='';
  }
  private stopped=false;
  private id='';
  private pc?:RTCPeerConnection;
  private channel?:RTCDataChannel;
  private pollTimer?:ReturnType<typeof setTimeout>;
  private heartbeat?:ReturnType<typeof setInterval>;
  private paired=false;
  private processing=false;
  private decoded=0;
  constructor(private readonly project:string,private readonly events:Events){}
  private request(action:string,extra:object={}){
    return cameraRequest(this.project,action,{id:this.id,...extra});
  }
  async start(address:string,language:string){
    if(!window.RTCPeerConnection)throw Error('Live video is unavailable in this browser.');
    const room:CameraSession=await this.request('start',{address,language});
    this.id=room.id;
    if(this.stopped){await this.request('close').catch(()=>{});return;}
    this.events.update(room);
    this.pollTimer=setTimeout(()=>this.poll(),400);
    this.heartbeat=setInterval(()=>{this.send();void this.measure();},350);
  }
  async approve(match:string){
    const room=await this.request('approve',{match});
    if(!this.stopped){this.paired=true;this.events.update(room);}
  }
  private async poll(){
    try{
      const room:CameraSession&{closed?:boolean}=await this.request('pulse');
      if(this.stopped)return;
      if(room.closed){
        this.events.ended(room.transfer);this.close();return;
      }
      if(!this.paired||room.approved)this.events.update(room);
      if(room.approved&&room.offer)await this.accept(room.offer);
    }catch(e){
      if(this.stopped)return;
      this.events.failed(e.message||'Camera link ended. Pair again.');
      this.close();return;
    }
    if(!this.stopped)this.pollTimer=setTimeout(()=>this.poll(),this.channel?.readyState==='open'&&!this.activeTake?1000:480);
  }
  private async accept(offer:CameraSession['offer']){
    this.releasePeer();
    const pc=this.pc=new RTCPeerConnection({iceServers:[]});
    const stream=new MediaStream();
    pc.ontrack=e=>{
      if(this.pc!==pc||stream.getTracks().some(t=>t.kind===e.track.kind))return;
      stream.addTrack(e.track);
      if(stream.getVideoTracks().length)this.events.receive(stream);
    };
    pc.ondatachannel=event=>{
      const ch=event.channel;
      if(this.pc!==pc||ch.label!=='camera'||this.channel){ch.close();return;}
      this.channel=ch;
      ch.onclose=()=>{if(this.pc===pc)this.releasePeer();};
      ch.onopen=()=>this.send();
      ch.onmessage=e=>{
        if(this.pc!==pc||typeof e.data!=='string'||e.data.length>80||this.processing)return;
        let command:string,id:string;
        try{({command,id}=JSON.parse(e.data));}catch{return;}
        if(command==='armed'||command==='unavailable'){
          if(id&&this.armRequest?.id===id)this.armRequest.complete(command==='armed');
          return;
        }
        if(id&&id!==this.activeTake)return;
        if(command!=='start'&&command!=='stop')return;
        this.processing=true;
        try{this.events.command(command==='start');}finally{this.processing=false;this.send(true);}
      };
    };
    pc.onconnectionstatechange=()=>{
      if(this.pc===pc&&['failed','closed'].includes(pc.connectionState))this.releasePeer();
    };
    await pc.setRemoteDescription({type:'offer',sdp:offer.sdp});
    if(this.pc!==pc)return;
    await pc.setLocalDescription(await pc.createAnswer());
    for(let i=0;i<50&&pc.iceGatheringState!=='complete'&&this.pc===pc;i++)
      await new Promise(resolve=>setTimeout(resolve,80));
    if(this.pc===pc)await this.request('answer',{offerId:offer.id,sdp:pc.localDescription.sdp});
  }
  private async measure(){
    const pc=this.pc;
    if(!pc)return;
    try{
      const stats=await pc.getStats();
      if(this.pc!==pc)return;
      const quality:CameraStats={};
      stats.forEach(s=>{
        if(s.type==='inbound-rtp'&&s.kind==='video'){
          if(s.framesDecoded>this.decoded){this.decoded=s.framesDecoded;this.events.decoded();}
          if(Number.isFinite(s.framesDropped))quality.dropped=s.framesDropped;
        }
        if(s.type==='candidate-pair'&&s.nominated&&s.state==='succeeded'&&Number.isFinite(s.currentRoundTripTime)){
          quality.rtt=Math.round(1000*s.currentRoundTripTime);
        }
      });
      this.stats=quality;this.events.quality(quality);
    }catch{} // Video frame callbacks also track the local preview.
  }
  send(ack=false){
    const channel=this.channel;
    try{
      if(channel?.readyState==='open'&&channel.bufferedAmount<8192)
        channel.send(JSON.stringify({...this.events.current(),ack}));
    }catch{this.releasePeer();}
  }
  private releasePeer(){
    const pc=this.pc;
    if(!pc)return;
    this.pc=undefined;
    this.armRequest?.complete(false);this.stats={};
    this.decoded=0;
    this.channel=undefined;
    pc.close();
    this.events.lost();
  }
  close(){
    if(this.stopped)return;
    this.stopped=true;
    clearTimeout(this.pollTimer);clearInterval(this.heartbeat);
    this.releasePeer();
    if(this.id){
      if(this.completion)void this.finishBackground();
      else void this.request('close').catch(()=>{});
    }
  }
}
