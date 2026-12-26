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

// Decisões de Fabrício em 25/12/2026.
assert.equal(registros.length, 1602);
assert.ok(!registros.some((r) => r.principio_ativo === "Levotiroxina Sódica" && r.especie === "gato"));
assert.ok(!registros.some((r) => r.principio_ativo === "Ilunocitinibe" && r.especie === "gato"));
for (const nome of ["Azaperona", "Nitrato de Sódio", "Tilmicosina"]) {
  for (const esp of ["cão", "gato"]) {
    const op = opcoesDoseContextualizadas(buscar(nome, esp)).opcoes;
    assert.ok(op.every((o) => !o.simulavel), nome + " " + esp + " não pode simular sem dose");
  }
}
for (const [nome, esp] of [["Latanoprosta Colírio 0,005%", "gato"], ["Amitraz", "gato"], ["Vacina Leishmaniose", "cão"], ["Furazolidona", "cão"], ["Furazolidona", "gato"]] as const) {
  const op = opcoesDoseContextualizadas(buscar(nome, esp)).opcoes;
  assert.ok(op.every((o) => !o.simulavel), nome + " " + esp + " bloqueado");
}
const cafeina = opcoesDoseContextualizadas(buscar("Citrato de Cafeína", "gato")).opcoes[0];
assert.equal(cafeina.doseMinima, "6,5 mg/animal");
assert.equal(cafeina.doseMaxima, "5 mg/animal");
const beclo = opcoesDoseContextualizadas(buscar("Beclometasona inalada", "gato")).opcoes;
assert.equal(beclo.length, 2);
console.log("OK decisoes 25/12: 1602 registros, exclusoes, sem dose, alertas e Bretas como impresso.");

// Romifidina: leitura do livro fisico por Fabricio em 25/12/2026,
// verbete Bretas pp. 349 e 350 so traz equino 0,04 a 0,12 mg/kg.
for (const esp of ["cão", "gato"] as const) {
  const op = opcoesDoseContextualizadas(buscar("Romifidina", esp)).opcoes;
  assert.ok(op.every((o) => !o.simulavel), "Romifidina " + esp + " nao pode simular sem dose para a especie");
}
console.log("OK romifidina: sem dose cao ou gato, calculadora bloqueada.");

// Xilazina: prints VetSmart fornecidos por Fabricio em 25/12/2026.
for (const esp of ["cão", "gato"] as const) {
  const op = opcoesDoseContextualizadas(buscar("Xilazina 2%", esp)).opcoes;
  const iv = op.find((o) => o.viaFrequenciaTexto.startsWith("IV"))!;
  const im = op.find((o) => o.viaFrequenciaTexto.startsWith("IM"))!;
  assert.equal(iv.doseMinima, "0,5 mg/kg"); assert.equal(iv.doseMaxima, "1 mg/kg"); assert.equal(iv.simulavel, true);
  assert.equal(im.doseMinima, "1 mg/kg"); assert.equal(im.doseMaxima, "2 mg/kg"); assert.equal(im.simulavel, true);
}
const xilaGato = opcoesDoseContextualizadas(buscar("Xilazina 2%", "gato")).opcoes;
const emetico = xilaGato.find((o) => o.contexto.includes("Emético"))!;
assert.equal(emetico.simulavel, false); assert.equal(emetico.tipo, "protocolo");
console.log("OK xilazina: IV e IM simulaveis, emetico felino sem via bloqueado.");
