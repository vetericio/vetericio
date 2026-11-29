import { createFileRoute } from "@tanstack/react-router";
import { CAMINHO_GMAIL_CRM, COOKIE_GMAIL_CRM, ORIGEM_GMAIL_CRM, vinculoGmailCrm } from "@/lib/oricse-crm-gmail-runtime.server";

export const Route = createFileRoute("/api/admin/crm-gmail/callback")({
  server: { handlers: { GET: async ({request}) => {
    const current = new URL(request.url);
    const voltar = (resultado: "autorizado"|"erro") => new Response(null,{status:303,headers:{
      Location: ORIGEM_GMAIL_CRM + "/admin?gmail-crm=" + resultado,
      "Cache-Control":"no-store",
      "Referrer-Policy":"no-referrer",
      "Set-Cookie": `${COOKIE_GMAIL_CRM}=; Path=${CAMINHO_GMAIL_CRM}; Max-Age=0; HttpOnly; SameSite=Lax; Secure`,
    }});
    if (current.origin!==ORIGEM_GMAIL_CRM || current.searchParams.has("error")) return voltar("erro");
    const state=current.searchParams.get("state");
    const code=current.searchParams.get("code");
    const matches=(request.headers.get("cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(COOKIE_GMAIL_CRM+"="));
    if (!state || !code || matches.length!==1) return voltar("erro");
    try {
      await vinculoGmailCrm().concluir({state,code,browserState:matches[0].slice(COOKIE_GMAIL_CRM.length+1)});
      return voltar("autorizado");
    } catch {
      // Não logar URL, cookies, códigos, respostas OAuth ou tokens.
      return voltar("erro");
    }
  } } },
});
