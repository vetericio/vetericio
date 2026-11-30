import { MARCADOR_GMAIL_CRM, verificarMarcadorComercial } from "./oricse-crm-gmail-metadata.server.ts";

const api = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
const idSeguro = /^[A-Za-z0-9_-]{1,128}(?![\s\S])/;
const emailSimples = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const tiposPermitidos: Readonly<Record<string, string>> = Object.freeze({
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
});
export const LIMITE_ANEXOS_CAMPANHA_GMAIL = 2 * 1024 * 1024;
const encoder = new TextEncoder();
const quebra = "\r\n";
const textoDescadastro = "Não receber mais email da Oricse";
const escapeHtml = (s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function urlRodape(valor: string) {
  const u=new URL(valor),t=u.searchParams.get("token");
  if (u.origin!=="https://oricse.com.br" || u.username || u.password || u.pathname!=="/api/comercial/descadastrar" || u.hash ||
      !t || !/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{119}(?![\s\S])/.test(t) || u.search!=="?token="+t) {
    throw new Error("Link de descadastro inválido.");
  }
  return u.href;
}

export type AnexoCampanhaGmail = { nome: string; tipo: string; dados: Uint8Array };
export type EmailCampanhaGmail = {
  remetente: string;
  destinatario: string;
  assunto: string;
  corpo: string;
  assinatura?: string;
  linkDescadastro?: string;
  anexos?: readonly AnexoCampanhaGmail[];
};
export type ResultadoEnvioCampanhaGmail =
  | { tipo: "enviado"; mensagemId: string; conversaId: string }
  | { tipo: "temporario"; motivo: "limite"; tentarAposSegundos: number }
  | { tipo: "recusado"; motivo: "dados" | "autorizacao" | "politica" }
  | { tipo: "incerto"; motivo: "rede" | "resposta" };

type ResultadoMarcador = { tipo: "marcado" } | { tipo: "sem_marcador" } | { tipo: "nao_marcado" };
type Requisicao = typeof fetch;
const fetchDireto: Requisicao = (url, init) => globalThis.fetch(url, init);

function emailValido(e: string) {
  return e.length <= 254 && e.slice(0, e.indexOf("@")).length <= 64 && !/\s/.test(e) && emailSimples.test(e);
}
function credencialValida(token: string) {
  return /^[A-Za-z0-9._~+/-]{1,4096}={0,2}(?![\s\S])/.test(token);
}
function b64(dados: Uint8Array) {
  // Chamadas curtas evitam exceder o limite de argumentos com anexos.
  let binario = "";
  for (let i = 0; i < dados.length; i += 8192) {
    binario += String.fromCharCode(...dados.subarray(i, i + 8192));
  }
  return btoa(binario);
}
function mime64(dados: Uint8Array) {
  return b64(dados).match(/.{1,76}/g)?.join(quebra) ?? "";
}
function codificarAssunto(assunto: string) {
  const partes: string[] = [];
  let atual = "";
  for (const caractere of assunto) {
    if (encoder.encode(atual + caractere).length > 42) {
      partes.push("=?UTF-8?B?" + b64(encoder.encode(atual)) + "?=");
      atual = "";
    }
    atual += caractere;
  }
  if (atual) partes.push("=?UTF-8?B?" + b64(encoder.encode(atual)) + "?=");
  return partes.join(quebra + " ");
}
function normalizarTexto(texto: string) {
  return texto.replace(/\r\n?|\n/g, quebra);
}
function assinaturaArquivoConfere(tipo: string, conteudo: Uint8Array) {
  const prefixo: Readonly<Record<string, readonly number[]>> = {
    "application/pdf": [37, 80, 68, 70, 45],
    "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
    "image/jpeg": [255, 216, 255],
  };
  const bytes = prefixo[tipo];
  return !!bytes && bytes.every((byte, i) => conteudo[i] === byte);
}
function montarMime(dados: EmailCampanhaGmail) {
  const { remetente, destinatario, assunto, corpo, assinatura = "", anexos = [] } = dados;
  if (!emailValido(remetente) || !emailValido(destinatario) ||
      !assunto.trim() || assunto.length > 180 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(assunto) ||
      !corpo.trim() || corpo.length > 50_000 || assinatura.length > 4_000 ||
      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(corpo + assinatura) ||
      anexos.length > 5) throw new Error("Dados de e-mail inválidos.");

  let tamanho = 0;
  const anexosMime = anexos.map((anexo) => {
    const { nome, tipo, dados: conteudo } = anexo;
    const extensao = /\.([a-z0-9]{2,5})$/i.exec(nome)?.[1]?.toLowerCase();
    if (!nome.trim() || nome.length > 80 || /[\p{Cc}\p{Zl}\p{Zp}/\\]/u.test(nome) ||
        !extensao || !Object.hasOwn(tiposPermitidos, extensao) || tiposPermitidos[extensao] !== tipo ||
        !(conteudo instanceof Uint8Array) || !assinaturaArquivoConfere(tipo, conteudo)) throw new Error("Anexo inválido.");
    tamanho += conteudo.byteLength;
    if (tamanho > LIMITE_ANEXOS_CAMPANHA_GMAIL) throw new Error("Anexos excedem o limite.");
    const reserva = nome.normalize("NFKD").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80);
    const utf8 = encodeURIComponent(nome).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
    return [
      "Content-Type: " + tipo,
      "Content-Transfer-Encoding: base64",
      'Content-Disposition: attachment; filename="' + reserva + '";',
      " filename*=UTF-8''" + utf8,
      "",
      mime64(conteudo),
    ].join(quebra);
  });
  const principal = corpo + (assinatura.trim() ? "\n\n" + assinatura : "");
  const rodape= dados.linkDescadastro ? urlRodape(dados.linkDescadastro) : null;
  const textoMime = [
    "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    mime64(encoder.encode(normalizarTexto(principal+(rodape?"\n\n"+textoDescadastro+": "+rodape:"")))),
  ].join(quebra);
  let corpoMime=textoMime;
  if (rodape) {
    const alt="oricse-alt-"+crypto.randomUUID();
    const html='<div style="font-family:Arial,sans-serif;white-space:pre-wrap">'+escapeHtml(principal)+'</div>'
       +'<p style="margin-top:24px"><a href="'+escapeHtml(rodape)+'">'+textoDescadastro+'</a></p>';
    corpoMime=[
      'Content-Type: multipart/alternative; boundary="'+alt+'"',"","--"+alt,textoMime,
      "--"+alt,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",
      mime64(encoder.encode(html)),"--"+alt+"--",
    ].join(quebra);
  }
  const cabecalhos = [
    "Date: " + new Date().toUTCString().replace(/GMT$/, "+0000"),
    "From: " + remetente, "To: " + destinatario, "Subject: " + codificarAssunto(assunto.trim()), "MIME-Version: 1.0",
  ];
  if (!anexosMime.length) return [...cabecalhos, corpoMime, ""].join(quebra);
  const divisoria = "oricse-" + crypto.randomUUID();
  return [
    ...cabecalhos, 'Content-Type: multipart/mixed; boundary="' + divisoria + '"', "",
    ...[corpoMime, ...anexosMime].flatMap((parte) => ["--" + divisoria, parte]), "--" + divisoria + "--", "",
  ].join(quebra);
}
function aguardarLimite(valor: string | null) {
  if (!valor) return 300;
  const segundos = /^\d{1,12}$/.test(valor) ? Number(valor) : Math.ceil((Date.parse(valor) - Date.now()) / 1000);
  return !Number.isFinite(segundos) ? 300 : Math.min(86400, Math.max(60, segundos));
}

