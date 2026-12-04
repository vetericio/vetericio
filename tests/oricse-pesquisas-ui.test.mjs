import test from "node:test";
import assert from "node:assert/strict";
import {limparPerguntas,faltaObrigatoria,modeloFeedbackOricse,mudarTipo,validarPerguntas} from "../src/lib/oricse-pesquisas-ui.ts";
import {cifrarAnexoPesquisa,decifrarAnexoPesquisa} from "../src/lib/oricse-pesquisa-anexo-crypto.server.ts";

test("modelo de feedback é editável, com chaves próprias e escala aceitando zero",()=>{
  const a=modeloFeedbackOricse(),b=modeloFeedbackOricse(),p=a.perguntas[0];
  assert.equal(validarPerguntas(a.perguntas),null);
  assert.equal(p.min,0);
  assert.equal(faltaObrigatoria(a.perguntas,{}).id,p.id);
  assert.equal(faltaObrigatoria(a.perguntas,{[p.id]:0}),undefined);
  assert.notEqual(p.id,b.perguntas[0].id);
  const escolha=mudarTipo(p,"unica");
  assert.equal(validarPerguntas([escolha]),"Inclua pelo menos duas opções diferentes na pergunta 1.");
  assert.deepEqual(limparPerguntas([{...escolha,opcoes:[" um ","","dois"]}])[0].opcoes,["um","dois"]);
  assert.equal(limparPerguntas([mudarTipo(escolha,"curto")])[0].opcoes,undefined);
});

test("anexo cifrado não contém PDF em claro e não abre com chave, metadados ou bytes alterados",async()=>{
  const bytes=new TextEncoder().encode("%PDF-1.7\nArquivo de teste");
  const chave="A".repeat(43),nome="teste.pdf",mime="application/pdf";
  const a=await cifrarAnexoPesquisa(bytes,chave,nome,mime);
  const b=await cifrarAnexoPesquisa(bytes,chave,nome,mime);
  assert.notDeepEqual(a,b);
  assert(!new TextDecoder().decode(a).includes("%PDF"));
  assert.deepEqual(await decifrarAnexoPesquisa(a,chave,nome,mime,bytes.length),bytes);
  await assert.rejects(()=>decifrarAnexoPesquisa(a,chave,"trocado.pdf",mime,bytes.length));
  await assert.rejects(()=>decifrarAnexoPesquisa(a,"B".repeat(43),nome,mime,bytes.length));
  a[a.length-1]^=1;
  await assert.rejects(()=>decifrarAnexoPesquisa(a,chave,nome,mime,bytes.length));
  await assert.rejects(()=>cifrarAnexoPesquisa(new TextEncoder().encode("<html>"),chave,nome,mime),/inválido/);
});
