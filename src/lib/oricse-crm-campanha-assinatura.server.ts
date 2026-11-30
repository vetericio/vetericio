import { REMETENTE_CAMPANHAS_ORICSE } from "./oricse-crm-remetente.ts";
// A assinatura Gmail entra como texto visível e imagens binárias validadas; nenhum HTML/URL original sai daqui.
export const LIMITE_ASSINATURA_CAMPANHA_GMAIL = 2_000;
const limiteResposta = 64 * 1024;
const limiteHtml = 24_000;
const limiteRespostaComImagens = 768 * 1024;
const limiteImagem = 256 * 1024;
const limiteImagensTotal = 512 * 1024;
const limiteImagens = 3;
const imagemExtensao = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" } as const;
type TipoImagem = keyof typeof imagemExtensao;
export type ImagemAssinaturaCampanha = { nome: string; tipo: TipoImagem; base64: string };
type FonteImagem = { tipo: TipoImagem; base64: string } | { url: URL; downloadDrive: boolean };
const api = "https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs/";
const email = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![\s\S])/;
type Fetch = typeof fetch;
type ResultadoAssinatura =
  | {
      tipo: "importada";
      assinatura: string;
      truncada?: true;
      imagens?: ImagemAssinaturaCampanha[];
      imagensOmitidas?: number;
    }
  | { tipo: "sem_assinatura"; motivo?: "sem_texto"; imagensOmitidas?: number }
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
  amp: "&",
  apos: "'",
  quot: '"',
  lt: "<",
  gt: ">",
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  aacute: "á",
  Aacute: "Á",
  agrave: "à",
  Agrave: "À",
  acirc: "â",
  Acirc: "Â",
  atilde: "ã",
  Atilde: "Ã",
  auml: "ä",
  Auml: "Ä",
  ccedil: "ç",
  Ccedil: "Ç",
  eacute: "é",
  Eacute: "É",
  ecirc: "ê",
  Ecirc: "Ê",
  egrave: "è",
  Egrave: "È",
  euml: "ë",
  Euml: "Ë",
  iacute: "í",
  Iacute: "Í",
  icirc: "î",
  Icirc: "Î",
  iuml: "ï",
  Iuml: "Ï",
  ntilde: "ñ",
  Ntilde: "Ñ",
  oacute: "ó",
  Oacute: "Ó",
  ograve: "ò",
  Ograve: "Ò",
  ocirc: "ô",
  Ocirc: "Ô",
  otilde: "õ",
  Otilde: "Õ",
  ouml: "ö",
  Ouml: "Ö",
  uacute: "ú",
  Uacute: "Ú",
  uuml: "ü",
  Uuml: "Ü",
  ordm: "º",
  ordf: "ª",
  deg: "°",
  copy: "©",
  reg: "®",
  trade: "™",
  euro: "€",
  pound: "£",
  bull: "•",
  middot: "·",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
});
function decodificarEntidades(s: string): string {
  return s.replace(
    /&(#x[0-9a-f]{1,6}|#\d{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/gi,
    (original, chave: string) => {
      if (chave[0] !== "#") return Object.hasOwn(entidades, chave) ? entidades[chave] : original;
      const valor = /^[xX]/.test(chave[1])
        ? Number.parseInt(chave.slice(2), 16)
        : Number(chave.slice(1));
      return valor > 0 && valor <= 0x10ffff && !(valor >= 0xd800 && valor <= 0xdfff)
        ? String.fromCodePoint(valor)
        : "";
    },
  );
}

function imagemTipo(valor: string): valor is TipoImagem {
  return Object.hasOwn(imagemExtensao, valor);
}

const idDrive = /^[A-Za-z0-9_-]{10,180}$/;
const segmentoImagemGoogle = /^[A-Za-z0-9._=~-]{8,2200}$/;

/** A cópia se limita a destinos de imagem Google explícitos e nunca usa cookies/tokens. */
function fonteImagem(valor: string): FonteImagem | null {
  const src = decodificarEntidades(valor).trim();
  if (/^data:/i.test(src)) {
    const m = /^data:(image\/(?:png|jpeg|gif));base64,([A-Za-z0-9+/]*={0,2})$/i.exec(src);
    if (!m || !m[2] || m[2].length % 4 !== 0 || m[2].length > Math.ceil(limiteImagem / 3) * 4)
      return null;
    const tipo = m[1].toLowerCase();
    return imagemTipo(tipo) ? { tipo, base64: m[2] } : null;
  }
  if (src.length > 4096 || /\p{Cc}/u.test(src) || src.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  url.hash = ""; // O fragmento de proxy Gmail pode conter a URL externa original.

  if (/^ci[0-9]{1,2}\.googleusercontent\.com$/.test(url.hostname)) {
    const m = /^\/(?:proxy|mail-sig)\/([^/]+)$/.exec(url.pathname);
    return m && segmentoImagemGoogle.test(m[1]) && !url.search
      ? { url, downloadDrive: false }
      : null;
  }
  if (/^lh[3-6]\.googleusercontent\.com$/.test(url.hostname)) {
    const m = /^\/(?:d|docsz|mail-sig)\/([^/]+)$/.exec(url.pathname);
    if (!m || !segmentoImagemGoogle.test(m[1])) return null;
    for (const [chave, parametro] of url.searchParams) {
      if (chave !== "authuser" || !/^\d{1,2}$/.test(parametro)) return null;
    }
    // authuser é só uma seleção de sessão do navegador, nunca necessário para uma imagem pública.
    url.search = "";
    return { url, downloadDrive: false };
  }
  if (url.hostname === "drive.google.com" || url.hostname === "drive.usercontent.google.com") {
    const m =
      url.hostname === "drive.google.com" && /^\/file\/d\/([^/]+)\/view\/?$/.exec(url.pathname);
    const direto = url.hostname === "drive.usercontent.google.com" && url.pathname === "/download";
    const uc = url.hostname === "drive.google.com" && url.pathname === "/uc";
    if (!m && !direto && !uc) return null;
    const id = m ? m[1] : (url.searchParams.get("id") ?? "");
    if (!idDrive.test(id) || url.searchParams.getAll("id").length !== (m ? 0 : 1)) return null;
    for (const [chave, parametro] of url.searchParams) {
      if (
        chave === "id" ||
        (chave === "export" && /^(?:download|view)$/.test(parametro)) ||
        (m && chave === "usp" && /^(?:sharing|drive_link)$/.test(parametro))
      )
        continue;
      return null;
    }
    // Canoniza o download público a um endpoint fixo, sem seguir redirecionamentos nem chaves de acesso.
    const destino = new URL("https://drive.usercontent.google.com/download");
    destino.searchParams.set("id", id);
    destino.searchParams.set("export", "download");
    return { url: destino, downloadDrive: true };
  }
  return null;
}

function dimensoesSuficientes(largura: number, altura: number) {
  return (
    largura > 0 &&
    altura > 0 &&
    (largura > 1 || altura > 1) &&
    largura <= 4096 &&
    altura <= 4096 &&
    largura * altura <= 4_000_000
  );
}

function tipoPelosBytes(bytes: Uint8Array): TipoImagem | null {
  if (bytes.length < 14 || bytes.length > limiteImagem) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length >= 45 &&
    v.getUint32(0) === 0x89504e47 &&
    v.getUint32(4) === 0x0d0a1a0a &&
    v.getUint32(8) === 13 &&
    v.getUint32(12) === 0x49484452 &&
    v.getUint32(bytes.length - 12) === 0 &&
    v.getUint32(bytes.length - 8) === 0x49454e44
  ) {
    return dimensoesSuficientes(v.getUint32(16), v.getUint32(20)) ? "image/png" : null;
  }
  if (
    v.getUint32(0) === 0x47494638 &&
    (v.getUint16(4) === 0x3761 || v.getUint16(4) === 0x3961) &&
    bytes[bytes.length - 1] === 0x3b
  ) {
    return dimensoesSuficientes(v.getUint16(6, true), v.getUint16(8, true)) ? "image/gif" : null;
  }
  if (v.getUint16(0) !== 0xffd8 || v.getUint16(bytes.length - 2) !== 0xffd9) return null;
  // Um JPEG precisa ter Start Of Frame válido antes de Start Of Scan.
  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i++] !== 0xff) return null;
    while (i < bytes.length && bytes[i] === 0xff) i++;
    if (i + 2 >= bytes.length) return null;
    const marcador = bytes[i++];
    if (marcador < 0xc0 || marcador === 0xda || marcador === 0xd9 || marcador === 0xd8) return null;
    const tamanho = v.getUint16(i);
    if (tamanho < 2 || i + tamanho > bytes.length) return null;
    if (marcador >= 0xc0 && marcador <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marcador)) {
      return tamanho >= 8 && dimensoesSuficientes(v.getUint16(i + 5), v.getUint16(i + 3))
        ? "image/jpeg"
        : null;
    }
    i += tamanho;
  }
  return null;
}

