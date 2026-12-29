import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname, relative } from "node:path";

const file = ".output/server/wrangler.json";
if (existsSync(file)) {
  const config = JSON.parse(readFileSync(file, "utf8"));
  // Mantém as variáveis/secrets cadastrados no painel da Cloudflare a cada deploy.
  config.keep_vars = true;
  config.name = "oricse";
  // Workers Builds publica a branch para validar o pacote, sem acesso ao app real.
  // Não copiar bindings, rotas, variáveis ou segredos de produção para a prévia.
  config.previews = { vars: { ORICSE_VALIDACAO_ISOLADA: "1" } };
  // Arquivos versionados devem passar pelo Worker antes de qualquer fallback HTML.
  // Assim um chunk removido em outro deploy nunca vira uma página HTML inválida.
  config.assets ||= {};
  config.assets.binding = "ASSETS";
  // O HTML da página inicial depende do hostname para renderizar a clínica
  // já na primeira resposta. Não servir um index.html estático de oricse.com.br
  // antes de executar a rota '/' do Worker.
  config.assets.run_worker_first = ["/assets/*", "/", "/oricse-build.json"];
  // Nitro emits a default-only main module. Cloudflare Durable Objects must
  // also be exported directly from the deployed entry module.
  // The thin entrypoint preserves Nitro's handler and exports the DO class.
  const originalMain = resolve(dirname(file), config.main);
  if (!existsSync(originalMain)) throw new Error("Nitro Worker main not found: " + originalMain);
  const wrapperPath = resolve(dirname(file), "oricse-worker-entry.ts");
  const importMain = "./" + relative(dirname(wrapperPath), originalMain).replaceAll("\\\\", "/");
  const importCoordinator = "../../src/lib/drive-write-coordinator.server.ts";
  // Bake the same SHA supplied to Vite into the outer Worker, not the runtime
  // environment or a static asset that may be absent or fall back to HTML.
  const suppliedBuildId = process.env.VITE_ORICSE_BUILD_ID ?? process.env.WORKERS_CI_COMMIT_SHA ?? "";
  const buildId = /^[0-9a-f]{40}$/.test(suppliedBuildId) ? suppliedBuildId : null;
  writeFileSync(wrapperPath, [
    'import worker from ' + JSON.stringify(importMain) + ';',
    'import { executarFilaCampanhasOricse } from "../../src/lib/oricse-crm-campanha-worker.server.ts";',
    'import { responderImagemCampanhaSender } from "../../src/lib/oricse-crm-sender-imagem-http.server.ts";',
    'import { registrarVisualizacaoSite, responderVisualizacoesSite } from "../../src/lib/oricse-visualizacoes.server.ts";',
    'import { ROTA_LER_VISUALIZACOES, ROTA_REGISTRAR_VISUALIZACAO } from "../../src/lib/oricse-visualizacoes.ts";',
    'import { coletarAcessosCalc, lerAcessosCalc } from "../../src/public-calculadoras/metricas.server.ts";',
    'import { rotaColetarCalc, rotaLerCalc } from "../../src/public-calculadoras/metricas.ts";',
    'export { OricseWriteCoordinator } from ' + JSON.stringify(importCoordinator) + ';',
    'const buildId = ' + JSON.stringify(buildId) + ';',
    'export default {',
    '  ...worker,',
    '  scheduled(_event, env, ctx) {',
    '    if (env?.ORICSE_VALIDACAO_ISOLADA !== "1") {',
    '      ctx.waitUntil(executarFilaCampanhasOricse());',
    '      // Uma vez por dia, no cron ja existente, apenas no piloto habilitado.',
    '      if (env?.ORICSE_A1_VAULT_ENABLED === "true" && env?.ORICSE_WRITE_COORDINATOR && new Date(_event.scheduledTime).getUTCHours() === 3 && new Date(_event.scheduledTime).getUTCMinutes() === 12) {',
    '        const scope = env.ORICSE_WRITE_COORDINATOR;',
    '        const stub = scope.get(scope.idFromName("oricse-drive-writes-v1"));',
    '        ctx.waitUntil(stub.fetch(new Request("https://oricse.internal/write", {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind:"a1-retencao"})})).then(async response => {',
    '          if (!response.ok || (await response.json()).error) console.error("Falha de retencao A1.");',
    '        }).catch(() => console.error("Falha de retencao A1.")));',
    '      }',
    '    }',
    '  },',
    '  fetch(request, env, ctx) {',
    '    const pathname = new URL(request.url).pathname;',
    '    if (pathname !== "/oricse-build.json") {',
    '      if (env?.ORICSE_VALIDACAO_ISOLADA === "1") {',
    '        if ((request.method === "GET" || request.method === "HEAD") && pathname.startsWith("/assets/") && env.ASSETS) {',
    '          return env.ASSETS.fetch(request);',
    '        }',
    '        return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });',
    '      }',
    '      if (pathname === "/api/comercial/descadastrar" && request.method === "POST" && !new URL(request.url).search) {',
    '        return import("../../src/routes/api/comercial/descadastrar.ts").then(({solicitarPublico}) => solicitarPublico(request,ctx));',
    '      }',
    '      if (pathname === "/api/comercial/sender-imagem") return responderImagemCampanhaSender(request);',
    '      if (pathname === ROTA_REGISTRAR_VISUALIZACAO) return registrarVisualizacaoSite(request, ctx, env?.ORICSE_VITRINE_RATE_LIMIT);',
    '      if (pathname === ROTA_LER_VISUALIZACOES) return responderVisualizacoesSite(request);',
    '      if (pathname === rotaColetarCalc) return coletarAcessosCalc(request, env?.ORICSE_VITRINE_RATE_LIMIT);',
    '      if (pathname === rotaLerCalc) return lerAcessosCalc(request);',
    '      return worker.fetch(request, env, ctx);',
    '    }',
    '    const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };',
    '    if (request.method !== "GET" && request.method !== "HEAD") {',
    '      return new Response(null, { status: 405, headers: { ...headers, allow: "GET, HEAD" } });',
    '    }',
    '    const payload = buildId ? { build: buildId } : { error: "build_identifier_unavailable" };',
    '    return new Response(request.method === "HEAD" ? null : JSON.stringify(payload), { status: buildId ? 200 : 503, headers });',
    '  },',
    '};',
    '',
  ].join(String.fromCharCode(10)));
  config.main = "./oricse-worker-entry.ts";
  config.triggers ||= {};
  config.triggers.crons = [...new Set([...(config.triggers.crons ?? []), "* * * * *"])];
  // Nitro usually emits no_bundle; the TypeScript wrapper needs Wrangler bundling.
  config.no_bundle = false;
  config.ratelimits ||= [];
  if (!config.ratelimits.some((r) => r.name === "ORICSE_VITRINE_RATE_LIMIT")) {
    config.ratelimits.push({ name: "ORICSE_VITRINE_RATE_LIMIT", namespace_id: "23113012", simple: { limit: 75, period: 60 } });
  }
  // Durable Object is a coordinator only: all business data remains on Drive.
  config.durable_objects ||= {};
  config.durable_objects.bindings ||= [];
  if (!config.durable_objects.bindings.some((b) => b.name === "ORICSE_WRITE_COORDINATOR")) {
    config.durable_objects.bindings.push({
      name: "ORICSE_WRITE_COORDINATOR",
      class_name: "OricseWriteCoordinator",
    });
  }
  config.migrations ||= [];
  if (!config.migrations.some((m) => m.tag === "oricse-drive-serial-v1")) {
    config.migrations.push({
      tag: "oricse-drive-serial-v1",
      new_sqlite_classes: ["OricseWriteCoordinator"],
    });
  }

  writeFileSync(file, JSON.stringify(config, null, 2));
}
