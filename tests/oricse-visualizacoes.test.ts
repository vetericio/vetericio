import assert from "node:assert/strict";
import test from "node:test";
import { classificarOrigem, fonteValida, origemPublicaOricse, paginaVitrine } from "../src/lib/oricse-visualizacoes";

test("inclui apenas páginas institucionais públicas, sem admin ou rotas de clínicas", () => {
  assert.equal(origemPublicaOricse("https://oricse.com.br"), true);
  assert.equal(origemPublicaOricse("https://www.oricse.com.br"), true);
  assert.equal(origemPublicaOricse("https://alvorada.oricse.com.br"), false);
  for (const path of ["/", "/planos", "/solucoes/", "/contratar", "/demonstracao"]) assert.equal(paginaVitrine(path), true);
  for (const path of ["/admin", "/inicio", "/clinic-site/alvorada", "/alvorada/portaldotutor", "/contrato/token", "/contratacao-recebida", "/api/public/visualizacao-site", "//planos"]) {
    assert.equal(paginaVitrine(path), false);
  }
});

test("atribuição preserva apenas categorias conhecidas e não divulga valores UTM/referrer", () => {
  assert.equal(classificarOrigem("?utm_source=instagram", ""), "Instagram");
  assert.equal(classificarOrigem("?utm_source=crm&utm_medium=email", ""), "E-mail");
  assert.equal(classificarOrigem("?utm_source=usuario%40example.com", ""), "Campanha (outras)");
  assert.equal(classificarOrigem("?utm_source=__proto__", ""), "Campanha (outras)");
  assert.equal(classificarOrigem("", "https://www.google.com.br/?q=privado"), "Google");
  assert.equal(classificarOrigem("", "https://mail.google.com/mail/u/0"), "E-mail");
  assert.equal(classificarOrigem("", "https://sub.oricse.com.br/secret"), "Sem origem identificada");
  assert.equal(classificarOrigem("", "https://google.com.br.example.com/privado"), "Outros sites");
  assert.equal(classificarOrigem("", "file:///secret"), "Sem origem identificada");
  assert.equal(fonteValida("bad-source"), false);
});

test("coleta rejeita origem externa, dados inválidos e excesso; leitura exige sessão", async () => {
  const { registrarVisualizacaoSite, responderVisualizacoesSite, rotuloCidade } = await import("../src/lib/oricse-visualizacoes.server");
  const origem = "https://oricse.com.br";
  const endpoint = "/api/public/visualizacao-site";
  const ctx = { waitUntil: () => assert.fail("requisição rejeitada não pode gravar no banco") };
  const limit = { limit: async () => ({ success: false }) };
  const coleta = (body: unknown = { pagina: "/", fonte: "Google" }, headers: Record<string, string> = {}, destino = origem) =>
    Object.assign(new Request(destino + endpoint, {
      method: "POST",
      headers: { origin: origem, "sec-fetch-site": "same-origin", "user-agent": "Mozilla/5.0", "cf-connecting-ip": "192.0.2.1", "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }), { cf: { city: "São Paulo", country: "BR", regionCode: "SP" } });
  assert.equal(rotuloCidade({ city: "São Paulo", country: "BR", regionCode: "SP" }), "São Paulo · SP · BR");
  assert.equal(rotuloCidade({ city: "person@example.test" }), "Cidade não identificada");
  assert.equal((await registrarVisualizacaoSite(coleta(undefined, { origin: "https://example.test" }), ctx, limit)).status, 403);
  assert.equal((await registrarVisualizacaoSite(coleta({ pagina: "/admin", fonte: "Google" }), ctx, limit)).status, 400);
  assert.equal((await registrarVisualizacaoSite(coleta({ pagina: "/", fonte: "a".repeat(257) }), ctx, limit)).status, 400);
  assert.equal((await registrarVisualizacaoSite(coleta(undefined, { "sec-gpc": "1" }), ctx, limit)).status, 204);
  assert.equal((await registrarVisualizacaoSite(coleta(undefined, { "user-agent": "Googlebot" }), ctx, limit)).status, 204);
  assert.equal((await registrarVisualizacaoSite(coleta(), ctx, limit)).status, 429);
  const www = "https://www.oricse.com.br";
  assert.equal((await registrarVisualizacaoSite(coleta(undefined, { origin: www }, www), ctx, limit)).status, 429);
  assert.equal((await registrarVisualizacaoSite(coleta(undefined, { origin: origem }, www), ctx, limit)).status, 403);
  assert.equal((await responderVisualizacoesSite(new Request(origem + "/api/admin/visualizacoes-site", { method: "POST", headers: { origin: origem } }))).status, 401);
});
