// Match a vendor and title together even when Kie separates them or uses
// punctuation in an API ID. Keep the actual IDs untouched.
const normalize=(value:string)=>value.toLowerCase().normalize('NFKC').replace(/[\s./_-]+/g,' ').trim();
export function modelSearch(query:string){
  const terms=normalize(query).split(' ').filter(Boolean);
  return (fields:(string|undefined)[])=>{
    if(!terms.length)return true;
    const text=normalize(fields.join(' '));
    return terms.every(term=>text.includes(term));
  };
}
