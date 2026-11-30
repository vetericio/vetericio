import { createFileRoute } from "@tanstack/react-router";
import { COOKIE_GMAIL_CRM, ORIGEM_GMAIL_CRM, exigirAdminGmailCrm, vinculoGmailCrm } from "@/lib/oricse-crm-gmail-runtime.server";

export const Route = createFileRoute("/api/admin/crm-gmail/iniciar")({
  server:{handlers:{POST:async ({request})=>{
    const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
    if(new URL(request.url).origin!==ORIGEM_GMAIL_CRM || request.headers.get("origin")!==ORIGEM_GMAIL_CRM) {
      return Response.json({erro:"origem"},{status:403,headers});
    }
    const authorization=request.headers.get("authorization")??"";
    if(!/^Bearer [A-Za-z0-9._-]{20,4096}$/.test(authorization)) return Response.json({erro:"sessao"},{status:401,headers});
    let admin: string;
    try { admin=await exigirAdminGmailCrm(authorization.slice(7)); }
    catch { return Response.json({erro:"sessao"},{status:403,headers}); }
    const modo = new URL(request.url).searchParams.get("modo");
    if(modo!==null && modo!=="campanhas" && modo!=="leitura" && modo!=="campanhas_agenda") return Response.json({erro:"modo"},{status:400,headers});
    try {
      const {url,browserState}=await vinculoGmailCrm().iniciar(admin,modo??"leitura");
      // Emite Set-Cookie diretamente da rota HTTP, sem depender da serialização
      // de uma função remota. __Host protege a sessão dos subdomínios.
      return Response.json({url},{headers:{...headers,
        "Set-Cookie":`${COOKIE_GMAIL_CRM}=${browserState}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax; Secure`,
      }});
    } catch { return Response.json({erro:"inicio"},{status:503,headers}); }
  }}},
});
