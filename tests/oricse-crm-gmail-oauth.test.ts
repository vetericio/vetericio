import assert from "node:assert/strict";
import test from "node:test";
import { novoDesafioGmailCrm, renovarAcessoGmailCrm, RETORNO_GMAIL_CRM, trocarCodigoGmailCrm, urlConsentimentoGmailCrm } from "../src/lib/oricse-crm-gmail-oauth.server.ts";
import { ESCOPO_GMAIL_CRM } from "../src/lib/oricse-crm-gmail-metadata.server.ts";
const config={clientId:"fake.apps.googleusercontent.com",clientSecret:"fixture",conta:"comercial@example.test"};
test("Consentimento exige PKCE, retorno fixo, acesso mínimo e sem permissão para envio",async()=>{
 const a=await novoDesafioGmailCrm(), b=await novoDesafioGmailCrm();
 assert.notEqual(a.state,b.state);
 assert.notEqual(a.verifier,a.challenge);
 const u=new URL(urlConsentimentoGmailCrm(config,a));
 assert.equal(u.origin,"https://accounts.google.com");
 assert.equal(u.searchParams.get("scope"),ESCOPO_GMAIL_CRM);
 assert.equal(u.searchParams.get("redirect_uri"),RETORNO_GMAIL_CRM);
 assert.equal(u.searchParams.get("code_challenge_method"),"S256");
 assert.equal(u.searchParams.get("include_granted_scopes"),"false");
 assert.equal(u.searchParams.get("login_hint"),config.conta);
 assert.equal(u.searchParams.has("client_secret"),false);
});

test("renovação mantém o acesso mínimo e não envia o token a outros destinos",async()=>{
 const fetchFalso=(async (url: string | URL | Request, init?:RequestInit)=>{
   assert.equal(url,"https://oauth2.googleapis.com/token");
   assert.equal(init?.redirect,"manual");
   const body=init?.body as URLSearchParams;
   assert.equal(body.get("grant_type"),"refresh_token");
   assert.equal(body.get("refresh_token"),"fixture-renovar");
   return Response.json({access_token:"fixture-acesso",scope:ESCOPO_GMAIL_CRM});
 }) as typeof fetch;
 assert.equal((await renovarAcessoGmailCrm(config,"fixture-renovar",fetchFalso)).accessToken,"fixture-acesso");
 await assert.rejects(renovarAcessoGmailCrm(config,"fixture-renovar",async()=>Response.json({
   access_token:"fixture",scope:"https://www.googleapis.com/auth/gmail.send",
 })),/Reconecte/);
});
test("Troca simulada recusa acesso ampliado ou token permanente ausente",async()=>{
 const {verifier}=await novoDesafioGmailCrm();
 let extra=false;
 const fetchFalso=(async (url: string | URL | Request, init?:RequestInit)=>{
   assert.equal(url,"https://oauth2.googleapis.com/token");
   const body=init?.body as URLSearchParams;
   assert.equal(body.get("redirect_uri"),RETORNO_GMAIL_CRM);
   assert.equal(body.get("code_verifier"),verifier);
   return Response.json({access_token:"fixture",refresh_token:"fixture",scope:ESCOPO_GMAIL_CRM+(extra?" https://www.googleapis.com/auth/gmail.send":"")});
 }) as typeof fetch;
 const dados={code:"fixture",verifier};
 assert.equal((await trocarCodigoGmailCrm(config,dados,fetchFalso)).refreshToken,"fixture");
 extra=true;
 await assert.rejects(trocarCodigoGmailCrm(config,dados,fetchFalso),/leitura esperado/);
 await assert.rejects(trocarCodigoGmailCrm(config,dados,(async()=>Response.json({access_token:"fixture",scope:ESCOPO_GMAIL_CRM})) as typeof fetch),/leitura esperado/);
});

test("diagnóstico do Google só divulga categorias conhecidas, nunca a descrição", async()=>{
 const {verifier}=await novoDesafioGmailCrm();
 const casos=[
  [{error:"invalid_client",error_description:"valor confidencial"},401,"google_cliente"],
  [{error:"invalid_grant",error_description:"valor confidencial"},400,"google_codigo"],
  [{error:"invalid_scope"},400,"google_escopo"],
  [{error:"mensagem não reconhecida"},400,"google_resposta"],
  [{error:"backend_error"},503,"google_rede"],
  [{access_token:"curto",scope:ESCOPO_GMAIL_CRM},200,"google_renovacao"],
 ] as const;
 for(const [body,status,etapa] of casos){
  await assert.rejects(trocarCodigoGmailCrm(config,{code:"fixture",verifier},async()=>Response.json(body,{status})),
    {etapa});
 }
});

test("troca e renovação não seguem redirecionamentos nem reenviam credenciais",async()=>{
 const {verifier}=await novoDesafioGmailCrm();
 let chamadas=0;
 const requisicao: typeof fetch=async (url, init)=>{
  chamadas++;
  assert.equal(url,"https://oauth2.googleapis.com/token");
  assert.equal(init?.redirect,"manual");
  return new Response(null,{status:307, headers:{Location:"https://externo.example.test/"}});
 };
 await assert.rejects(trocarCodigoGmailCrm(config,{code:"fixture",verifier},requisicao),{etapa:"google_resposta"});
 await assert.rejects(renovarAcessoGmailCrm(config,"fixture-renovar",requisicao),/renovar/);
 assert.equal(chamadas,2);
});
