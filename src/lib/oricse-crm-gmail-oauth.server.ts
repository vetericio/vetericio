import { ESCOPO_GMAIL_CRM } from "./oricse-crm-gmail-metadata.server.ts";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
export const RETORNO_GMAIL_CRM = "https://oricse.com.br/api/admin/crm-gmail/callback";
const chave = /^[A-Za-z0-9_-]{43}$/;
const base64url = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const codificar = (s: string) => new TextEncoder().encode(s);

export async function novoDesafioGmailCrm() {
  const nonce = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = nonce();
  const verifier = nonce();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", codificar(verifier))));
  return { state, verifier, challenge };
}

export function urlConsentimentoGmailCrm(config: { clientId: string; conta: string }, desafio: { state: string; challenge: string }) {
  if (!config.clientId.endsWith(".apps.googleusercontent.com") || !chave.test(desafio.state) || !chave.test(desafio.challenge)) {
    throw new Error("Configuração do Gmail comercial incompleta.");
  }
  const url = new URL(AUTH);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: RETORNO_GMAIL_CRM,
    response_type: "code",
    scope: ESCOPO_GMAIL_CRM,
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
  requisicao: typeof fetch = fetch,
) {
  if (!config.clientSecret || !config.clientId.endsWith(".apps.googleusercontent.com") ||
      !chave.test(dados.verifier) || !dados.code || dados.code.length > 2048) {
    throw new Error("Não foi possível concluir a autorização.");
  }
  const res = await requisicao(TOKEN, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: {"content-type":"application/x-www-form-urlencoded"},
    body: new URLSearchParams({
      client_id:config.clientId, client_secret:config.clientSecret,
      code:dados.code, code_verifier:dados.verifier, grant_type:"authorization_code",
      redirect_uri:RETORNO_GMAIL_CRM,
    }),
  });
  if (!res.ok) throw new Error("A autorização não foi concluída. Tente conectar outra vez.");
  const token = await res.json() as { access_token?: string; refresh_token?: string; scope?: string };
  if (token.scope?.trim() !== ESCOPO_GMAIL_CRM || !token.access_token || !token.refresh_token) {
    throw new Error("A autorização não retornou o acesso de leitura esperado.");
  }
  // Nunca devolva estes valores ao navegador. Valide o endereço antes de guardar o refresh token.
  return { accessToken:token.access_token, refreshToken:token.refresh_token };
}

export async function renovarAcessoGmailCrm(
  config: {clientId:string; clientSecret:string}, refreshToken: string, requisicao: typeof fetch = fetch,
) {
  if (!refreshToken || refreshToken.length>2048) throw new Error("Reconecte o Gmail comercial.");
  const resp = await requisicao(TOKEN,{
    method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
    headers:{"content-type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,
      refresh_token:refreshToken,grant_type:"refresh_token"}),
  });
  if(!resp.ok) throw new Error("Não foi possível renovar o acesso. Confira a conexão do Gmail.");
  const d=await resp.json() as {access_token?:string; refresh_token?:string; scope?:string};
  if (!d.access_token || (d.scope && d.scope.trim()!==ESCOPO_GMAIL_CRM)) throw new Error("Reconecte o Gmail comercial.");
  return {accessToken:d.access_token, refreshToken:d.refresh_token};
}
