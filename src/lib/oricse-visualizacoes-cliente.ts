import { classificarOrigem, ORIGEM_VITRINE_ORICSE, paginaVitrine, ROTA_REGISTRAR_VISUALIZACAO } from "./oricse-visualizacoes";

let ultimaPagina: string | null = null;
let origemDaEntrada: ReturnType<typeof classificarOrigem> | null = null;

export function registrarVistaDaVitrine(caminho: string) {
  if (window.location.origin !== ORIGEM_VITRINE_ORICSE) return;
  if (!paginaVitrine(caminho)) {
    ultimaPagina = null;
    origemDaEntrada = null;
    return;
  }
  const pagina = caminho === "/" ? caminho : caminho.replace(/\/$/, "");
  const enviar = () => {
    if (ultimaPagina === pagina || document.visibilityState !== "visible") return;
    if (navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
    if ((document as Document & { prerendering?: boolean }).prerendering) return;
    const params = new URLSearchParams(window.location.search);
    if (!origemDaEntrada || ["utm_source", "utm_medium", "utm_campaign"].some((campo) => params.has(campo))) {
      origemDaEntrada = classificarOrigem(window.location.search, document.referrer);
    }
    ultimaPagina = pagina;
    void fetch(ROTA_REGISTRAR_VISUALIZACAO, {
      method: "POST", keepalive: true, credentials: "omit", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pagina, fonte: origemDaEntrada }),
    }).catch(() => {});
  };
  const escutar = () => { if (document.visibilityState === "visible" && !(document as Document & { prerendering?: boolean }).prerendering) enviar(); };
  const timer = window.setTimeout(enviar, 0);
  document.addEventListener("visibilitychange", escutar);
  document.addEventListener("prerenderingchange", escutar);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", escutar);
    document.removeEventListener("prerenderingchange", escutar);
  };
}
