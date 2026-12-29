import { createFileRoute } from "@tanstack/react-router";
import { A1_VERIFICACAO_CATEGORIA, formatoIdA1, formatoCodigoA1, urlVerificacaoA1, autorizarConsultaA1, abrirPdfVerificacaoA1 } from "@/lib/icp-brasil-verificacao";

const headers={
  "Cache-Control":"private, no-store, max-age=0",
  "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex, nofollow, noarchive",
};
function falha(status:401|404){
  return new Response(status===401?"Código de verificação incorreto.":"Documento indisponível ou prazo de verificação encerrado.",{status,headers:{...headers,"Content-Type":"text/plain; charset=utf-8"}});
}
function pagina(id:string){
  if(!formatoIdA1.test(id))return falha(404);
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verificar assinatura A1 | ORICSE</title>
<style>body{font:16px system-ui;color:#183b30;background:#f1f5ef;max-width:520px;padding:24px;margin:8vh auto}main{background:white;border:1px solid #c6d5cc;border-radius:18px;padding:24px}label,input,button{display:block;box-sizing:border-box;width:100%}input,button{padding:13px;border-radius:8px;border:1px solid #94a89e;margin:8px 0 16px;font:inherit}button{background:#214c3d;color:white;font-weight:600}a{color:#214c3d}small{color:#52645c}</style>
<main><h1>Verificar assinatura digital</h1><p>Digite o código impresso no documento para baixar a cópia assinada.</p>
<form method="post"><label for="codigo">Código de verificação</label><input id="codigo" name="codigo" type="text" maxlength="32" minlength="32" autocomplete="off" required autocapitalize="characters"><button type="submit">Abrir PDF assinado</button></form>
<p>Confira a autenticidade e a integridade no serviço oficial <a href="https://validar.iti.gov.br/" target="_blank" rel="noreferrer">VALIDAR do ITI</a>.</p><small>O acesso pelo código segue o prazo indicado no PDF. Esse prazo não altera a validade legal do documento. Guarde o PDF original assinado, que pode ser enviado diretamente ao VALIDAR para conferência pelo ITI.</small></main></html>`,{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}});
}
async function consulta(id:string,codigo:string,manifesto:boolean){
  if(!formatoIdA1.test(id))return falha(404);
  if(!formatoCodigoA1.test(codigo))return falha(401);
  try{
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {data,error}=await supabaseAdmin.from("drive_arquivos")
      .select("id,categoria,entidade_tipo,visibilidade,mime_type,tamanho_bytes,drive_file_id,metadata").eq("id",id)
      .eq("categoria",A1_VERIFICACAO_CATEGORIA).eq("entidade_tipo","profissional").eq("visibilidade","interno").maybeSingle();
    if(error)return falha(404);
    const acesso=await autorizarConsultaA1(data,id,codigo);
    if(acesso.status!==200)return falha(acesso.status);
    if(manifesto){
      const href=new URL(urlVerificacaoA1(id));
      href.searchParams.set("download","1");href.searchParams.set("_secretCode",codigo);
      return new Response(JSON.stringify({version:"1.0.0",prescription:{signatureFiles:[{url:href.toString()}]}}),{headers:{...headers,"Content-Type":"application/validador-iti+json; charset=utf-8"}});
    }
    const {driveAccessToken,driveFetch}=await import("@/lib/drive-kv.server");
    const token=await driveAccessToken("https://www.googleapis.com/auth/drive.readonly");
    const resposta=await driveFetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(acesso.driveFileId)}?alt=media`);
    const leitor=resposta.body?.getReader();if(!leitor)return falha(404);
    const envelope=new Uint8Array(acesso.tamanho+28);let lidos=0;
    try{
      for(;;){const parte=await leitor.read();if(parte.done)break;
        if(lidos+parte.value.length>envelope.length){await leitor.cancel();return falha(404);}
        envelope.set(parte.value,lidos);lidos+=parte.value.length;}
    }finally{await leitor.cancel().catch(()=>{});}
    if(lidos!==envelope.length)return falha(404);
    const pdf=await abrirPdfVerificacaoA1(envelope,{id,codigo},acesso.sha,acesso.tamanho);
    return new Response(Uint8Array.from(pdf).buffer,{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":'inline; filename="documento-assinado-A1.pdf"',"Content-Security-Policy":"frame-ancestors 'none'"}});
  }catch{return falha(404);}
}
async function get(request:Request,id:string){
  const query=new URL(request.url).searchParams;
  if(!query.size)return pagina(id);
  if(query.size!==2||query.getAll("_secretCode").length!==1)return falha(404);
  const codigo=(query.get("_secretCode")??"").trim().toUpperCase();
  if(query.get("_format")==="application/validador-iti+json")return consulta(id,codigo,true);
  if(query.get("download")==="1")return consulta(id,codigo,false);
  return falha(404);
}
async function post(request:Request,id:string){
  if(!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))return falha(404);
  const leitor=request.body?.getReader();if(!leitor)return falha(404);
  let bytes=0,form="";const dec=new TextDecoder();
  try{for(;;){const p=await leitor.read();if(p.done)break;bytes+=p.value.byteLength;
      if(bytes>128){await leitor.cancel();return falha(404);}form+=dec.decode(p.value,{stream:true});}form+=dec.decode();}
  catch{return falha(404);}
  const params=new URLSearchParams(form);
  if(params.size!==1||params.getAll("codigo").length!==1)return falha(404);
  return consulta(id,(params.get("codigo")??"").trim().toUpperCase(),false);
}
export const Route=createFileRoute("/verificar-a1/$id")({server:{handlers:{
  GET:({request,params})=>get(request,params.id),
  POST:({request,params})=>post(request,params.id),
}}});
