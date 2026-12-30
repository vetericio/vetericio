const ABAS = ["dashboard","novas","lixeira","clinicas","planos","site","sistema","paginas","pagamentos","auditoria","crm-comercial","visualizacao-site","acessos-calculadoras","mensagens","pesquisas","bulario"] as const;
export type AdminAba = typeof ABAS[number];
type GmailRetorno = "autorizado" | "erro" | "continuar";
type CrmRetorno = "campanhas" | "consultar-campanha";
export type AdminSearch = {
  aba?: AdminAba;
  visualizacao?: "site" | "calculadoras";
  comunicacao?: "mensagens" | "pesquisas";
  bulario?: "teste";
  "gmail-crm"?: GmailRetorno;
  "gmail-etapa"?: string;
  crm?: CrmRetorno;
};
const validAba = (v:unknown): v is AdminAba => typeof v==="string" && ABAS.includes(v as AdminAba);
const gmail = (v:unknown):v is GmailRetorno => v==="autorizado"||v==="erro"||v==="continuar";
const crm = (v:unknown):v is CrmRetorno => v==="campanhas"||v==="consultar-campanha";
export function validarBuscaAdmin(s:Record<string,unknown>):AdminSearch {
  return {
    aba:validAba(s.aba)?s.aba:undefined,
    bulario:s.bulario==="teste"?"teste":undefined,
    visualizacao:s.visualizacao==="site"||s.visualizacao==="calculadoras"?s.visualizacao:undefined,
    comunicacao:s.comunicacao==="mensagens"||s.comunicacao==="pesquisas"?s.comunicacao:undefined,
    "gmail-crm":gmail(s["gmail-crm"])?s["gmail-crm"]:undefined,
    "gmail-etapa":gmail(s["gmail-crm"]) && typeof s["gmail-etapa"]==="string" && /^[a-z0-9_-]{1,40}$/.test(s["gmail-etapa"])?s["gmail-etapa"]:undefined,
    crm:crm(s.crm)?s.crm:undefined,
  };
}
export function abaDaBuscaAdmin(s:AdminSearch):AdminAba {
  if(s.bulario==="teste")return "bulario";
  if(s.comunicacao)return s.comunicacao;
  if(s.visualizacao)return s.visualizacao==="site"?"visualizacao-site":"acessos-calculadoras";
  if(s["gmail-crm"]||s.crm)return "crm-comercial";
  return s.aba==="paginas"?"site":s.aba??"dashboard";
}
export function buscaDaAbaAdmin(aba:AdminAba):AdminSearch {
  if(aba==="bulario")return {bulario:"teste"};
  if(aba==="mensagens"||aba==="pesquisas")return {comunicacao:aba};
  if(aba==="visualizacao-site"||aba==="acessos-calculadoras")return {visualizacao:aba==="visualizacao-site"?"site":"calculadoras"};
  return aba==="dashboard"?{}:{aba:aba==="paginas"?"site":aba};
}

// Resolve a legacy CRM deep link every time the browser history changes.
export function secaoCrmDaBusca(searchStr:string): "visao" | "campanhas" | "consultar-campanha" | "canais" {
  const s=validarBuscaAdmin(Object.fromEntries(new URLSearchParams(searchStr)));
  if(s.crm==="consultar-campanha")return "consultar-campanha";
  if(s["gmail-crm"])return "canais";
  return s.crm==="campanhas"?"campanhas":"visao";
}
