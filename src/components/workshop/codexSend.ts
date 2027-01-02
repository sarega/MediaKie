import type {AgentReview,AgentStatus,AgentRunOptions} from '../../models/workshopAgent';

export function directCodex(status:AgentStatus|undefined,options:AgentRunOptions){
  return status?.agent==='codex'&&status.billing==='account'&&status.connected&&status.compatible&&
    !status.issue&&status.outputCapEnforced!==false&&options.contextTokens===undefined&&!options.rememberContext&&!options.attachments?.length;
}

// A single explicit Send covers only the account and global instructions shown in the composer.
export function codexConsent(status:AgentStatus,plan:AgentReview,continuation=''){
  if(!directCodex(plan.status,plan)||plan.status.globalInstructions!==status.globalInstructions||
    plan.status.destination!==status.destination||plan.status.model!==status.model||
    plan.credits!==undefined||plan.production||plan.context||plan.references?.length||plan.sent.length||
    plan.summary!==continuation||plan.expiresAt<=Date.now())return;
  return {allowAccount:true,includeGlobal:!!plan.status.globalInstructions};
}
