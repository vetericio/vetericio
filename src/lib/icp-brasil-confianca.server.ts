import { z } from "zod";
import { CONFIANCA_SYNGULAR_V5 } from "./icp-brasil-syngular-v5";
import { CONFIANCA_SYNGULAR_V12 } from "./icp-brasil-syngular-v12";
import type { MaterialConfiancaA1 } from "./icp-brasil-confianca";
const base64=z.string().min(20).max(15000).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const esquema=z.object({raizes:z.array(base64).min(1).max(10),intermediarias:z.array(base64).max(20),
  lcrUrls:z.array(z.string().url().refine(s=>new URL(s).protocol==="https:")).min(1).max(20)}).strict();
function manifesto(){
  return esquema.parse({raizes:[...CONFIANCA_SYNGULAR_V5.raizes,...CONFIANCA_SYNGULAR_V12.raizes],intermediarias:[...CONFIANCA_SYNGULAR_V5.intermediarias,...CONFIANCA_SYNGULAR_V12.intermediarias],lcrUrls:[...CONFIANCA_SYNGULAR_V5.lcrUrls,...CONFIANCA_SYNGULAR_V12.lcrUrls]});
}
export function modoA1Piloto(userId:string):"cofre"|"local"|"restrito"{
  if(process.env.ORICSE_A1_PILOT_USER_ID!==userId)return "restrito";
  if(assinaturaA1Disponivel(userId))return "cofre";
  if(process.env.ORICSE_A1_LOCAL_SIGNING_ENABLED==="true")return "local";
  return "restrito";
}
export function assinaturaA1Disponivel(userId:string){
  if(process.env["ORICSE_A1_PILOT_USER_ID"]!==userId || process.env["ORICSE_A1_VAULT_ENABLED"]!=="true" || process.env["ORICSE_A1_SIGNING_ENABLED"]!=="true") return false;
  const k=process.env.ORICSE_A1_VAULT_KEY||"";
  if(!/^[A-Za-z0-9+/]{43}=$/.test(k)||!process.env.ORICSE_A1_DRIVE_CLIENT_ID||!process.env.ORICSE_A1_DRIVE_CLIENT_SECRET||!process.env.ORICSE_A1_DRIVE_REFRESH_TOKEN)return false;
  try{manifesto();return true;}catch{return false;}
}
async function baixarLcr(url:string){
  // URLs fixadas operacionalmente no manifesto; não recebemos URLs de usuários.
  const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(12_000)});
  if(!r.ok||!r.body||Number(r.headers.get("content-length")||0)>3_000_000)throw Error("LCR indisponível");
  const leitor=r.body.getReader(), partes:Uint8Array[]=[];let total=0;
  try{
    while(true){const p=await leitor.read();if(p.done)break;total+=p.value.length;
      if(total>3_000_000)throw Error("LCR acima do limite");partes.push(p.value);}
  }finally{await leitor.cancel().catch(()=>{});}
  return Buffer.concat(partes).toString("base64");
}
export async function obterMaterialConfiancaA1(userId:string):Promise<MaterialConfiancaA1>{
  if(modoA1Piloto(userId)==="restrito")throw Error("Assinatura em homologação");
  const m=manifesto();
  const resultados=await Promise.allSettled(m.lcrUrls.map(baixarLcr));
  const lcrs=resultados.flatMap(r=>r.status==="fulfilled"?[r.value]:[]);
  // Cada elo da cadeia efetivamente usada exige LCR valida no navegador.
  if(!lcrs.length)throw Error("LCR indisponivel");
  if(lcrs.reduce((v,s)=>v+s.length,0)>9_000_000)throw Error("Material acima do limite");
  return {raizes:m.raizes,intermediarias:m.intermediarias,lcrs};
}
