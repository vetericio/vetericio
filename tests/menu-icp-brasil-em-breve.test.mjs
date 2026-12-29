import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const menu = readFileSync(new URL("../src/components/MenuLateral.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/routes/assinar.tsx", import.meta.url), "utf8");
const clinic = menu.slice(menu.indexOf('titulo: "Clínica veterinária"'), menu.indexOf('titulo: "Hotelzinho"'));
const signatures = menu.slice(menu.indexOf('titulo: "Assinaturas"'), menu.indexOf('titulo: "Módulo Fiscal"'));

test("Assinaturas é uma seção independente de Mais opções", () => {
  assert.match(signatures, /titulo: "Assinaturas"/);
  assert.doesNotMatch(clinic, /to: "\/assinar"/);
  assert.equal((menu.match(/rotulo: "Assinatura ICP-Brasil"/g)||[]).length,1);
  assert.equal((menu.match(/rotulo: "Assinatura e carimbo \(imagem\)"/g)||[]).length,1);
  const principal = /const ordemPrincipal = \[([^\]]+)\]/.exec(menu);
  assert.ok(principal);
  assert.doesNotMatch(principal[1], /Assinaturas/);
  assert.match(menu, /areasOpcionais = areas.filter\(\(area\) => !titulosPrincipais.has\(area.titulo\)\)/);
  assert.match(menu, /areasOpcionais.map\(renderArea\)/);
  assert.match(menu, /location.pathname === "\/assinar"\) setExpandido\("Assinaturas"\)/);
});
test("Dois caminhos com a mesma permissão, sem misturar imagem e ICP", () => {
  assert.match(signatures, /to: "\/assinar",\s*rotulo: "Assinatura ICP-Brasil",\s*permissao: "consultorio.receituario",\s*ancora: "icp-brasil-titulo"/);
  assert.match(signatures, /to: "\/assinar",\s*rotulo: "Assinatura e carimbo \(imagem\)",\s*permissao: "consultorio.receituario",\s*descricao: "Cadastrar e aplicar imagens"/);
  assert.match(menu,/hash=\{item\.ancora \|\| item\.abaHotel \|\| undefined\}/);
  assert.match(menu,/item\.to === "\/assinar"\s*\? location\.hash\.replace\(\/\^#\/, ""\) === \(item\.ancora \|\| ""\)/);
  assert.match(page, /useLocation\(\{ select: \(location\) => location.hash.replace\(\/\^#\/, ""\) === "icp-brasil-titulo" \}\)/);
  assert.match(page, /\{icp \? <section[\s\S]*?<\/section> : <>[\s\S]*?<AssinarDocumento \/>[\s\S]*?<\/>\}/);
  assert.match(page, /id="icp-brasil-titulo"/);
});
test("ICP permanece informativo e inacessível para upload, ambos protegidos", () => {
  const card = /<section aria-labelledby="icp-brasil-titulo"[\s\S]*?<\/section>/.exec(page);
  assert.ok(card);
  assert.match(page,/<ProtegidoPorSenha area="assinar"[\s\S]*?icp-brasil-titulo[\s\S]*?<AssinarDocumento \/>[\s\S]*?<\/ProtegidoPorSenha>/);
  assert.match(card[0],/Em breve/);
  assert.match(card[0],/\.pfx ou \.p12/);
  assert.match(card[0],/<button type="button" disabled/);
  assert.doesNotMatch(card[0],/<input|<form|onClick=|onChange=|fetch\(|supabase|localStorage|sessionStorage|<AssinarDocumento/);
  assert.match(card[0],/não está liberado/);
  assert.match(page,/demoAlvorada\) return/);
});
