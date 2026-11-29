import assert from "node:assert/strict";
import test from "node:test";
import { avaliarConfiguracaoGmailCrm } from "../src/lib/oricse-crm-gmail-config.server.ts";
const dev = {
 ORICSE_GMAIL_CRM_CLIENT_ID:"id-fixture.apps.googleusercontent.com", ORICSE_GMAIL_CRM_CLIENT_SECRET:"fixture",
 ORICSE_GMAIL_CRM_CONTA:" teste@gmail.com ", ORICSE_GMAIL_CRM_CHAVE:"+".repeat(42)+"A=",
};
test("bindings reais têm prioridade, com fallback e suporte à chave base64 com padding",()=>{
 const r=avaliarConfiguracaoGmailCrm({ORICSE_GMAIL_CRM_CONTA:" OUTRA@gmail.com "},dev);
 assert.deepEqual(r.pendencias,[]);
 assert.equal(r.config?.conta,"outra@gmail.com");
 assert.equal(r.config?.chaveCifrar,"-".repeat(42)+"A");
});
test("diagnóstico identifica campos faltantes e formatos inválidos sem devolver valores",()=>{
 const r=avaliarConfiguracaoGmailCrm(undefined,{ORICSE_GMAIL_CRM_CLIENT_SECRET:"fixture-privado", ORICSE_GMAIL_CRM_CLIENT_ID:"cliente-incorreto"});
 assert.equal(r.config,null);
 assert.deepEqual(r.pendencias,[
  {campo:"ORICSE_GMAIL_CRM_CLIENT_ID",motivo:"formato inválido"},
  {campo:"ORICSE_GMAIL_CRM_CONTA",motivo:"ausente"},
  {campo:"ORICSE_GMAIL_CRM_CHAVE",motivo:"ausente"},
 ]);
 assert.doesNotMatch(JSON.stringify(r),/fixture-privado|cliente-incorreto/);
});
