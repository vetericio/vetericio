import {useEffect,useRef,useState} from "react";
import {supabaseBanco} from "@/integrations/supabase/client";
import {atualizarRespostasCampanhaOricse} from "@/lib/oricse-crm-gmail.functions";
import {AdminProgress} from "./AdminProgress";

type Filtro="todos"|"respondido"|"descadastrado";
type Linha={contato_id:string;email:string|null;nome:string|null;resposta_conferida_em:string|null;
  resposta_detectada_em:string|null;descadastrado:boolean;descadastrado_em:string|null;reativado_em:string|null;
  descadastro_nesta_campanha_em:string|null};
const filtros=[["todos","Todos os enviados"],["respondido","Responderam"],["descadastrado","Descadastrados"]] as const;
const dataHora=(d:string)=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}).format(new Date(d));
const botao="min-h-10 rounded-lg border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-50";
const rpc=(nome:string,args:Record<string,unknown>)=>(supabaseBanco as any).rpc(nome,args);

export function CrmCampanhaDestinatarios({id,enviados,provedor="gmail"}:{id:string;enviados:number;provedor?:"gmail"|"sender"}){
  const [escolha,setEscolha]=useState<{filtro:Filtro;pagina:number}>({filtro:"todos",pagina:0});
  const [linhas,setLinhas]=useState<Linha[]>([]);
  const [total,setTotal]=useState(0);
  const [carregando,setCarregando]=useState(true);
  const [revisao,setRevisao]=useState(0);
  const [erro,setErro]=useState("");
  const [sincroniza,setSincroniza]=useState<number|null>(null);
  const [retorno,setRetorno]=useState("");
  const vivo=useRef(false);
  const sincronizando=useRef(false);
  useEffect(()=>{vivo.current=true;return ()=>{vivo.current=false;};},[]);
  useEffect(()=>{
    let ativo=true;
    setCarregando(true);setErro("");setLinhas([]);setTotal(0);
    void (async()=>{
      try{
        const {data,error}=await rpc("oricse_crm_campanha_destinatarios",
          {p_campanha:id,p_filtro:escolha.filtro,p_pagina:escolha.pagina});
        if(error||!data?.[0])throw new Error();
        if(ativo){setLinhas(data[0].itens??[]);setTotal(Number(data[0].total)||0);}
      }catch{if(ativo)setErro("Não foi possível carregar os destinatários.");}
      finally{if(ativo)setCarregando(false);}
    })();
    return ()=>{ativo=false;};
  },[id,escolha,revisao,enviados]);

  async function sincronizar(){
    if(provedor!=="gmail")return;
    if(sincronizando.current)return;
    sincronizando.current=true;setRetorno("");setSincroniza(0);
    let visitados=0,conferidas=0;
    try{
      const {data}=await supabaseBanco.auth.getSession();
      const accessToken=data.session?.access_token;
      if(!accessToken)throw new Error();
      let depois:string|undefined;
      do{
        if(!vivo.current)return;
        const r=await atualizarRespostasCampanhaOricse({data:{accessToken,campanha:id,depois}});
        visitados+=r.total;conferidas+=r.conferidas;depois=r.proxima??undefined;
        if(vivo.current)setSincroniza(visitados);
      }while(depois);
      if(vivo.current)setRetorno(conferidas===enviados
        ? "Respostas atualizadas."
        : `Atualização finalizada. ${conferidas} de ${enviados} conversas puderam ser conferidas.`);
    }catch{
      if(vivo.current)setRetorno(`Não foi possível concluir a atualização no Gmail. Conversas conferidas: ${conferidas}. Tente novamente.`);
    }finally{
      sincronizando.current=false;
      if(vivo.current){setSincroniza(null);setRevisao(n=>n+1);}
    }
  }

  return <section className="grid gap-3 rounded-xl border bg-background p-3 sm:p-4" aria-label="Destinatários da campanha">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h5 className="text-base font-bold">Destinatários enviados</h5>
      {provedor==="gmail" && <button type="button" disabled={!enviados||sincroniza!==null} className={botao} onClick={()=>void sincronizar()}>Atualizar respostas do Gmail</button>}
    </div>
    {sincroniza!==null&&<div className="grid gap-1"><AdminProgress label={`Conferindo respostas: ${sincroniza} de ${enviados}`} />
      <progress aria-label="Progresso da conferência de respostas" className="h-2 w-full" max={Math.max(1,enviados)} value={Math.min(sincroniza,enviados)} /></div>}
    {retorno&&<p role="status" className="text-sm">{retorno}</p>}
    <div className="flex flex-wrap gap-2" aria-label="Filtrar destinatários">
      {filtros.map(([filtro,rotulo])=><button type="button" key={filtro} aria-pressed={escolha.filtro===filtro}
        className={botao+(escolha.filtro===filtro?" bg-primary/10 text-primary":"")}
        onClick={()=>setEscolha({filtro,pagina:0})}>{rotulo}</button>)}
    </div>
    <p className="text-xs text-muted-foreground">{provedor==="gmail"
      ? "“Enviado” indica envio pelo Gmail. O texto das respostas continua no Gmail."
      : "“Enviado” indica envio registrado pelo Sender. O CRM confere automaticamente os cabeçalhos das respostas no Gmail. Respostas sem o código da campanha permanecem no Gmail para conferência."}</p>
    {carregando&&<AdminProgress label="Carregando destinatários…" />}
    {erro&&<p role="alert" className="text-destructive">{erro}</p>}
    {!carregando&&!erro&&<>
      {!linhas.length&&<p className="text-sm text-muted-foreground">Nenhum destinatário neste filtro.</p>}
      {linhas.length>0&&<ul className="divide-y rounded-xl border">
        {linhas.map(l=><li key={l.contato_id} className="grid gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0"><span className="block break-words font-semibold">{l.email??"E-mail não disponível"}</span>
            {l.nome&&<span className="block break-words text-xs text-muted-foreground">{l.nome}</span>}</div>
          <div className="flex flex-wrap gap-1 text-xs">
            <span className="rounded-full bg-muted px-2 py-1">Enviado</span>
            <span className={`rounded-full px-2 py-1 ${l.resposta_detectada_em?"bg-primary/10 text-primary":"bg-muted"}`}>
              {l.resposta_detectada_em?"Respondeu":provedor==="sender"?"Sem resposta identificada":l.resposta_conferida_em?"Sem resposta":"Resposta não conferida"}</span>
            {l.descadastro_nesta_campanha_em&&<span className="rounded-full bg-destructive/10 px-2 py-1 text-destructive"
              title={dataHora(l.descadastro_nesta_campanha_em)}>Descadastrou neste e-mail</span>}
            {l.descadastrado&&!l.descadastro_nesta_campanha_em&&<span className="rounded-full bg-destructive/10 px-2 py-1 text-destructive" title={l.descadastrado_em?dataHora(l.descadastrado_em):undefined}>Descadastrado por outro e-mail</span>}
            {!l.descadastrado&&l.descadastro_nesta_campanha_em&&l.reativado_em&&<span className="rounded-full bg-muted px-2 py-1">Recadastrado</span>}
          </div>
        </li>)}
      </ul>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{total.toLocaleString("pt-BR")} {total===1?"destinatário":"destinatários"}</span>
        {total>40&&<div className="flex items-center gap-2">
          <button type="button" className={botao} disabled={escolha.pagina===0} onClick={()=>setEscolha(x=>({...x,pagina:x.pagina-1}))}>Anterior</button>
          <span>Página {escolha.pagina+1} de {Math.ceil(total/40)}</span>
          <button type="button" className={botao} disabled={(escolha.pagina+1)*40>=total} onClick={()=>setEscolha(x=>({...x,pagina:x.pagina+1}))}>Próxima</button>
        </div>}
      </div>
    </>}
  </section>;
}
