import { REMETENTE_CAMPANHAS_ORICSE } from "./oricse-crm-remetente";
import { modoGmailCrmSalvo } from "./oricse-crm-gmail-oauth.server.ts";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { criarConexaoGmailCrm, obterAcessoGmailCrm, type CofreGmailCrm } from "./oricse-crm-gmail-conexao.server.ts";
import { acompanharConversasEtiquetadas } from "./oricse-crm-gmail-metadata.server.ts";
import { diagnosticarConfiguracaoGmailCrm } from "./oricse-crm-gmail-config.server.ts";

export const COOKIE_GMAIL_CRM = "__Host-oricse-crm-gmail-state";
export const ORIGEM_GMAIL_CRM = "https://oricse.com.br";

const configuracao = () => diagnosticarConfiguracaoGmailCrm().config;

async function papelAdmin(id: string) {
  const {data,error} = await supabaseAdmin.from("app_users").select("role").eq("user_id",id).maybeSingle();
  return !error && data?.role==="admin";
}

export async function exigirAdminGmailCrm(token: string) {
  const {data,error} = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user?.id || !await papelAdmin(data.user.id)) throw new Error("Acesso restrito ao Admin Geral.");
  return data.user.id;
}

const cofre: CofreGmailCrm = {
  async guardarDesafio(d) {
    const {error}=await supabaseAdmin.from("oricse_crm_gmail_desafios").upsert({
      hash:d.hash,admin_id:d.adminId,expira_em:new Date(d.expira).toISOString(),verifier_cifrado:d.verifierCifrado,modo:d.modo,
    },{onConflict:"admin_id"});
    if (error) throw new Error("Não foi possível preparar a autorização.");
  },
  async consumirDesafio(hash) {
    const {data,error}=await supabaseAdmin.from("oricse_crm_gmail_desafios").delete().eq("hash",hash)
      .select("hash,admin_id,expira_em,verifier_cifrado,modo").maybeSingle();
    if (error) throw new Error("Não foi possível confirmar a autorização.");
    if (!data) return null;
    return {hash:data.hash,adminId:data.admin_id,expira:Date.parse(data.expira_em),verifierCifrado:data.verifier_cifrado,modo:modoGmailCrmSalvo(data.modo)};
  },
  async guardarConexao(d) {
    const {error}=await supabaseAdmin.from("oricse_crm_gmail_conexao").upsert({
      principal:true,conta:d.conta,autorizado_por:d.autorizadoPor,refresh_cifrado:d.refreshCifrado,
      autorizado_em:new Date().toISOString(),modo:d.modo,
    },{onConflict:"principal"});
    if (error) throw new Error("A conexão não pôde ser salva.");
  },
};

export function vinculoGmailCrm() {
  const config = configuracao();
  if (!config) throw new Error("A conexão do Gmail ainda não foi configurada.");
  return criarConexaoGmailCrm(config,cofre,async (id)=>{
    const {data,error}=await supabaseAdmin.auth.admin.getUserById(id);
    return !error && data.user?.id===id && await papelAdmin(id);
  });
}

export async function lerStatusGmailCrm() {
  const {config,pendencias}=diagnosticarConfiguracaoGmailCrm();
  if (!config) return { configurado:false, autorizado:false, campanhas:false, agenda:false, pendencias };
  const {data,error}=await supabaseAdmin.from("oricse_crm_gmail_conexao").select("conta,modo")
    .eq("principal",true).maybeSingle();
  if (error) throw new Error("Não foi possível consultar a conexão.");
  return { configurado:true, autorizado:data?.conta===config.conta, campanhas:data?.conta===config.conta && (data?.modo==="campanhas" || data?.modo==="campanhas_agenda"), agenda:data?.conta===config.conta && data?.modo==="campanhas_agenda", pendencias:[] };
}

export async function acessoComercialGoogleCrm(exigirCampanhas = false) {
  const config=configuracao();
  if (!config) throw new Error("A conexão do Gmail ainda não foi configurada.");
  const {data,error}=await supabaseAdmin.from("oricse_crm_gmail_conexao")
    .select("refresh_cifrado,autorizado_por,modo").eq("principal",true).eq("conta",config.conta).maybeSingle();
  if(error || !data || !await papelAdmin(data.autorizado_por)) throw new Error("Reconecte o Gmail comercial.");
  const modo=modoGmailCrmSalvo(data.modo);
  if(exigirCampanhas && modo==="leitura") throw new Error("Autorize as campanhas no Gmail.");
  const acesso=await obterAcessoGmailCrm(config,data.refresh_cifrado,fetch,modo);
  if(acesso.novoRefreshCifrado){
    const {error: erroSalvar}=await supabaseAdmin.from("oricse_crm_gmail_conexao")
      .update({refresh_cifrado:acesso.novoRefreshCifrado}).eq("principal",true).eq("conta",config.conta)
      .eq("refresh_cifrado",data.refresh_cifrado);
    if(erroSalvar) throw new Error("Não foi possível atualizar a conexão.");
  }
  return {token:acesso.accessToken, conta:config.conta, modo};
}
export async function sincronizarConversasGmailCrm(pagina?: string) {
  const {token,conta}=await acessoComercialGoogleCrm();
  const r=await acompanharConversasEtiquetadas(token,conta,pagina,undefined,[REMETENTE_CAMPANHAS_ORICSE]);
  if(r.faltaMarcador || !r.resultados.size) return {faltaMarcador:r.faltaMarcador,proxima:r.proxima,atualizados:0};
  const {data:quantidade,error:erroStatus}=await supabaseAdmin.rpc("oricse_crm_gmail_aplicar_status",{
    p_linhas:[...r.resultados].map(([email,status])=>({email,status})),
  });
  if(erroStatus) throw new Error("Não foi possível atualizar os contatos.");
  return {faltaMarcador:false,proxima:r.proxima,atualizados:Number(quantidade)||0};
}
