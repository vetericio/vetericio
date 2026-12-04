// Contrato isolado para autenticação da ponte. Não é uma rota publicada.
// O adaptador de armazenamento deve fazer o consumo do código atomicamente.
import {Buffer} from "node:buffer";

export const NICO_ISSUER="https://oricse.com.br/api/integracoes/nico-pesquisas/oauth";
export const NICO_RESOURCE="https://oricse.com.br/api/integracoes/nico-pesquisas/mcp";
export const NICO_SCOPE="pesquisa.rascunho";
const CLIENT_ID="https://chatgpt.com/oauth/client.json";
const REDIRECT="https://chatgpt.com/connector_platform_oauth_redirect";
const OPAQUE=/^[A-Za-z0-9_-]{43}$/;
const STATE=/^[\x21-\x7E]{16,1024}$/;
const PKCE=/^[A-Za-z0-9._~-]{43,128}$/;

export const nicoResourceMetadata={
  resource:NICO_RESOURCE,authorization_servers:[NICO_ISSUER],
  scopes_supported:[NICO_SCOPE],bearer_methods_supported:["header"],
};
export const nicoIssuerMetadata={
  issuer:NICO_ISSUER, authorization_endpoint:"https://oricse.com.br/autorizar-nico", token_endpoint:NICO_ISSUER+"/token",
  response_types_supported:["code"], grant_types_supported:["authorization_code","refresh_token"],
  code_challenge_methods_supported:["S256"], scopes_supported:[NICO_SCOPE],
  token_endpoint_auth_methods_supported:["none"], client_id_metadata_document_supported:true,
  authorization_response_iss_parameter_supported:true,
};

function apenasUm(campos:URLSearchParams, chave:string) {
  const valores=campos.getAll(chave);
  if(valores.length!==1) throw new Error("Solicitação OAuth inválida.");
  return valores[0];
}

export function validarSolicitacaoNico(campos:URLSearchParams) {
  const obrigatorios:Record<string,string>={
    client_id:CLIENT_ID, redirect_uri:REDIRECT, resource:NICO_RESOURCE,
    scope:NICO_SCOPE, response_type:"code", code_challenge_method:"S256",
  };
  if(Object.entries(obrigatorios).some(([k,v])=>apenasUm(campos,k)!==v)) throw new Error("Solicitação OAuth inválida.");
  const state=apenasUm(campos,"state"), challenge=apenasUm(campos,"code_challenge");
  if(!STATE.test(state)||!OPAQUE.test(challenge)) throw new Error("Solicitação OAuth inválida.");
  return {state,challenge};
}

export const tokenOpacoNico=()=>Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
export async function hashNico(valor:string) {
  return Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(valor))).toString("base64url");
}

export function retornoNico(code:string,state:string) {
  if(!OPAQUE.test(code)||!STATE.test(state)) throw new Error("Código inválido.");
  const u=new URL(REDIRECT);
  u.searchParams.set("state",state);
  u.searchParams.set("code",code);
  u.searchParams.set("iss",NICO_ISSUER);
  return u.href;
}

export type ReservaNico={
  codigoHash:string; challenge:string; tokenHash:string; recurso:string; escopo:string;
};
type ConsumirCodigo=(dados:ReservaNico)=>Promise<boolean>;

export async function trocarCodigoNico(campos:URLSearchParams, consumir:ConsumirCodigo) {
  const fixos:Record<string,string>={grant_type:"authorization_code",client_id:CLIENT_ID,redirect_uri:REDIRECT,resource:NICO_RESOURCE};
  if(Object.entries(fixos).some(([k,v])=>apenasUm(campos,k)!==v)) throw new Error("Troca inválida.");
  const codigo=apenasUm(campos,"code"), verifier=apenasUm(campos,"code_verifier");
  if(!OPAQUE.test(codigo)||!PKCE.test(verifier)) throw new Error("Troca inválida.");
  const bearer=tokenOpacoNico();
  const ok=await consumir({codigoHash:await hashNico(codigo),challenge:await hashNico(verifier),tokenHash:await hashNico(bearer),
    recurso:NICO_RESOURCE,escopo:NICO_SCOPE});
  if(!ok) throw new Error("Troca inválida.");
  return {access_token:bearer,token_type:"Bearer",expires_in:900,scope:NICO_SCOPE};
}
