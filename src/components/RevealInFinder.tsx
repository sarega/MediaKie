import React from 'react';

export function RevealInFinder({url,projectId,className,compact}:{url:string;projectId:string;className?:string;compact?:boolean}) {
  if(!/^\/(?:library\/|projects\/[^/]+\/library\/)/.test(url))return null;
  const reveal=async()=>{
    try {
      const response=await fetch('/api/reveal-file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,projectId})});
      if(!response.ok)throw new Error((await response.json()).error||'Unable to reveal file in Finder.');
    }catch(error){window.alert(error instanceof Error?error.message:'Unable to reveal file in Finder.');}
  };
  return <button type="button" className={className} title="Reveal in Finder" aria-label="Reveal in Finder" onClick={()=>void reveal()}>{compact?'↗':'Reveal in Finder'}</button>;
}
