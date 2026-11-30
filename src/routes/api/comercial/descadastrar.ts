import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { diagnosticarConfiguracaoGmailCrm } from "@/lib/oricse-crm-gmail-config.server";
import { verificarDescadastroCrm } from "@/lib/oricse-crm-campanha-descadastro.server";

const origem="https://oricse.com.br";
const headers={
  "Content-Type":"text/html; charset=utf-8",
  "Cache-Control":"no-store",
  "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex",
  "Content-Security-Policy":"default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
function pagina(titulo:string,mensagem:string,status=200,botao=false) {
  return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+titulo+'</title><main><h1>'+titulo+'</h1><p>'+mensagem+'</p>'+(botao?'<form method="post"><button type="submit">Confirmar descadastro</button></form>':'')+'</main></html>',{status,headers});
}
const invalida=()=>pagina("Link indisponível","Use o link de descadastro da mensagem que recebeu.",400);
function segredoAtual() {return diagnosticarConfiguracaoGmailCrm().config?.chaveCifrar;}

export const Route=createFileRoute("/api/comercial/descadastrar")({server:{handlers:{
  GET:async ({request})=>{
    const url=new URL(request.url);
    const segredo=segredoAtual();
    if(url.origin!==origem || !segredo) return invalida();
    const dados=await verificarDescadastroCrm(url.searchParams.get("token")??"",segredo).catch(()=>null);
    if(!dados)return invalida();
    return pagina("Descadastrar de campanhas","Confirme se não quiser receber novos e-mails comerciais do Oricse.",200,true);
  },
  POST:async ({request})=>{
    const url=new URL(request.url);
    const segredo=segredoAtual();
    if(url.origin!==origem || request.headers.get("origin")!==origem || !segredo) return invalida();
    const dados=await verificarDescadastroCrm(url.searchParams.get("token")??"",segredo).catch(()=>null);
    if(!dados)return invalida();
    const {error}=await supabaseAdmin.rpc("oricse_crm_campanha_descadastrar",{p_campanha:dados.campanha,p_contato:dados.contato});
    if(error)return pagina("Tente novamente","Não foi possível confirmar seu descadastro. Tente novamente pelo mesmo link.",503);
    return pagina("Descadastro confirmado","Você não receberá novas campanhas comerciais do Oricse por e-mail.");
  },
}}});
