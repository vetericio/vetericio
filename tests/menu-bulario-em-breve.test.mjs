import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const menu = readFileSync(new URL("../src/components/MenuLateral.tsx", import.meta.url), "utf8");
const areas = menu.slice(menu.indexOf("const areas: AreaMenu[]"), menu.indexOf("const ordemPrincipal"));

test("Bulário é uma área principal, anunciada sem rota ou permissão", () => {
  const bulario = /\{\s*titulo: "Bulário",[\s\S]*?itens: \[\{ rotulo: "Bulário", emBreve: true \}\],\s*\}/.exec(areas);
  assert.ok(bulario);
  assert.match(bulario[0], /emPreparacao: true/);
  assert.match(bulario[0], /icone: BookOpen/);
  assert.doesNotMatch(bulario[0], /\b(to|permissao):/);
  assert.equal((areas.match(/titulo: "Bulário"/g) || []).length, 1);
  assert.match(menu.match(/const ordemPrincipal = \[[^\]]+\]/)[0], /"Clínica veterinária", "Bulário"/);
  assert.match(menu, /areasPrincipais\.map\(renderArea\)/);
  assert.match(menu, /areasOpcionais = areas\.filter\(\(area\) => !titulosPrincipais\.has\(area\.titulo\)\)/);
});

test("Bulário em preparação é visível e não navegável em desktop, gaveta e menu compacto", () => {
  const aviso = menu.slice(menu.indexOf("if (area.emPreparacao) return ("), menu.indexOf("const ativo = itens.some("));
  assert.match(aviso, /aria-disabled="true"/);
  assert.match(aviso, /Em breve/);
  assert.doesNotMatch(aviso, /<Link|<button|onClick=|navigate\(/);
  const compacto = menu.slice(menu.indexOf('if (area.titulo === "Bulário" && area.emPreparacao) return ('), menu.lastIndexOf("const ativo = itens.some("));
  assert.match(compacto, /aria-label="Bulário, Em breve"/);
  assert.match(compacto, /aria-disabled="true"/);
  assert.match(compacto, />Em breve<\/span>/);
  assert.doesNotMatch(compacto, /<Link|<button|onClick=|navigate\(/);
  assert.doesNotMatch(menu, /to=["']\/admin|to: ["']\/admin|bulario=teste|\/bulario["']/);
});
