import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioCard } from "../src/components/admin/BularioCards";
import { opcoesDoseContextualizadas, referenciasCard, rotuloEmSoro, type MedicamentoCard } from "../src/lib/bulario-cards";

const overlay = JSON.parse(readFileSync("docs/banco-medicamentos/contextos-bretas-revisao-visual.json","utf8"));
const base = JSON.parse(readFileSync("src/lib/bulario-medicamentos.json","utf8")) as MedicamentoCard[];
const names = new Set(["Insulina Suína Lenta","Alfentanila","Carboplatina","Cisplatina","Citarabina","Doxorrubicina","Citrato de Sufentanila","Ciclofosfamida","Vincristina","Vinorelbina"]);
const lote = overlay.registros.filter((r:any)=>names.has(r.principio_ativo));
assert.equal(lote.length,18);
assert.equal(lote.reduce((n:number,r:any)=>n+r.opcoes.length,0),32);
assert.equal(base.length,1689);
assert.equal(new Set(overlay.registros.map((r:any)=>r.principio_ativo+":"+r.especie)).size,overlay.registros.length);
const card = (name:string,species:string)=>base.find(r=>r.principio_ativo===name&&r.especie===species)!;
for(const r of lote) {
  const c=card(r.principio_ativo,r.especie);
  assert.ok(c);
  assert.ok(["bloqueado","liberado"].includes(c.uso_clinico));
  assert.ok(r.opcoes.every((o:any)=>o.simulavel===false));
  const result=opcoesDoseContextualizadas(c);
  assert.ok(result.opcoes.every(o=>!o.simulavel));
  assert.ok(referenciasCard(c).some(f=>f.texto===r.fonte));
  const html=renderToStaticMarkup(createElement(BularioCard,{registro:c}));
  assert.match(html,/cálculo bloqueado/i);
  assert.ok(!html.includes("Peso do animal (kg)"));
  assert.ok(!/<details[^>]*\bopen(?:=|>|\s)/.test(html));
}
assert.equal(lote.flatMap((r:any)=>r.opcoes).filter((o:any)=>o.viaRevisada==="infusao_iv").length,4);
for(const name of ["Alfentanila","Citrato de Sufentanila"]) for(const species of ["cão","gato"]) {
  const options=opcoesDoseContextualizadas(card(name,species)).opcoes;
  assert.equal(options.filter(o=>rotuloEmSoro(o,name)==="💧 Infusão IV, confira a fonte").length,1);
  assert.ok(options.every(o=>!o.simulavel));
}
for(const species of ["cão","gato"]) {
  const opts=opcoesDoseContextualizadas(card("Doxorrubicina",species)).opcoes.filter(o=>o.bretas&&o.tipo!=="pendente");
  assert.equal(opts.filter(o=>o.tipo==="limite").length,1);
  assert.ok(opts.every(o=>!o.simulavel));
  assert.ok(opcoesDoseContextualizadas(card("Insulina Suína Lenta",species)).opcoes.every(o=>!o.simulavel));
}
assert.ok(!base.some(r=>r.principio_ativo==="Cisplatina"&&r.especie==="gato"));
assert.ok(referenciasCard(card("Cisplatina","cão")).some(f=>f.texto==="https://pubmed.ncbi.nlm.nih.gov/3506619/"));
const html=readFileSync("docs/banco-medicamentos/cards.html","utf8");
const rows=JSON.parse(html.match(/<script id="dados" type="application\/json">([\s\S]*?)<\/script>/)![1]);
assert.equal(rows.length,1593);
assert.equal(rows.filter((r:any[])=>r[3]).length,overlay.registros.length);
assert.ok(!html.includes("Peso do animal (kg)"));
console.log("OK: 18 fichas, 32 contextos, taxas e limites separados, fontes recolhidas e cálculo bloqueado.");
