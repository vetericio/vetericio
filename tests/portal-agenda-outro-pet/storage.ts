const map=new Map<string,string>();
export const oricseStorage={getItem:(k:string)=>map.get(k),setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)};
export const oricseSession=oricseStorage;
