import { responderVitrine, rotasCalculadorasPublicas } from "./public-calculadoras/render";
import { destinoPortalLegado } from "./lib/portal-tutor-url";
import { destinoLinkCurto } from "./lib/oricse-links-curtos";
export { OricseWriteCoordinator } from "./lib/drive-write-coordinator.server";
import "./lib/error-capture";
import { setDriveCoordinatorBinding } from "./lib/drive-coordinator-binding.server";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

type WorkerBindings = { ORICSE_WRITE_COORDINATOR?: unknown; ASSETS?: { fetch: (request: Request) => Promise<Response> } };

function getWorkerBindings(env?: unknown): WorkerBindings | undefined {
  // Nitro forwards the Cloudflare bindings to the outer Worker handler and
  // stores them on the runtime global before it invokes the SSR service. The
  // SSR service itself receives only the Request, so its `env` argument is
  // empty in production. Prefer the explicit argument for compatibility, but
  // use Nitro's runtime binding when it is the only source available.
  return (env as WorkerBindings | undefined)
    ?? (globalThis as typeof globalThis & { __env__?: WorkerBindings }).__env__;
}

let serverEntryPromise: Promise<ServerEntry> | undefined;

function securityHeaders(response: Response, pathname?: string): Response {
  const headers = new Headers(response.headers);
  const consultaReceita = pathname === "/receita/consulta" || pathname === "/receita/consulta/";
  const paginaNico = pathname === "/autorizar-nico" || pathname === "/autorizar-nico/";
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  // O teste HTTPS do Admin pode partir de outra origem da plataforma, inclusive após
  // navegação interna. Liberar só o favicon usado na sonda, em subdomínios Oricse.
  if ((!consultaReceita && !["/api/public/clinic-image","/api/comercial/descadastrar"].includes(pathname ?? "")) || !headers.has("content-security-policy")) headers.set(
    "content-security-policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://oricse.com.br/api/public/clinic-image https://*.oricse.com.br/favicon-oricse.png https://*.supabase.co https://drive.google.com https://drive.usercontent.google.com https://lh3.googleusercontent.com https://images.unsplash.com; connect-src 'self' https://*.supabase.co https://fonts.googleapis.com; frame-ancestors '" + (paginaNico ? "none" : "self") + "'; base-uri 'self'; form-action 'self'",
  );
  // Prévias do editor são sempre no mesmo domínio; sites externos continuam bloqueados.
  headers.set("x-frame-options", pathname === "/api/comercial/descadastrar" || paginaNico || consultaReceita ? "DENY" : "SAMEORIGIN");
  headers.set("x-content-type-options", "nosniff");
  // O retorno do Google tem um código de uso único na URL. O redirecionamento
  // para o Admin não deve reenviá-lo no cabeçalho Referer nem reutilizar o retorno.
  const retornoGmailCrm = pathname === "/api/admin/crm-gmail/callback" || pathname === "/api/admin/crm-gmail/iniciar" || pathname === "/api/comercial/descadastrar" || paginaNico;
  headers.set("referrer-policy", retornoGmailCrm || consultaReceita ? "no-referrer" : "strict-origin-when-cross-origin");
  // A câmera só pode ser solicitada em páginas da própria origem (PDV/leitor).
  // O navegador continua obrigado a pedir consentimento ao usuário.
  headers.set("permissions-policy", "camera=(self), microphone=(), geolocation=()");
  // O HTML aponta para chunks com hash. Mantê-lo em cache depois de um deploy
  // faz o navegador pedir chunks que já não existem e quebra a navegação.
  const contentType = headers.get("content-type") ?? "";
  if (consultaReceita) {
    headers.set("cache-control", "private, no-store, max-age=0");
    headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  } else if (retornoGmailCrm) {
    headers.set("cache-control", "no-store");
  } else if (pathname === "/sw.js") {
    headers.set("cache-control", "no-store, max-age=0");
  } else if (contentType.includes("text/html")) {
    headers.set("cache-control", "no-store, max-age=0, must-revalidate");
  } else if (response.ok && typeof pathname === "string" && pathname.startsWith("/assets/") &&
    /[-.][a-z0-9_-]{8,}[.](?:m?js|css)$/i.test(pathname)) {
    // Apenas chunks com hash de conteúdo podem ficar em cache imutável:
    // páginas e dados clínicos nunca entram nesse cache.
    headers.set("cache-control", "public, max-age=31536000, immutable");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function consultarCepNoServidor(cep: string): Promise<Response> {
  if (!/^\d{8}$/.test(cep)) return Response.json({ erro: "CEP inválido" }, { status: 400 });
  for (const url of [`https://brasilapi.com.br/api/cep/v1/${cep}`, `https://viacep.com.br/ws/${cep}/json/`]) {
    try {
      const resposta = await fetch(url, { signal: AbortSignal.timeout(5500), headers: { accept: "application/json" } });
      if (!resposta.ok) continue;
      const dado = await resposta.json() as Record<string, unknown>;
      if (dado.erro) continue;
      const brasil = url.includes("brasilapi");
      const endereco = {
        logradouro: String((brasil ? dado.street : dado.logradouro) || ""),
        bairro: String((brasil ? dado.neighborhood : dado.bairro) || ""),
        localidade: String((brasil ? dado.city : dado.localidade) || ""),
        uf: String((brasil ? dado.state : dado.uf) || ""),
      };
      if (endereco.localidade && /^[A-Z]{2}$/.test(endereco.uf)) {
        return Response.json(endereco, { headers: { "cache-control": "public, max-age=3600" } });
      }
    } catch (erro) { console.warn("Falha ao consultar provedor CEP", erro); }
  }
  return Response.json({ erro: "CEP não localizado" }, { status: 502 });
}

const ORICSE_PUBLIC_ORIGIN = "https://oricse.com.br";

function robots(origin: string, method: string): Response {
  const body = origin === ORICSE_PUBLIC_ORIGIN
    ? "# ORICSE: rastreamento das páginas públicas.\nUser-agent: OAI-SearchBot\nUser-agent: Claude-SearchBot\nUser-agent: PerplexityBot\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /app/\nDisallow: /login\nDisallow: /portaldotutor\nDisallow: /receita/\nDisallow: /autorizar-nico\nDisallow: /contratacao-recebida\n\nUser-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /app/\nDisallow: /login\nDisallow: /portaldotutor\nDisallow: /receita/\nDisallow: /autorizar-nico\nDisallow: /contratacao-recebida\n\nSitemap: https://oricse.com.br/sitemap.xml\n"
    : "User-agent: Googlebot\nAllow: /\n\nUser-agent: Bingbot\nAllow: /\n\nUser-agent: Twitterbot\nAllow: /\n\nUser-agent: facebookexternalhit\nAllow: /\n\nUser-agent: *\nAllow: /\n";
  const headers = { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" };
  if (method !== "GET" && method !== "HEAD") {
    return new Response(null, { status: 405, headers: { ...headers, allow: "GET, HEAD" } });
  }
  return new Response(method === "HEAD" ? null : body, { headers });
}

function sitemap(origin: string): Response {
  const paths = origin === ORICSE_PUBLIC_ORIGIN
    ? ["/", "/solucoes", "/planos", "/demonstracao", ...rotasCalculadorasPublicas]
    : ["/", "/planos", "/login"];
  const urls = paths
    .map((path) => `  <url><loc>${origin}${path}</loc></url>`)
    .join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`,
    {
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=3600",
      },
    },
  );
}

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    setDriveCoordinatorBinding(getWorkerBindings(env)?.ORICSE_WRITE_COORDINATOR);
    try {
      const url = new URL(request.url);
      if (url.pathname === "/autorizar-nico" || url.pathname === "/autorizar-nico/") {
        if (url.origin !== "https://oricse.com.br") return new Response(null,{status:404});
        if (request.method !== "GET") return new Response(null,{status:405,headers:{Allow:"GET"}});
        // A rota React já usa a sessão oficial do Supabase. Não ler tokens
        // manualmente do armazenamento do navegador nesta página de consentimento.
      }

      if (url.pathname.startsWith("/api/integracoes/nico-pesquisas/") ||
          url.pathname.startsWith("/.well-known/oauth-protected-resource/api/integracoes/nico-pesquisas/") ||
          url.pathname.startsWith("/.well-known/oauth-authorization-server/api/integracoes/nico-pesquisas/")) {
        const {respostaNicoMcp} = await import("./lib/oricse-nico-mcp.server");
        const nico = await respostaNicoMcp(request);
        if (nico) return securityHeaders(nico, url.pathname);
      }

      if (request.method === "GET" || request.method === "HEAD") {
        const destino = destinoPortalLegado(url.pathname, url.search);
        if (destino) {
          return securityHeaders(new Response(null, {
            status: 308,
            headers: { location: destino, "cache-control": "no-store" },
          }), url.pathname);
        }
      }
      // Caminhos curtos da bio das redes sociais: /ig, /tt, /x e /fb.
      // O link visível fica limpo e o rastreio vai no redirecionamento.
      // Temporário e sem cache, para a campanha poder mudar depois sem
      // ficar presa no navegador de quem já clicou. Só no domínio
      // principal, para não tomar caminho de subdomínio de clínica.
      if (request.method === "GET" || request.method === "HEAD") {
        const destinoCurto = destinoLinkCurto(url.pathname, url.origin);
        if (destinoCurto) {
          return securityHeaders(new Response(null, {
            status: 302,
            headers: {
              location: destinoCurto,
              "cache-control": "no-store",
              "x-robots-tag": "noindex, nofollow",
            },
          }), url.pathname);
        }
      }
      // Entrega os chunks existentes diretamente do pacote atual. Para chunks
      // antigos que não existem mais, deixa o fallback de recuperação agir.
      // Imagens estáticas da vitrine precisam ser servidas como arquivos reais,
      // sem cair no fallback HTML do roteador da aplicação.
      // A vitrine não passa pelo roteador, sessão ou recursos da Internação.
      if (url.pathname === "/calculadora" || url.pathname.startsWith("/calculadora/")) {
        return securityHeaders(responderVitrine(request), url.pathname);
      }
      if (url.pathname.startsWith("/calculadoras-oricse/v1/")) {
        const assets = getWorkerBindings(env)?.ASSETS;
        if (assets) {
          const asset = await assets.fetch(request);
          if (asset.ok && !(asset.headers.get("content-type") || "").includes("text/html")) {
            return securityHeaders(asset, url.pathname);
          }
        }
      }
      if (url.pathname.startsWith("/clinic-site/")) {
        const assets = getWorkerBindings(env)?.ASSETS;
        if (assets) {
          const asset = await assets.fetch(request);
          if (asset.ok && !(asset.headers.get("content-type") || "").includes("text/html")) {
            return securityHeaders(asset, url.pathname);
          }
        }
      }
      if (url.pathname.startsWith("/assets/")) {
        const assets = getWorkerBindings(env)?.ASSETS;
        if (assets) {
          const asset = await assets.fetch(request);
          if (asset.ok && !(asset.headers.get("content-type") || "").includes("text/html")) {
            return securityHeaders(asset, url.pathname);
          }
        }
      }
      // O identificador de release é um arquivo estático gerado no deploy.
      // Sem este desvio ele coincide com a rota dinâmica /$alias e retorna
      // HTML, fazendo a confirmação pós-publicação acusar falso negativo.
      if (url.pathname === "/oricse-build.json") {
        const assets = getWorkerBindings(env)?.ASSETS;
        if (assets) {
          const asset = await assets.fetch(request);
          if (asset.ok) return securityHeaders(asset, url.pathname);
        }
      }
      if (url.pathname.startsWith("/api/cep/")) {
        if (request.method !== "GET") return securityHeaders(new Response(null, { status: 405 }), url.pathname);
        return securityHeaders(await consultarCepNoServidor(url.pathname.slice("/api/cep/".length)), url.pathname);
      }
      if (url.pathname === "/api/ajuda/manual") {
        const { baixarManualSistema } = await import("./lib/manual-sistema.server");
        return securityHeaders(await baixarManualSistema(request), url.pathname);
      }
      if (url.pathname === "/api/public/clinic-image") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return securityHeaders(new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }), url.pathname);
        }
        const { getPublicDriveImage } = await import("./lib/drive-public-image.server");
        const image = await getPublicDriveImage(url.searchParams.get("file") || "", request.method === "HEAD");
        return securityHeaders(image, url.pathname);
      }
      if (url.pathname === "/robots.txt") return securityHeaders(robots(url.origin, request.method), url.pathname);
      if (url.pathname === "/sitemap.xml") return securityHeaders(sitemap(url.origin), url.pathname);
      if (url.pathname === "/favicon.ico")
        return securityHeaders(Response.redirect(new URL("/oricse-favicon-32.png?v=16", url), 302), url.pathname);
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      // Um arquivo JS de um deploy anterior não deve receber HTML ou um
      // módulo vazio (isso provoca erros de exportação e impede a recuperação).
      // Uma resposta de erro real dispara o tratamento automático no cliente.
      if (url.pathname.startsWith("/assets/") &&
          /\\.(?:m?js|css)$/i.test(url.pathname) &&
          (!response.ok || (response.headers.get("content-type") || "").includes("text/html"))) {
        return securityHeaders(new Response("Arquivo da versão anterior indisponível.", {
          status: 404,
          headers: {
            "content-type": /\\.m?js$/i.test(url.pathname)
              ? "application/javascript; charset=utf-8"
              : "text/css; charset=utf-8",
            "cache-control": "no-store, max-age=0",
          },
        }), url.pathname);
      }
      return securityHeaders(await normalizeCatastrophicSsrResponse(response), url.pathname);
    } catch (error) {
      console.error(error);
      return securityHeaders(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        new URL(request.url).pathname,
      );
    }
  },
};
