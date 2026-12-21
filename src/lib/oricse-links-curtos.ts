import { origemPublicaOricse } from "./oricse-visualizacoes";

/**
 * Caminhos curtos para a bio das redes sociais.
 *
 * O link visível fica curto e limpo, por exemplo oricse.com.br/ig, e o
 * rastreio vai escondido no redirecionamento para a página inicial. A
 * medição existente classifica a visita pela utm_source, sem guardar o
 * valor bruto, como já acontece com os links longos marcados.
 *
 * Só vale no domínio principal e no www. Em subdomínio de clínica o
 * caminho continua livre para a rota personalizada da clínica.
 */
export const FONTES_LINKS_CURTOS = {
  "/ig": "instagram",
  "/tt": "tiktok",
  "/x": "x",
  "/fb": "facebook",
} as const;

export function destinoLinkCurto(caminho: string, origem: string): string | null {
  if (!origemPublicaOricse(origem)) return null;
  const normalizado = caminho.length > 1 ? caminho.replace(/\/$/, "") : caminho;
  if (!Object.hasOwn(FONTES_LINKS_CURTOS, normalizado)) return null;
  const fonte = FONTES_LINKS_CURTOS[normalizado as keyof typeof FONTES_LINKS_CURTOS];
  const parametros = new URLSearchParams({
    utm_source: fonte,
    utm_medium: "bio",
    utm_campaign: "perfil_souoricse",
  });
  return `/?${parametros.toString()}`;
}
