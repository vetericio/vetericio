import test from "node:test";
import assert from "node:assert/strict";
import { linkWhatsAppComercial, STATUS_WHATSAPP } from "../src/lib/oricse-crm-whatsapp.ts";
test("apenas dois estados e mensagem editável no endereço oficial",()=>{
  assert.deepEqual(Object.values(STATUS_WHATSAPP),["Não enviado","Enviado"]);
  const url=new URL(linkWhatsAppComercial("5531999991234","Olá! & demonstração",true,false)!);
  assert.equal(url.origin,"https://wa.me");
  assert.equal(url.pathname,"/5531999991234");
  assert.equal(url.searchParams.get("text"),"Olá! & demonstração");
});
test("sem telefone, autorização, mensagem válida ou quando Não contatar, não abre link",()=>{
  for (const opts of [
    [null, "Olá", true, false],
    ["https://fora.example.test","Olá",true,false],
    ["5531999991234","Olá",false,false],
    ["5531999991234","Olá",true,true],
    ["5531999991234"," ",true,false],
    ["5531999991234","a".repeat(801),true,false],
  ] as const) assert.equal(linkWhatsAppComercial(...opts),null);
});
