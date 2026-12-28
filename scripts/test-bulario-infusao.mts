import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioCard } from "../src/components/admin/BularioCards";
import { opcoesDoseContextualizadas, rotuloEmSoro, filtrarCards, type MedicamentoCard } from "../src/lib/bulario-cards";

const registros = JSON.parse(readFileSync("src/lib/bulario-medicamentos.json", "utf8")) as MedicamentoCard[];
const get = (nome: string, especie: string) => registros.find(r => r.principio_ativo === nome && r.especie === especie)!;
const lid = get("Lidocaína 2%", "gato");
const albumina = get("Albumina Humana", "gato");
for (const card of [lid, albumina]) {
  const result = opcoesDoseContextualizadas(card);
  assert.ok(result.opcoes.every(o => !o.simulavel));
  assert.equal(result.opcoes.filter(o => rotuloEmSoro(o) === "💧 Infusão IV, confira a fonte").length, 1);
  assert.ok(result.opcoes.filter(o => rotuloEmSoro(o)).every(o => o.tipo === "protocolo" && o.viaRevisada === "infusao_iv"));
  const markup = renderToStaticMarkup(createElement(BularioCard, { registro: card }));
  assert.ok(markup.includes("Infusão IV, confira a fonte"));
  assert.ok(!markup.includes("EM SORO"));
  assert.ok(!markup.includes("Peso do animal (kg)"));
}
assert.ok(!opcoesDoseContextualizadas(lid).opcoes.some(o => o.tipo !== "pendente" && /bloqueio local/i.test(o.contexto)));
assert.ok(opcoesDoseContextualizadas(albumina).opcoes.some(o => o.tipo === "limite" && !o.simulavel && !rotuloEmSoro(o)));
assert.ok(filtrarCards(registros, "infusao", "felino").some(r => r.principio_ativo === "Lidocaína 2%"));
assert.equal(rotuloEmSoro({tipo:"protocolo",viaFrequenciaTexto:"Bloqueio local Dose única"}), null);
assert.equal(rotuloEmSoro({tipo:"protocolo",viaRevisada:"infusao_iv",viaFrequenciaTexto:"Bloqueio local IV"}), null);
assert.equal(rotuloEmSoro({tipo:"limite",viaRevisada:"infusao_iv",viaFrequenciaTexto:"IV infusão"}), null);
const fent = get("Fentanil", "gato");
assert.ok(opcoesDoseContextualizadas(fent).opcoes.some(o => rotuloEmSoro(o) === "💧 Infusão IV, confira a fonte"));
assert.ok(filtrarCards(registros,"infusao","felino").some(r => r.principio_ativo === "Fentanil"));
const html = readFileSync("docs/banco-medicamentos/cards.html","utf8");
assert.ok(!html.includes("EM SORO") && !html.includes("dose certa") && !html.includes("Peso do animal (kg)"));
const data = JSON.parse(html.match(/<script id="dados" type="application\/json">([\s\S]*?)<\/script>/)![1]);
// Referência estática histórica com 1.593 registros, base atual com 1.681 cards.
assert.equal(data.length, 1593);
assert.equal(registros.length, 1681);
const staticLid = data.find((r: any[])=>r[0]==="Lidocaína 2%" && r[1]==="gato");
const staticAlb = data.find((r: any[])=>r[0]==="Albumina Humana" && r[1]==="gato");
assert.equal(staticLid[3],true);
assert.equal(staticAlb[3],true);
assert.equal(staticAlb[4],true);
console.log("OK: via contraditória sem selo ou cálculo, limites identificados, infusão revisada sem inferir diluente, referência estática segura.");
