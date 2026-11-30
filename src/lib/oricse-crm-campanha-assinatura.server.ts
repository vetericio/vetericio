import { REMETENTE_CAMPANHAS_ORICSE } from "./oricse-crm-remetente.ts";
// A assinatura da configuração do Gmail é HTML, mas o CRM trabalha somente com texto.
export const LIMITE_ASSINATURA_CAMPANHA_GMAIL = 2_000;
const limiteResposta = 64 * 1024;
const limiteHtml = 24_000;
const api = "https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs/";
const email = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![\s\S])/;
type Fetch = typeof fetch;
type ResultadoAssinatura =
  | { tipo: "importada"; assinatura: string; truncada?: true }
  | { tipo: "sem_assinatura"; motivo?: "sem_texto" }
  | { tipo: "indisponivel"; motivo: "autorizacao" | "conta" | "rede" | "resposta" };
interface ElementoHtml {
  remove(): void;
  before(texto: string): void;
  after(texto: string): void;
  getAttribute(nome: string): string | null;
}
interface ReescritorHtml {
  on(seletor: string, handler: { element(e: ElementoHtml): void }): this;
  onDocument(handler: { text(t: { text: string }): void }): this;
  transform(resposta: Response): Response;
}

const entidades: Readonly<Record<string, string>> = Object.freeze({
  amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " ", ensp: " ", emsp: " ",
  aacute: "á", Aacute: "Á", agrave: "à", Agrave: "À", acirc: "â", Acirc: "Â", atilde: "ã", Atilde: "Ã",
  auml: "ä", Auml: "Ä", ccedil: "ç", Ccedil: "Ç",
  eacute: "é", Eacute: "É", ecirc: "ê", Ecirc: "Ê", egrave: "è", Egrave: "È", euml: "ë", Euml: "Ë",
  iacute: "í", Iacute: "Í", icirc: "î", Icirc: "Î", iuml: "ï", Iuml: "Ï",
  ntilde: "ñ", Ntilde: "Ñ", oacute: "ó", Oacute: "Ó", ograve: "ò", Ograve: "Ò", ocirc: "ô", Ocirc: "Ô",
  otilde: "õ", Otilde: "Õ", ouml: "ö", Ouml: "Ö", uacute: "ú", Uacute: "Ú", uuml: "ü", Uuml: "Ü",
  ordm: "º", ordf: "ª", deg: "°", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£",
  bull: "•", middot: "·", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
});
function decodificarEntidades(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/gi, (original, chave: string) => {
    if (chave[0] !== "#") return Object.hasOwn(entidades, chave) ? entidades[chave] : original;
    const valor = /^[xX]/.test(chave[1]) ? Number.parseInt(chave.slice(2), 16) : Number(chave.slice(1));
    return valor > 0 && valor <= 0x10ffff && !(valor >= 0xd800 && valor <= 0xdfff)
      ? String.fromCodePoint(valor) : "";
  });
}
export async function converterAssinaturaGmailParaTexto(html: string): Promise<string> {
  if (html.length > limiteHtml) throw new Error("Assinatura extensa demais.");
  if (!html.trim()) return "";
  const Reescritor = (globalThis as typeof globalThis & { HTMLRewriter?: new () => ReescritorHtml }).HTMLRewriter;
  if (!Reescritor) throw new Error("Parser HTML indisponível.");
  // Removemos nós completos primeiro. Os callbacks de texto de HTMLRewriter são
  // léxicos e poderiam observar conteúdo dentro de um nó retirado na mesma passagem.
  const visivel = new Reescritor()
    .on("script, style, template, svg, math, iframe, frame, object, head, title, noscript, [hidden], [aria-hidden=true]", {
      element(e) { e.remove(); },
    })
    .on("[style]", { element(e) {
      if (/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(e.getAttribute("style") ?? "")) e.remove();
    } })
    .on("br, hr", { element(e) { e.before("\n"); } })
    .on("p, div, li, tr, h1, h2, h3, h4, h5, h6, blockquote, address", { element(e) { e.before("\n"); e.after("\n"); } })
    .on("td, th", { element(e) { e.after(" "); } })
    .transform(new Response(html.replace(/[\r\n\t]+/g, " "), { headers: { "Content-Type": "text/html; charset=utf-8" } }));
  const partes: string[] = [];
  const texto = new Reescritor().onDocument({ text(t) { partes.push(t.text); } }).transform(visivel);
  await texto.text();
  // Somente texto visível; não preservamos src/href nem renderizamos marcação.
  return decodificarEntidades(partes.join(""))
    .replace(/[<>]/g, c => c === "<" ? "‹" : "›")
    .replace(/[\p{Cc}\p{Bidi_Control}\u200B\uFEFF]/gu, char => char === "\n" || char === "\t" ? char : "")
    .replace(/[\t\p{Zs}]+/gu, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n+/g, "\n")
    .trim();
}

