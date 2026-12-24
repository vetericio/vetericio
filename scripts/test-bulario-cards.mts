import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioAdminPanel } from "../src/components/admin/BularioAdminPanel";
import { BularioCard } from "../src/components/admin/BularioCards";
import {
  apresentacoesPorMarca,
  calculadoraDose,
  filtrarCards,
  indiceDosePadrao,
  opcoesDose,
  viaFrequencia,
  type MedicamentoCard,
} from "../src/lib/bulario-cards";

const registros = JSON.parse(
  readFileSync("src/lib/bulario-medicamentos.json", "utf8"),
) as MedicamentoCard[];
const docs = JSON.parse(
  readFileSync("docs/banco-medicamentos/medicamentos.json", "utf8"),
) as MedicamentoCard[];

assert.equal(registros.length, 657);
assert.deepEqual(registros, docs);
assert.equal(filtrarCards(registros, "", "canino").length, 340);
assert.equal(filtrarCards(registros, "", "felino").length, 317);
assert.equal(filtrarCards(registros, "", "todos").length, 657);
assert.ok(filtrarCards(registros, "meloxicam", "felino").length >= 1);
assert.ok(filtrarCards(registros, "Flamavet", "todos").length >= 1);
// Ordem alfabética por princípio ativo, sem acento, em todos os filtros.
for (const especie of ["canino", "felino", "todos"] as const) {
  const nomes = filtrarCards(registros, "", especie).map((r) =>
    r.principio_ativo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
  );
  assert.deepEqual(nomes, [...nomes].sort((a, b) => a.localeCompare(b)));
}
assert.equal(filtrarCards(registros, "", "todos")[0].principio_ativo, "Acebutolol");
assert.equal(
  filtrarCards(registros, "", "todos").at(-1)?.principio_ativo,
  "Zonisamida",
);
assert.ok(registros.every((r) => r.uso_clinico === "bloqueado"));
assert.ok(registros.every((r) => r.dose_minima && r.dose_maxima));
assert.ok(!JSON.stringify(registros).includes("—"));

// Formato exato aprovado pelo Fabrício em 23/12/2026.
assert.equal(viaFrequencia("VO, SC", "VO BID; SC TID"), "VO - BID / SC - TID");
assert.equal(viaFrequencia("Oral", "a cada 12h ou 24h"), "VO - SID ou BID");
assert.equal(viaFrequencia("Oral", "a cada 8h ou 12h"), "VO - BID ou TID");
assert.equal(viaFrequencia("SC, VO", "SC dose única; VO SID"), "SC - dose única / VO - SID");
for (const r of registros) {
  const texto = viaFrequencia(r.via, r.frequencia);
  assert.ok(!texto.includes("BID ou 24h"), `${r.principio_ativo}: ${texto}`);
  assert.ok(!texto.includes("ou 24h"), `${r.principio_ativo}: ${texto}`);
}

const meloxicam = apresentacoesPorMarca(
  "Maxicam: comprimido 0,5 mg, comprimido 2 mg; Meloxinew: apresentação não confirmada",
);
assert.equal(meloxicam[0].marca, "Maxicam");
assert.deepEqual(meloxicam[0].itens, ["comprimido 0,5 mg", "comprimido 2 mg"]);
assert.equal(meloxicam[1].naoConfirmada, true);

// Calculadora ao lado da posologia, pedido do Fabrício em 24/12/2026.
assert.deepEqual(
  calculadoraDose({ dose_minima: "0,1 mg/kg", dose_maxima: "0,2 mg/kg" }, "4"),
  { tipo: "resultado", linhas: ["Dose mínima: 0,4 mg", "Dose máxima: 0,8 mg"] },
);
assert.deepEqual(
  calculadoraDose({ dose_minima: "25 mg/kg", dose_maxima: "25 mg/kg" }, "10"),
  { tipo: "resultado", linhas: ["Dose: 250 mg"] },
);
assert.deepEqual(
  calculadoraDose({ dose_minima: "0,25 UI/kg", dose_maxima: "0,5 UI/kg" }, "4,5"),
  { tipo: "resultado", linhas: ["Dose mínima: 1,125 UI", "Dose máxima: 2,25 UI"] },
);
assert.equal(
  calculadoraDose({ dose_minima: "10 mg/m²", dose_maxima: "10 mg/m²" }, "10").tipo,
  "aviso",
);
assert.equal(
  calculadoraDose({ dose_minima: "5 mg por animal", dose_maxima: "5 mg por animal" }, "10").tipo,
  "aviso",
);
assert.equal(calculadoraDose({ dose_minima: "1 mg/kg", dose_maxima: "2 mg/kg" }, "").tipo, "instrucao");
assert.equal(calculadoraDose({ dose_minima: "1 mg/kg", dose_maxima: "2 mg/kg" }, "abc").tipo, "instrucao");
assert.equal(calculadoraDose({ dose_minima: "1 mg/kg", dose_maxima: "2 mg/kg" }, "0").tipo, "instrucao");

