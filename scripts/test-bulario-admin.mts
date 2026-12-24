import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioAdminPanel } from "../src/components/admin/BularioAdminPanel";
import { BULARIO, buscarBulario } from "../src/lib/bulario";
const html = renderToStaticMarkup(createElement(BularioAdminPanel));
assert.ok(html.includes("Bulário ORICSE"));
assert.ok(html.includes("Piloto · Admin Geral"));
assert.ok(html.includes("Não altera receitas nem prontuários"));
assert.ok(html.includes("Pesquisar no bulário"));
assert.ok(html.includes("Limpar filtros"));
assert.equal((html.match(/<article/g) || []).length, BULARIO.length);
assert.equal(
  (html.match(/Fonte oficial/g) || []).length,
  BULARIO.reduce((n, p) => n + p.especies.length, 0),
);
assert.equal((html.match(/Apresentações e concentrações/g) || []).length, BULARIO.length);
assert.ok(!html.includes("Abrir ficha completa"));
assert.ok(!html.includes("Voltar à pesquisa"));
assert.ok(!html.includes("Selecione a apresentação"));
assert.ok(html.includes("Todos") && html.includes("Todas as concentrações conferidas"));
assert.equal(
  (html.match(/Ficha pública/g) || []).length,
  BULARIO.filter((p) => p.referenciaPublica).length,
);
assert.ok(!html.includes("Adicionar à receita"));
assert.ok(!html.includes("Quantidade por dose"));
assert.equal(
  buscarBulario("meloxicam", "Felina").filter(
    (p) => p.classe === "Anti-inflamatório não esteroidal",
  ).length,
  2,
);
const shell = readFileSync("src/components/admin/AdminShell.tsx", "utf8");
const route = readFileSync("src/routes/admin.tsx", "utf8");
const root = readFileSync("src/routes/__root.tsx", "utf8");
assert.ok(shell.indexOf('id: "bulario"') > shell.indexOf('id: "acessos-calculadoras"'));
assert.ok(shell.includes('search: { bulario: "teste" }'));
assert.ok(shell.includes('params.get("bulario") === "teste"'));
assert.ok(route.includes('search.bulario === "teste"'));
assert.ok(route.includes('aba === "bulario"'));
assert.ok(root.includes('rotaAdmin && autenticado && role === "admin"'));
assert.ok(!readFileSync("src/components/Receituario.tsx", "utf8").includes("bulario"));
console.log(
  "OK: Admin SSR, catálogo, links, filtros, aba final, acesso pela rota administrativa; receituário sem alterações.",
);