async function lerRespostaLimitada(resposta: Response): Promise<unknown> {
  const esperado = resposta.headers.get("content-length");
  if (esperado && /^\d+$/.test(esperado) && Number(esperado) > limiteResposta) {
    void resposta.body?.cancel().catch(() => {});
    throw new Error("Resposta extensa demais.");
  }
  if (!resposta.body) return null;
  const leitor = resposta.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limiteResposta) throw new Error("Resposta extensa demais.");
      json += decoder.decode(value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } catch (e) {
    void leitor.cancel().catch(() => {});
    throw e;
  } finally {
    leitor.releaseLock();
  }
}

export async function confirmarRemetenteCampanhaGmail(
  token: string, requisicao: Fetch=(u,i)=>globalThis.fetch(u,i),
) {
  if (!/^[A-Za-z0-9._~+/-]{1,4096}={0,2}(?![\s\S])/.test(token)) return false;
  const url=new URL(api+encodeURIComponent(REMETENTE_CAMPANHAS_ORICSE));
  url.searchParams.set("fields","sendAsEmail,verificationStatus");
  try {
    const r=await requisicao(url,{method:"GET",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(8000),
      headers:{authorization:"Bearer "+token}});
    if(!r.ok)return false;
    const d=await lerRespostaLimitada(r) as {sendAsEmail?:unknown;verificationStatus?:unknown}|null;
    return typeof d?.sendAsEmail==="string" && d.sendAsEmail.toLowerCase()===REMETENTE_CAMPANHAS_ORICSE
      && d.verificationStatus==="accepted";
  } catch {return false;}
}

export async function importarAssinaturaCampanhaGmail(
  token: string, contaVerificada: string,
  requisicao: Fetch = (url, init) => globalThis.fetch(url, init), usarRemetenteCampanhas=false,
): Promise<ResultadoAssinatura> {
  if (!/^[A-Za-z0-9._~+/-]{1,4096}={0,2}(?![\s\S])/.test(token) ||
      contaVerificada.length > 254 || !email.test(contaVerificada)) {
    return { tipo: "indisponivel", motivo: "autorizacao" };
  }
  const conta = usarRemetenteCampanhas ? REMETENTE_CAMPANHAS_ORICSE : contaVerificada.toLowerCase();
  const url = new URL(api + encodeURIComponent(conta));
  url.searchParams.set("fields", usarRemetenteCampanhas ? "sendAsEmail,verificationStatus,signature" : "sendAsEmail,isPrimary,signature");
  try {
    const r = await requisicao(url, {
      method: "GET", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8_000),
      headers: { authorization: "Bearer " + token },
    });
    if (r.status === 401 || r.status === 403) return { tipo: "indisponivel", motivo: "autorizacao" };
    if (r.status === 404) return { tipo: "indisponivel", motivo: "conta" };
    if (r.status === 429 || r.status >= 500) return { tipo: "indisponivel", motivo: "rede" };
    if (!r.ok) return { tipo: "indisponivel", motivo: "resposta" };
    const dados = await lerRespostaLimitada(r) as { sendAsEmail?: unknown; isPrimary?: unknown; verificationStatus?:unknown; signature?: unknown } | null;
    if (typeof dados?.sendAsEmail !== "string" || dados.sendAsEmail.toLowerCase() !== conta || (usarRemetenteCampanhas ? dados.verificationStatus!=="accepted" : dados.isPrimary !== true)) {
      return { tipo: "indisponivel", motivo: "autorizacao" };
    }
    if (dados.signature == null || dados.signature === "") return { tipo: "sem_assinatura" };
    if (typeof dados.signature !== "string") return { tipo: "indisponivel", motivo: "resposta" };
    const texto = await converterAssinaturaGmailParaTexto(dados.signature);
    if (!texto) return { tipo: "sem_assinatura", motivo:"sem_texto" };
    if (texto.length <= LIMITE_ASSINATURA_CAMPANHA_GMAIL) return { tipo: "importada", assinatura: texto };
    const parcial = texto.slice(0, LIMITE_ASSINATURA_CAMPANHA_GMAIL).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
    return { tipo: "importada", assinatura: parcial, truncada: true };
  } catch {
    return { tipo: "indisponivel", motivo: "resposta" };
  }
}
