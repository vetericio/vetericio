import { supabaseAdmin } from "../integrations/supabase/client.server";
import { fonteValida, ORIGEM_VITRINE_ORICSE, origemPublicaOricse, paginaVitrine } from "./oricse-visualizacoes";

type Cf = {
  city?: unknown; regionCode?: unknown; country?: unknown;
  botManagement?: { verifiedBot?: boolean; score?: number };
};
type CfRequest = Request & { cf?: Cf };
type LimitadorVisualizacoes = { limit(args: { key: string }): Promise<{ success: boolean }> };
const SEM_CIDADE = "Cidade não identificada";
const cabecalhos = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

export function rotuloCidade(cf: Cf) {
  const cidade = typeof cf.city === "string" ? cf.city.trim().normalize("NFC") : "";
  const uf = typeof cf.regionCode === "string" && /^[A-Z0-9]{1,4}$/.test(cf.regionCode) ? cf.regionCode : "";
  const pais = typeof cf.country === "string" && /^[A-Z]{2}$/.test(cf.country) ? cf.country : "";
  if (!cidade || !/^[\p{L}\p{N} .’'()-]{1,70}$/u.test(cidade)) return SEM_CIDADE;
  return [cidade, uf, pais].filter(Boolean).join(" · ");
}

async function lerVista(request: Request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  try {
    let payload = "";
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 256) { void reader.cancel().catch(() => {}); return null; }
      payload += decoder.decode(value, { stream: true });
    }
    const data: unknown = JSON.parse(payload + decoder.decode());
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const { pagina, fonte } = data as Record<string, unknown>;
    return typeof pagina === "string" && paginaVitrine(pagina) && fonteValida(fonte) ? { fonte } : null;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function registrarVisualizacaoSite(request: CfRequest, ctx: { waitUntil(p: Promise<unknown>): void }, limitador?: LimitadorVisualizacoes) {
  const rejeitar = (status: number) => new Response(null, { status, headers: cabecalhos });
  const origem = new URL(request.url).origin;
  if (!origemPublicaOricse(origem) || request.headers.get("origin") !== origem) return rejeitar(403);
  if (request.method !== "POST") return rejeitar(405);
  if (request.headers.get("sec-fetch-site") !== "same-origin" || !request.cf) return rejeitar(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return rejeitar(415);
  if (Number(request.headers.get("content-length")) > 256) return rejeitar(413);
  const ua = request.headers.get("user-agent") || "";
  if (!ua || /bot|crawler|spider|headless|lighthouse|slurp|facebookexternalhit|preview/i.test(ua) ||
      request.cf.botManagement?.verifiedBot || request.cf.botManagement?.score === 1 ||
      request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1") return rejeitar(204);
  const vista = await lerVista(request);
  if (!vista) return rejeitar(400);
  const ipDaBorda = request.headers.get("cf-connecting-ip");
  if (!ipDaBorda || !limitador) return rejeitar(503);
  try {
    // Só a proteção de excesso na borda usa o IP para a janela transitória.
    // IP e identificador de rede não são enviados ao banco nem aos relatórios.
    if (!(await limitador.limit({ key: ipDaBorda })).success) return rejeitar(429);
  } catch { return rejeitar(503); }
  const cidade = rotuloCidade(request.cf);
  ctx.waitUntil((async () => {
    const { error } = await supabaseAdmin.rpc("oricse_registrar_visualizacao_site", {
      p_fonte: vista.fonte, p_cidade: cidade,
    }).abortSignal(AbortSignal.timeout(3500));
    if (error) throw new Error("Falha ao registrar estatística de navegação.");
  })().catch(() => console.warn("[Visualizações ORICSE] Não foi possível registrar uma visualização.")));
  return rejeitar(204);
}

export async function responderVisualizacoesSite(request: Request) {
  const responder = (data: unknown, status = 200) => Response.json(data, { status, headers: cabecalhos });
  const url = new URL(request.url);
  if (url.origin !== ORIGEM_VITRINE_ORICSE || request.headers.get("origin") !== ORIGEM_VITRINE_ORICSE) return responder({ erro: "Origem inválida." }, 403);
  if (request.method !== "POST") return responder({ erro: "Método não aceito." }, 405);
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]{20,4096})$/)?.[1];
  if (!token) return responder({ erro: "Entre novamente no Admin Geral." }, 401);
  try {
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !user?.id) return responder({ erro: "Entre novamente no Admin Geral." }, 401);
    const papel = await supabaseAdmin.from("app_users").select("role").eq("user_id", user.id).maybeSingle();
    if (papel.error) return responder({ erro: "Não foi possível verificar o acesso." }, 503);
    if (papel.data?.role !== "admin") return responder({ erro: "Acesso restrito ao Admin Geral." }, 403);
    const intervalo = url.searchParams.get("intervalo") || "dia";
    const data = url.searchParams.get("data");
    const deslocamento = Number(url.searchParams.get("anterior") || 0);
    if (!["mes", "semana", "dia", "hora"].includes(intervalo) || !Number.isInteger(deslocamento) || deslocamento < 0 || deslocamento > 2000 ||
        (data && (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data < "2025-01-01" || data > "2100-01-01" ||
          Number.isNaN(Date.parse(data)) || new Date(data).toISOString().slice(0, 10) !== data))) {
      return responder({ erro: "Período inválido." }, 400);
    }
    const relatorio = await supabaseAdmin.rpc("oricse_relatorio_visualizacoes_site", {
      p_intervalo: intervalo, p_deslocamento: deslocamento, p_data: data,
    }).abortSignal(AbortSignal.timeout(8000));
    if (relatorio.error) return responder({ erro: "Não consegui carregar os dados. Tente atualizar." }, 503);
    return responder(relatorio.data);
  } catch { return responder({ erro: "Não consegui carregar os dados. Tente atualizar." }, 503); }
}
