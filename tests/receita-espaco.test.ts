import assert from "node:assert/strict";
import test from "node:test";
import { criarReceituario, omitirRodapeRepetidoReceita, type DadosReceituario } from "../src/lib/receituario.ts";

test("deduplica somente o texto final automático inteiro quando for idêntico", () => {
  const final = "Frase padrão. Instrução padrão.";
  assert.equal(omitirRodapeRepetidoReceita("Orientação mantida. " + final, final), "Orientação mantida.");
  assert.equal(omitirRodapeRepetidoReceita(final + " Observação do profissional.", final), final + " Observação do profissional.");
  assert.equal(omitirRodapeRepetidoReceita("Frase padrão. Outra instrução.", final), "Frase padrão. Outra instrução.");
});

test("receita mais longa continua em uma página sem cortar os itens", async () => {
  const itens = Array.from({ length: 15 }, (_, i) => ({
    id: String(i), medicamento: "Medicação fictícia " + (i + 1), apresentacao: "Teste", quantidade: "1",
    forma: "comprimido", intervalo: "12", dias: "7", observacao: "Dado fictício.", quantidadeDispensar: "1 frasco",
  }));
  const textoFinalReceita = "Rodape padrao ficticio. Confira as orientacoes.";
  const dados: DadosReceituario = {
    paciente: "Paciente fictício", tutor: "Tutor fictício", telefoneTutor: "3100000000",
    endereco: "Endereço fictício", data: "08/12/2026", raca: "SRD", especie: "Canina", sexo: "Fêmea", peso: "7",
    itens, observacoes: "Orientacao adicional ficticia. " + textoFinalReceita, textoFinalReceita,
    selos: { assinatura: null, carimbo: null }, posicoesSelos: {},
    profissional: { nomeCompleto: "Profissional fictício", crmv: "1234", crmvUf: "MG", mapa: "MV0000" },
    urlConsultaPublica: "https://oricse.com.br/receita/consulta#0." + "a".repeat(64),
  };
  const pdf = await criarReceituario(dados);
  const bruto = pdf.output();
  assert.equal(pdf.getNumberOfPages(), 1);
  assert.match(bruto, /Medica.{1,4}o fict.cia 15/);
  assert.equal(bruto.split("Rodape padrao ficticio").length, 2);
  assert.match(bruto, /Orientacao adicional ficticia/);
});
