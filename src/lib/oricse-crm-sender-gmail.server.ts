import { supabaseAdmin } from "../integrations/supabase/client.server";
import { acessoComercialGoogleCrm } from "./oricse-crm-gmail-runtime.server";
import { diagnosticarConfiguracaoSenderCrm } from "./oricse-crm-sender-config.server";
import { identificarRespostaSender, type MetadadosRespostaSender } from "./oricse-crm-sender-respostas";

const admin = supabaseAdmin as any;
const api = "https://gmail.googleapis.com/gmail/v1/users/me/";
const cursor = "oricse_crm_sender_gmail_cursor";
const numero = /^[0-9]{1,30}$/;
const id = /^[A-Za-z0-9_-]{1,128}$/;

async function consultar<T>(caminho: string, token: string, parametros: Record<string,string> = {},
  cabecalhos: string[] = []): Promise<T> {
  const url = new URL(caminho, api);
  for (const [chave, valor] of Object.entries(parametros)) url.searchParams.set(chave, valor);
  for (const nome of cabecalhos) url.searchParams.append("metadataHeaders",nome);
  const resposta = await fetch(url, {headers:{authorization:`Bearer ${token}`}, redirect:"manual",
    cache:"no-store", signal:AbortSignal.timeout(8000)});
  if (resposta.status === 404) throw new Error("Histórico do Gmail expirou; a conferência precisa de recuperação antes de novos envios.");
  if (!resposta.ok) throw new Error("Não foi possível conferir as respostas no Gmail.");
  return resposta.json() as Promise<T>;
}

export async function executarRespostasSenderCrm() {
  if (!diagnosticarConfiguracaoSenderCrm().config) return;
  const {token, conta} = await acessoComercialGoogleCrm();
  const alias = diagnosticarConfiguracaoSenderCrm().config!.conta;
  let {data:estado,error} = await admin.from(cursor).select("conta,history_id").eq("principal",true).maybeSingle();
  if (error) throw new Error("Checkpoint de respostas indisponível.");
  if (!estado) {
    const perfil = await consultar<{emailAddress?:string;historyId?:string}>("profile",token,
      {fields:"emailAddress,historyId"});
    if (perfil.emailAddress?.toLowerCase()!==conta.toLowerCase() || !numero.test(perfil.historyId??""))
      throw new Error("A conta Gmail comercial não corresponde à autorizada.");
    const r = await admin.from(cursor).upsert({principal:true,conta,history_id:perfil.historyId},
      {onConflict:"principal",ignoreDuplicates:true});
    if (r.error) throw new Error("Não foi possível iniciar o checkpoint Gmail.");
    return;
  }
  if (estado.conta!==conta || !numero.test(estado.history_id)) throw new Error("Checkpoint Gmail inválido.");
  const anterior:string = estado.history_id;
  const historico = await consultar<{historyId?:string;nextPageToken?:string;
    history?:Array<{id?:string;messagesAdded?:Array<{message?:{id?:string}}>}>}>("history",token,
    {startHistoryId:anterior,historyTypes:"messageAdded",labelId:"INBOX",maxResults:"100",
      fields:"history(id,messagesAdded(message(id))),historyId,nextPageToken"});
  if (!numero.test(historico.historyId??"")) throw new Error("Histórico Gmail inválido.");
  const eventos = historico.history??[];
  if (!Array.isArray(eventos) || eventos.length>100 || eventos.some(e=>!numero.test(e.id??"")))
    throw new Error("Página de histórico Gmail inválida.");
  const vistos = new Set<string>();
  for (const evento of eventos) for (const adicao of evento.messagesAdded??[]) {
    const mensagem = adicao.message?.id;
    if (!mensagem || !id.test(mensagem)) throw new Error("Identificador de mensagem inválido.");
    if (vistos.has(mensagem)) continue;
    vistos.add(mensagem);
    const dados = await consultar<MetadadosRespostaSender>(`messages/${mensagem}`,token,
      {format:"metadata",fields:"id,labelIds,internalDate,payload(headers(name,value))"},
      ["From","To","Subject","In-Reply-To","Auto-Submitted","Precedence","X-Autoreply",
        "X-Autorespond","Return-Path","Content-Type"]);
    const candidata = identificarRespostaSender(dados,conta,alias);
    if (!candidata) continue;
    const {error:erroRegistro} = await admin.rpc("oricse_crm_sender_registrar_resposta",{
      p_campanha:candidata.campanha,p_email:candidata.email,p_assunto:candidata.assunto,
      p_mensagem_id:candidata.mensagemId,p_recebida_em:candidata.recebidaEm,
    });
    if (erroRegistro) throw new Error("Não foi possível registrar a resposta no CRM.");
  }
  const proximo = historico.nextPageToken ? eventos.at(-1)?.id : historico.historyId;
  if (!numero.test(proximo??"")) throw new Error("Checkpoint parcial Gmail inválido.");
  const {data:salvo,error:erroCheckpoint} = await admin.from(cursor)
    .update({history_id:proximo,atualizado_em:new Date().toISOString()})
    .eq("principal",true).eq("conta",conta).eq("history_id",anterior).select("principal").maybeSingle();
  if (erroCheckpoint || !salvo) throw new Error("Checkpoint Gmail mudou durante a conferência.");
  const {error:erroAplicar} = await admin.rpc("oricse_crm_sender_aplicar_respostas");
  if (erroAplicar) throw new Error("Não foi possível atualizar as respostas no CRM.");
}
