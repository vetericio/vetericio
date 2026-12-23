import assert from "node:assert/strict";
import {
  BULARIO,
  buscarBulario,
  compativelBulario,
  selecionarBulario,
  posologiaCatalogoPreenchida,
} from "../src/lib/bulario";
const ids = BULARIO.map((p) => p.id);
assert.equal(new Set(ids).size, ids.length);
for (const p of BULARIO) {
  assert.ok(p.fonte.startsWith("https://"));
  assert.ok(p.apresentacoes.length && p.especies.length && p.conferidoEm);
  assert.equal(new Set(p.apresentacoes).size, p.apresentacoes.length);
  for (const a of p.apresentacoes) {
    for (const e of p.especies) {
      const item = selecionarBulario(p, a, e)!;
      assert.equal(item.apresentacao, a);
      for (const key of [
        "quantidade",
        "quantidadeDispensar",
        "forma",
        "intervalo",
        "dias",
        "observacao",
      ] as const)
        assert.equal(item[key], "");
      assert.equal(posologiaCatalogoPreenchida(item), false);
    }
    assert.equal(selecionarBulario(p, a, "Outra"), null);
  }
  assert.equal(selecionarBulario(p, "apresentação adulterada", p.especies[0]), null);
}
assert.equal(buscarBulario("maropitant").length, 2);
assert.equal(buscarBulario("maropitant", "Felina").length, 0);
assert.ok(buscarBulario("antimicrobiano").some((p) => p.id === "doxitrat"));
assert.deepEqual(
  new Set(buscarBulario("amoxicilina clavulanato").map((p) => p.id)),
  new Set(["synulox", "agemoxi-cl"]),
);
assert.deepEqual(
  buscarBulario("flamavet comprimidos", "Felina").map((p) => p.id),
  ["flamavet-gatos"],
);
assert.equal(buscarBulario("milbemax", "Felina")[0].id, "milbemax-gatos");
assert.ok(
  BULARIO.filter((p) => p.referenciaPublica).every((p) =>
    p.referenciaPublica?.startsWith("https://vetsmart.com.br/cg/produto/"),
  ),
);
assert.equal(buscarBulario("bravecto transdermal gatos", "Canina").length, 0);
assert.equal(buscarBulario("cefovecina", "Felina")[0].id, "convenia");
assert.equal(buscarBulario("solucao injetavel").length >= 1, true);
assert.equal(buscarBulario("asdfzzzz").length, 0);
const produto = BULARIO.find((p) => p.id === "cerenia-comp")!;
assert.equal(compativelBulario(produto, "Felina"), false);
const item = selecionarBulario(produto, produto.apresentacoes[0], "Canina")!;
assert.equal(posologiaCatalogoPreenchida({ ...item, forma: "comprimido", intervalo: "12" }), false);
assert.equal(
  posologiaCatalogoPreenchida({
    ...item,
    quantidade: "1",
    forma: "comprimido",
    intervalo: "outro",
  }),
  false,
);
assert.equal(
  posologiaCatalogoPreenchida({
    ...item,
    quantidade: "1",
    forma: "comprimido",
    intervalo: "outro",
    intervaloOutro: "texto manual",
  }),
  true,
);
assert.equal(posologiaCatalogoPreenchida({ ...item, posologiaEditada: "texto manual" }), true);
assert.equal(posologiaCatalogoPreenchida({ ...item, posologiaEditada: "   " }), false);
console.log(
  `OK: ${BULARIO.length} fichas; ${BULARIO.reduce((n, p) => n + p.apresentacoes.length, 0)} apresentações; filtros, espécies, dados vazios, fontes e validação.`,
);
