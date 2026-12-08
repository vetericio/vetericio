import assert from "node:assert/strict";
import test from "node:test";
import { estadoQrNaEdicao } from "../src/lib/receita-edicao.ts";
import { prepararPreviaRodapeReceituario } from "../src/lib/receituario.ts";

const clinica = "64a1566c-b4b6-4c2f-90f7-4b02a6cb38af";
const agora = Date.parse("2026-12-08T19:04:00Z");
const receita = { tutor_id: "tutor-ficticio", tipo: "normal", visivel_tutor: true, created_at: "2026-12-08T10:35:00Z" };
const hash = "a".repeat(64);
const dadosQr = { consulta_receita_hash: hash, consulta_receita_emissao: {
  versao: 1, tutor_id: receita.tutor_id, tipo: receita.tipo, registrada_em: receita.created_at,
  registrada_por: "medica-ficticia",
} };

test("edição autoriza primeiro QR apenas para receita antiga elegível e mantém QR ativo", () => {
  assert.equal(estadoQrNaEdicao(clinica, { receita_edicao_revisao: "0" }, receita, agora), "gerar");
  assert.equal(estadoQrNaEdicao(clinica, dadosQr, receita, agora), "manter");
  assert.equal(estadoQrNaEdicao(clinica, dadosQr, { ...receita, tutor_id: "outro-tutor" }, agora), "nenhum");
  assert.equal(estadoQrNaEdicao(clinica, {}, { ...receita, visivel_tutor: false }, agora), "nenhum");
  assert.equal(estadoQrNaEdicao(clinica, {}, { ...receita, tipo: "especial" }, agora), "nenhum");
  assert.equal(estadoQrNaEdicao("outra-clinica", {}, receita, agora), "nenhum");
  assert.equal(estadoQrNaEdicao(clinica, {}, { ...receita, created_at: "2026-12-07T18:00:00Z" }, agora), "nenhum");
});

test("edição não regenera QR apagado, vencido ou com estado incompleto", () => {
  assert.equal(estadoQrNaEdicao(clinica, { ...dadosQr, consulta_receita_revogada_em: "2026-12-08T13:00:00Z" }, receita, agora), "nenhum");
  assert.equal(estadoQrNaEdicao(clinica, { consulta_receita_revogada_por: "medica-ficticia" }, receita, agora), "nenhum");
  assert.equal(estadoQrNaEdicao(clinica, { consulta_receita_hash: hash }, receita, agora), "nenhum");
  const vencido = { ...dadosQr, consulta_receita_emissao: { ...dadosQr.consulta_receita_emissao, registrada_em: "2026-11-01T13:00:00Z" } };
  assert.equal(estadoQrNaEdicao(clinica, vencido, receita, agora), "nenhum");
});

test("QR no mesmo bloco da assinatura sem áreas de selo sobrepostas", async () => {
  const dados = { endereco: "Clínica fictícia", data: "08/12/2026" };
  const semQr = await prepararPreviaRodapeReceituario(dados);
  assert.equal(semQr.qrRodape, null);
  assert.equal(semQr.areaSelos.largura, semQr.larguraPagina);
  const comQr = await prepararPreviaRodapeReceituario({ ...dados, reservarQr: true });
  const qr = comQr.qrRodape!;
  assert.ok(comQr.areaSelos.largura < qr.x);
  assert.ok(qr.y >= comQr.topo && qr.y + qr.tamanho + 7 + 17 <= comQr.fim);
  assert.ok(qr.y < comQr.linhaY && qr.y + qr.tamanho > comQr.linhaY);
  assert.ok(qr.x + qr.tamanho < comQr.larguraPagina - comQr.margem);
});
