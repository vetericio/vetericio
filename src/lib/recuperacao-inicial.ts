// Executado na cabeça do documento, antes dos recursos com hash e da hidratação.
// Somente entrada pública da plataforma. Não recarrega nem toca dados da sessão.
export const ORICSE_RECUPERACAO_INICIAL = `(() => {
  const hosts = ["oricse.com.br", "app.oricse.com.br", "oricse.vetericio.workers.dev"];
  const host = location.hostname.toLowerCase().replace(/^www\\./, "");
  if (!hosts.includes(host) || !["/", "/login", "/login/"].includes(location.pathname)) return;
  let falhaModulo = false;
  const folhasFalhas = new Set();
  let timer;
  function verificar() {
    const banner = document.getElementById("oricse-recuperacao-inicial");
    if (!banner) return;
    const ficouSemCss = [...folhasFalhas].some(link => link.isConnected);
    const semHidratacao = falhaModulo && document.documentElement.dataset.oricseAplicacaoPronta !== "1";
    const atual = new URL(location.href);
    if ((!ficouSemCss && !semHidratacao) || !["/", "/login", "/login/"].includes(atual.pathname)) { banner.hidden = true; return; }
    atual.searchParams.delete("oricse_build");
    atual.searchParams.delete("oricse_module_retry");
    atual.searchParams.delete("oricse_recovery");
    // Nunca converter códigos ou fragmentos de autenticação em parâmetros
    // de outra URL de navegação, que poderiam aparecer em logs.
    for (const chave of [...atual.searchParams.keys()]) {
      if (/token|senha|password|secret|^code$|^state$|credential/i.test(chave)) atual.searchParams.delete(chave);
    }
    if (/[=&]|token|senha|password|secret/i.test(atual.hash)) atual.hash = "";
    const destino = atual.pathname + atual.search + atual.hash;
    const link = banner.querySelector("a");
    if (link) link.href = "/atualizar.html?next=" + encodeURIComponent(destino);
    banner.hidden = false;
  }
  function agendar() {
    if (timer) return;
    timer = setTimeout(() => { timer = undefined; verificar(); }, 3000);
  }
  addEventListener("error", evento => {
    const alvo = evento.target;
    if (!(alvo instanceof HTMLScriptElement) && !(alvo instanceof HTMLLinkElement)) return;
    const endereco = alvo instanceof HTMLScriptElement ? alvo.src : alvo.href;
    if (!endereco) return;
    const url = new URL(endereco, location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith("/assets/")) return;
    if (alvo instanceof HTMLLinkElement && alvo.rel === "stylesheet") folhasFalhas.add(alvo);
    else if ((alvo instanceof HTMLScriptElement && alvo.type === "module") ||
             (alvo instanceof HTMLLinkElement && alvo.rel === "modulepreload")) falhaModulo = true;
    else return;
    agendar();
  }, true);
  addEventListener("load", evento => {
    if (evento.target instanceof HTMLLinkElement && evento.target.rel === "stylesheet") {
      folhasFalhas.delete(evento.target);
      if (folhasFalhas.size || document.getElementById("oricse-recuperacao-inicial")) verificar();
    }
  }, true);
  addEventListener("oricse:aplicacao-pronta", verificar);
  addEventListener("DOMContentLoaded", () => { if (falhaModulo || folhasFalhas.size) agendar(); }, { once: true });
})();`;
