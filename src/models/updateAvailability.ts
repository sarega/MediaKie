import type {KieCatalogModel} from './kieCatalog';
import {kiePlanner} from './kieAgentModels';

// Discovery, acknowledgement and the available action are independent.
// A provider's New badge or a version comparison never enables an action.
export function mediaAvailability(model:KieCatalogModel,integrated:boolean,unlisted:boolean){
  if(model.badge==='soon')return 'Coming soon';
  if(unlisted)return 'Not in live catalog';
  return integrated?'Integrated':'Not available · Needs integration';
}

export function agentAvailability(model:KieCatalogModel,listed:boolean,libraryLoaded:boolean,saved:boolean,selected:boolean){
  if(model.badge==='soon')return 'Coming soon';
  if(!listed)return 'Not in live catalog';
  if(!kiePlanner(model.id))return 'Cannot add yet · API and pricing unverified';
  if(!libraryLoaded)return 'Agent library unavailable';
  if(saved)return selected?'In Agent':'Save to remove';
  return selected?'Save to add':'Ready to add';
}

export type EngineCandidate={
  installed?:string;version:string;available:boolean;blocked?:boolean;online?:unknown;
  test?:{version:string;passed:boolean};
};

// Use the local Engine Manager report. The registry only describes upstream
// releases and cannot tell us which approved packages exist on this Mac.
export function engineAvailability(item:EngineCandidate){
  if(item.blocked)return 'Unavailable on this Mac';
  if(item.installed===item.version)return 'App version installed';
  if(item.test?.version===item.version&&!item.test.passed)return 'Compatibility test failed';
  if(item.available)return item.installed?'Ready to update':'Ready to install';
  return item.online?'Download and test first':'Offline package required';
}

// Both the shortcut and the detailed controls must honor the same result,
// including a failed test of a package that is still in the offline inbox.
export function engineAction(status:ReturnType<typeof engineAvailability>){
  if(status==='Ready to update')return 'update';
  if(status==='Ready to install')return 'install';
  if(status==='Download and test first')return 'download';
}

export type Availability=ReturnType<typeof mediaAvailability|typeof agentAvailability|typeof engineAvailability>
  |'Cannot update yet · Compatibility check required'|'Checking…'|'Check unavailable';
