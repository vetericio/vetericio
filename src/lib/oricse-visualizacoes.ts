export const ORIGEM_VITRINE_ORICSE = "https://oricse.com.br";
export const origemPublicaOricse = (origem: string) =>
  origem === ORIGEM_VITRINE_ORICSE || origem === "https://www.oricse.com.br";
export const FUSO_VISUALIZACOES = "America/Sao_Paulo";
export const ROTA_REGISTRAR_VISUALIZACAO = "/api/public/visualizacao-site";
export const ROTA_LER_VISUALIZACOES = "/api/admin/visualizacoes-site";

const PAGINAS = new Set([
  "/", "/solucoes", "/planos", "/demonstracao", "/solicitar-demonstracao",
  "/contratar", "/termos-de-uso", "/politica-de-privacidade",
]);
export const FONTES_VISUALIZACOES = [
  "Sem origem identificada", "Google", "Bing", "Instagram", "Facebook", "WhatsApp",
  "E-mail", "LinkedIn", "TikTok", "YouTube", "Campanha (outras)", "Outros sites",
] as const;
export type FonteVisualizacao = typeof FONTES_VISUALIZACOES[number];

export function paginaVitrine(caminho: string) {
  return PAGINAS.has(caminho === "/" ? caminho : caminho.replace(/\/$/, ""));
}
export function fonteValida(fonte: unknown): fonte is FonteVisualizacao {
  return typeof fonte === "string" && (FONTES_VISUALIZACOES as readonly string[]).includes(fonte);
}

export function classificarOrigem(consulta: string, referenciador: string): FonteVisualizacao {
  const params = new URLSearchParams(consulta);
  const utm = (params.get("utm_source") || "").toLowerCase().trim();
  const midia = (params.get("utm_medium") || "").toLowerCase().trim();
  const campanhas: Record<string, FonteVisualizacao> = {
    google: "Google", bing: "Bing", instagram: "Instagram", ig: "Instagram",
    facebook: "Facebook", fb: "Facebook", whatsapp: "WhatsApp", linkedin: "LinkedIn",
    tiktok: "TikTok", youtube: "YouTube", email: "E-mail", gmail: "E-mail", newsletter: "E-mail",
  };
  if (/^(email|e-mail|newsletter)$/.test(midia)) return "E-mail";
  if (Object.hasOwn(campanhas, utm)) return campanhas[utm]!;
  if (utm || midia || params.has("utm_campaign")) return "Campanha (outras)";
  try {
    const url = new URL(referenciador);
    if (!["https:", "http:"].includes(url.protocol)) return "Sem origem identificada";
    const host = url.hostname.toLowerCase();
    if (host === "oricse.com.br" || host.endsWith(".oricse.com.br")) return "Sem origem identificada";
    if (/(^|\.)google\.(com(\.[a-z]{2})?|[a-z]{2})$/.test(host)) {
      return host.startsWith("mail.") ? "E-mail" : "Google";
    }
    const dominios: Array<[string, FonteVisualizacao]> = [
      ["bing.com", "Bing"], ["instagram.com", "Instagram"], ["facebook.com", "Facebook"],
      ["fb.com", "Facebook"], ["wa.me", "WhatsApp"], ["whatsapp.com", "WhatsApp"],
      ["outlook.live.com", "E-mail"], ["linkedin.com", "LinkedIn"], ["tiktok.com", "TikTok"],
      ["youtube.com", "YouTube"], ["youtu.be", "YouTube"],
    ];
    return dominios.find(([d]) => host === d || host.endsWith("." + d))?.[1] ?? "Outros sites";
  } catch { return "Sem origem identificada"; }
}

export type IntervaloVisualizacoes = "mes" | "semana" | "dia" | "hora";
export type PontoVisualizacoes = { periodo: string; total: number };
export type RelatorioVisualizacoes = {
  inicio: string | null;
  atualizado: string;
  dataRelatorio: string;
  total: number;
  mes: number;
  semana: number;
  hoje: number;
  hora: number;
  melhorDia: (PontoVisualizacoes & { empates: number }) | null;
  piorDia: (PontoVisualizacoes & { empates: number }) | null;
  origem: { nome: string; total: number }[];
  cidades: { nome: string; total: number }[];
  serie: PontoVisualizacoes[];
  temAnteriores: boolean;
};
