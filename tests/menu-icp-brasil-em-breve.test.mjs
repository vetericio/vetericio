
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const menu = readFileSync(new URL("../src/components/MenuLateral.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/routes/assinar.tsx", import.meta.url), "utf8");
test("ICP-Brasil abre o cartão informativo dentro da página protegida", () => {
  const clinic = menu.slice(menu.indexOf('titulo: "Clínica veterinária"'), menu.indexOf('titulo: "Hotelzinho"'));
  const item = /\{\s*to: "\/assinar",\s*rotulo: "Assinatura ICP-Brasil",\s*permissao: "consultorio.receituario",\s*ancora: "icp-brasil-titulo",\s*descricao: "Cadastro do certificado em preparação",\s*\}/.exec(clinic);
  assert.ok(item);
  assert.equal((menu.match(/rotulo: "Assinatura ICP-Brasil"/g)||[]).length,1);
  assert.match(menu,/hash=\{item\.ancora \|\| item\.abaHotel \|\| undefined\}/);
  assert.match(menu,/item\.to === "\/assinar"\s*\? location\.hash\.replace\(\/\^#\/, ""\) === \(item\.ancora \|\| ""\)/);
  assert.match(page,/id="icp-brasil-titulo"/);
  assert.match(clinic,/to: "\/assinar", rotulo: "Assinar documento", permissao: "consultorio.receituario"/);
});
test("Editor mantém aviso desabilitado dentro da proteção existente", () => {
  const card = /<section aria-labelledby="icp-brasil-titulo"[\s\S]*?<\/section>/.exec(page);
  assert.ok(card);
  assert.match(page,/<ProtegidoPorSenha area="assinar"[\s\S]*?icp-brasil-titulo[\s\S]*?<AssinarDocumento \/>[\s\S]*?<\/ProtegidoPorSenha>/);
  assert.match(card[0],/Em breve/);
  assert.match(card[0],/\.pfx ou \.p12/);
  assert.match(card[0],/<button type="button" disabled/);
  assert.doesNotMatch(card[0],/<input|<form|onClick=|onChange=|fetch\(|supabase|localStorage|sessionStorage/);
  assert.match(card[0],/não está liberado/);
  assert.match(page,/demoAlvorada\) return/);
});
