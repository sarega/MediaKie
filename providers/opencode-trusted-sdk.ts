/**
 * Experimental Trusted Local SDK adapter. Startup of official pinned V2 SDK
 * 2.7.0 was verified with Node 24, private HOME/XDG, no network. No local model
 * request has yet been proven end-to-end; the live gate deliberately fails.
 */
import type {AgentStatus} from '../src/models/workshopAgent';
import {OPENCODE_CONTEXT_LIMITS,OPENCODE_EFFORTS} from '../src/models/agentCapabilities';
import type {Connection} from './workshop-agent-cli';
import {OPENCODE_PIN,type OpenCodeOptions} from './opencode-harness';
import {readTrustedLocal} from './opencode-trusted-settings';

export const TRUSTED_SDK_CERTIFIED:boolean=false;
const uncertified='OpenCode Trusted Local SDK startup passed, but the local model route is not yet certified. Sending is paused.';
export async function trustedSdkAvailability(_dataDir:string):Promise<{available:boolean;issue?:string}> {
  return {available:false,issue:uncertified};
}
export async function trustedSdkConnection(dataDir:string,_options:OpenCodeOptions={}):Promise<Connection> {
  const permission=await readTrustedLocal(dataDir).catch(()=>({enabled:false,issue:'Trusted Local consent could not be verified.'}));
  const issue=permission.enabled?uncertified:permission.issue??'Trusted Local mode is disabled.';
  const status:AgentStatus={agent:'mediakie',engine:'opencode',model:'OpenCode V2 SDK',version:OPENCODE_PIN,
    destination:'Local Ollama',installed:false,connected:false,compatible:false,images:false,billing:'unknown',
    efforts:[...OPENCODE_EFFORTS],effort:'default',contextTokens:OPENCODE_CONTEXT_LIMITS.default, trustedLocal:true,issue};
  return {status,stamp:'',run:async()=>{throw Error(issue);}};
}
