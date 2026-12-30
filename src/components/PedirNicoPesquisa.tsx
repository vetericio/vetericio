import {useEffect,useRef,useState} from "react";
import {supabaseBanco} from "@/integrations/supabase/client";
import {LIMITE_PEDIDO_NICO,lerRascunhoNico} from "@/lib/oricse-pesquisas-nico";
import type {Pesquisa} from "@/lib/oricse-pesquisas-ui";
import {conexaoNicoDireto,notificarNicoDireto} from "@/lib/oricse-nico-direto.functions";

type Props={sessao:()=>Promise<string>;onRascunho:(p:Pesquisa)=>void;onFechar:()=>void;estilos:{cartao:string;campo:string;botao:string;principal:string;aviso:string}};
type Estado={id:string;estado:"aguardando"|"pronto";rascunho:unknown};
const rpc=supabaseBanco as unknown as {rpc(n:string,a:Record<string,unknown>):Promise<{data:unknown;error:unknown}>};

export function PedirNicoPesquisa({sessao,onRascunho,onFechar,estilos}:Props){
  const [texto,setTexto]=useState("");
  const [ativa,setAtiva]=useState<boolean|null>(null);
  const [pedido,setPedido]=useState<Estado|null>(null);
  const [ocupado,setOcupado]=useState(false);
  const [erro,setErro]=useState("");
  const [avisado,setAvisado]=useState(false);
  const pendente=useRef<{id:string;texto:string}|null>(null);
  const [revisao,setRevisao]=useState(0);
  const estado=pedido?.estado;

  useEffect(()=>{
    let montado=true;
    async function conferir(){
      try{const token=await sessao();
        const r=await conexaoNicoDireto({data:{accessToken:token}});
        if(montado)setAtiva(r.ativa);
        const ultimo=await rpc.rpc("oricse_nico_pesquisa_status",{p_id:null});
        if(montado&&!ultimo.error&&ultimo.data)setPedido(p=>p??ultimo.data as Estado);
      }catch{if(montado)setAtiva(false);}
    }
    void conferir();
    return()=>{montado=false;};
  },[sessao,revisao]);

  useEffect(()=>{
    const id=pedido?.id;
    if(!id||estado!=="aguardando")return;
    let ativo=true;
    const timer=setInterval(()=>{if(document.visibilityState==="visible"){
      void rpc.rpc("oricse_nico_pesquisa_status",{p_id:id}).then(r=>{
        if(ativo&&!r.error&&r.data)setPedido(r.data as Estado);
      }).catch(()=>{});
    }},4500);
    return()=>{ativo=false;clearInterval(timer);};
  },[pedido?.id,estado]);

  async function notificar(id:string){
    const r=await notificarNicoDireto({data:{accessToken:await sessao(),id}});
    setAvisado(r.aceito);
    if(!r.aceito)setErro("O pedido ficou guardado, mas o ChatGPT ainda não confirmou o recebimento. Você pode tentar de novo.");
  }
  async function enviar(){
    const modelo=texto.trim();
    if(!ativa||ocupado||modelo.length<10)return;
    setOcupado(true);setErro("");setAvisado(false);
    try{
      if(pendente.current?.texto!==modelo)pendente.current={id:crypto.randomUUID(),texto:modelo};
      const r=await rpc.rpc("oricse_nico_pesquisa_criar",{p_id:pendente.current.id,p_pedido:modelo});
      if(r.error||typeof r.data!=="string")throw Error();
      setPedido({id:r.data,estado:"aguardando",rascunho:null});
      await notificar(r.data);
      setTexto("");pendente.current=null;
    }catch{setErro("Não consegui confirmar o envio. Confira a conexão e tente de novo.");}
    finally{setOcupado(false);}
  }
  async function tentarDeNovo(id:string){
    if(ocupado||!ativa)return;
    setOcupado(true);setErro("");
    try{await notificar(id);}
    catch{setErro("O ChatGPT ainda não confirmou o recebimento.");}
    finally{setOcupado(false);}
  }
  function abrir(){
    if(pedido?.estado!=="pronto")return;
    try{onRascunho(lerRascunhoNico(JSON.stringify(pedido.rascunho)));}
    catch{setErro("O rascunho recebido não passou na validação.");}
  }

  return <section className={estilos.cartao+" space-y-3"} aria-label="Pedir ao Nico">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-bold">Pedir ao Nico</h3><p className="text-sm text-muted-foreground">Envie um pedido ao Nico e receba um rascunho pra revisar. Nenhuma pesquisa é publicada aqui.</p></div>
      <button type="button" className={estilos.botao} onClick={onFechar}>Fechar</button>
    </header>
    {ativa===null?<p role="status">Conferindo conexão…</p>:!ativa?
      <div className={estilos.aviso+" space-y-2"}><p>O Nico ainda não está conectado. Vincule ORICSE Pesquisas ao ChatGPT e ative o acompanhamento de pedidos.</p>
      <button type="button" className={estilos.botao} onClick={()=>{setAtiva(null);setRevisao(x=>x+1);}}>Conferir conexão</button></div>:null}
    {ativa&&<><label className="block space-y-1 text-sm font-semibold">O que você quer pesquisar?
      <textarea className={estilos.campo} rows={3} value={texto} maxLength={LIMITE_PEDIDO_NICO} disabled={ocupado}
        onChange={e=>setTexto(e.target.value)} placeholder="Ex.: Quero entender o que os assinantes acham do Portal do Responsável pelo Animal."/>
    </label>
    <p className="text-xs text-muted-foreground">Não inclua dados de pacientes, responsáveis pelos animais ou senhas.</p>
    <button type="button" className={estilos.principal} disabled={ocupado||texto.trim().length<10} onClick={()=>void enviar()}>Enviar ao Nico</button></>}
    {erro&&<p className={estilos.aviso} role="alert">{erro}</p>}
    {pedido?.estado==="aguardando"&&<div className="space-y-2" role="status">
      <p>{avisado?"Pedido recebido pelo ChatGPT. Aguardando o rascunho…":"Pedido guardado. Aguardando o rascunho…"}</p>
      {!avisado&&ativa&&<button type="button" className={estilos.botao} disabled={ocupado} onClick={()=>void tentarDeNovo(pedido.id)}>Tentar avisar o Nico de novo</button>}
    </div>}
    {pedido?.estado==="pronto"&&<button type="button" className={estilos.principal} onClick={abrir}>Abrir rascunho no editor</button>}
  </section>;
}
