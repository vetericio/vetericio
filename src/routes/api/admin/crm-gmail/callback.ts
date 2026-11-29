import { createFileRoute } from "@tanstack/react-router";
import { COOKIE_GMAIL_CRM, ORIGEM_GMAIL_CRM, vinculoGmailCrm } from "@/lib/oricse-crm-gmail-runtime.server";
import { ErroRetornoGmailCrm } from "@/lib/oricse-crm-gmail-conexao.server";
import { ErroTrocaGmailCrm, type EtapaTrocaGmailCrm } from "@/lib/oricse-crm-gmail-oauth.server";

type Etapa = "google" | "conta" | "sessao" | "navegador" | "resposta" | "validacao" | "salvar" | EtapaTrocaGmailCrm;

export const Route = createFileRoute("/api/admin/crm-gmail/callback")({
  server: { handlers: { GET: async ({request}) => {
    const current = new URL(request.url);
    const voltar = (resultado: "autorizado"|"erro", etapa?: Etapa) => new Response(null,{status:303,headers:{
      Location: ORIGEM_GMAIL_CRM + "/admin?gmail-crm=" + resultado + (etapa ? "&gmail-etapa=" + etapa : ""),
      "Cache-Control":"no-store",
      "Referrer-Policy":"no-referrer",
      "Set-Cookie": `${COOKIE_GMAIL_CRM}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure`,
    }});
    if (current.origin!==ORIGEM_GMAIL_CRM) return voltar("erro","resposta");
    if (current.searchParams.has("error")) return voltar("erro",current.searchParams.get("error")==="client_user_mismatch"?"conta":"google");
    const state=current.searchParams.get("state");
    const code=current.searchParams.get("code");
    const matches=(request.headers.get("cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(COOKIE_GMAIL_CRM+"="));
    if (!state || !code) return voltar("erro","resposta");
    if (matches.length!==1 || matches[0].slice(COOKIE_GMAIL_CRM.length+1)!==state) return voltar("erro","navegador");
    try {
      await vinculoGmailCrm().concluir({state,code,browserState:matches[0].slice(COOKIE_GMAIL_CRM.length+1)});
      return voltar("autorizado");
    } catch (erro) {
      // Não logar URL, cookies, códigos, respostas OAuth ou tokens.
      return voltar("erro",erro instanceof ErroRetornoGmailCrm || erro instanceof ErroTrocaGmailCrm ? erro.etapa : "validacao");
    }
  } } },
});
