import test from "node:test";
import assert from "node:assert/strict";
import { criarConexaoGmailCrm, type CofreGmailCrm } from "../src/lib/oricse-crm-gmail-conexao.server.ts";
import { ESCOPO_GMAIL_CRM } from "../src/lib/oricse-crm-gmail-metadata.server.ts";
function fixture() {
 let time=1000, apiCalls=0, conta="comercial@example.test", admin=true;
 const pending=new Map<string,Parameters<CofreGmailCrm["guardarDesafio"]>[0]>();
 const saved: Array<Parameters<CofreGmailCrm["guardarConexao"]>[0]> = [];
 const cofre: CofreGmailCrm = {
  async guardarDesafio(x){ pending.set(x.hash,x); },
  async consumirDesafio(id){const x=pending.get(id);pending.delete(id);return x ?? null;},
  async guardarConexao(x){saved.push(x);},
 };
 const fake=(async (url:string|URL|Request)=>{
  apiCalls++;
  return String(url).includes("/profile")
    ? Response.json({emailAddress:conta})
    : Response.json({access_token:"fixture-access",refresh_token:"dados-privados-ficticios",scope:ESCOPO_GMAIL_CRM});
 }) as typeof fetch;
 return {
   api:criarConexaoGmailCrm({conta,clientId:"fake.apps.googleusercontent.com",clientSecret:"fake",chaveCifrar:"A".repeat(43)},cofre,async id=>admin&&id==="admin",fake,()=>time),
   saved,pending,calls:()=>apiCalls,wrong:()=>{conta="errado@example.test";},advance:()=>{time+=600001;}, revoke:()=>{admin=false;},
 };
}
test("não aceita outra conta, conserva apenas credencial cifrada e consome desafio",async()=>{
 const f=fixture();
 await assert.rejects(f.api.iniciar("clinica"),/restrito/);
 const d=await f.api.iniciar("admin");
 assert.equal([...f.pending.keys()].includes(d.browserState),false);
 const args={state:d.browserState,browserState:d.browserState,code:"teste"};
 assert.deepEqual(await f.api.concluir(args),{conta:"comercial@example.test"});
 await assert.rejects(f.api.concluir(args),/vencida/);
 assert.equal(f.saved.length,1);
 assert.match(f.saved[0].refreshCifrado,/^v1\./);
 assert.equal(f.saved[0].refreshCifrado.includes("dados-privados-ficticios"),false);
 const g=fixture();g.wrong();
 const e=await g.api.iniciar("admin");
 await assert.rejects(g.api.concluir({state:e.browserState,browserState:e.browserState,code:"teste"}),/somente a conta/);
 assert.equal(g.saved.length,0);
});
test("cookie errado, desafio vencido ou revogação não chegam ao Google",async()=>{
 const f=fixture();const d=await f.api.iniciar("admin");
 await assert.rejects(f.api.concluir({state:d.browserState,browserState:undefined,code:"teste"}),/inválida/);
 f.advance();
 await assert.rejects(f.api.concluir({state:d.browserState,browserState:d.browserState,code:"teste"}),/vencida/);
 const g=fixture();const e=await g.api.iniciar("admin");g.revoke();
 await assert.rejects(g.api.concluir({state:e.browserState,browserState:e.browserState,code:"teste"}),/vencida/);
 assert.equal(f.calls()+g.calls(),0);
});
