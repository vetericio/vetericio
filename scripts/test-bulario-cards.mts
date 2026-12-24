import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioAdminPanel } from "../src/components/admin/BularioAdminPanel";
import {
  apresentacoesPorMarca,
  filtrarCards,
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
assert.ok(filtrarCards(registros, "Maxicam", "todos").length >= 1);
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

const html = renderToStaticMarkup(createElement(BularioAdminPanel));
assert.ok(html.includes("Cards de medicamentos"));
assert.ok(html.includes("Fichas detalhadas"));
assert.ok(html.includes("Uso clínico bloqueado"));
assert.ok(html.includes("CANINO") && html.includes("FELINO") && html.includes("TODOS"));
assert.ok(html.includes("Buscar por princípio ou marca"));

console.log(
  "OK: 657 cards, 340 caninos e 317 felinos, seletor, busca, formato VO - BID / SC - TID, uso clínico bloqueado.",
);
