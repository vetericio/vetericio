import assert from "node:assert/strict";
import {
  buscarSugestoesTutor,
  montarSugestoesTutor,
  nomeTutorParecido,
  normalizarTelefoneTutor,
} from "../src/lib/sugestoes-tutor.ts";

const linha = (id, nome, telefone, pet = null) => ({
  tutor: { id, nome, telefone, codigo: `TESTE-${id}` },
  pet: pet ? { id: pet, nome: pet } : null,
});
const ficticios = [
  linha("1", "João Silva", "(31) 94000-0000", "Luna"),
  linha("1", "João Silva", "(31) 94000-0000", "Tico"),
  linha("2", "João Silva", "(31) 95500-0000", "Bento"),
  linha("3", "Alice Souza", "(31) 94000-0000", "Jade"),
  linha("4", "Pessoa Não Relacionada", "(31) 96600-0000"),
];

assert.equal(normalizarTelefoneTutor("+55 (31) 94000-0000"), "31940000000");
assert.equal(normalizarTelefoneTutor("(55) 94000-0000"), "55940000000");
assert.equal(nomeTutorParecido("Joao Silba", "João Silva"), true);
assert.equal(nomeTutorParecido("Maria Clara", "Maria Sousa"), false);
assert.equal(nomeTutorParecido("José Souza", "João Souza"), false);
const universo = montarSugestoesTutor("Joao Silva", "+55 (31) 94000-0000", ficticios);
assert.deepEqual(
  universo.map((t) => t.id),
  ["1", "3", "2"],
);
assert.deepEqual(
  universo[0].pets.map((p) => p.nome),
  ["Luna", "Tico"],
);
assert.equal(universo[1].telefoneEmComum, true);
assert.equal(universo[1].nomeParecido, false);
assert.equal(universo[2].telefoneEmComum, false);
assert.deepEqual(montarSugestoesTutor("", "0000", ficticios), []);
assert.equal(
  montarSugestoesTutor(
    "",
    "(31) 94000-0000",
    Array.from({ length: 18 }, (_, i) => linha(String(i), "Pessoa Teste", "31940000000")),
  ).length,
  4,
);
const termos = [];
const resposta = await buscarSugestoesTutor(
  "Joao Silba",
  "+55 31 94000-0000",
  [],
  async (termo) => {
    termos.push(termo);
    if (termo === "silba") throw new Error("falha fictícia");
    if (termo === "joao") return [ficticios[0], ficticios[2]];
    return [ficticios[0], ficticios[3]];
  },
);
assert.equal(resposta.buscaIncompleta, true);
assert.deepEqual([...termos].sort(), ["31940000000", "joao", "silba"]);
assert.deepEqual(
  resposta.candidatos.map((t) => t.id),
  ["1", "3", "2"],
);
assert.deepEqual(Object.keys(resposta.candidatos[0]).sort(), [
  "codigo",
  "id",
  "nome",
  "nomeParecido",
  "pets",
  "telefoneDaBusca",
  "telefoneEmComum",
]);
const semTelefoneBruto = await buscarSugestoesTutor(
  "Outro Nome",
  "31940000000",
  [],
  async (termo) =>
    termo === "31940000000"
      ? [
          {
            tutor: { id: "5", nome: "Resultado numérico" },
          },
        ]
      : [],
);
assert.equal(semTelefoneBruto.candidatos[0].telefoneEmComum, false);
assert.equal(semTelefoneBruto.candidatos[0].telefoneDaBusca, true);
assert.equal(
  montarSugestoesTutor("Outro Nome", "31988000000", ficticios, [], "31955000000")[0].id,
  "2",
);
console.log(
  "PASS: homônimos e pets separados, erros de digitação, telefone compartilhado e DDI, limite, falha parcial e nenhum telefone bruto retornado.",
);
