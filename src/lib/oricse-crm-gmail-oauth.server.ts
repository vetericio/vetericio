import { ESCOPO_GMAIL_CRM } from "./oricse-crm-gmail-metadata.server.ts";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
export type ModoGmailCrm = "leitura" | "campanhas" | "campanhas_agenda";
export const ESCOPO_GOOGLE_AGENDA_CRM = "https://www.googleapis.com/auth/calendar.app.created";
export const ESCOPO_GMAIL_CAMPANHAS = "https://www.googleapis.com/auth/gmail.modify";
export function modoGmailCrmSalvo(valor: unknown): ModoGmailCrm {
  return valor === "campanhas_agenda" || valor === "campanhas" ? valor : "leitura";
}
const escoposDoModo = (modo: ModoGmailCrm) => modo === "campanhas_agenda"
  ? [ESCOPO_GMAIL_CAMPANHAS, ESCOPO_GOOGLE_AGENDA_CRM]
  : modo === "campanhas" ? [ESCOPO_GMAIL_CAMPANHAS] : [ESCOPO_GMAIL_CRM];
function escoposConferem(valor: string, modo: ModoGmailCrm) {
  const necessarios = escoposDoModo(modo);
  const escopos = new Set(valor.trim().split(/\s+/));
  return necessarios.every(x=>escopos.has(x)) &&
    [...escopos].every(x => necessarios.includes(x) || (modo !== "leitura" && x === ESCOPO_GMAIL_CRM));
}
export const RETORNO_GMAIL_CRM = "https://oricse.com.br/api/admin/crm-gmail/callback";
const chave = /^[A-Za-z0-9_-]{43}$/;
const base64url = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const codificar = (s: string) => new TextEncoder().encode(s);

export type EtapaTrocaGmailCrm = "google_cliente" | "google_codigo" | "google_escopo" | "google_renovacao" | "google_rede" | "google_resposta";
export class ErroTrocaGmailCrm extends Error {
  readonly etapa: EtapaTrocaGmailCrm;
  constructor(etapa: EtapaTrocaGmailCrm, mensagem: string) { super(mensagem); this.etapa=etapa; }
}

export async function novoDesafioGmailCrm() {
  const nonce = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = nonce();
  const verifier = nonce();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", codificar(verifier))));
  return { state, verifier, challenge };
}

export function urlConsentimentoGmailCrm(config: { clientId: string; conta: string }, desafio: { state: string; challenge: string }, modo: ModoGmailCrm = "leitura") {
  if (!config.clientId.endsWith(".apps.googleusercontent.com") || !chave.test(desafio.state) || !chave.test(desafio.challenge)) {
    throw new Error("Configuração do Gmail comercial incompleta.");
  }
  const url = new URL(AUTH);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: RETORNO_GMAIL_CRM,
    response_type: "code",
    scope: escoposDoModo(modo).join(" "),
    access_type: "offline",
    prompt: "consent",
    login_hint: config.conta,
    include_granted_scopes: "false",
    state: desafio.state,
    code_challenge: desafio.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export async function trocarCodigoGmailCrm(
  config: { clientId: string; clientSecret: string },
  dados: { code: string; verifier: string },
  requisicao: typeof fetch = fetch, modo: ModoGmailCrm = "leitura",
) {
  if (!config.clientSecret || !config.clientId.endsWith(".apps.googleusercontent.com") ||
      !chave.test(dados.verifier) || !dados.code || dados.code.length > 2048) {
    throw new Error("Não foi possível concluir a autorização.");
  }
  // Workers de produção não implementam redirect:error. Não siga nem leia respostas de redirecionamento.
  const res = await requisicao(TOKEN, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: {"content-type":"application/x-www-form-urlencoded"},
    body: new URLSearchParams({
      client_id:config.clientId, client_secret:config.clientSecret,
      code:dados.code, code_verifier:dados.verifier, grant_type:"authorization_code",
      redirect_uri:RETORNO_GMAIL_CRM,
    }),
  }).catch(()=>{throw new ErroTrocaGmailCrm("google_rede","Não foi possível alcançar o Google.");});
  if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) {
    throw new ErroTrocaGmailCrm("google_resposta","O Google retornou um redirecionamento inesperado.");
  }
  const resposta: unknown = await res.json().catch(()=>null);
  const campos = resposta && typeof resposta==="object" ? resposta as Record<string,unknown> : {};
  if (!res.ok) {
    const erro=campos.error;
    const etapa = erro==="invalid_client" || erro==="unauthorized_client" ? "google_cliente"
      : erro==="invalid_grant" || erro==="redirect_uri_mismatch" ? "google_codigo"
      : erro==="invalid_scope" ? "google_escopo"
      : res.status===429 || res.status>=500 ? "google_rede" : "google_resposta";
    throw new ErroTrocaGmailCrm(etapa,"O Google não aceitou a troca da autorização.");
  }
  if(typeof campos.scope!=="string" || !escoposConferem(campos.scope,modo))
    throw new ErroTrocaGmailCrm("google_escopo","A autorização não retornou o acesso de leitura esperado.");
  if(typeof campos.access_token!=="string" || !campos.access_token)
    throw new ErroTrocaGmailCrm("google_resposta","A autorização não retornou o acesso de leitura esperado.");
  if(typeof campos.refresh_token!=="string" || !campos.refresh_token)
    throw new ErroTrocaGmailCrm("google_renovacao","A autorização não retornou o acesso de leitura esperado.");
  // Nunca devolva estes valores ao navegador. Valide o endereço antes de guardar o refresh token.
  return { accessToken:campos.access_token, refreshToken:campos.refresh_token };
}

export async function renovarAcessoGmailCrm(
  config: {clientId:string; clientSecret:string}, refreshToken: string, requisicao: typeof fetch = fetch, modo: ModoGmailCrm = "leitura",
) {
  if (!refreshToken || refreshToken.length>2048) throw new Error("Reconecte o Gmail comercial.");
  const resp = await requisicao(TOKEN,{
    method:"POST",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(8000),
    headers:{"content-type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,
      refresh_token:refreshToken,grant_type:"refresh_token"}),
  });
  if(!resp.ok) throw new Error("Não foi possível renovar o acesso. Confira a conexão do Gmail.");
  const d=await resp.json() as {access_token?:string; refresh_token?:string; scope?:string};
  if (!d.access_token || (d.scope && !escoposConferem(d.scope,modo))) throw new Error("Reconecte o Gmail comercial.");
  return {accessToken:d.access_token, refreshToken:d.refresh_token};
}