export async function enviarEmailCampanhaGmail(
  token: string, dados: EmailCampanhaGmail, requisicao: Requisicao = fetchDireto,
): Promise<ResultadoEnvioCampanhaGmail> {
  if (!credencialValida(token)) return { tipo: "recusado", motivo: "autorizacao" };
  let raw: string;
  try {
    raw = b64(encoder.encode(montarMime(dados))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  } catch {
    return { tipo: "recusado", motivo: "dados" };
  }
  let resp: Response;
  try {
    resp = await requisicao(api + "/send?fields=id,threadId", {
      method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ raw }),
    });
  } catch {
    // Uma falha sem resposta pode acontecer depois da aceitação. Não reexecute o envio.
    return { tipo: "incerto", motivo: "rede" };
  }
  if (resp.status === 429 || resp.status === 403) {
    if (resp.status === 429) return { tipo: "temporario", motivo: "limite", tentarAposSegundos: aguardarLimite(resp.headers.get("retry-after")) };
    const d = await resp.json().catch(() => null) as { error?: { errors?: { reason?: string }[] } } | null;
    const erros = d?.error?.errors;
    if (Array.isArray(erros) && erros.some((e) => e?.reason === "rateLimitExceeded" || e?.reason === "userRateLimitExceeded")) {
      return { tipo: "temporario", motivo: "limite", tentarAposSegundos: aguardarLimite(resp.headers.get("retry-after")) };
    }
    return { tipo: "recusado", motivo: "politica" };
  }
  if (resp.status === 401) return { tipo: "recusado", motivo: "autorizacao" };
  if (resp.status === 400 || resp.status === 404 || resp.status === 413 || resp.status === 422) {
    return { tipo: "recusado", motivo: "dados" };
  }
  // 5xx, 408, redirecionamento e resposta inválida não comprovam que o Gmail não enviou.
  if (!resp.ok) return { tipo: "incerto", motivo: "resposta" };
  const out = await resp.json().catch(() => null) as { id?: unknown; threadId?: unknown } | null;
  if (typeof out?.id !== "string" || !idSeguro.test(out.id) ||
      typeof out.threadId !== "string" || !idSeguro.test(out.threadId)) return { tipo: "incerto", motivo: "resposta" };
  return { tipo: "enviado", mensagemId: out.id, conversaId: out.threadId };
}

