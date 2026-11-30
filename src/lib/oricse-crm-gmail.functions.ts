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

export const atualizarRespostasCampanhaOricse = createServerFn({method:"POST"})
  .validator((i:unknown)=>schema.extend({campanha:z.string().uuid(),depois:z.string().uuid().optional()}).parse(i))
  .handler(async ({data})=>{
    const {exigirAdminGmailCrm,acessoComercialGoogleCrm,ORIGEM_GMAIL_CRM}=await import("./oricse-crm-gmail-runtime.server");
    const req=getRequest();
    if (new URL(req.url).origin!==ORIGEM_GMAIL_CRM || req.headers.get("origin")!==ORIGEM_GMAIL_CRM)
      throw new Error("Abra o Admin Geral em oricse.com.br para conferir as respostas.");
    const autor=await exigirAdminGmailCrm(data.accessToken);
    setResponseHeader("Cache-Control","no-store");
    const {supabaseAdmin}=await import("../integrations/supabase/client.server");
    const {acompanharConversaGmail}=await import("./oricse-crm-gmail-metadata.server");
    const {REMETENTE_CAMPANHAS_ORICSE}=await import("./oricse-crm-remetente");
    const rpc=(nome:string,args:Record<string,unknown>)=>(supabaseAdmin as any).rpc(nome,args);
    const {data:linhas,error}=await rpc("oricse_crm_campanha_conversas",{p_campanha:data.campanha,p_autor:autor,p_depois:data.depois??null});
    if(error)throw new Error("Não foi possível consultar a campanha.");
    type Linha={contato_id:string;email:string;caixa:string;mensagem_id:string;conversa_id:string};
    const lote=(linhas??[]) as Linha[];
    if(!lote.length)return {total:0,conferidas:0,proxima:null as string|null};
    const {token,conta}=await acessoComercialGoogleCrm();
    if(lote.some(l=>l.caixa!==conta))throw new Error("Esta campanha está vinculada a outra caixa Gmail.");
    const respostas:Array<{contato_id:string;mensagem_id:string;conversa_id:string;respondido:boolean}>=[];
    for(let i=0;i<lote.length;i+=5){
      const grupo=await Promise.allSettled(lote.slice(i,i+5).map(async l=>{
        const estado=await acompanharConversaGmail(token,{conta,contato:l.email,
          conversaId:l.conversa_id,mensagemEnviadaId:l.mensagem_id,remetentes:[REMETENTE_CAMPANHAS_ORICSE]});
        if(estado)respostas.push({contato_id:l.contato_id,mensagem_id:l.mensagem_id,conversa_id:l.conversa_id,respondido:estado==="respondido"});
      }));
      if(grupo.every(v=>v.status==="rejected") && !respostas.length && i===0)
        throw new Error("O Gmail não abriu as conversas deste lote. Tente novamente mais tarde.");
    }
    const salvo=respostas.length?await rpc("oricse_crm_campanha_gravar_respostas",{p_campanha:data.campanha,p_autor:autor,p_dados:respostas}):null;
    if(salvo?.error)throw new Error("Não foi possível salvar as respostas verificadas.");
    return {total:lote.length,conferidas:Number(salvo?.data)||0,proxima:lote.length===15?lote.at(-1)!.contato_id:null};
  });
