import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { AdminProgress } from "@/components/admin/AdminProgress";
import { supabaseBanco } from "@/integrations/supabase/client";
import { atualizarStatusGmailCrm, consultarStatusGmailCrm } from "@/lib/oricse-crm-gmail.functions";

const mensagensRetorno: Readonly<Record<string,string>> = {
  navegador:"O navegador não confirmou a sessão desta tentativa. Use a mesma janela em que abriu o CRM.",
  sessao:"A sessão da autorização venceu. Clique em Conectar Gmail para começar de novo.",
  conta:"O Google não confirmou a conta comercial. Escolha o Gmail configurado para o CRM.",
  google:"O Google não concluiu a autorização. A conexão não foi salva.",
  google_cliente:"O Google recusou a identificação do aplicativo. Confira se o ID e o segredo são do mesmo cliente do Google.",
  google_codigo:"O Google recusou o código de autorização ou o endereço de retorno. A conexão não foi salva.",
  google_escopo:"O Google não devolveu a permissão solicitada. A conexão não foi salva.",
  google_renovacao:"O Google não liberou a autorização contínua. A conexão não foi salva.",
  google_rede:"O Oricse não conseguiu falar com o Google nesta tentativa.",
  google_resposta:"O Google retornou uma resposta inesperada. A conexão não foi salva.",
  resposta:"O Google não devolveu uma autorização completa.",
  validacao:"O Oricse não conseguiu confirmar a caixa comercial pelo Google.",
  salvar:"O Oricse confirmou a conta, mas não conseguiu salvar a conexão.",
};

async function tokenAdmin() {
  const {data,error}=await supabaseBanco.auth.getSession();
  if(error || !data.session?.access_token) throw new Error("Entre novamente no Admin Geral.");
  return data.session.access_token;
}

