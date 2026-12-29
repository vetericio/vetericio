import { test } from "node:test";
import assert from "node:assert/strict";
import { criarMemoriaRascunhos, lerRascunhoDaOrigem } from "../src/lib/rascunhos-navegacao.ts";
const escopo = { usuarioId:"perfil-a", clinicaId:"clinica-a", rota:"registro-clinico", entidade:"paciente-a" };
const fixture = { consulta:{ queixa:"exemplo ficticio" }, procedimento:{ tipo:"exemplo" }, etapa:3 };
test("preserva imediatamente o rascunho ao sair e voltar à mesma página", () => {
  const memoria = criarMemoriaRascunhos();
  memoria.definirTitular(escopo.usuarioId);
  const primeira = memoria.abrir(escopo);
  assert.equal(primeira.ler(), null);
  assert.equal(primeira.guardar(fixture), true);
  const outraMontagem = memoria.abrir(escopo);
  assert.deepEqual(outraMontagem.ler(), fixture);
  outraMontagem.ler().consulta.queixa = "alteracao";
  assert.deepEqual(primeira.ler(), fixture);
  outraMontagem.descartar();
  assert.equal(primeira.ler(), null);
});
test("não reutiliza rascunho entre clínica, rota, paciente ou perfil", () => {
  const memoria = criarMemoriaRascunhos();
  memoria.definirTitular(escopo.usuarioId);
  memoria.abrir(escopo).guardar(fixture);
  for (const outro of [
    { clinicaId:"clinica-b" }, { rota:"documentos-avulsos" }, { entidade:"paciente-b" }
  ]) assert.equal(memoria.abrir({...escopo,...outro}).ler(), null);
  assert.equal(memoria.abrir({...escopo,usuarioId:"perfil-b"}),null);
  assert.equal(memoria.abrir({...escopo,clinicaId:""}),null);
});
test("logout, troca de perfil e limpeza invalidam escritas atrasadas", () => {
  const memoria = criarMemoriaRascunhos();
  memoria.definirTitular(escopo.usuarioId);
  const antiga = memoria.abrir(escopo);
  antiga.guardar(fixture);
  memoria.definirTitular("perfil-b");
  assert.equal(antiga.guardar(fixture),false);
  assert.equal(antiga.ler(),null);
  memoria.definirTitular(escopo.usuarioId);
  const nova = memoria.abrir(escopo);
  assert.equal(nova.ler(),null);
  nova.guardar(fixture);
  memoria.limpar();
  assert.equal(nova.guardar(fixture),false);
  assert.equal(memoria.abrir(escopo).ler(),null);
  memoria.definirTitular("");
  assert.equal(memoria.abrir(escopo),null);
});
test("rascunhos expiram e não crescem indefinidamente", () => {
  let t = 1;
  const memoria = criarMemoriaRascunhos(() => t);
  memoria.definirTitular(escopo.usuarioId);
  const primeira = memoria.abrir(escopo);
  primeira.guardar(fixture);
  assert.equal(primeira.guardar("x".repeat(256001)), false);
  assert.deepEqual(primeira.ler(), fixture);
  t += 4 * 60 * 60 * 1000;
  assert.equal(primeira.ler(),null);
  primeira.guardar(fixture);
  for (let n=0;n<24;n++) memoria.abrir({...escopo,entidade:String(n)}).guardar(fixture);
  assert.equal(primeira.ler(),null);
});

test("modelo ou registro de origem alterado não restaura texto anterior", () => {
  const memoria = criarMemoriaRascunhos();
  memoria.definirTitular(escopo.usuarioId);
  const rascunho = memoria.abrir({...escopo, rota:"documentos-avulsos"});
  rascunho.guardar({origem:"modelo-v1-paciente-a", conteudo:"texto ficticio"});
  assert.equal(lerRascunhoDaOrigem(rascunho,"modelo-v1-paciente-a").conteudo,"texto ficticio");
  assert.equal(lerRascunhoDaOrigem(rascunho,"modelo-v2-paciente-a"),null);
  assert.equal(rascunho.ler(),null);
});
