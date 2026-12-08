import assert from "node:assert/strict";
import test from "node:test";
import { criarReceituario, prepararPreviaRodapeReceituario, type DadosReceituario } from "../src/lib/receituario.ts";
import { formatoChaveReceita, formatoSegredoReceita, gerarSegredoReceita, hashReceita, RECEITA_CONSULTA_BASE } from "../src/lib/receita-consulta.ts";

const dados: DadosReceituario = {
  paciente: "Animal de teste", especie: "Canina", raca: "SRD", sexo: "Macho", peso: "7", tutor: "Tutor de teste",
  telefoneTutor: "3100000000", data: "08/12/2026", endereco: "Endereço fictício, 100", observacoes: "",
  posicoesSelos: {}, selos: { assinatura: null, carimbo: null },
  profissional: { nomeCompleto: "Exemplo de Profissional", crmv: "12345", crmvUf: "MG", mapa: "MV00000000000",
    telefone: "3100000000", endereco: "Endereço profissional de teste", email: "exemplo@example.com" },
  itens: [{ id: "1", medicamento: "Medicamento de teste", apresentacao: "10 mg", quantidade: "1",
    forma: "comprimido", intervalo: "12", dias: "7", observacao: "" }],
};

test("identificação em três linhas mantém contatos em bloco separado", async () => {
  const { textos } = await prepararPreviaRodapeReceituario(dados);
  assert.deepEqual(textos.slice(1, 4).map(x => x.valor), [
    "Exemplo de Profissional", "Médico-Veterinário · CRMV-MG 12345", "Registro MAPA MV00000000000",
  ]);
  assert.match(textos[4].valor, /exemplo@example.com/);
  assert.ok(textos[4].y > textos[3].y);
});

test("receita comum e controlada com QR ficam em uma página com os mesmos bytes para arquivar", async () => {
  const segredo = gerarSegredoReceita();
  assert.match(segredo, formatoSegredoReceita);
  assert.notEqual(segredo, gerarSegredoReceita());
  assert.notEqual(await hashReceita(segredo), segredo);
  const chave = crypto.randomUUID() + "." + segredo;
  assert.match(chave, formatoChaveReceita);
  assert.doesNotMatch(segredo, formatoChaveReceita);
  for (const tipo of ["normal", "especial"] as const) {
    const doc = await criarReceituario({ ...dados, tipo, numero: tipo === "especial" ? "000001/2026" : undefined,
      urlConsultaPublica: RECEITA_CONSULTA_BASE + "#" + chave });
    assert.equal(doc.getNumberOfPages(), 1);
    const bytes = doc.output("arraybuffer");
    assert.equal(await hashReceita(doc.output("arraybuffer")), await hashReceita(bytes));
    assert.match(Buffer.from(bytes).toString("latin1"), /QR de consulta ao PDF original/);
  }
});

test("receita excessiva falha sem cortar texto nem gerar segunda página", async () => {
  await assert.rejects(
    criarReceituario({ ...dados, observacoes: "Orientação fictícia de validação. ".repeat(1100) }),
    /não cabe em uma página/,
  );
});