async function lerImagemLimitada(r: Response): Promise<Uint8Array | null> {
  const tamanho = r.headers.get("content-length");
  if (tamanho && /^\d+$/.test(tamanho) && Number(tamanho) > limiteImagem) {
    void r.body?.cancel().catch(() => {});
    return null;
  }
  if (!r.body) return null;
  const leitor = r.body.getReader();
  const pedacos: Uint8Array[] = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      n += value.byteLength;
      if (n > limiteImagem) {
        void leitor.cancel().catch(() => {});
        return null;
      }
      pedacos.push(value);
    }
  } finally {
    leitor.releaseLock();
  }
  const imagem = new Uint8Array(n);
  let posicao = 0;
  for (const pedaco of pedacos) {
    imagem.set(pedaco, posicao);
    posicao += pedaco.byteLength;
  }
  return imagem;
}

function emBase64(bytes: Uint8Array) {
  const partes: string[] = [];
  // Evita limite de argumentos JS mesmo para logo de 256 KiB.
  for (let posicao = 0; posicao < bytes.length; posicao += 8192) {
    partes.push(String.fromCharCode(...bytes.subarray(posicao, posicao + 8192)));
  }
  return btoa(partes.join(""));
}

async function copiarImagem(fonte: FonteImagem, requisicao: Fetch) {
  try {
    if ("base64" in fonte) {
      const bytes = Uint8Array.from(atob(fonte.base64), (c) => c.charCodeAt(0));
      if (tipoPelosBytes(bytes) !== fonte.tipo || emBase64(bytes) !== fonte.base64) return null;
      return { tipo: fonte.tipo, base64: fonte.base64, tamanho: bytes.length };
    }
    const r = await requisicao(fonte.url, {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
      headers: { accept: "image/png,image/jpeg,image/gif,application/octet-stream;q=0.3" },
    });
    const declarado = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const binarioDrive = fonte.downloadDrive && declarado === "application/octet-stream";
    if (r.status !== 200 || r.redirected || (!imagemTipo(declarado) && !binarioDrive)) {
      void r.body?.cancel().catch(() => {});
      return null;
    }
    const bytes = await lerImagemLimitada(r);
    const tipo = bytes && tipoPelosBytes(bytes);
    return bytes && tipo && (binarioDrive || declarado === tipo)
      ? { tipo, base64: emBase64(bytes), tamanho: bytes.length }
      : null;
  } catch {
    return null;
  }
}

