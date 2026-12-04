import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {destinoOficial,eventoAssinado} from "./nico-pesquisas-evento.ts";

test("remessa aceita só a origem oficial explícita e rejeita destino diferente",()=>{
 const origens=new Set(["https://chatgpt.com"]);
 assert.equal(destinoOficial("https://chatgpt.com/mcp-events/ficticio",origens),"https://chatgpt.com/mcp-events/ficticio");
 for(const u of ["http://chatgpt.com/mcp-events/x","https://chatgpt.com.evil.test/mcp-events/x","https://chatgpt.com@evil.test/mcp-events/x","https://evil.test@chatgpt.com/mcp-events/x","https://chatgpt.com/interno","https://127.0.0.1/mcp-events/x","https://sub.chatgpt.com/mcp-events/x"]) {
   assert.throws(()=>destinoOficial(u,origens));
 }
});
test("evento tem ID persistente, assinatura verificável e somente referência opaca",async()=>{
 const pedidoId="10000000-0000-4000-8000-000000000001", assinatura="10000000-0000-4000-8000-000000000002";
 const key=Buffer.alloc(32,7), agora=Date.parse("2026-12-04T01:10:00Z");
 const r=await eventoAssinado({pedidoId,assinatura,segredo:"whsec_"+key.toString("base64"),criadoEm:new Date(agora).toISOString(),agora});
 const h=r.headers;
 assert.deepEqual(JSON.parse(r.body).data,{pedido_id:pedidoId});
 assert.equal(h["webhook-signature"],"v1,"+createHmac("sha256",key).update(h["webhook-id"]+"."+h["webhook-timestamp"]+"."+r.body).digest("base64"));
});
