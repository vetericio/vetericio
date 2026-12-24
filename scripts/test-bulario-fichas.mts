import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BULARIO } from "../src/lib/bulario";
import { FICHAS_DOCUMENTAIS } from "../src/lib/bulario-fichas-dados";
import {
  calcularSimulacao,
  configuracaoCalculo,
  decimalPositivo,
  formatarNumero,
} from "../src/lib/bulario-calculadora";
import { BularioFicha } from "../src/components/admin/BularioFicha";

for (const valor of [
  "",
  " ",
  "0",
  "-2",
  "NaN",
  "1e3",
  "1.000",
  "1.000,5",
  "1,2,3",
  "1.",
  "Infinity",
]) {
  assert.equal(decimalPositivo(valor), null);
}
assert.equal(decimalPositivo("5,5"), 5.5);
assert.equal(decimalPositivo("2.5"), 2.5);
const base = {
  produto: "convenia",
  especie: "Felina" as const,
  esquema: "unica",
  apresentacao: "80",
  peso: "5,5",
  doseEscolhida: "",
  testeConfirmado: true,
};
assert.deepEqual(calcularSimulacao(base), { mg: 44, quantidade: 0.55, unidade: "mL", dose: 8 });
for (const ref of [
  { testeConfirmado: false },
  { especie: "Bovina" as const },
  { peso: "0" },
  { apresentacao: "800" },
  { esquema: "" },
  { produto: "caninsulin" },
  { produto: "otocalm" },
  { produto: "revolution-6-gatos" },
  { produto: "panacur-10", especie: "Bovina" as const },
])
  assert.equal(calcularSimulacao({ ...base, ...ref }), null);
// Cálculo de comprimidos exato, sem arredondar para administração.
const clinda = calcularSimulacao({
  ...base,
  produto: "clinbacter",
  apresentacao: "75",
  esquema: "12h",
  peso: "5",
})!;
assert.equal(clinda.mg, 50);
assert.equal(clinda.quantidade, 50 / 75);
assert.equal(clinda.unidade, "comprimido");
assert.equal(formatarNumero(0.00000005), "0,00000005");
// Distinção dose inicial e manutenção e intervalo.
const carpro = {
  ...base,
  especie: "Canina" as const,
  produto: "carproflan",
  apresentacao: "75",
  esquema: "12h",
  peso: "10",
};
assert.equal(calcularSimulacao(carpro)?.mg, 22);
assert.equal(calcularSimulacao({ ...carpro, esquema: "24h" })?.mg, 44);
assert.equal(calcularSimulacao({ ...carpro, especie: "Felina" }), null);
const melox = {
  ...base,
  produto: "flamavet-gatos",
  apresentacao: "0.2",
  esquema: "manutencao",
  peso: "4",
};
assert.equal(calcularSimulacao(melox)?.mg, 0.2);
assert.equal(calcularSimulacao({ ...melox, esquema: "inicio" })?.mg, 0.4);
assert.equal(calcularSimulacao({ ...melox, especie: "Canina" }), null);
const associacao = {
  ...base,
  produto: "agemoxi-cl",
  apresentacao: "50",
  esquema: "12h",
  peso: "4",
  doseEscolhida: "12,5",
};
assert.equal(calcularSimulacao(associacao)?.quantidade, 1);
assert.equal(calcularSimulacao({ ...associacao, doseEscolhida: "" }), null);
assert.equal(calcularSimulacao({ ...associacao, doseEscolhida: "25,1" }), null);
assert.equal(calcularSimulacao({ ...associacao, doseEscolhida: "12,4" }), null);
for (const p of BULARIO) {
  assert.ok(!p.referenciaPublica);
  const html = renderToStaticMarkup(createElement(BularioFicha, { produto: p }));
  for (const rotulo of [
    "Para que serve",
    "Administração e doses",
    "Via(s)",
    "Frequência de utilização",
    "Apresentações e concentrações",
    "Medicamentos que não pode usar junto",
    "Contraindicações",
    "Fonte oficial",
  ]) {
    assert.ok(html.includes(rotulo), p.id + ": " + rotulo);
  }
  assert.ok(!html.includes("VetSmart"));
  assert.ok(!html.includes("Abrir ficha completa") && !html.includes("Selecione a apresentação"));
  for (const a of p.apresentacoes) assert.ok(html.includes(a), p.id + ": apresentação fixa: " + a);
  for (const e of p.especies) {
    const doc = FICHAS_DOCUMENTAIS[p.id]?.[e];
    const calculo = configuracaoCalculo(p.id, e);
    if (calculo) {
      assert.equal(doc?.status, "documentado");
      for (const a of calculo.apresentacoes)
        assert.ok(html.includes(a.rotulo), p.id + ": concentração fixa: " + a.rotulo);
    }
    if (doc) assert.ok(doc.fonte.startsWith("https://"));
  }
}
const produtoClin = BULARIO.find((p) => p.id === "clinbacter")!;
const duasEspecies = renderToStaticMarkup(createElement(BularioFicha, { produto: produtoClin }));
assert.ok(duasEspecies.includes('aria-label="Dados para Cão"'));
assert.ok(duasEspecies.includes('aria-label="Dados para Gato"'));
const umGato = renderToStaticMarkup(
  createElement(BularioFicha, { produto: produtoClin, especieFiltro: "Felina" }),
);
assert.ok(umGato.includes('aria-label="Dados para Gato"'));
assert.ok(!umGato.includes('aria-label="Dados para Cão"'));
assert.ok(
  umGato.includes("75 mg/comprimido") &&
    umGato.includes("150 mg/comprimido") &&
    umGato.includes("300 mg/comprimido"),
);
assert.ok(!umGato.includes("Selecione a apresentação"));
assert.equal(configuracaoCalculo("cerenia-inj", "Felina"), null);
assert.equal(configuracaoCalculo("doxitrat", "Bovina"), null);
assert.equal(configuracaoCalculo("prednon", "Canina"), null);
// Uma expansão documental futura, mesmo com fonte e registro iguais, não habilita nova espécie.
const conveniaDoc = FICHAS_DOCUMENTAIS.convenia;
const gatoDoc = conveniaDoc.Felina!;
try {
  conveniaDoc.Bovina = { ...gatoDoc, status: "documentado" };
  assert.equal(configuracaoCalculo("convenia", "Bovina"), null);
  assert.equal(calcularSimulacao({ ...base, especie: "Bovina" }), null);
  conveniaDoc.Felina = { ...gatoDoc, via: "Intramuscular" };
  assert.equal(calcularSimulacao(base), null);
  conveniaDoc.Felina = { ...gatoDoc, fonte: "https://exemplo.invalid/outra-bula.pdf" };
  assert.equal(calcularSimulacao(base), null);
  conveniaDoc.Felina = { ...gatoDoc, registro: "Registro substituído" };
  assert.equal(calcularSimulacao(base), null);
} finally {
  delete conveniaDoc.Bovina;
  conveniaDoc.Felina = gatoDoc;
}
assert.equal(calcularSimulacao(base)?.mg, 44);
assert.equal(configuracaoCalculo("__proto__", "Canina"), null);

console.log(
  "OK: 28 fichas renderizadas, seletores por espécie, limites da faixa, decimais, mg, mL e comprimidos, bloqueios de unidade e curadoria.",
);