async function converterAssinaturaGmail(html: string, requisicao?: Fetch) {
  if (html.length > (requisicao ? limiteRespostaComImagens : limiteHtml))
    throw new Error("Assinatura extensa demais.");
  if (!html.trim())
    return { texto: "", imagens: [] as ImagemAssinaturaCampanha[], imagensOmitidas: 0 };
  const Reescritor = (globalThis as typeof globalThis & { HTMLRewriter?: new () => ReescritorHtml })
    .HTMLRewriter;
  if (!Reescritor) throw new Error("Parser HTML indisponível.");
  // Removemos os nós escondidos antes de interpretar texto ou descobrir fontes de imagem.
  const visivel = new Reescritor()
    .on(
      "script, style, template, svg, math, iframe, frame, object, head, title, noscript, [hidden], [aria-hidden=true]",
      {
        element(e) {
          e.remove();
        },
      },
    )
    .on("[style]", {
      element(e) {
        if (
          /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(
            e.getAttribute("style") ?? "",
          )
        )
          e.remove();
      },
    })
    .on("br, hr", {
      element(e) {
        e.before("\n");
      },
    })
    .on("p, div, li, tr, h1, h2, h3, h4, h5, h6, blockquote, address", {
      element(e) {
        e.before("\n");
        e.after("\n");
      },
    })
    .on("td, th", {
      element(e) {
        e.after(" ");
      },
    })
    .transform(
      new Response(html.replace(/[\r\n\t]+/g, " "), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
    );
  const partes: string[] = [];
  const fontes: FonteImagem[] = [];
  let imagensOmitidas = 0;
  const limpo = new Reescritor()
    .on("img", {
      element(e) {
        if (requisicao) {
          const pixel = e.getAttribute("width") === "1" && e.getAttribute("height") === "1";
          const fonte =
            !pixel && fontes.length < limiteImagens && fonteImagem(e.getAttribute("src") ?? "");
          if (fonte) fontes.push(fonte);
          else imagensOmitidas++;
        }
        e.remove();
      },
    })
    .onDocument({
      text(t) {
        partes.push(t.text);
      },
    })
    .transform(visivel);
  if ((await limpo.text()).length > limiteHtml) throw new Error("Assinatura extensa demais.");
  const texto = decodificarEntidades(partes.join(""))
    .replace(/[<>]/g, (c) => (c === "<" ? "‹" : "›"))
    .replace(/[\p{Cc}\p{Bidi_Control}\u200B\uFEFF]/gu, (char) =>
      char === "\n" || char === "\t" ? char : "",
    )
    .replace(/[\t\p{Zs}]+/gu, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n+/g, "\n")
    .trim();
  const imagens: ImagemAssinaturaCampanha[] = [];
  let bytes = 0;
  if (requisicao) {
    for (const imagem of await Promise.all(
      fontes.map((fonte) => copiarImagem(fonte, requisicao)),
    )) {
      if (!imagem || bytes + imagem.tamanho > limiteImagensTotal) {
        imagensOmitidas++;
        continue;
      }
      const { tipo, base64 } = imagem;
      bytes += imagem.tamanho;
      imagens.push({
        nome: `assinatura-${imagens.length + 1}.${imagemExtensao[tipo]}`,
        tipo,
        base64,
      });
    }
  }
  return { texto, imagens, imagensOmitidas };
}

export async function converterAssinaturaGmailParaTexto(html: string): Promise<string> {
  return (await converterAssinaturaGmail(html)).texto;
}

async function lerRespostaLimitada(resposta: Response, limite = limiteResposta): Promise<unknown> {
  const esperado = resposta.headers.get("content-length");
  if (esperado && /^\d+$/.test(esperado) && Number(esperado) > limite) {
    void resposta.body?.cancel().catch(() => {});
    throw new Error("Resposta extensa demais.");
  }
  if (!resposta.body) {
    if (esperado && Number(esperado) > 0) throw new Error("Resposta ausente.");
    return null;
  }
  const leitor = resposta.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limite) throw new Error("Resposta extensa demais.");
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
  token: string,
  requisicao: Fetch = (u, i) => globalThis.fetch(u, i),
) {
  if (!/^[A-Za-z0-9._~+/-]{1,4096}={0,2}(?![\s\S])/.test(token)) return false;
  const url = new URL(api + encodeURIComponent(REMETENTE_CAMPANHAS_ORICSE));
  url.searchParams.set("fields", "sendAsEmail,verificationStatus");
  try {
    const r = await requisicao(url, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { authorization: "Bearer " + token },
    });
    if (!r.ok) return false;
    const d = (await lerRespostaLimitada(r)) as {
      sendAsEmail?: unknown;
      verificationStatus?: unknown;
    } | null;
    return (
      typeof d?.sendAsEmail === "string" &&
      d.sendAsEmail.toLowerCase() === REMETENTE_CAMPANHAS_ORICSE &&
      d.verificationStatus === "accepted"
    );
  } catch {
    return false;
  }
}

