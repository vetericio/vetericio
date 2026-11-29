import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { criarConexaoGmailCrm, obterAcessoGmailCrm, type CofreGmailCrm } from "./oricse-crm-gmail-conexao.server.ts";
import { acompanharConversasEtiquetadas } from "./oricse-crm-gmail-metadata.server.ts";

export const COOKIE_GMAIL_CRM = "__Secure-oricse-crm-gmail-state";
export const CAMINHO_GMAIL_CRM = "/api/admin/crm-gmail/callback";
export const ORIGEM_GMAIL_CRM = "https://oricse.com.br";

function configuracao() {
  const clientId = process.env["ORICSE_GMAIL_CRM_CLIENT_ID"]?.trim() ?? "";
  const clientSecret = process.env["ORICSE_GMAIL_CRM_CLIENT_SECRET"]?.trim() ?? "";
  const conta = process.env["ORICSE_GMAIL_CRM_CONTA"]?.trim().toLowerCase() ?? "";
  const chaveCifrar = process.env["ORICSE_GMAIL_CRM_CHAVE"]?.trim() ?? "";
  if (!clientId.endsWith(".apps.googleusercontent.com") || !clientSecret ||
      !/^[^@\s]+@gmail[.]com$/.test(conta) || !/^[A-Za-z0-9_-]{43}$/.test(chaveCifrar)) return null;
  return {clientId,clientSecret,conta,chaveCifrar};
}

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
      hash:d.hash,admin_id:d.adminId,expira_em:new Date(d.expira).toISOString(),verifier_cifrado:d.verifierCifrado,
    },{onConflict:"admin_id"});
    if (error) throw new Error("Não foi possível preparar a autorização.");
  },
  async consumirDesafio(hash) {
    const {data,error}=await supabaseAdmin.from("oricse_crm_gmail_desafios").delete().eq("hash",hash)
      .select("hash,admin_id,expira_em,verifier_cifrado").maybeSingle();
    if (error) throw new Error("Não foi possível confirmar a autorização.");
    if (!data) return null;
    return {hash:data.hash,adminId:data.admin_id,expira:Date.parse(data.expira_em),verifierCifrado:data.verifier_cifrado};
  },
  async guardarConexao(d) {
    const {error}=await supabaseAdmin.from("oricse_crm_gmail_conexao").upsert({
      principal:true,conta:d.conta,autorizado_por:d.autorizadoPor,refresh_cifrado:d.refreshCifrado,
      autorizado_em:new Date().toISOString(),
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
  const config=configuracao();
  if (!config) return { configurado:false, autorizado:false };
  const {data,error}=await supabaseAdmin.from("oricse_crm_gmail_conexao").select("conta")
    .eq("principal",true).maybeSingle();
  if (error) throw new Error("Não foi possível consultar a conexão.");
  return { configurado:true, autorizado:data?.conta===config.conta };
}

export async function sincronizarConversasGmailCrm(pagina?: string) {
  const config=configuracao();
  if (!config) throw new Error("A conexão do Gmail ainda não foi configurada.");
  const {data,error}=await supabaseAdmin.from("oricse_crm_gmail_conexao")
    .select("refresh_cifrado,autorizado_por").eq("principal",true).eq("conta",config.conta).maybeSingle();
  if(error || !data || !await papelAdmin(data.autorizado_por)) throw new Error("Reconecte o Gmail comercial.");
  const acesso=await obterAcessoGmailCrm(config,data.refresh_cifrado);
  if(acesso.novoRefreshCifrado){
    const {error: erroSalvar}=await supabaseAdmin.from("oricse_crm_gmail_conexao")
      .update({refresh_cifrado:acesso.novoRefreshCifrado}).eq("principal",true).eq("conta",config.conta)
      .eq("refresh_cifrado",data.refresh_cifrado);
    if(erroSalvar) throw new Error("Não foi possível atualizar a conexão.");
  }
  const r=await acompanharConversasEtiquetadas(acesso.accessToken,config.conta,pagina);
  if(r.faltaMarcador || !r.resultados.size) return {faltaMarcador:r.faltaMarcador,proxima:r.proxima,atualizados:0};
  const {data:quantidade,error:erroStatus}=await supabaseAdmin.rpc("oricse_crm_gmail_aplicar_status",{
    p_linhas:[...r.resultados].map(([email,status])=>({email,status})),
  });
  if(erroStatus) throw new Error("Não foi possível atualizar os contatos.");
  return {faltaMarcador:false,proxima:r.proxima,atualizados:Number(quantidade)||0};
}
