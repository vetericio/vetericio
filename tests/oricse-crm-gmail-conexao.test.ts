import test from "node:test";
import assert from "node:assert/strict";
import { criarConexaoGmailCrm, obterAcessoGmailCrm, type CofreGmailCrm } from "../src/lib/oricse-crm-gmail-conexao.server.ts";
import { ESCOPO_GMAIL_CRM } from "../src/lib/oricse-crm-gmail-metadata.server.ts";
function fixture(escopo = ESCOPO_GMAIL_CRM) {
 let time=1000, apiCalls=0, conta="comercial@example.test", admin=true;
 const pending=new Map<string,Parameters<CofreGmailCrm["guardarDesafio"]>[0]>();
 const saved: Array<Parameters<CofreGmailCrm["guardarConexao"]>[0]> = [];
 const cofre: CofreGmailCrm = {
  async guardarDesafio(x){ pending.set(x.hash,x); },
  async consumirDesafio(id){const x=pending.get(id);pending.delete(id);return x ?? null;},
  async guardarConexao(x){saved.push(x);},
 };
 const config={conta,clientId:"fake.apps.googleusercontent.com",clientSecret:"fake",chaveCifrar:"A".repeat(43)};
 const fake=(async (url:string|URL|Request)=>{
  apiCalls++;
  return String(url).includes("/profile")
    ? Response.json({emailAddress:conta})
    : Response.json({access_token:"fixture-access",refresh_token:"dados-privados-ficticios",scope:escopo});
 }) as typeof fetch;
 return {
   api:criarConexaoGmailCrm(config,cofre,async id=>admin&&id==="admin",fake,()=>time),
   config,fake,saved,pending,calls:()=>apiCalls,wrong:()=>{conta="errado@example.test";},advance:()=>{time+=600001;}, revoke:()=>{admin=false;},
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

test("campanhas exigem autorização separada da leitura e a gravação fica vinculada ao modo",async()=>{
 const f=fixture();
 const d=await f.api.iniciar("admin","campanhas");
 assert.equal(new URL(d.url).searchParams.get("scope"),"https://www.googleapis.com/auth/gmail.modify");
 assert.equal([...f.pending.values()][0].modo,"campanhas");
 await assert.rejects(f.api.concluir({state:d.browserState,browserState:d.browserState,code:"teste"}),{etapa:"google_escopo"});
 assert.equal(f.saved.length,0);
 assert.equal(f.calls(),1);
 const leitura=await f.api.iniciar("admin");
 assert.equal(new URL(leitura.url).searchParams.get("scope"),ESCOPO_GMAIL_CRM);
 await f.api.concluir({state:leitura.browserState,browserState:leitura.browserState,code:"teste"});
 assert.equal(f.saved[0].modo,"leitura");
});

test("campanhas salva somente quando a conta e o escopo conferem; renovação mantém a separação",async()=>{
 const escopo="https://www.googleapis.com/auth/gmail.modify";
 const f=fixture(escopo);
 const d=await f.api.iniciar("admin","campanhas");
 await f.api.concluir({state:d.browserState,browserState:d.browserState,code:"teste"});
 assert.equal(f.saved[0].modo,"campanhas");
 const cifrado=f.saved[0].refreshCifrado;
 await assert.rejects(obterAcessoGmailCrm(f.config,cifrado,f.fake));
 assert.equal((await obterAcessoGmailCrm(f.config,cifrado,f.fake,"campanhas")).accessToken,"fixture-access");
 const amplo=fixture(escopo+" https://mail.google.com/");
 const invalido=await amplo.api.iniciar("admin","campanhas");
 await assert.rejects(amplo.api.concluir({state:invalido.browserState,browserState:invalido.browserState,code:"teste"}),{etapa:"google_escopo"});
 assert.equal(amplo.saved.length,0);
});

test("um único consentimento combina Gmail e agenda criada pelo app, sem agenda pessoal",async()=>{
 const gmail="https://www.googleapis.com/auth/gmail.modify";
 const agenda="https://www.googleapis.com/auth/calendar.app.created";
 const incompleta=fixture(gmail);
 const i=await incompleta.api.iniciar("admin","campanhas_agenda");
 const u=new URL(i.url);
 assert.equal(u.searchParams.get("scope"),gmail+" "+agenda);
 await assert.rejects(incompleta.api.concluir({state:i.browserState,browserState:i.browserState,code:"fixture"}),{etapa:"google_escopo"});
 assert.equal(incompleta.saved.length,0);
 const completa=fixture(gmail+" "+agenda);
 const c=await completa.api.iniciar("admin","campanhas_agenda");
 await completa.api.concluir({state:c.browserState,browserState:c.browserState,code:"fixture"});
 assert.equal(completa.saved[0].modo,"campanhas_agenda");
});