export async function importarAssinaturaCampanhaGmail(
  token: string,
  contaVerificada: string,
  requisicao: Fetch = (url, init) => globalThis.fetch(url, init),
  usarRemetenteCampanhas = false,
): Promise<ResultadoAssinatura> {
  if (
    !/^[A-Za-z0-9._~+/-]{1,4096}={0,2}(?![\s\S])/.test(token) ||
    contaVerificada.length > 254 ||
    !email.test(contaVerificada)
  ) {
    return { tipo: "indisponivel", motivo: "autorizacao" };
  }
  const conta = usarRemetenteCampanhas ? REMETENTE_CAMPANHAS_ORICSE : contaVerificada.toLowerCase();
  const url = new URL(api + encodeURIComponent(conta));
  url.searchParams.set(
    "fields",
    usarRemetenteCampanhas
      ? "sendAsEmail,verificationStatus,signature"
      : "sendAsEmail,isPrimary,signature",
  );
  try {
    const r = await requisicao(url, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
      headers: { authorization: "Bearer " + token },
    });
    if (r.status === 401 || r.status === 403)
      return { tipo: "indisponivel", motivo: "autorizacao" };
    if (r.status === 404) return { tipo: "indisponivel", motivo: "conta" };
    if (r.status === 429 || r.status >= 500) return { tipo: "indisponivel", motivo: "rede" };
    if (!r.ok) return { tipo: "indisponivel", motivo: "resposta" };
    const dados = (await lerRespostaLimitada(r, limiteRespostaComImagens)) as {
      sendAsEmail?: unknown;
      isPrimary?: unknown;
      verificationStatus?: unknown;
      signature?: unknown;
    } | null;
    if (
      typeof dados?.sendAsEmail !== "string" ||
      dados.sendAsEmail.toLowerCase() !== conta ||
      (usarRemetenteCampanhas ? dados.verificationStatus !== "accepted" : dados.isPrimary !== true)
    ) {
      return { tipo: "indisponivel", motivo: "autorizacao" };
    }
    if (dados.signature == null || dados.signature === "") return { tipo: "sem_assinatura" };
    if (typeof dados.signature !== "string") return { tipo: "indisponivel", motivo: "resposta" };
    const { texto, imagens, imagensOmitidas } = await converterAssinaturaGmail(
      dados.signature,
      requisicao,
    );
    if (!texto && !imagens.length)
      return {
        tipo: "sem_assinatura",
        motivo: "sem_texto",
        ...(imagensOmitidas ? { imagensOmitidas } : {}),
      };
    const truncada = texto.length > LIMITE_ASSINATURA_CAMPANHA_GMAIL;
    const assinatura = truncada
      ? texto
          .slice(0, LIMITE_ASSINATURA_CAMPANHA_GMAIL)
          .replace(/[\uD800-\uDBFF]$/, "")
          .trimEnd()
      : texto;
    return {
      tipo: "importada",
      assinatura,
      ...(truncada ? { truncada: true } : {}),
      ...(imagens.length ? { imagens } : {}),
      ...(imagensOmitidas ? { imagensOmitidas } : {}),
    };
  } catch {
    return { tipo: "indisponivel", motivo: "resposta" };
  }
}
