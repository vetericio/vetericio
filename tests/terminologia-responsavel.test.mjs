import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rotuloResponsavel } from "../src/lib/terminologia-responsavel.ts";

test("rótulos herdados são apresentados em português sem alterar o registro original", () => {
  const origem = "Portal do Tutor";
  assert.equal(rotuloResponsavel(origem), "Portal do Responsável pelo Animal");
  assert.equal(origem, "Portal do Tutor");
  assert.equal(rotuloResponsavel("Tutores cadastrados"), "Responsáveis pelos animais cadastrados");
  assert.equal(rotuloResponsavel("TUTOR"), "RESPONSÁVEL PELO ANIMAL");
  assert.equal(rotuloResponsavel("Gerenciar financeiro"), "Gerenciar financeiro");
});

test("menu, documentos, portal e links usam rótulos novos mantendo o contrato legado", () => {
  const fonte = caminho => readFileSync(new URL("../"+caminho, import.meta.url), "utf8");
  assert.match(fonte("src/components/MenuLateral.tsx"), /rotulo: "Portal do Responsável pelo Animal"/);
  assert.match(fonte("src/routes/tutores.tsx"), /Responsável pelo animal/);
  assert.match(fonte("src/lib/modelos-documentos-pdf.ts"), /RESPONSÁVEL PELO ANIMAL/);
  assert.match(fonte("public/portal-do-tutor.svg"), /Responsável pelo Animal/);
  assert.match(fonte("src/lib/drive-storage.ts"), /tutores: "Tutores"/);
  assert.match(fonte("src/lib/drive-storage.ts"), /"portal-tutor": "Portal do Tutor"/);
  assert.match(fonte("src/components/MenuLateral.tsx"), /to: "\/portal-tutores"/);
  assert.match(fonte("src/routes/pet/$slug/portal.tsx"), /rotuloResponsavel\(c\.origem\)/);
});
