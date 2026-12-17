import { supabaseAdmin } from "../integrations/supabase/client.server";
import { origemMetricasCalc, reduzirIpCalc, uuidCalc, validarEventoCalc } from "./metricas";

const nomeCookie="__Secure-oricse-calc-medicao";
const metaCookie="; Path=/api/public/calculadora/acessos; HttpOnly; Secure; SameSite=Lax";
const dias30=2592000;
const base={"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"};
const resposta=(dados:unknown,status=200,cookie?:string)=>Response.json(dados,{status,headers:{...base,...(cookie?{"set-cookie":cookie}:{})}});
const vazio=(status:number)=>new Response(null,{status,headers:base});
type ReqBorda=Request&{cf?:{city?:unknown;regionCode?:unknown;country?:unknown;botManagement?:{verifiedBot?:boolean;score?:number}}};
type Limite={limit(opcoes:{key:string}):Promise<{success:boolean}>};
function lerCookie(req: Request) {
  // Token aleatório e opaco, emitido pelo banco somente após a escolha.
  // O banco valida existência e validade do consentimento e vincula cada evento ao próprio token.
  const c=req.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(nomeCookie+"="))?.slice(nomeCookie.length+1);
  return c==="r" ? {preferencia:"recusada",id:null} as const : {preferencia:"pendente",id:uuidCalc(c)} as const;
}
async function corpo(req:Request) {
  if(!req.body||Number(req.headers.get("content-length"))>320)return null;
  const reader=req.body.getReader();
  let soma=0,parte="";
  const dec=new TextDecoder("utf-8",{fatal:true});
  try{
    while(true){
      const r=await reader.read();if(r.done)break;
      soma+=r.value.length;
      if(soma>320){void reader.cancel().catch(()=>{});return null;}
      parte+=dec.decode(r.value,{stream:true});
    }
    return validarEventoCalc(JSON.parse(parte+dec.decode()));
  }catch{return null;}finally{reader.releaseLock();}
}
function localizacao(cf:NonNullable<ReqBorda["cf"]>) {
  const c=typeof cf.city==="string"?cf.city.trim().normalize("NFC"):"";
  return {
    cidade:/^[\p{L}\p{M}\p{N} .’'()-]{1,70}$/u.test(c)?c:null,
    regiao:typeof cf.regionCode==="string"&&/^[A-Z0-9]{1,4}$/.test(cf.regionCode)?cf.regionCode:null,
    pais:typeof cf.country==="string"&&/^[A-Z]{2}$/.test(cf.country)?cf.country:null,
  };
}
function origem(req:Request) {
  return new URL(req.url).origin===origemMetricasCalc && req.headers.get("origin")===origemMetricasCalc;
}

export async function coletarAcessosCalc(req:ReqBorda,limite?:Limite) {
  if(req.method!=="POST")return vazio(405);
  if(!origem(req)||req.headers.get("sec-fetch-site")!=="same-origin"||!req.cf)return vazio(403);
  if(req.headers.get("content-type")?.split(";")[0]!=="application/json")return vazio(415);
  const usuarioAgente=req.headers.get("user-agent")||"";
  if(!usuarioAgente||/bot|crawler|spider|headless|lighthouse|slurp|facebookexternalhit|preview/i.test(usuarioAgente)||
    req.cf.botManagement?.verifiedBot||req.cf.botManagement?.score===1)return vazio(204);
  const evento=await corpo(req);if(!evento)return vazio(400);
  const naoMedir=req.headers.get("sec-gpc")==="1"||req.headers.get("dnt")==="1";
  if(naoMedir&&evento.acao!=="recusar")return resposta({preferencia:"desativada"});
  const ip=req.headers.get("cf-connecting-ip");
  try{
    if(evento.acao!=="recusar"){
      if(!limite||!ip)return vazio(503);
      // IP completo é usado apenas por este limitador transitório de borda, não no relatório.
      if(!(await limite.limit({key:"calc:"+ip})).success)return vazio(429);
    }
    const registro=lerCookie(req);
    if(!registro.id&&!["abrir","aceitar","recusar"].includes(evento.acao))return vazio(204);
    const detalhes=evento.acao==="aceitar"||(registro.id!==null&&evento.acao==="abrir");
    // O banco nunca recebe IP completo, identificação de conta, referer ou entradas da calculadora.
    const geo=detalhes?localizacao(req.cf):null;
    const {data,error}=await supabaseAdmin.rpc("oricse_calc_registrar_acesso",{
      p_acao:evento.acao, p_pagina:evento.pagina, p_navegador:registro.id, p_abertura:evento.abertura,
      p_segundos:evento.segundos, p_cidade:geo?.cidade??null, p_regiao:geo?.regiao??null, p_pais:geo?.pais??null,
      p_rede:detalhes?reduzirIpCalc(ip):null,
    }).abortSignal(AbortSignal.timeout(2800));
    if(error||!data)return vazio(503);
    if(evento.acao==="recusar")return resposta({preferencia:"recusada"},200,`${nomeCookie}=r; Max-Age=${dias30}${metaCookie}`);
    if(evento.acao==="aceitar"){
      const id=uuidCalc(data.cookie),ttl=Math.min(dias30,Math.floor((Date.parse(data.validade)-Date.now())/1000));
      if(!id||!Number.isSafeInteger(ttl)||ttl<=0)return vazio(503);
      return resposta({preferencia:"aceita",abertura:uuidCalc(data.abertura)},200,`${nomeCookie}=${id}; Max-Age=${ttl}${metaCookie}`);
    }
    if(evento.acao!=="abrir")return vazio(204);
    return resposta({preferencia:data.preferencia==="aceita"?"aceita":registro.preferencia==="recusada"?"recusada":"pendente",abertura:uuidCalc(data.abertura)});
  }catch{return vazio(503);}
}

export async function lerAcessosCalc(req:Request) {
  if(req.method!=="POST")return resposta({erro:"Método não aceito."},405);
  if(!origem(req))return resposta({erro:"Origem inválida."},403);
  const token=req.headers.get("authorization")?.match(/^Bearer ([\w.-]{20,4096})$/)?.[1];
  if(!token)return resposta({erro:"Entre no Admin Geral."},401);
  try{
    const {data:{user},error}=await supabaseAdmin.auth.getUser(token);
    if(error||!user?.id)return resposta({erro:"Entre novamente no Admin Geral."},401);
    const p=await supabaseAdmin.from("app_users").select("role").eq("user_id",user.id).abortSignal(AbortSignal.timeout(3500)).maybeSingle();
    if(p.error)return resposta({erro:"Não foi possível conferir o acesso."},503);
    if(p.data?.role!=="admin")return resposta({erro:"Acesso restrito ao Admin Geral."},403);
    const dias=Number(new URL(req.url).searchParams.get("dias")||"7");
    if(![1,7,30].includes(dias))return resposta({erro:"Período inválido."},400);
    const r=await supabaseAdmin.rpc("oricse_calc_ler_acessos",{p_dias:dias}).abortSignal(AbortSignal.timeout(5500));
    if(r.error||!r.data)return resposta({erro:"Não foi possível carregar as métricas."},503);
    return resposta(r.data);
  }catch{return resposta({erro:"Não foi possível carregar as métricas."},503);}
}
