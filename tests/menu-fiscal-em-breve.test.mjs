import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const menu = readFileSync(new URL("../src/components/MenuLateral.tsx", import.meta.url), "utf8");
const areas = menu.slice(menu.indexOf("const areas: AreaMenu[]"), menu.indexOf("const ordemPrincipal"));

test("Fiscal aparece uma única vez, como área opcional sem rota nem permissão de acesso", () => {
  const fiscal = /\{\s*titulo: "Módulo Fiscal",[\s\S]*?itens: \[\{ rotulo: "Módulo Fiscal", emBreve: true \}\],\s*\}/.exec(areas);
  assert.ok(fiscal);
  assert.match(fiscal[0], /emPreparacao: true/);
  assert.match(fiscal[0], /Lançamento previsto para janeiro\/2027/);
  assert.doesNotMatch(fiscal[0], /\b(to|permissao):/);
  assert.equal((areas.match(/rotulo: "Módulo Fiscal"/g) || []).length, 1);
  assert.doesNotMatch(menu.match(/const ordemPrincipal = \[[^\]]+\]/)[0], /Módulo Fiscal/);
  assert.match(menu, /id="oricse-menu-mais-opcoes"[\s\S]*?areasOpcionais\.map\(renderArea\)/);
});

test("Aviso em preparação tem texto de previsão e não abre rota", () => {
  const aviso = menu.slice(menu.indexOf("if (area.emPreparacao) return ("), menu.indexOf("const ativo = itens.some("));
  assert.match(aviso, /aria-disabled="true"/);
  assert.match(aviso, /area\.descricaoPreparacao/);
  assert.match(aviso, /Em breve/);
  assert.doesNotMatch(aviso, /<Link|<button|onClick=|navigate\(/);
});
