import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import ts from "typescript";
import {gerarVerificacaoA1,cifrarPdfVerificacaoA1,bytesEnvelopeVerificacaoA1} from "../src/lib/icp-brasil-verificacao.ts";
import {protegerHashCodigoCurtoA1,protegerChavePdfA1} from "../src/lib/icp-brasil-verificacao-v2.server.ts";
test("Rota real com serviços simulados: ITI, código antigo, limite e falha fechada",async()=>{
 const key="ORICSE_A1_VERIFICATION_KEY_V2",old=process.env[key];process.env[key]=randomBytes(32).toString("base64");
 const registros=new Map(),arquivos=new Map(),limites=new Map();let falharRpc=false,leituras=0;
 const fake={supabaseAdmin:{
   from:()=>{let id;const q={select:()=>q,eq:(k,v)=>{if(k==="id")id=v;return q},maybeSingle:async()=>({data:registros.get(id)||null,error:null})};return q},
   rpc:async(nome,p)=>{assert.equal(nome,"oricse_rate_limit_allow");if(falharRpc)return {data:null,error:{message:"fixture"}};const k=p.p_escopo+"|"+p.p_chave,n=(limites.get(k)||0)+1;limites.set(k,n);return {data:n<=p.p_limite,error:null};}
 },driveAccessToken:async()=>"fixture",driveFetch:async(_,url)=>{leituras++;return new Response(arquivos.get(url.split("/").at(-1).split("?")[0]));}};
 globalThis.__fixtureIcpCurto=fake;
 try{
  const src=readFileSync(new URL("../src/routes/verificar-a1.$id.ts",import.meta.url),"utf8")
   .replace('import { createFileRoute } from "@tanstack/react-router";','const createFileRoute=()=>opts=>opts;')
   .replaceAll('"@/lib/icp-brasil-verificacao"',JSON.stringify(new URL("../src/lib/icp-brasil-verificacao.ts",import.meta.url).href))
   .replaceAll('"@/lib/icp-brasil-verificacao-v2.server"',JSON.stringify(new URL("../src/lib/icp-brasil-verificacao-v2.server.ts",import.meta.url).href))
   .replace('await import("@/integrations/supabase/client.server")','globalThis.__fixtureIcpCurto')
   .replace('await import("@/lib/drive-kv.server")','globalThis.__fixtureIcpCurto');
  const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const {Route}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
  const pdf=new TextEncoder().encode("%PDF-1.7 TESTE SINTETICO");
  async function preparar(curto){
   const v=gerarVerificacaoA1(curto),x=await cifrarPdfVerificacaoA1(pdf,v);
   const meta={origem:curto?"icp_verificacao_v2":"icp_verificacao_v1",prazoDias:180,hashCodigo:curto?await protegerHashCodigoCurtoA1(v.id,x.hashCodigo):x.hashCodigo,pdfSha256:x.pdfSha256,tamanhoOriginal:x.tamanho,expiraEm:new Date(Date.now()+86400000).toISOString(),...(curto?{chaveProtegida:await protegerChavePdfA1(v.id,x.hashCodigo,x.pdfSha256,x.tamanho,x.chavePdf)}:{})};
   registros.set(v.id,{id:v.id,categoria:"icp_verificacao",entidade_tipo:"profissional",visibilidade:"interno",mime_type:"application/octet-stream",tamanho_bytes:x.tamanho+28,drive_file_id:v.id,metadata:meta});
   arquivos.set(v.id,bytesEnvelopeVerificacaoA1(x.cifrado,x.tamanho));return v;
  }
  const get=(v,query="")=>Route.server.handlers.GET({request:new Request("https://oricse.com.br/verificar-a1/"+v.id+query),params:{id:v.id}});
  const post=(v,codigo)=>Route.server.handlers.POST({request:new Request("https://oricse.com.br/verificar-a1/"+v.id,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({codigo}).toString()}),params:{id:v.id}});
  const v=await preparar(true);const pagina=await get(v);assert.equal(pagina.status,200);assert.match(await pagina.text(),/maxlength="32" minlength="12"/);
  assert.equal((await post(v,"ABCDEF123450")).status,401);assert.equal(leituras,0);
  const errado="ABCDEF123456"===v.codigo?"FEDCBA654321":"ABCDEF123456";
  assert.equal((await post(v,errado)).status,401);assert.equal(leituras,0);
  const man=await get(v,"?_format=application%2Fvalidador-iti%2Bjson&_secretCode="+v.codigo);
  assert.equal(man.status,200);assert.match(man.headers.get("content-type"),/validador-iti\+json/);assert.equal(leituras,0);
  const url=(await man.json()).prescription.signatureFiles[0].url;
  const download=await Route.server.handlers.GET({request:new Request(url),params:{id:v.id}});
  assert.equal(download.status,200);assert.deepEqual(new Uint8Array(await download.arrayBuffer()),pdf);assert.match(download.headers.get("cache-control"),/no-store/);
  falharRpc=true;const n=leituras;assert.equal((await post(v,v.codigo)).status,429);assert.equal(leituras,n);falharRpc=false;
  for(let i=0;i<9;i++)assert.equal((await post(v,errado)).status,401);
  assert.equal((await post(v,v.codigo)).status,429);assert.equal(leituras,n);
  const legado=await preparar(false);falharRpc=true;const antigo=await post(legado,legado.codigo);assert.equal(antigo.status,200);assert.deepEqual(new Uint8Array(await antigo.arrayBuffer()),pdf);
 }finally{delete globalThis.__fixtureIcpCurto;if(old===undefined)delete process.env[key];else process.env[key]=old;}
});
