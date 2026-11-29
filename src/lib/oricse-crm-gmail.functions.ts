import { createServerFn } from "@tanstack/react-start";
import { getRequest, setCookie, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
const schema = z.object({accessToken:z.string().min(20).max(4096)});

export const consultarStatusGmailCrm = createServerFn({method:"POST"})
  .validator((i:unknown)=>schema.parse(i)).handler(async ({data})=>{
    const {exigirAdminGmailCrm,lerStatusGmailCrm}=await import("./oricse-crm-gmail-runtime.server");
    await exigirAdminGmailCrm(data.accessToken);
    setResponseHeader("Cache-Control","no-store");
    return lerStatusGmailCrm();
  });

export const iniciarAutorizacaoGmailCrm = createServerFn({method:"POST"})
  .validator((i:unknown)=>schema.parse(i)).handler(async ({data})=>{
    const {exigirAdminGmailCrm,vinculoGmailCrm,COOKIE_GMAIL_CRM,CAMINHO_GMAIL_CRM,ORIGEM_GMAIL_CRM}
      = await import("./oricse-crm-gmail-runtime.server");
    const request=getRequest();
    if (new URL(request.url).origin!==ORIGEM_GMAIL_CRM || request.headers.get("origin")!==ORIGEM_GMAIL_CRM) {
      throw new Error("Abra o Admin Geral em oricse.com.br antes de conectar.");
    }
    const admin=await exigirAdminGmailCrm(data.accessToken);
    const {url,browserState}=await vinculoGmailCrm().iniciar(admin);
    setCookie(COOKIE_GMAIL_CRM,browserState,{path:CAMINHO_GMAIL_CRM,httpOnly:true,sameSite:"lax",secure:true,maxAge:600});
    setResponseHeader("Cache-Control","no-store");
    return {url};
  });

export const atualizarStatusGmailCrm = createServerFn({method:"POST"})
  .validator((i:unknown)=>schema.extend({pagina:z.string().min(1).max(1024).optional()}).parse(i)).handler(async ({data})=>{
    const {exigirAdminGmailCrm,sincronizarConversasGmailCrm,ORIGEM_GMAIL_CRM}
      =await import("./oricse-crm-gmail-runtime.server");
    const request=getRequest();
    if (new URL(request.url).origin!==ORIGEM_GMAIL_CRM || request.headers.get("origin")!==ORIGEM_GMAIL_CRM) {
      throw new Error("Abra o Admin Geral em oricse.com.br para atualizar.");
    }
    await exigirAdminGmailCrm(data.accessToken);
    setResponseHeader("Cache-Control","no-store");
    return sincronizarConversasGmailCrm(data.pagina);
  });
