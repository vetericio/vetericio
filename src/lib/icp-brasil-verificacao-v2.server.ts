// A chave de criptografia da cópia é aleatória (256 bits). O código curto só
// autoriza a consulta. O servidor protege a chave e o hash com um segredo
// exclusivo, não compartilhado com o cofre A1. Não registrar material ou código.
import { base64, deBase64 } from "./icp-brasil-envelope";
import { formatoIdA1, formatoHashA1, formatoCodigoCurtoA1, hashCodigoA1, iguaisHashA1 } from "./icp-brasil-verificacao";
const enc=new TextEncoder();
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
function segredo(){
  const s=process.env.ORICSE_A1_VERIFICATION_KEY_V2||"";
  if(!/^[A-Za-z0-9+/]{43}=$/.test(s))throw Error("Proteção de verificação indisponível.");
  const raw=deBase64(s);
  if(raw.length!==32||base64(raw)!==s){raw.fill(0);throw Error("Proteção de verificação indisponível.");}
  return raw;
}
export function codigoCurtoDisponivelA1(){
  if(process.env.ORICSE_A1_VERIFICATION_SHORT_ENABLED!=="true")return false;
  const raw=segredo();raw.fill(0);return true;
}
async function derivar(rotulo:"auth"|"wrap",id:string,hash:string){
  if(!formatoIdA1.test(id)||!formatoHashA1.test(hash))throw Error("Identificador inválido.");
  const raw=segredo();
  try{
    const key=await crypto.subtle.importKey("raw",Uint8Array.from(raw),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode("oricse/a1/verificacao/v2/"+rotulo+"/"+id+"/"+hash)));
  }finally{raw.fill(0);}
}
export async function protegerHashCodigoCurtoA1(id:string,hash:string){return hex(await derivar("auth",id,hash));}
const aad=(id:string,sha:string,tamanho:number)=>enc.encode("oricse/a1/verificacao/v2/chave/"+id+"/"+sha+"/"+tamanho);
async function chaveWrap(id:string,digest:string){
  const raw=await derivar("wrap",id,digest);
  try{return await crypto.subtle.importKey("raw",Uint8Array.from(raw),"AES-GCM",false,["encrypt","decrypt"]);}finally{raw.fill(0);}
}
export async function protegerChavePdfA1(id:string,digest:string,sha:string,tamanho:number,material:string){
  if(!formatoHashA1.test(sha)||!Number.isSafeInteger(tamanho)||tamanho<5||!/^[A-Za-z0-9+/]{43}=$/.test(material))throw Error("Material inválido.");
  const raw=deBase64(material);
  try{
    if(raw.length!==32||base64(raw)!==material)throw Error("Material inválido.");
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(id,sha,tamanho)},await chaveWrap(id,digest),Uint8Array.from(raw)));
    const envelope=new Uint8Array(12+ct.length);envelope.set(iv);envelope.set(ct,12);
    return base64(envelope);
  }finally{raw.fill(0);}
}
export async function conferirCodigoCurtoA1(id:string,codigo:string,hashProtegido:string){
  if(!formatoCodigoCurtoA1.test(codigo)||!formatoHashA1.test(hashProtegido))return false;
  return iguaisHashA1(await protegerHashCodigoCurtoA1(id,await hashCodigoA1(id,codigo)),hashProtegido);
}
export async function abrirChavePdfA1(id:string,codigo:string,sha:string,tamanho:number,protegida:string){
  if(!formatoCodigoCurtoA1.test(codigo)||!formatoHashA1.test(sha)||!Number.isSafeInteger(tamanho)||tamanho<5||!/^[A-Za-z0-9+/]{80}$/.test(protegida))throw Error("Material inválido.");
  const envelope=deBase64(protegida);
  if(envelope.length!==60||base64(envelope)!==protegida)throw Error("Material inválido.");
  const raw=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(envelope.subarray(0,12)),additionalData:aad(id,sha,tamanho)},await chaveWrap(id,await hashCodigoA1(id,codigo)),Uint8Array.from(envelope.subarray(12))));
  if(raw.length!==32){raw.fill(0);throw Error("Material inválido.");}
  return raw;
}
