import test from "node:test";
import assert from "node:assert/strict";
import {gerarUrlDescadastroCrm,verificarDescadastroCrm} from "../src/lib/oricse-crm-campanha-descadastro.server.ts";

test("link só autentica o destinatário daquela campanha e não contém o endereço de e-mail",async()=>{
  const segredo="A".repeat(43), c="01000000-0000-4000-8000-000000000001", u="02000000-0000-4000-8000-000000000002";
  const url=new URL(await gerarUrlDescadastroCrm(c,u,segredo));
  assert.equal(url.origin,"https://oricse.com.br");
  assert.equal(url.pathname,"/api/comercial/descadastrar");
  const token=url.searchParams.get("token")!;
  assert.equal(token.includes("@"),false);
  assert.equal(token.includes(u),false);
  assert.notEqual(await gerarUrlDescadastroCrm(c,u,segredo),url.href);
  assert.deepEqual(await verificarDescadastroCrm(token,segredo),{campanha:c,contato:u});
  assert.equal(await verificarDescadastroCrm(token.slice(0,21)+(token[21]==="A"?"B":"A")+token.slice(22),segredo),null);
  assert.equal(await verificarDescadastroCrm(token,"B".repeat(43)),null);
  assert.equal(await verificarDescadastroCrm(token+"\n",segredo),null);
  await assert.rejects(gerarUrlDescadastroCrm("x",u,segredo),/inválido/);
});