export function CrmGmailConexao({aoAtualizar}:{aoAtualizar:()=>void}) {
  const searchStr=useLocation({select:location=>location.searchStr});
  const [status,setStatus]=useState<"carregando"|"indisponivel"|"pronto"|"autorizado"|"erro">("carregando");
  const [agenda,setAgenda]=useState(false);
  const [campanhas,setCampanhas]=useState(false);
  const [pendencias,setPendencias]=useState<Array<{campo:string;motivo:string}>>([]);
  const [abrindo,setAbrindo]=useState(false);
  const [falha,setFalha]=useState<string|null>(null);
  const [rever,setRever]=useState(0);
  const [foraDaOrigem,setForaDaOrigem]=useState(false);
  const [sincronizando,setSincronizando]=useState(false);
  const [sincronizacao,setSincronizacao]=useState("");
  const [pagina,setPagina]=useState<string>();
  const [progresso,setProgresso]=useState(0);
  useEffect(()=>{
    let ativo=true;
    setForaDaOrigem(location.origin!=="https://oricse.com.br");
    const retorno=new URLSearchParams(searchStr);
    const etapa=retorno.get("gmail-etapa") ?? "";
    setFalha(retorno.get("gmail-crm")==="erro"
      ? (Object.hasOwn(mensagensRetorno,etapa) ? mensagensRetorno[etapa] : "Não foi possível autorizar.")
      : null);
    void (async()=>{
      setStatus("carregando");
      try {
        const r=await consultarStatusGmailCrm({data:{accessToken:await tokenAdmin()}});
        if(ativo) {
          setPendencias(r.pendencias ?? []);
          setCampanhas(r.campanhas===true);
          setAgenda(r.agenda===true);
          setStatus(r.autorizado?"autorizado":r.configurado?"pronto":"indisponivel");
        }
      } catch { if(ativo) setStatus("erro"); }
    })();
    return ()=>{ativo=false;};
  },[rever,searchStr]);

  async function conectar(modo: "leitura" | "campanhas" | "campanhas_agenda" = "leitura") {
    if (abrindo || sincronizando || !["pronto","autorizado"].includes(status) || foraDaOrigem) return;
    setAbrindo(true);setFalha(null);
    try {
      const resp=await fetch("/api/admin/crm-gmail/iniciar?modo="+modo,{
        method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
        headers:{authorization:`Bearer ${await tokenAdmin()}`},
      });
      if(!resp.ok) throw new Error("Início da autorização indisponível.");
      const r=await resp.json() as {url:string};
      const u=new URL(r.url);
      if (u.origin!=="https://accounts.google.com" || u.pathname!=="/o/oauth2/v2/auth") throw new Error("Destino inválido.");
      location.assign(u.toString());
    } catch { setFalha("Não foi possível abrir a autorização do Google.");setAbrindo(false); }
  }

  async function sincronizar(continuar=false) {
    if(sincronizando || abrindo || status!=="autorizado" || foraDaOrigem) return;
    setSincronizando(true);setSincronizacao("");setProgresso(0);setPagina(undefined);
    let cursor=continuar?pagina:undefined;
    let atualizados=0;
    try {
      const accessToken=await tokenAdmin();
      for(let n=0;n<4;n++){
        const r=await atualizarStatusGmailCrm({data:{accessToken,pagina:cursor}});
        if(r.faltaMarcador){
          setSincronizacao("Crie o marcador Oricse CRM no Gmail e aplique-o às conversas que quer acompanhar.");
          return;
        }
        atualizados+=r.atualizados; cursor=r.proxima??undefined;
        setProgresso(n+1);
        if(!cursor) break;
      }
      setPagina(cursor);
      setSincronizacao(atualizados===1 ? "1 contato atualizado." : `${atualizados} contatos atualizados.`);
    } catch {
      setPagina(cursor);
      setSincronizacao(atualizados
        ? `${atualizados} contatos atualizados antes da falha. Tente continuar.`
        : "Não foi possível atualizar os status. Tente novamente ou reconecte o Gmail.");
    } finally {
      if(atualizados) aoAtualizar();
      setSincronizando(false);
    }
  }

  return <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Gmail comercial">
    <div>
      <h3 className="font-bold">Gmail comercial</h3>
      <p className="text-sm text-muted-foreground">Conecte somente a conta comercial para acompanhar os e-mails e, se desejar, autorizar campanhas.</p>
    </div>
    {status==="carregando" && <AdminProgress label="Conferindo conexão com o Gmail…" />}
    {abrindo && <AdminProgress label="Abrindo autorização no Google…" />}
    {sincronizando && <AdminProgress label={`Consultando Gmail… ${progresso} etapas concluídas`} />}
    {falha && <p role="alert" className="text-sm text-destructive">{falha}</p>}
    {status==="erro" && <button type="button" className="justify-self-start rounded-lg border px-3 py-2 text-sm font-semibold"
      onClick={()=>setRever(n=>n+1)}>Tentar consultar novamente</button>}
    {status==="indisponivel" && <div className="grid gap-2">
      <p role="status" className="text-sm">Confira estas configurações no Worker oricse, em Variables and Secrets.</p>
      <ul className="list-inside list-disc text-sm">
        {pendencias.map(({campo,motivo})=><li key={campo} className="break-words"><code>{campo}</code>: {motivo}</li>)}
      </ul>
      <button type="button" className="justify-self-start rounded-lg border px-3 py-2 text-sm font-semibold"
        onClick={()=>setRever(n=>n+1)}>Verificar configuração</button>
    </div>}
    {status==="autorizado" && <>
      <p role="status" className="text-sm">{agenda ? "Gmail e Google Calendário autorizados para campanhas." : campanhas ? "Permissão para campanhas autorizada no Google." : "Gmail conectado para leitura."} Use o marcador <strong>Oricse CRM</strong> para acompanhar os e-mails.</p>
      {sincronizacao && <p role="status" className="text-sm">{sincronizacao}</p>}
      {!foraDaOrigem && <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={sincronizando||abrindo} className="rounded-lg border px-3 py-2 text-sm font-semibold"
          onClick={()=>void sincronizar(Boolean(pagina))}>{pagina?"Continuar atualização":"Atualizar status do Gmail"}</button>
        <button type="button" disabled={sincronizando||abrindo} className="text-sm font-semibold underline"
          onClick={()=>void conectar(agenda?"campanhas_agenda":campanhas?"campanhas":"leitura")}>Reconectar Gmail</button>
      </div>}
      {!agenda && !foraDaOrigem && <div className="grid gap-2 rounded-xl border p-3">
        <p className="text-sm">O Google pede uma permissão mais ampla para enviar e-mails, aplicar o marcador e importar a assinatura. No Calendário, o Oricse só pode mexer na agenda de campanhas que ele criar. Não lê seus compromissos pessoais nem exclui e-mails.</p>
        <button type="button" disabled={sincronizando||abrindo} className="justify-self-start rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
          onClick={()=>void conectar("campanhas_agenda")}>Autorizar Gmail e Google Calendário</button>
      </div>}
      {foraDaOrigem && <a className="text-sm font-semibold underline" href="https://oricse.com.br/admin?gmail-crm=continuar">Abrir Admin Geral para atualizar</a>}
    </>}
    {status==="pronto" && (foraDaOrigem
      ? <a className="justify-self-start text-sm font-semibold underline" href="https://oricse.com.br/admin?gmail-crm=continuar">Abrir Admin Geral para autorizar</a>
      : <button type="button" disabled={abrindo} className="justify-self-start rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
        onClick={()=>void conectar()}>Conectar Gmail</button>)}
  </section>;
}
