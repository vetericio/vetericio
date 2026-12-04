import {useEffect,useState} from "react";
import {createFileRoute} from "@tanstack/react-router";
import {supabase} from "@/integrations/supabase/client";

export const Route=createFileRoute("/autorizar-nico")({component:AutorizarNico});

function AutorizarNico(){
  const [temSessao,setTemSessao]=useState<boolean|null>(null);
  const [ocupado,setOcupado]=useState(false);
  const [erro,setErro]=useState("");
  useEffect(()=>{
    let ativo=true;
    const conferir=()=>void supabase.auth.getSession().then(({data})=>{if(ativo)setTemSessao(Boolean(data.session?.access_token));})
      .catch(()=>{if(ativo)setTemSessao(false);});
    conferir();
    window.addEventListener("focus",conferir);
    return ()=>{ativo=false;window.removeEventListener("focus",conferir);};
  },[]);
  async function continuar(){
    if(ocupado)return;
    setOcupado(true);setErro("");
    try{
      if(window.location.origin!=="https://oricse.com.br")throw Error();
      const {data}=await supabase.auth.getSession();
      if(!data.session?.access_token){setTemSessao(false);return;}
      const r=await fetch("/api/integracoes/nico-pesquisas/oauth/consentir",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},
        body:JSON.stringify({params:window.location.search}),
      });
      if(!r.ok)throw Error();
      const {redirect}=await r.json();
      const destino=new URL(redirect);
      if(destino.origin!=="https://chatgpt.com"||destino.pathname!=="/connector_platform_oauth_redirect")throw Error();
      location.assign(destino.href);
    }catch{setErro("Não consegui conectar. Entre como Admin Geral e recomece a conexão pelo ChatGPT.");}
    finally{setOcupado(false);}
  }
  return <main className="mx-auto my-12 max-w-lg space-y-4 rounded-2xl border bg-card p-6">
    <h1 className="text-xl font-bold">Conectar ORICSE Pesquisas ao ChatGPT</h1>
    <p className="text-sm">A conexão permite ler seus pedidos de pesquisa e devolver sugestões de rascunho. Não dá acesso a prontuários, contatos ou campanhas. Não publica pesquisas.</p>
    {temSessao===null?<p role="status">Conferindo sua sessão…</p>:temSessao?
      <button type="button" disabled={ocupado} onClick={()=>void continuar()} className="rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground">Autorizar conexão</button>
      :<p className="text-sm"><a className="font-semibold underline" href="/login" target="_blank" rel="noreferrer">Entre no ORICSE como Admin Geral</a> e volte a esta aba.</p>}
    {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
  </main>;
}
