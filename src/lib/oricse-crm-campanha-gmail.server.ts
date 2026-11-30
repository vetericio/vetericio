import {lerMensagem,referenciasMensagem,exibirHtmlMensagem,exibirTextoMensagem} from "./oricse-crm-mensagem.ts";
import { MARCADOR_GMAIL_CRM, verificarMarcadorComercial } from "./oricse-crm-gmail-metadata.server.ts";
import { LIMITE_ARQUIVOS_CAMPANHA, LIMITE_IMAGENS_ASSINATURA,MAX_IMAGENS_CORPO,TIPOS_ANEXOS_CAMPANHA,tipoArquivoCampanhaConfere,nomeArquivoSeguro } from "./oricse-crm-campanha-arquivos.ts";

const api = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
const apiUpload = "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media&fields=id,threadId";
const idSeguro = /^[A-Za-z0-9_-]{1,128}(?![\s\S])/;
const emailSimples = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
// Limite de anexos de uma conta Gmail pessoal. O MIME codificado tem um teto separado.
export const LIMITE_ANEXOS_CAMPANHA_GMAIL = LIMITE_ARQUIVOS_CAMPANHA;
export const LIMITE_MIME_CAMPANHA_GMAIL = 36_700_160;
const limiteImagemAssinatura = 256 * 1024;
export const LIMITE_MIME_JSON_CAMPANHA_GMAIL = 2 * 1024 * 1024;
const fragmentoMimeBytes = 57 * 512; // 512 linhas inteiras de base64 sem padding intermediário.
const tiposImagemAssinatura: Readonly<Record<string, string>> = Object.freeze({
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
});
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
  assinaturaImagens?: readonly AnexoCampanhaGmail[];
  imagensCorpo?: readonly (AnexoCampanhaGmail&{id:string})[];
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
  const nativo = (dados as Uint8Array & { toBase64?(): string }).toBase64;
  if (nativo) return nativo.call(dados);
  // Chamadas curtas evitam exceder o limite de argumentos com anexos.
  let binario = "";
  for (let i = 0; i < dados.length; i += 8192) {
    binario += String.fromCharCode(...dados.subarray(i, i + 8192));
  }
  return btoa(binario);
}
function mime64(dados: Uint8Array) {
  return b64(dados).replace(/.{76}(?=.)/g, "$&" + quebra);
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
/** Strings são bordas/cabeçalhos pequenos; Uint8Array é codificado sob demanda. */
type PecaMime = string | Uint8Array;
function parteBase64(cabecalhos: string[], dados: Uint8Array): PecaMime[] {
  return [[...cabecalhos, "Content-Transfer-Encoding: base64", "", ""].join(quebra), dados];
}
function compostoMime(subtipo: "alternative" | "mixed" | "related", partes: PecaMime[][]): PecaMime[] {
  const prefixo = subtipo === "mixed" ? "oricse-" : subtipo === "alternative" ? "oricse-alt-" : "oricse-cid-";
  const borda = prefixo + crypto.randomUUID();
  const tipoRaiz = subtipo === "related" ? '; type="text/html"' : "";
  return [
    'Content-Type: multipart/' + subtipo + '; boundary="' + borda + '"' + tipoRaiz + quebra + quebra,
    ...partes.flatMap(parte => ["--" + borda + quebra, ...parte, quebra]),
    "--" + borda + "--",
  ];
}
function parteAnexo(anexo: AnexoCampanhaGmail, cid?: string, corpo=false): PecaMime[] {
  const { nome, tipo, dados } = anexo;
  const permitidos = cid ? (corpo?{...tiposImagemAssinatura,webp:"image/webp"}:tiposImagemAssinatura) : TIPOS_ANEXOS_CAMPANHA;
  const extensao = /\.([a-z0-9]{2,5})$/i.exec(nome)?.[1]?.toLowerCase();
  if (!nomeArquivoSeguro(nome) ||
      !extensao || !Object.hasOwn(permitidos, extensao) || permitidos[extensao] !== tipo ||
      !(dados instanceof Uint8Array) || !tipoArquivoCampanhaConfere(tipo, dados)) throw new Error("Anexo inválido.");
  const reserva = nome.normalize("NFKD").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80);
  const utf8 = encodeURIComponent(nome).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return parteBase64([
    "Content-Type: " + tipo,
    'Content-Disposition: ' + (cid ? "inline" : "attachment") + '; filename="' + reserva + '";' + quebra +
      " filename*=UTF-8''" + utf8,
    ...(cid ? ["Content-ID: <" + cid + ">"] : []),
  ], dados);
}
function montarMime(dados: EmailCampanhaGmail): PecaMime[] {
  const { remetente, destinatario, assunto, corpo, assinatura = "", anexos = [], assinaturaImagens = [], imagensCorpo=[] } = dados;
  if (!emailValido(remetente) || !emailValido(destinatario) ||
      !assunto.trim() || assunto.length > 180 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(assunto) ||
      !corpo.trim() || corpo.length > 50_000 || assinatura.length > 4_000 ||
      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(corpo + assinatura) ||
      !Array.isArray(anexos) || anexos.length > 5 || !Array.isArray(assinaturaImagens) || assinaturaImagens.length > 3 || !Array.isArray(imagensCorpo) || imagensCorpo.length>MAX_IMAGENS_CORPO)
    throw new Error("Dados de e-mail inválidos.");

  let total = 0;
  let totalAssinatura = 0;
  const anexosMime = anexos.map(anexo => {
    const parte = parteAnexo(anexo);
    total += anexo.dados.byteLength;
    if (total > LIMITE_ANEXOS_CAMPANHA_GMAIL) throw new Error("Anexos excedem o limite.");
    return parte;
  });
  const imagens = assinaturaImagens.map((imagem, i) => {
    const cid = "assinatura-" + i + "-" + crypto.randomUUID() + "@oricse.com.br";
    const parte = parteAnexo(imagem, cid);
    total += imagem.dados.byteLength;
    totalAssinatura += imagem.dados.byteLength;
    if (total > LIMITE_ANEXOS_CAMPANHA_GMAIL || imagem.dados.byteLength > limiteImagemAssinatura || totalAssinatura > LIMITE_IMAGENS_ASSINATURA)
      throw new Error("Imagens de assinatura excedem o limite.");
    return { cid, parte, nome: imagem.nome };
  });

  const nos=lerMensagem(corpo);
  const esperadas=nos?referenciasMensagem(nos):new Set<string>();
  const cidCorpo=new Map<string,{src:string;alt:string}>();
  const corpoMimeImagens=imagensCorpo.map((imagem)=>{
    if(!esperadas.delete(imagem.id))throw new Error("Imagem sem posição.");
    const cid="imagem-"+crypto.randomUUID()+"@oricse.com.br";
    const parte=parteAnexo(imagem,cid,true);
    total+=imagem.dados.byteLength;
    if(total>LIMITE_ANEXOS_CAMPANHA_GMAIL)throw new Error("Anexos excedem o limite.");
    cidCorpo.set(imagem.id,{src:"cid:"+cid,alt:imagem.nome});
    return parte;
  });
  if(esperadas.size)throw new Error("Imagem indisponível.");
  const corpoTexto=nos?exibirTextoMensagem(nos,id=>"[Imagem: "+cidCorpo.get(id)?.alt+"]"):corpo;
  if(!corpoTexto.trim())throw new Error("Mensagem vazia.");
  const principal = corpoTexto + (assinatura.trim() ? "\n\n" + assinatura : "");
  const rodape = dados.linkDescadastro ? urlRodape(dados.linkDescadastro) : null;
  const textoMime = parteBase64(["Content-Type: text/plain; charset=UTF-8"],
    encoder.encode(normalizarTexto(principal + (rodape ? "\n\n" + textoDescadastro + ": " + rodape : ""))));
  let corpoMime = textoMime;
  if (rodape || imagens.length || nos) {
    const html = (nos
      ? '<div style="font-family:Arial,sans-serif">' + exibirHtmlMensagem(nos,id=>cidCorpo.get(id)) + '</div>' +
        (assinatura.trim()?'<div style="font-family:Arial,sans-serif;white-space:pre-wrap;margin-top:16px">'+escapeHtml(assinatura)+'</div>':'')
      : '<div style="font-family:Arial,sans-serif;white-space:pre-wrap">' + escapeHtml(principal) + '</div>')
      + imagens.map(({ cid, nome }) => '<div><img src="cid:' + cid + '" alt="' + escapeHtml(nome) +
        '" style="max-width:100%;height:auto"></div>').join("")
      + (rodape ? '<p style="margin-top:24px"><a href="' + escapeHtml(rodape) + '">' + textoDescadastro + '</a></p>' : "");
    const htmlMime = parteBase64(["Content-Type: text/html; charset=UTF-8"], encoder.encode(html));
    const rel=[...corpoMimeImagens,...imagens.map(x=>x.parte)];
    const opcaoHtml = rel.length ? compostoMime("related", [htmlMime, ...rel]) : htmlMime;
    corpoMime = compostoMime("alternative", [textoMime, opcaoHtml]);
  }
  const cabecalhos = [
    "Date: " + new Date().toUTCString().replace(/GMT$/, "+0000"),
    "From: " + remetente, "To: " + destinatario, "Subject: " + codificarAssunto(assunto.trim()), "MIME-Version: 1.0", "",
  ].join(quebra);
  return [cabecalhos, ...(anexosMime.length ? compostoMime("mixed", [corpoMime, ...anexosMime]) : corpoMime), quebra];
}
function tamanhoMime(partes: PecaMime[]) {
  return partes.reduce((total, parte) => {
    if (typeof parte === "string") return total + encoder.encode(parte).byteLength;
    const digitos = 4 * Math.ceil(parte.byteLength / 3);
    return total + digitos + (digitos ? 2 * Math.floor((digitos - 1) / 76) : 0);
  }, 0);
}
function* fragmentosMime(partes: PecaMime[]): Generator<Uint8Array> {
  for (const parte of partes) {
    if (typeof parte === "string") {
      if (parte) yield encoder.encode(parte);
      continue;
    }
    for (let inicio = 0; inicio < parte.byteLength; inicio += fragmentoMimeBytes) {
      const fragmento = parte.subarray(inicio, inicio + fragmentoMimeBytes);
      yield encoder.encode((inicio ? quebra : "") + mime64(fragmento));
    }
  }
}
function fluxoMime(partes: PecaMime[]) {
  const fragmentos = fragmentosMime(partes);
  return new ReadableStream<Uint8Array>({
    pull(destino) {
      const atual = fragmentos.next();
      if (atual.done) destino.close();
      else destino.enqueue(atual.value);
    },
    cancel() { fragmentos.return(undefined); },
  });
}
async function lerJsonGmail(resp: Response): Promise<unknown> {
  const limite = 32 * 1024;
  if (!resp.body) return null;
  const leitor = resp.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let s = "";
  try {
    for (;;) {
      const valor = await leitor.read();
      if (valor.done) return JSON.parse(s + decoder.decode());
      bytes += valor.value.byteLength;
      if (bytes > limite) throw new Error("Resposta do Gmail extensa demais.");
      s += decoder.decode(valor.value, { stream: true });
    }
  } catch {
    void leitor.cancel().catch(() => {});
    return null;
  } finally {
    leitor.releaseLock();
  }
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
  let corpoHttp: string | ReadableStream<Uint8Array>;
  let media = false;
  try {
    const partes = montarMime(dados);
    const tamanho = tamanhoMime(partes);
    if (tamanho > LIMITE_MIME_CAMPANHA_GMAIL) throw new Error("MIME acima do limite do Gmail.");
    media = tamanho > LIMITE_MIME_JSON_CAMPANHA_GMAIL;
    if (media) corpoHttp = fluxoMime(partes);
    else {
      const mime = partes.map(parte => typeof parte === "string" ? parte : mime64(parte)).join("");
      const raw = b64(encoder.encode(mime)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      corpoHttp = JSON.stringify({ raw });
    }
  } catch {
    return { tipo: "recusado", motivo: "dados" };
  }
  let resp: Response;
  try {
    // A API do Gmail aceita transferência chunked no upload simples. Não há fallback;
    // depois que começamos a transmitir, uma falha não prova que o e-mail não foi aceito.
    const init: RequestInit & { duplex?: "half" } = {
      method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { authorization: "Bearer " + token, "content-type": media ? "message/rfc822" : "application/json" },
      body: corpoHttp, ...(media ? { duplex: "half" as const } : {}),
    };
    resp = await requisicao(media ? apiUpload : api + "/send?fields=id,threadId", init);
  } catch {
    // Uma falha sem resposta pode acontecer depois da aceitação. Não reexecute o envio.
    return { tipo: "incerto", motivo: "rede" };
  }
  if (resp.status === 429 || resp.status === 403) {
    if (resp.status === 429) return { tipo: "temporario", motivo: "limite", tentarAposSegundos: aguardarLimite(resp.headers.get("retry-after")) };
    const d = await lerJsonGmail(resp) as { error?: { errors?: { reason?: string }[] } } | null;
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
  const out = await lerJsonGmail(resp) as { id?: unknown; threadId?: unknown } | null;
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