// Seleção de dose, pedido do Fabrício em 24/12/2026: várias doses com
// fonte, Bretas em destaque e já selecionada, calculadora acompanhando.
const comAlternativas = registros.filter((r) => r.doses_alternativas);
assert.ok(comAlternativas.length >= 453, `alternativas: ${comAlternativas.length}`);
for (const r of comAlternativas) {
  const opcoes = opcoesDose(r);
  assert.ok(opcoes.length >= 1, r.principio_ativo);
  assert.ok(opcoes.some((o) => o.bretas), `${r.principio_ativo}: sem opção Bretas`);
  const padrao = opcoes[indiceDosePadrao(r, opcoes)];
  if (r.fonte_dose_principal) {
    assert.ok(padrao.bretas, `${r.principio_ativo}: padrão não é Bretas`);
  }
  for (const o of opcoes) {
    assert.ok(!o.viaFrequenciaTexto.includes("ou 24h"), `${r.principio_ativo}: ${o.viaFrequenciaTexto}`);
    assert.ok(!o.fonte.includes("—"), r.principio_ativo);
  }
}
const meloxicamCanino = registros.find(
  (r) => r.principio_ativo === "Meloxicam" && r.especie === "cão",
)!;
const opcoesMeloxicam = opcoesDose(meloxicamCanino);
assert.ok(opcoesMeloxicam.length >= 2);
assert.equal(opcoesMeloxicam[indiceDosePadrao(meloxicamCanino, opcoesMeloxicam)].doseMinima, "0,2 mg/kg");
const outraMeloxicam = opcoesMeloxicam.find((o) => !o.bretas)!;
assert.equal(outraMeloxicam.doseMinima, "0,1 mg/kg");
// Calculadora acompanha a dose selecionada.
assert.deepEqual(
  calculadoraDose(
    { dose_minima: opcoesMeloxicam[0].doseMinima, dose_maxima: opcoesMeloxicam[0].doseMaxima },
    "10",
  ),
  { tipo: "resultado", linhas: ["Dose: 2 mg"] },
);
assert.deepEqual(
  calculadoraDose(
    { dose_minima: outraMeloxicam.doseMinima, dose_maxima: outraMeloxicam.doseMaxima },
    "10",
  ),
  { tipo: "resultado", linhas: ["Dose: 1 mg"] },
);
// Prednisolona cão: padrão é a faixa do Bretas que contém a dose principal.
const prednisolonaCanino = registros.find(
  (r) => r.principio_ativo === "Prednisolona" && r.especie === "cão",
)!;
const opcoesPred = opcoesDose(prednisolonaCanino);
const padraoPred = opcoesPred[indiceDosePadrao(prednisolonaCanino, opcoesPred)];
assert.ok(padraoPred.bretas);
assert.equal(padraoPred.doseMinima, "0,5 mg/kg");
assert.equal(padraoPred.doseMaxima, "2 mg/kg");
// Sem alternativas: uma opção só, a dose principal do card.
const semAlternativas = registros.find((r) => !r.doses_alternativas)!;
assert.equal(opcoesDose(semAlternativas).length, 1);
assert.equal(opcoesDose(semAlternativas)[0].doseMinima, semAlternativas.dose_minima);

const html = renderToStaticMarkup(createElement(BularioAdminPanel));
assert.ok(html.includes("Cards de medicamentos"));
assert.ok(html.includes("Fichas detalhadas"));
assert.ok(html.includes("Uso clínico bloqueado"));
assert.ok(html.includes("CANINO") && html.includes("FELINO") && html.includes("TODOS"));
assert.ok(html.includes("Buscar por princípio ou marca"));
// A lista usa import dinâmico no cliente. O SSR do painel inicialmente está carregando.
assert.ok(html.includes("Carregando cards"));
const cardHtml = renderToStaticMarkup(createElement(BularioCard, { registro: meloxicamCanino }));
for (const texto of ["INDICAÇÕES", "APRESENTAÇÃO", "POSOLOGIA", "CALCULADORA",
  "Peso do animal (kg)", "Quantas mg por dose", "CONTRAINDICAÇÕES", "INTERAÇÕES", "Fonte:", "ESCOLHA A DOSE"]) {
  assert.ok(cardHtml.includes(texto), texto);
}
assert.ok(cardHtml.includes('aria-label="Posologia e calculadora"'));
assert.ok(cardHtml.includes('xl:grid-cols-'));
assert.ok(!cardHtml.includes("<details"));
const cardSource = readFileSync("src/components/admin/BularioCards.tsx", "utf8");
assert.ok(cardSource.includes('className="grid grid-cols-1 gap-2"'));


console.log(
  `OK: 657 cards, 340 caninos e 317 felinos, seletor, busca, formato VO - BID / SC - TID, seleção de dose com Bretas em ${comAlternativas.length} registros, uso clínico bloqueado.`,
);
