import {Buffer} from "node:buffer";
import {obterChaveDescadastroCrm} from "./oricse-crm-campanha-descadastro-cofre.server";
export const nomeEventoNico="oricse.pesquisa.solicitada";
export const catalogoEventosNico=[{name:nomeEventoNico,description:"Novo pedido do Admin Geral para montar um rascunho de pesquisa no ORICSE.",delivery:["webhook"],
  inputSchema:{type:"object",properties:{},additionalProperties:false},
  payloadSchema:{type:"object",required:["pedido_id"],additionalProperties:false,properties:{pedido_id:{type:"string",format:"uuid"}}}}];
const cod=new TextEncoder();
export function callbackNico(valor:string) {
  if(valor.length>1500)throw Error();
  const u=new URL(valor);
  if(u.origin!=="https://chatgpt.com"||u.username||u.password||u.hash||u.search||
    !/^\/(?:backend-api\/)?mcp-events\/[A-Za-z0-9_/-]{8,1000}$/.test(u.pathname)||u.pathname.includes("//"))throw Error();
  return u.href;
}
async function chaveCofre(){
  const m=await obterChaveDescadastroCrm();if(!m)throw Error();
  const raiz=await crypto.subtle.importKey("raw",new Uint8Array(Buffer.from(m,"base64url")),"HKDF",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:cod.encode("ORICSE-Nico"),info:cod.encode("mcp-evento-pesquisas:v1")},raiz,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export async function cifrarNico(segredo:string,id:string) {
  chaveWebhook(segredo);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:cod.encode(id)},await chaveCofre(),cod.encode(segredo));
  return Buffer.concat([Buffer.from(iv),Buffer.from(bytes)]).toString("base64url");
}
export async function abrirCofreNico(valor:string,id:string) {
  if(valor.length>300)throw Error();
  const a=new Uint8Array(Buffer.from(valor,"base64url"));
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:a.slice(0,12),additionalData:cod.encode(id)},await chaveCofre(),a.slice(12)));
}
function chaveWebhook(v:string){
  if(!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(v)||v.length>115)throw Error();
  const a=new Uint8Array(Buffer.from(v.slice(6),"base64"));if(a.length<24||a.length>64)throw Error();
  return a;
}
async function entregar(url:string,assinatura:string,id:string,segredo:string,conteudo:Record<string,unknown>){
  const body=JSON.stringify(conteudo),time=String(Math.floor(Date.now()/1000));
  const k=await crypto.subtle.importKey("raw",chaveWebhook(segredo),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac=await crypto.subtle.sign("HMAC",k,cod.encode(id+"."+time+"."+body));
  return fetch(callbackNico(url),{method:"POST",redirect:"error",signal:AbortSignal.timeout(7000),body,
    headers:{"Content-Type":"application/json","webhook-id":id,"webhook-timestamp":time,"webhook-signature":"v1,"+Buffer.from(mac).toString("base64"),"X-MCP-Subscription-Id":assinatura}});
}
export async function verificarNico(url:string,id:string,segredo:string){
  const challenge=crypto.randomUUID();
  const r=await entregar(url,id,"msg_"+crypto.randomUUID(),segredo,{type:"verification",challenge});
  if(!r.ok)return false;
  const reader=r.body?.getReader();if(!reader)return false;
  let l=0,s="";const d=new TextDecoder();
  try{for(;;){const x=await reader.read();if(x.done)break;l+=x.value.length;if(l>1500){await reader.cancel();return false;}s+=d.decode(x.value,{stream:true});}
    const received=JSON.parse(s+d.decode())?.challenge;
    if(typeof received!=="string"||received.length!==challenge.length)return false;
    let dif=0;for(let i=0;i<challenge.length;i++)dif|=challenge.charCodeAt(i)^received.charCodeAt(i);
    return dif===0;
  }finally{reader.releaseLock();}
}
export async function avisarNico(url:string,id:string,segredo:string,pedido:string,criadoEm:string){
  const eventId="evt_"+pedido;
  const r=await entregar(url,id,eventId,segredo,{eventId,name:nomeEventoNico,timestamp:criadoEm,data:{pedido_id:pedido},cursor:null});
  await r.body?.cancel().catch(()=>{});
  return r.ok;
}
