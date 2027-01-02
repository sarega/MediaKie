// Shared with the OpenCode adapters. An upstream version can never change this
// pin, the user's Trusted Local permission, or a build-time certification flag.
export const OPENCODE_PIN='2.7.0';
export const openCodePackages=['cli','cli-darwin-arm64','cli-darwin-x64','sdk','plugin'] as const;
export type OpenCodePackage=typeof openCodePackages[number];
export type OpenCodeRelease={version?:string;checkedAt:string;failedAt?:string};
export type OpenCodeFeed=Record<'cli'|'sdk'|'plugin',OpenCodeRelease>&Partial<Record<OpenCodePackage,OpenCodeRelease>>;
export type OpenCodeLocal={
  cli:{state:'not-installed'|'incomplete'|'invalid'|'mismatch'|'matches'|'unsupported';version?:string};
  cliCertified:boolean;
  sdkCertified:boolean;
  trusted:'on'|'off'|'invalid';
  checkedAt:string;
};
export const stableVersion=(v:unknown):v is string=>typeof v==='string'&&/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(v);
const timestamp=(value:unknown)=>typeof value==='string'&&value.length===24&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
export function validOpenCodeFeed(feed:any):feed is OpenCodeFeed{
  if(!feed?.cli||!feed?.sdk||!feed?.plugin||Array.isArray(feed)||feed['cli-darwin-arm64']&&feed['cli-darwin-x64'])return false;
  return Object.keys(feed).every(name=>{
    const release=feed[name];
    return openCodePackages.includes(name as OpenCodePackage)&&timestamp(release?.checkedAt)&&
      Object.keys(release).every(key=>key==='checkedAt'||key==='version'||key==='failedAt')&&
      (release.failedAt===undefined||timestamp(release.failedAt))&&
      (release.version===undefined||stableVersion(release.version));
  });
}
export function mergeOpenCodeFeed(fresh:OpenCodeFeed,prior?:OpenCodeFeed):OpenCodeFeed{
  const result={...fresh};
  for(const id of openCodePackages){
    const next=fresh[id],old=prior?.[id];
    if(next&&!next.version&&old?.version)result[id]={...old,failedAt:next.checkedAt};
  }
  return result;
}
