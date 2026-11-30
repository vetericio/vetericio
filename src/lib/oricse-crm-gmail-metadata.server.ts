/** Operações de leitura isoladas. Nunca solicite corpo, anexos, busca geral ou envio. */
const api = "https://gmail.googleapis.com/gmail/v1/users/me/";
export const ESCOPO_GMAIL_CRM = "https://www.googleapis.com/auth/gmail.metadata";
export const MARCADOR_GMAIL_CRM = "Oricse CRM";
const camposCabecalho = ["From", "To", "Message-ID", "In-Reply-To", "References", "Auto-Submitted",
  "Precedence", "X-Autoreply", "X-Autorespond", "Return-Path", "Content-Type"] as const;
const idSeguro = /^[A-Za-z0-9_-]{1,128}$/;
type Mensagem = { id?: string; threadId?: string; labelIds?: string[]; internalDate?: string; payload?: {
  headers?: Array<{ name?: string; value?: string }>;
} };
type Conversa = { id?: string; messages?: Mensagem[] };
type Leitor = typeof fetch;

function endereco(valor: string): string | null {
  const limpo = valor.trim();
  const delimitado = limpo.match(/^[^<>@,;\r\n]*<([^<>\s]+)>$/);
  const email = (delimitado?.[1] ?? limpo).toLowerCase();
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

function cabecalho(mensagem: Mensagem, nome: string): string {
  const campos = mensagem.payload?.headers?.filter((h) => h.name?.toLowerCase() === nome.toLowerCase()) ?? [];
  return campos.length === 1 ? (campos[0].value ?? "").trim() : "";
}
function idCorreio(valor: string): string | null {
  return /^<[^<>\s]+@[^<>\s]+>$/.test(valor) && valor.length <= 300 ? valor : null;
}

export function identificarContatosGmail(
  conversa: Conversa, conta: string, etiqueta: string,
) {
  const encontrados = new Map<string, "enviado" | "respondido">();
  if (!conversa.id || !idSeguro.test(conversa.id)) return encontrados;
  for (const m of conversa.messages ?? []) {
    if (!m.id || !idSeguro.test(m.id) || !m.labelIds?.includes(etiqueta) ||
        !m.labelIds.includes("SENT") || m.labelIds.some((l)=>["DRAFT","TRASH","SPAM"].includes(l))) continue;
    const contato = endereco(cabecalho(m,"To"));
    if (!contato || encontrados.get(contato)==="respondido") continue;
    const status = detectarStatusGmail(conversa,{conta,contato,conversaId:conversa.id,mensagemEnviadaId:m.id});
    if (status) encontrados.set(contato,status);
  }
  return encontrados;
}

export function detectarStatusGmail(
  conversa: Conversa,
  vinculo: { conversaId: string; mensagemEnviadaId: string; conta: string; contato: string; remetentes?: readonly string[] },
): "enviado" | "respondido" | null {
  const conta = endereco(vinculo.conta);
  const contato = endereco(vinculo.contato);
  const remetentes = [conta, ...(vinculo.remetentes ?? []).map(endereco)];
  if (!conta || !contato || remetentes.includes(contato) || conversa.id !== vinculo.conversaId) return null;
  const mensagens = conversa.messages ?? [];
  const enviada = mensagens.find((item) => item.id === vinculo.mensagemEnviadaId);
  if (!enviada || enviada.threadId !== conversa.id || !enviada.labelIds?.includes("SENT") ||
      enviada.labelIds.includes("DRAFT") || !remetentes.includes(endereco(cabecalho(enviada, "From")) ?? "") ||
      endereco(cabecalho(enviada, "To")) !== contato) return null;
  const original = idCorreio(cabecalho(enviada, "Message-ID"));
  const data = Number(enviada.internalDate);
  if (!original || !Number.isSafeInteger(data) || data <= 0) return "enviado";
  for (const item of mensagens) {
    const ocorrencia = Number(item.internalDate);
    if (!item.id || item.id === enviada.id || item.threadId !== conversa.id ||
        !Number.isSafeInteger(ocorrencia) || ocorrencia <= data ||
        (item.labelIds ?? []).some((l) => ["SENT","DRAFT","SPAM","TRASH"].includes(l)) ||
        endereco(cabecalho(item,"From")) !== contato) continue;
    const automatico = (item.payload?.headers ?? []).some(({ name, value }) => {
      const v = (value ?? "").trim().toLowerCase();
      switch (name?.toLowerCase()) {
        case "auto-submitted": return Boolean(v) && v !== "no";
        case "precedence": return ["bulk","junk","list","auto_reply"].includes(v);
        case "x-autoreply": case "x-autorespond": return true;
        case "return-path": return v === "<>";
        case "content-type": return v.startsWith("multipart/report");
        default: return false;
      }
    });
    if (automatico) continue;
    const referencias = (cabecalho(item,"In-Reply-To") + " " + cabecalho(item,"References")).match(/<[^<>\s]+>/g);
    if (referencias?.includes(original)) return "respondido";
  }
  return "enviado";
}

async function ler<T>(end: URL, token: string, requisicao: Leitor): Promise<T> {
  const resp = await requisicao(end, { headers:{ authorization:`Bearer ${token}` }, redirect:"manual", cache:"no-store", signal:AbortSignal.timeout(8000) });
  if (resp.status === 404) throw new GmailRegistroAusente();
  if (!resp.ok) throw new Error(resp.status === 401 ? "Reconecte o Gmail comercial." : "Não foi possível consultar o Gmail comercial.");
  return resp.json() as Promise<T>;
}

class GmailRegistroAusente extends Error {}

export async function verificarMarcadorComercial(token: string, requisicao: Leitor = fetch) {
  const url = new URL("labels",api);
  url.searchParams.set("fields","labels(id,name,type)");
  const dados = await ler<{ labels?: Array<{id?:string; name?:string; type?:string}> }>(url,token,requisicao);
  const achados = dados.labels?.filter(l=>l.type==="user" && l.name===MARCADOR_GMAIL_CRM && /^Label_[0-9]+$/.test(l.id??""));
  return achados?.length===1 ? achados[0].id ?? null : null;
}

export async function verificarCaixaGmail(token: string, esperada: string, requisicao: Leitor = fetch) {
  const url = new URL("profile", api);
  url.searchParams.set("fields","emailAddress");
  const dado = await ler<{emailAddress?: string}>(url, token, requisicao);
  const conta = endereco(esperada);
  if (!conta || endereco(dado.emailAddress ?? "") !== conta) throw new Error("Autorize somente a conta comercial cadastrada.");
  return conta;
}

export async function listarConversasEscolhidasGmail(token: string, etiqueta: string, pagina?: string, requisicao: Leitor = fetch) {
  if (!/^Label_[0-9]+$/.test(etiqueta)) throw new Error("Selecione uma etiqueta comercial criada no Gmail.");
  const url = new URL("threads", api);
  url.searchParams.set("labelIds",etiqueta);
  url.searchParams.set("fields","threads(id),nextPageToken");
  url.searchParams.set("maxResults","25");
  if (pagina) url.searchParams.set("pageToken",pagina);
  return ler<{threads?: Array<{id:string}>;nextPageToken?:string}>(url,token,requisicao);
}

async function lerConversaGmail(token: string, conversaId: string, requisicao: Leitor) {
  if (!idSeguro.test(conversaId)) throw new Error("Conversa inválida.");
  const url = new URL(`threads/${conversaId}`,api);
  url.searchParams.set("format","metadata");
  url.searchParams.set("fields","id,messages(id,threadId,labelIds,internalDate,payload(headers(name,value)))");
  for (const h of camposCabecalho) url.searchParams.append("metadataHeaders",h);
  return ler<Conversa>(url,token,requisicao);
}

export async function acompanharConversaGmail(
  token: string, vinculo: Parameters<typeof detectarStatusGmail>[1], requisicao: Leitor = fetch,
) {
  if (!idSeguro.test(vinculo.mensagemEnviadaId)) throw new Error("Conversa inválida.");
  try {
    const conversa = await lerConversaGmail(token,vinculo.conversaId,requisicao);
    return detectarStatusGmail(conversa,vinculo);
  } catch (e) {
    if (e instanceof GmailRegistroAusente) return null;
    throw e;
  }
}

export async function acompanharConversasEtiquetadas(
  token: string, conta: string, pagina?: string, requisicao: Leitor = fetch, remetentes:readonly string[]=[],
) {
  const etiqueta = await verificarMarcadorComercial(token,requisicao);
  if (!etiqueta) return { faltaMarcador:true, resultados:new Map<string,"enviado"|"respondido">(), proxima:null };
  const {threads=[],nextPageToken} = await listarConversasEscolhidasGmail(token,etiqueta,pagina,requisicao);
  const resultados = new Map<string,"enviado"|"respondido">();
  const ids = [...new Set(threads.map(t=>t.id).filter(id=>typeof id==="string" && idSeguro.test(id)))].slice(0,25);
  for (let i=0;i<ids.length;i+=5) {
    const grupo=await Promise.all(ids.slice(i,i+5).map(async id=>{
      try {
        const conversa=await lerConversaGmail(token,id,requisicao);
        if(conversa.id!==id)return null;
        const estados=identificarContatosGmail(conversa,conta,etiqueta);
        for(const alias of new Set(remetentes)) {
          if(alias===conta)continue;
          for(const [contato,status] of identificarContatosGmail(conversa,alias,etiqueta)) {
            if(estados.get(contato)!=="respondido")estados.set(contato,status);
          }
        }
        return estados;
      } catch (e) { if (e instanceof GmailRegistroAusente) return null; throw e; }
    }));
    for(const r of grupo) for(const [contato,status] of r ?? []) {
      if (resultados.get(contato)!=="respondido") resultados.set(contato,status);
    }
  }
  return { faltaMarcador:false, resultados, proxima:nextPageToken ?? null };
}
