import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
const schema = z.object({accessToken:z.string().min(20).max(4096)});

export const consultarStatusGmailCrm = createServerFn({method:"POST"})
  .validator((i:unknown)=>schema.parse(i)).handler(async ({data})=>{
    const {exigirAdminGmailCrm,lerStatusGmailCrm}=await import("./oricse-crm-gmail-runtime.server");
    await exigirAdminGmailCrm(data.accessToken);
    setResponseHeader("Cache-Control","no-store");
    const status=await lerStatusGmailCrm();
    if(!status.campanhas)return {...status,remetentePronto:false};
    const {acessoComercialGoogleCrm}=await import("./oricse-crm-gmail-runtime.server");
    const {confirmarRemetenteCampanhaGmail}=await import("./oricse-crm-campanha-assinatura.server");
    const remetentePronto=await acessoComercialGoogleCrm(true).then(c=>confirmarRemetenteCampanhaGmail(c.token)).catch(()=>false);
    return {...status,remetentePronto};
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

export const importarAssinaturaGoogleCrm = createServerFn({method:"POST"})
  .validator((i:unknown)=>schema.parse(i)).handler(async ({data})=>{
    const {exigirAdminGmailCrm,acessoComercialGoogleCrm,ORIGEM_GMAIL_CRM}
      =await import("./oricse-crm-gmail-runtime.server");
    const request=getRequest();
    if (new URL(request.url).origin!==ORIGEM_GMAIL_CRM || request.headers.get("origin")!==ORIGEM_GMAIL_CRM) {
      throw new Error("Abra o Admin Geral em oricse.com.br para importar.");
    }
    await exigirAdminGmailCrm(data.accessToken);
    setResponseHeader("Cache-Control","no-store");
    const {token,conta}=await acessoComercialGoogleCrm(true);
    const {importarAssinaturaCampanhaGmail}=await import("./oricse-crm-campanha-assinatura.server");
    return importarAssinaturaCampanhaGmail(token,conta,undefined,true);
  });
