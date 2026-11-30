import { supabaseAdmin } from "../integrations/supabase/client.server";

let cache:{chave:string;expira:number}|undefined;
const formato=/^[A-Za-z0-9_-]{43}(?![\s\S])/;
export async function obterChaveDescadastroCrm() {
  if(cache&&cache.expira>Date.now())return cache.chave;
  const {data,error}=await supabaseAdmin.from("oricse_crm_descadastro_chave").select("chave").eq("principal",true).maybeSingle();
  if(error||typeof data?.chave!=="string"||!formato.test(data.chave))return null;
  cache={chave:data.chave,expira:Date.now()+300_000};
  return cache.chave;
}
export function obterChaveLegadaDescadastroCrm() {
  const env=(globalThis as typeof globalThis & {__env__?:{ORICSE_GMAIL_CRM_CHAVE?:unknown}}).__env__;
  const bruto=env?.ORICSE_GMAIL_CRM_CHAVE??process.env.ORICSE_GMAIL_CRM_CHAVE;
  if(typeof bruto!=="string")return null;
  const chave=bruto.trim().replace(/=$/,"").replace(/\+/g,"-").replace(/\//g,"_");
  return formato.test(chave)?chave:null;
}
