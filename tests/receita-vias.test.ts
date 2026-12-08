import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { criarReceituario, criarViasReceituario, type DadosReceituario } from "../src/lib/receituario.ts";

const dados: DadosReceituario = {
  paciente: "Paciente ficticio", raca: "SRD", especie: "Canina", sexo: "Fêmea", peso: "7",
  tutor: "Tutor ficticio", telefoneTutor: "3100000000", data: "08/12/2026", endereco: "Clinica Exemplo",
  itens: [{ id: "1", medicamento: "Exemplo", apresentacao: "10 mg", quantidadeDispensar: "1 frasco",
    quantidade: "1", forma: "comprimido", intervalo: "12", dias: "7", observacao: "" }],
  observacoes: "Somente teste.", posicoesSelos: {}, selos: { assinatura: null, carimbo: null },
  profissional: { nomeCompleto: "Profissional Exemplo", crmv: "00000", crmvUf: "MG", mapa: "MV000" },
  papel: { clinica: { nome: "Clinica Exemplo", razaoSocial: "", municipio: "BH", cnpj: "", crmv: "",
    endereco: "Endereco Ficticio", telefone: "", email: "", logoUrl: "" }, fundo: null, logo: "" },
};

test("exporta uma página para via única ou duas páginas A4, mantendo o original com uma página", async () => {
  const original = await criarReceituario(dados);
  const antes = original.output("arraybuffer");
  for (const vias of [1, 2] as const) {
    const exportado = await PDFDocument.load(await criarViasReceituario(dados, vias));
    assert.equal(exportado.getPageCount(), vias);
    for (const pagina of exportado.getPages()) {
      assert.ok(Math.abs(pagina.getWidth() - 595.28) < 0.1);
      assert.ok(Math.abs(pagina.getHeight() - 841.89) < 0.1);
    }
  }
  assert.equal(original.getNumberOfPages(), 1);
  assert.deepEqual(original.output("arraybuffer"), antes);
});

test("não aplica a opção de vias à receita de controle especial", async () => {
  await assert.rejects(criarViasReceituario({ ...dados, tipo: "especial" }, 2), /formato próprio/);
});
