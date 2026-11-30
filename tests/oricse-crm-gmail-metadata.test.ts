import assert from "node:assert/strict";
import test from "node:test";
import { acompanharConversaGmail, acompanharConversasEtiquetadas, detectarStatusGmail, listarConversasEscolhidasGmail, verificarCaixaGmail } from "../src/lib/oricse-crm-gmail-metadata.server.ts";
const headers = (h: Record<string,string>) => ({headers:Object.entries(h).map(([name,value])=>({name,value}))});
const vinculo = {conversaId:"T_1",mensagemEnviadaId:"M_1",conta:"conta@example.test",contato:"clinica@example.test"};
const original = {id:"M_1",threadId:"T_1",labelIds:["SENT"],internalDate:"1000",payload:headers({
  From:"Equipe Oricse <conta@example.test>",To:"Clínica <clinica@example.test>","Message-ID":"<x@example.test>",
})};
const resposta = {id:"M_2",threadId:"T_1",labelIds:["INBOX"],internalDate:"2000",payload:headers({
  From:"Equipe da clínica <clinica@example.test>","In-Reply-To":"<x@example.test>",
})};
test("marca apenas a conversa vinculada e não depende de etiqueta na resposta",()=>{
 assert.equal(detectarStatusGmail({id:"T_1",messages:[original]},vinculo),"enviado");
 assert.equal(detectarStatusGmail({id:"T_1",messages:[resposta,original]},vinculo),"respondido");
 assert.equal(detectarStatusGmail({id:"T_2",messages:[resposta,original]},vinculo),null);
 assert.equal(detectarStatusGmail({id:"T_1",messages:[resposta]},vinculo),null);
 const multiplo={...original,payload:headers({From:"conta@example.test",To:"outra@example.test, Clínica <clinica@example.test>","Message-ID":"<x@example.test>"})};
 assert.equal(detectarStatusGmail({id:"T_1",messages:[multiplo,resposta]},vinculo),null);
});
test("sincroniza apenas a mensagem enviada marcada com Oricse CRM",async()=>{
 const urls: URL[]=[];
 let existe=false;
 const marcado={...original,labelIds:["SENT","Label_17"]};
 const fetchFalso=(async (r: string | URL | Request) => {
  const u=new URL(String(r));urls.push(u);
  if(u.pathname.endsWith("/labels")) return Response.json({labels:[
    {id:"Label_1",name:"Oricse CRM (outro)",type:"user"},
    ...(existe?[{id:"Label_17",name:"Oricse CRM",type:"user"}]:[]),
  ]});
  if(u.pathname.endsWith("/threads")) return Response.json({threads:[{id:"T_1"},{id:"T_2"},{id:"T_3"}],nextPageToken:"mais"});
  if(u.pathname.endsWith("/T_3")) return new Response(null,{status:404});
  if(u.pathname.endsWith("/T_2")) return Response.json({id:"T_2",messages:[{...original,threadId:"T_2"}]});
  return Response.json({id:"T_1",messages:[marcado,resposta]});
 }) as typeof fetch;
 const falta=await acompanharConversasEtiquetadas("ficticio",vinculo.conta,undefined,fetchFalso);
 assert.equal(falta.faltaMarcador,true);assert.equal(urls.length,1);
 existe=true;
 const r=await acompanharConversasEtiquetadas("ficticio",vinculo.conta,"cursor",fetchFalso);
 assert.deepEqual([...r.resultados],[[vinculo.contato,"respondido"]]);
 assert.equal(r.proxima,"mais");
 assert.equal(urls[2].searchParams.get("labelIds"),"Label_17");
 assert.equal(urls[2].searchParams.get("pageToken"),"cursor");
 assert.equal(urls[3].searchParams.get("format"),"metadata");
});
test("resposta automática, falha, outra origem, cópia própria e mensagem antiga não contam",()=>{
 for(const h of [{"Auto-Submitted":"auto-replied"},{"Return-Path":"<>"},{"Content-Type":"multipart/report; report-type=delivery-status"}]){
   const modificada={...resposta,payload:{headers:[...resposta.payload.headers,...headers(h as Record<string,string>).headers]}};
   assert.equal(detectarStatusGmail({id:"T_1",messages:[original,modificada]},vinculo),"enviado");
 }
 for(const modificada of [{...resposta,labelIds:["SENT"]},{...resposta,internalDate:"900"},
     {...resposta,payload:headers({From:"alguem@example.test","In-Reply-To":"<x@example.test>"})},
     {...resposta,payload:headers({From:"clinica@example.test","References":"<outra@example.test>"})}]){
   assert.equal(detectarStatusGmail({id:"T_1",messages:[original,modificada]},vinculo),"enviado");
 }
});
test("usa metadados e consulta por etiqueta e ID, sem q, corpo nem envio",async()=>{
 const calls: URL[] = [];
 const fetchFalso = (async (req: string | URL | Request, options?: RequestInit) => {
   const url=new URL(String(req)); calls.push(url);
   assert.equal(options?.method,undefined);
   assert.equal(options?.redirect,"manual");
   if(url.pathname.endsWith("/profile")) return Response.json({emailAddress:"conta@example.test"});
   if(url.pathname.endsWith("/threads")) return Response.json({threads:[{id:"T_1"}]});
   return Response.json({id:"T_1",messages:[original,resposta]});
 }) as typeof fetch;
 await verificarCaixaGmail("ficticio","conta@example.test",fetchFalso);
 await assert.rejects(verificarCaixaGmail("ficticio","outra@example.test",fetchFalso),/conta comercial/);
 await listarConversasEscolhidasGmail("ficticio","Label_123",undefined,fetchFalso);
 assert.equal(await acompanharConversaGmail("ficticio",vinculo,fetchFalso),"respondido");
 await assert.rejects(listarConversasEscolhidasGmail("ficticio","INBOX",undefined,fetchFalso),/etiqueta comercial/);
 assert.equal(calls[2].searchParams.get("labelIds"),"Label_123");
 assert.equal(calls[2].searchParams.has("q"),false);
 assert.equal(calls[3].searchParams.get("format"),"metadata");
 assert.equal(calls[3].searchParams.get("fields")?.includes("body"),false);
});

test("consulta de perfil não segue redirecionamento do Gmail",async()=>{
 let chamadas=0;
 await assert.rejects(verificarCaixaGmail("ficticio","conta@example.test",async (url, init)=>{
  chamadas++;
  assert.equal(new URL(String(url)).origin,"https://gmail.googleapis.com");
  assert.equal(init?.redirect,"manual");
  return new Response(null,{status:302,headers:{Location:"https://externo.example.test/"}});
 }),/consultar/);
 assert.equal(chamadas,1);
});

test("uma campanha reconhece seu próprio envio pelo alias e não mistura respostas de outra campanha",()=>{
 const anterior={...original,payload:headers({From:"atendimento@example.test",To:vinculo.contato,"Message-ID":"<outra@example.test>"})};
 const campanha={...original,id:"M_3",internalDate:"1500",payload:headers({From:"atendimento@example.test",To:vinculo.contato,"Message-ID":"<x@example.test>"})};
 const c={id:"T_1",messages:[anterior,campanha,resposta]};
 const exato={...vinculo,remetentes:["atendimento@example.test"]};
 assert.equal(detectarStatusGmail(c,{...exato,mensagemEnviadaId:"M_3"}),"respondido");
 assert.equal(detectarStatusGmail(c,exato),"enviado");
 assert.equal(detectarStatusGmail(c,{...vinculo,mensagemEnviadaId:"M_3"}),null);
});
