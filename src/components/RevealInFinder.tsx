import React from 'react';

export function RevealInFinder({url,projectId,className,compact}:{url:string;projectId:string;className?:string;compact?:boolean}) {
  if(!/^\/(?:shared-library\/|library\/|projects\/[^/]+\/library\/)/.test(url))return null;
  const label=/Win/.test(navigator.platform)?"Show in Explorer":"Reveal in Finder";
  const reveal=async()=>{
    try {
      const response=await fetch('/api/reveal-file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,projectId})});
      if(!response.ok)throw new Error((await response.json()).error||'Unable to reveal file in Finder.');
    }catch(error){window.alert(error instanceof Error?error.message:'Unable to reveal file in Finder.');}
  };
  return <button type="button" className={className} title={label} aria-label={label} onClick={()=>void reveal()}>{compact?'↗':label}</button>;
}