export async function prepararMarcadorCampanhaGmail(token: string, requisicao: Requisicao=fetchDireto): Promise<string | null> {
  if(!credencialValida(token))return null;
  try {
    const existe=await verificarMarcadorComercial(token,requisicao);
    if(existe)return existe;
    const resp=await requisicao("https://gmail.googleapis.com/gmail/v1/users/me/labels?fields=id,name,type",{
      method:"POST",redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(8_000),
      headers:{authorization:"Bearer "+token,"content-type":"application/json"},
      body:JSON.stringify({name:MARCADOR_GMAIL_CRM,labelListVisibility:"labelShow",messageListVisibility:"show"}),
    });
    if(resp.status===409)return verificarMarcadorComercial(token,requisicao).catch(()=>null);
    if(!resp.ok)return null;
    const d=await resp.json() as {id?:unknown;name?:unknown;type?:unknown};
    return d.name===MARCADOR_GMAIL_CRM&&d.type==="user"&&typeof d.id==="string"&&/^Label_[0-9]+$/.test(d.id)?d.id:null;
  } catch {return null;}
}

export async function marcarEmailCampanhaGmail(
  token: string, mensagemId: string, requisicao: Requisicao = fetchDireto,
): Promise<ResultadoMarcador> {
  if (!credencialValida(token) || !idSeguro.test(mensagemId)) return { tipo: "nao_marcado" };
  try {
    const marcador = await verificarMarcadorComercial(token, requisicao);
    if (!marcador) return { tipo: "sem_marcador" };
    const resp = await requisicao(api + "/" + mensagemId + "/modify?fields=id,labelIds", {
      method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8_000),
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ addLabelIds: [marcador] }),
    });
    if (!resp.ok) return { tipo: "nao_marcado" };
    const d = await resp.json() as { id?: string; labelIds?: string[] };
    return d.id === mensagemId && Array.isArray(d.labelIds) && d.labelIds.includes(marcador)
      ? { tipo: "marcado" } : { tipo: "nao_marcado" };
  } catch {
    return { tipo: "nao_marcado" };
  }
}
