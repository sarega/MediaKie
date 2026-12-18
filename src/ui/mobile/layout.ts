import {useEffect,useState} from 'react';

// Phone-sized portrait screens and short, touch-based landscape screens.
// Keep this in sync with the media query in index.css for body-level portals.
export const PHONE_LAYOUT_QUERY='(max-width: 767px), (max-width: 950px) and (max-height: 500px) and (pointer: coarse)';
export function phoneLayoutMatches(){return typeof window!=='undefined'&&window.matchMedia(PHONE_LAYOUT_QUERY).matches;}
export function usePhoneLayout(){
 const [phone,setPhone]=useState(phoneLayoutMatches);
 useEffect(()=>{
   const query=window.matchMedia(PHONE_LAYOUT_QUERY);
   const change=()=>setPhone(query.matches);
   change();
   if(query.addEventListener){query.addEventListener('change',change);return()=>query.removeEventListener('change',change);}
   query.addListener(change);return()=>query.removeListener(change);
 },[]);
 return phone;
}
