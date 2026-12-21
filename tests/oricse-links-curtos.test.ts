import assert from "node:assert/strict";
import test from "node:test";
import { destinoLinkCurto } from "../src/lib/oricse-links-curtos";
import { classificarOrigem } from "../src/lib/oricse-visualizacoes";

const origem = "https://oricse.com.br";

test("caminhos curtos redirecionam para a inicial com rastreio da bio", () => {
  assert.equal(
    destinoLinkCurto("/ig", origem),
    "/?utm_source=instagram&utm_medium=bio&utm_campaign=perfil_souoricse",
  );
  assert.equal(
    destinoLinkCurto("/tt", origem),
    "/?utm_source=tiktok&utm_medium=bio&utm_campaign=perfil_souoricse",
  );
  assert.equal(
    destinoLinkCurto("/x", origem),
    "/?utm_source=x&utm_medium=bio&utm_campaign=perfil_souoricse",
  );
  assert.equal(
    destinoLinkCurto("/fb", origem),
    "/?utm_source=facebook&utm_medium=bio&utm_campaign=perfil_souoricse",
  );
  assert.equal(destinoLinkCurto("/ig/", origem), destinoLinkCurto("/ig", origem));
  assert.equal(destinoLinkCurto("/ig", "https://www.oricse.com.br"), destinoLinkCurto("/ig", origem));
});

test("origem classificada pela medição existente", () => {
  const consulta = (caminho: string) => destinoLinkCurto(caminho, origem)!.slice(1);
  assert.equal(classificarOrigem(consulta("/ig"), ""), "Instagram");
  assert.equal(classificarOrigem(consulta("/tt"), ""), "TikTok");
  assert.equal(classificarOrigem(consulta("/fb"), ""), "Facebook");
  // X ainda não é fonte reconhecida e cai em Campanha (outras), como
  // registrado no plano de medição. O link já nasce certo para quando
  // a fonte X entrar no código e na tabela.
  assert.equal(classificarOrigem(consulta("/x"), ""), "Campanha (outras)");
});

test("não intercepta subdomínio de clínica nem caminho desconhecido", () => {
  assert.equal(destinoLinkCurto("/ig", "https://alvorada.oricse.com.br"), null);
  assert.equal(destinoLinkCurto("/planos", origem), null);
  assert.equal(destinoLinkCurto("/", origem), null);
  assert.equal(destinoLinkCurto("/instagram", origem), null);
});
