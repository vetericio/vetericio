import assert from "node:assert/strict";
import test from "node:test";
import { hashesQrDaReceita, noPrazoParaEditarReceita, RECEITA_EDICAO_PRAZO_MS } from "../src/lib/receita-edicao";
import { consultaReceitaAutorizada, RECEITA_QR_PRAZO_MS } from "../src/lib/receita-consulta";

test("a edição termina 24 horas após a criação original", () => {
  const primeira = "2026-12-08T12:00:00Z";
  const inicio = Date.parse(primeira);
  assert.equal(noPrazoParaEditarReceita(primeira,inicio), true);
  assert.equal(noPrazoParaEditarReceita(primeira,inicio+RECEITA_EDICAO_PRAZO_MS-1), true);
  assert.equal(noPrazoParaEditarReceita(primeira,inicio+RECEITA_EDICAO_PRAZO_MS), false);
  assert.equal(noPrazoParaEditarReceita(primeira,inicio-1), false);
  assert.equal(noPrazoParaEditarReceita(null,inicio), false);
});

test("o QR entregue continua válido para a cópia atual sem reiniciar o prazo", () => {
  const primeira = "2026-12-08T12:00:00Z";
  const inicio = Date.parse(primeira);
  const antigo = "a".repeat(64), atualizado = "b".repeat(64);
  const receita = { tutor_id:"exemplo", tipo:"normal" };
  const metadata = { consulta_receita_hash: antigo, consulta_receita_hashes:[antigo, atualizado, "inválido"],
    consulta_receita_emissao:{versao:1, tutor_id:receita.tutor_id, tipo:receita.tipo,
      registrada_em:primeira, registrada_por:"teste"}, receita_edicao_em:new Date(inicio+1000).toISOString() };
  assert.deepEqual(hashesQrDaReceita(metadata),[antigo,atualizado]);
  assert.equal(consultaReceitaAutorizada(metadata, receita, inicio + RECEITA_QR_PRAZO_MS - 1),true);
  assert.equal(consultaReceitaAutorizada(metadata, receita, inicio + RECEITA_QR_PRAZO_MS),false);
  assert.equal(consultaReceitaAutorizada({...metadata, consulta_receita_revogada_em:primeira},receita,inicio+1000),false);
});
