import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioCard } from "../src/components/admin/BularioCards";
import { opcoesDoseContextualizadas, referenciasCard, type MedicamentoCard } from "../src/lib/bulario-cards";

const dados = JSON.parse(readFileSync("docs/banco-medicamentos/contextos-bretas-revisao-visual.json", "utf8"));
const base = JSON.parse(readFileSync("src/lib/bulario-medicamentos.json", "utf8")) as MedicamentoCard[];
const nomes = new Set(["Buprenorfina", "Butorfanol", "Diazepam", "Fentanil", "Metadona", "Midazolam", "Morfina", "Remifentanil", "Insulina Glargina", "Insulina NPH"]);
const lote = dados.registros.filter((r: { principio_ativo: string }) => nomes.has(r.principio_ativo));
assert.equal(lote.length, 20);
assert.equal(lote.reduce((n: number, r: { opcoes: unknown[] }) => n + r.opcoes.length, 0), 41);
assert.equal(new Set(dados.registros.map((r: { principio_ativo: string; especie: string }) => r.principio_ativo + ":" + r.especie)).size, dados.registros.length);
for (const r of lote) {
  const card = base.find(x => x.principio_ativo === r.principio_ativo && x.especie === r.especie)!;
  assert.ok(card, r.principio_ativo);
  assert.equal(card.uso_clinico, "bloqueado");
  assert.ok(r.opcoes.every((o: { simulavel: boolean }) => !o.simulavel));
  assert.ok(opcoesDoseContextualizadas(card).opcoes.every(o => !o.simulavel));
  assert.ok(referenciasCard(card).some(f => f.texto === r.fonte));
  const markup = renderToStaticMarkup(createElement(BularioCard, { registro: card }));
  assert.ok(!markup.includes("Peso do animal (kg)"));
  assert.match(markup, /cálculo bloqueado/i);
  assert.ok(!/<details[^>]*\bopen(?:=|>|\s)/.test(markup));
}
const buscar = (nome: string, especie: string) => base.find(x => x.principio_ativo === nome && x.especie === especie)!;
const gato = buscar("Butorfanol", "gato");
assert.ok(!opcoesDoseContextualizadas(gato).opcoes.some(o => o.simulavel && /cisplatina/i.test(o.contexto)));
assert.ok(!dados.registros.find((r: any) => r.principio_ativo === "Butorfanol" && r.especie === "gato").opcoes.some((o: any) => /cisplatina/i.test(o.contexto)));
assert.ok(referenciasCard(gato).some(f => f.texto === "https://pubmed.ncbi.nlm.nih.gov/3506619/" && f.papeis.includes("Revisão de segurança")));
const metadona = opcoesDoseContextualizadas(buscar("Metadona", "gato")).opcoes.filter(o => o.bretas && o.tipo !== "pendente");
assert.equal(metadona.length, 2);
assert.notEqual(metadona[0].contexto, metadona[1].contexto);
assert.ok(!metadona.some(o => o.simulavel));
const nphFelina = opcoesDoseContextualizadas(buscar("Insulina NPH", "gato")).opcoes;
assert.ok(nphFelina.every(o => o.tipo === "pendente" && !o.simulavel));
const visualKeys = new Set(dados.registros.map((r: { principio_ativo: string; especie: string }) => r.principio_ativo + ":" + r.especie));
const historico = JSON.parse(readFileSync("docs/banco-medicamentos/contextos-bretas.json", "utf8"));
assert.equal(historico.registros.length, 1593);
assert.ok(visualKeys.size >= 35);
for (const r of base) {
  if (!visualKeys.has(r.principio_ativo + ":" + r.especie)) {
    assert.ok(opcoesDoseContextualizadas(r).opcoes.every(o => !o.simulavel && (o.tipo === "pendente" || o.tipo === "limite")), r.principio_ativo);
  }
}
assert.ok(!opcoesDoseContextualizadas(gato).opcoes.some(o => /cisplatina/i.test(o.contexto)));
console.log("OK: 20 fichas, 41 contextos, fontes, regimes distintos e todas as conversões bloqueadas.");

// Alprazolam: limite absoluto diário exige frequência e total diário modelados.
// Até essa revisão, não oferecer cálculo por peso nem conversão de apresentação.
for (const especie of ["cão", "gato"]) {
  const card = buscar("Alprazolam", especie);
  assert.ok(card);
  assert.equal(card.uso_clinico, "bloqueado");
  const revisao = opcoesDoseContextualizadas(card);
  assert.ok(revisao.opcoes.length > 0);
  assert.ok(revisao.opcoes.every(o => !o.simulavel), "Alprazolam não pode oferecer cálculo");
  const html = renderToStaticMarkup(createElement(BularioCard, { registro: card }));
  assert.ok(!html.includes("Peso do animal (kg)"));
  assert.match(html, /cálculo bloqueado/i);
  if (especie === "cão") {
    assert.match(revisao.alerta, /limite diário/i);
    assert.ok(revisao.opcoes.some(o => /4 mg\/animal\/dia/.test(o.nota)));
    assert.match(html, /limite diário/i);
    assert.ok(referenciasCard(card).some(f => /Bretas.*p\. 39/.test(f.texto)));
  }
}
console.log("OK: Alprazolam canino e felino sem cálculo; limite diário e fonte preservados.");
const htmlEstatico = readFileSync("docs/banco-medicamentos/cards.html", "utf8");
const linhasEstaticas = JSON.parse(htmlEstatico.match(/<script id="dados" type="application\/json">([\s\S]*?)<\/script>/)![1]);
const alprazolamEstatico = linhasEstaticas.find((r: any[]) => r[0] === "Alprazolam" && r[1] === "cão");
assert.ok(alprazolamEstatico[2].every((o: any[]) => o[1] === "CÁLCULO BLOQUEADO"));
assert.match(alprazolamEstatico[6], /limite diário/);
