// Teste para entrar no repo como scripts/test-bulario-seguranca.mts,
// junto do patch de dados e do patch de codigo da Frente 1.
// Nao foi executado no repo nesta frente, so o harness equivalente
// teste-seguranca.mts rodou fora do repo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculadoraDose, opcoesDoseContextualizadas, type MedicamentoCard } from "../src/lib/bulario-cards";

const registros = JSON.parse(
  readFileSync("src/lib/bulario-medicamentos.json", "utf8"),
) as MedicamentoCard[];
const buscar = (principio: string, especie: string) =>
  registros.find((r) => r.principio_ativo === principio && r.especie === especie)!;

// Metronidazol gato: Bretas p. 284 imprime 50 mg/q 24 h, sem /kg.
// Nenhuma opcao de 50 pode simular por peso nem exibir mg/kg.
const metroGato = opcoesDoseContextualizadas(buscar("Metronidazol", "gato")).opcoes;
const opcao50 = metroGato.find((o) => o.doseMinima.startsWith("50"));
assert.ok(opcao50, "opcao de 50 do metronidazol gato sumiu do card");
assert.equal(opcao50.doseMinima, "50 mg");
assert.equal(opcao50.doseMaxima, "50 mg");
assert.equal(opcao50.simulavel, false);
assert.equal(opcao50.tipo, "protocolo");
assert.ok(metroGato.filter((o) => o.simulavel).every((o) => !o.doseMinima.startsWith("50")));

// Alprazolam cao: Bretas p. 39, teto de 4 mg/animal/dia aplicado.
const alpraCao = opcoesDoseContextualizadas(buscar("Alprazolam", "cão")).opcoes;
const opcaoAlpra = alpraCao.find((o) => o.tipo === "dose" && o.simulavel)!;
assert.equal(opcaoAlpra.limiteDiario, "4 mg/animal/dia");
const resultado = calculadoraDose(
  {
    dose_minima: opcaoAlpra.doseMinima,
    dose_maxima: opcaoAlpra.doseMaxima,
    viaFrequenciaTexto: opcaoAlpra.viaFrequenciaTexto,
    limiteDiario: opcaoAlpra.limiteDiario,
  },
  "50",
);
assert.equal(resultado.tipo, "resultado");
if (resultado.tipo === "resultado") {
  assert.ok(resultado.linhas.includes("Teto por dose a cada 6h: 1 mg"));
  assert.ok(resultado.linhas.includes("Teto por dose a cada 12h: 2 mg"));
  assert.ok(resultado.linhas.some((l) => l.includes("Não exceder 4 mg por animal por dia")));
}
console.log("OK seguranca: metronidazol gato 50 mg bloqueado, alprazolam cao com teto diario.");
