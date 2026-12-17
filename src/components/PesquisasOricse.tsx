import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowLeft, ClipboardList, Eye, FileUp, LockKeyhole, Plus, Trash2, Send, Sparkles } from "lucide-react";
import { NicoAssistentePesquisas } from "@/components/NicoAssistentePesquisas";
import { supabase, supabaseBanco } from "@/integrations/supabase/client";
import { TIPOS_PERGUNTA, faltaObrigatoria, limparPerguntas, modeloFeedbackOricse, mudarTipo, novaPergunta, resultadoLegivel, temOpcoes, validarPerguntas, type AnexoPesquisa, type LinhaResposta, type PerguntaPesquisa, type Pesquisa, type RespostaPesquisa, type RespostasPesquisa, type TipoPergunta } from "@/lib/oricse-pesquisas-ui";

const campo="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground";
const cartao="rounded-2xl border border-border bg-card p-4 text-card-foreground sm:p-5";
const botao="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60";
const principal=botao+" border-primary bg-primary text-primary-foreground hover:bg-primary/90";
const aviso="rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-950";
const uuid=/^[0-9a-f-]{36}$/i;
const revisao=(p:Pesquisa)=>JSON.stringify([p.titulo.trim(),p.descricao?.trim()??"",limparPerguntas(p.perguntas)]);
const formatarData=(valor:string)=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(new Date(valor));

async function rpc<T>(nome:string,args:Record<string,unknown>={}):Promise<T>{
  const cliente=supabaseBanco as unknown as {rpc(n:string,a:Record<string,unknown>):Promise<{data:unknown;error:unknown}>};
  const {data,error}=await cliente.rpc(nome,args);
  if(error)throw new Error("Não foi possível concluir a operação.");
  return data as T;
}

export function PesquisasAdmin() {
  const [nicoAberto,setNicoAberto]=useState(false);
  const botaoNico=useRef<HTMLButtonElement>(null);
  function fecharNico(){setNicoAberto(false);botaoNico.current?.focus();}
  const [lista,setLista]=useState<Pesquisa[]|null>(obrigatoria?[obrigatoria]:null);
  const [atual,setAtual]=useState<Pesquisa|null>(null);
  const [aba,setAba]=useState<"perguntas"|"visualizar"|"respostas">("perguntas");
  const [respostas,setRespostas]=useState<LinhaResposta[]|null>(null);
  const [pular,setPular]=useState(0);
  const [ocupado,setOcupado]=useState(false);
  const [avisoTexto,setAvisoTexto]=useState("");
  const [erro,setErro]=useState("");
  const [confirmar,setConfirmar]=useState(false);
  const [publico,setPublico]=useState<number|null>(null);
  const [previa,setPrevia]=useState<RespostasPesquisa>({});
  const [salva,setSalva]=useState("");
  const [anexosAtivos,setAnexosAtivos]=useState(false);
  const mudou=atual?revisao(atual)!==salva:false;

  async function listar() {
    try {setLista(await rpc<Pesquisa[]>("oricse_pesquisas_admin_listar")??[]);}
    catch{setErro("Não foi possível carregar as pesquisas. Tente novamente.");}
  }
  useEffect(()=>{void listar();void rpc<boolean>("oricse_pesquisa_anexos_habilitados").then(x=>setAnexosAtivos(x===true)).catch(()=>{});},[]);
  const idAberto=atual?.id;
  useEffect(()=>{
    if(aba!=="respostas"||!idAberto)return;
    let ativo=true;
    setRespostas(null);
    void rpc<LinhaResposta[]>("oricse_pesquisa_respostas",{p_id:idAberto,p_limite:25,p_offset:pular})
      .then(dados=>{if(ativo)setRespostas(dados??[]);})
      .catch(()=>{if(ativo)setErro("Não foi possível carregar as respostas.");});
    return ()=>{ativo=false;};
  },[aba,idAberto,pular]);

  const editar=(pesquisa:Pesquisa)=>{
    setAtual(pesquisa);setSalva(pesquisa.id?revisao(pesquisa):"");setAba("perguntas");setErro("");setAvisoTexto("");setConfirmar(false);setPrevia({});setPular(0);
  };
  const nova=()=>editar({id:"",titulo:"",descricao:"",estado:"rascunho",perguntas:[novaPergunta()]});
  const setPerguntas=(atualizar:(ps:PerguntaPesquisa[])=>PerguntaPesquisa[])=>setAtual(a=>a?{...a,perguntas:atualizar(a.perguntas)}:a);
  const alterarPergunta=(id:string,f:(p:PerguntaPesquisa)=>PerguntaPesquisa)=>setPerguntas(ps=>ps.map(p=>p.id===id?f(p):p));
  function mover(i:number,passo:-1|1) {
    setPerguntas(ps=>{const proximo=i+passo;if(proximo<0||proximo>=ps.length)return ps;
      const nova=[...ps];[nova[i],nova[proximo]]=[nova[proximo],nova[i]];return nova;});
  }
  async function salvar() {
    if(!atual||atual.estado!=="rascunho"||ocupado)return;
    const problema=atual.titulo.trim()?validarPerguntas(atual.perguntas):"Escreva o título da pesquisa.";
    if(problema){setErro(problema);return;}
    setOcupado(true);setErro("");setAvisoTexto("");
    const perguntas=limparPerguntas(atual.perguntas);
    try{
      const id=await rpc<string>("oricse_pesquisa_salvar",{p_id:atual.id||null,p_titulo:atual.titulo.trim(),p_descricao:atual.descricao?.trim()||"",p_perguntas:perguntas});
      if(!id||!uuid.test(id))throw new Error();
      const salvo={...atual,id,perguntas,titulo:atual.titulo.trim(),descricao:atual.descricao?.trim()??""};
      setAtual(salvo);setSalva(revisao(salvo));setConfirmar(false);setAvisoTexto("Rascunho salvo.");
      await listar();
    }catch{setErro("Não foi possível salvar o rascunho.");}
    finally{setOcupado(false);}
  }
  async function ativarAnexos() {
    setOcupado(true);setErro("");
    try {
      const {ativarAnexosPesquisas}=await import("@/lib/drive.functions");
      const r=await ativarAnexosPesquisas({data:{accessToken:await sessao()}});
      if(r.ativo!==true)throw new Error();
      setAnexosAtivos(true);setAvisoTexto("Armazenamento privado verificado. Anexos habilitados.");
    } catch {setErro("O Drive privado não passou na verificação. Nenhuma pesquisa foi enviada.");}
    finally {setOcupado(false);}
  }
  async function prepararPublicacao() {
    if(!atual?.id||ocupado||mudou)return;
    setErro("");setPublico(null);setConfirmar(true);
    try{setPublico(await rpc<number>("oricse_pesquisa_publico_total"));}catch{/* O servidor decide os destinatários ao publicar. */}
  }
  async function publicar() {
    if(!atual?.id||atual.estado!=="rascunho"||!confirmar||ocupado||mudou)return;
    setOcupado(true);setErro("");
    try{
      const total=await rpc<number>("oricse_pesquisa_publicar",{p_id:atual.id,p_confirmar:true,...(publico!==null?{p_total_esperado:publico}:{})});
      if(!Number.isInteger(total)||total<1)throw new Error();
      setAtual({...atual,estado:"publicada",total_destinatarios:total,total_respostas:0});
      setConfirmar(false);setAvisoTexto(`Pesquisa publicada na Caixa de mensagens para ${total} ${total===1?"destinatário":"destinatários"}.`);
      await listar();
    }catch{setErro("A pesquisa não foi publicada. Confira o rascunho, o público e a configuração de anexos, se usados.");}
    finally{setOcupado(false);}
  }

  return <section className="mx-auto max-w-6xl space-y-4 py-2" aria-label="Pesquisas ORICSE">
    <header className={cartao+" flex flex-wrap items-center justify-between gap-3"}>
      <div><div className="mb-1 flex items-center gap-2 text-primary"><ClipboardList size={20}/><h2 className="text-xl font-bold">Pesquisas</h2></div>
        <p className="text-sm text-muted-foreground">Crie formulários e acompanhe as respostas dos assinantes.</p></div>
      <div className="flex flex-wrap gap-2">
        <button ref={botaoNico} type="button" className={botao+" border-primary/40 text-primary"} aria-expanded={nicoAberto} aria-controls={nicoAberto?"nico-em-pesquisas":undefined} onClick={()=>setNicoAberto(x=>!x)}><Sparkles size={16}/> Nico assistente</button>
        {!atual&&<>
          <button type="button" className={botao} onClick={()=>editar(modeloFeedbackOricse())}>Usar modelo de feedback</button>
          <button type="button" className={principal} onClick={nova}><Plus size={17}/> Nova pesquisa</button>
        </>}
      </div>
    </header>
    {erro&&<p className={aviso} role="alert">{erro}</p>}
    {avisoTexto&&<p className="rounded-xl border bg-muted p-3 text-sm" role="status">{avisoTexto}</p>}
    <div className={nicoAberto?"grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,21rem)]":"grid gap-4"}>
    {nicoAberto&&<div className="xl:col-start-2 xl:row-start-1"><NicoAssistentePesquisas
      tela={!atual?"lista":aba==="perguntas"?"editor":aba==="visualizar"?"previa":"respostas"}
      pesquisa={atual} alteracoes={Boolean(atual?.estado==="rascunho"&&mudou)}
      fechar={fecharNico} navegar={setAba}
      abrir={p=>{editar(p);setNicoAberto(false);setAvisoTexto("Sugestão aberta. Revise as perguntas e salve quando estiver pronta.");}}/></div>}
    <div className="min-w-0 space-y-4 xl:col-start-1 xl:row-start-1">
    {!atual && <div className={cartao}>
      {lista===null?<p role="status" className="text-sm text-muted-foreground">Carregando pesquisas…</p>:
        !lista.length?<p className="text-sm text-muted-foreground">Nenhuma pesquisa criada.</p>:
        <ul className="divide-y">{lista.map(p=><li key={p.id}>
          <button className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 py-2 text-left" type="button" onClick={()=>editar(p)}>
            <strong>{p.titulo}</strong><span className="text-xs text-muted-foreground">{p.estado==="rascunho"?"Rascunho":`${p.total_respostas??0} de ${p.total_destinatarios??0} respostas`}</span>
          </button></li>)}</ul>}
      <button className={botao+" mt-3"} type="button" onClick={()=>void listar()}>Atualizar</button>
    </div>}
    {atual&&<>
      <nav aria-label="Visualizações da pesquisa" className="flex flex-wrap gap-2">
        <button type="button" className={botao} disabled={ocupado} onClick={()=>{setAtual(null);setErro("");setAvisoTexto("");}}><ArrowLeft size={16}/> Voltar</button>
        <button type="button" className={aba==="perguntas"?principal:botao} aria-current={aba==="perguntas"?"page":undefined} onClick={()=>setAba("perguntas")}>Perguntas</button>
        <button type="button" className={aba==="visualizar"?principal:botao} aria-current={aba==="visualizar"?"page":undefined} onClick={()=>setAba("visualizar")}><Eye size={16}/> Visualizar</button>
        <button type="button" className={aba==="respostas"?principal:botao} disabled={atual.estado!=="publicada"} aria-current={aba==="respostas"?"page":undefined} onClick={()=>setAba("respostas")}>Respostas ({atual.total_respostas??0})</button>
      </nav>
      {aba==="perguntas" && <fieldset disabled={ocupado||atual.estado!=="rascunho"} className="space-y-3">
        <div className={cartao+" grid gap-3"}>
          <label className="grid gap-1 text-sm font-semibold">Título da pesquisa<input className={campo} maxLength={160} value={atual.titulo} onChange={e=>setAtual({...atual,titulo:e.target.value})} placeholder="Ex.: Como está sua experiência com o ORICSE?"/></label>
          <label className="grid gap-1 text-sm font-semibold">Descrição (opcional)<textarea rows={2} className={campo} maxLength={3000} value={atual.descricao??""} onChange={e=>setAtual({...atual,descricao:e.target.value})}/></label>
        </div>
        {atual.perguntas.map((p,i)=><article key={p.id} aria-label={`Pergunta ${i+1}`} className={cartao+" space-y-3"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Pergunta {i+1}</h3>
            <div className="flex flex-wrap gap-2">
              <button className={botao} type="button" disabled={i===0} aria-label={`Mover pergunta ${i+1} para cima`} onClick={()=>mover(i,-1)}><ArrowUp size={16}/></button>
              <button className={botao} type="button" disabled={i===atual.perguntas.length-1} aria-label={`Mover pergunta ${i+1} para baixo`} onClick={()=>mover(i,1)}><ArrowDown size={16}/></button>
              <button className={botao} type="button" aria-label={`Excluir pergunta ${i+1}`} onClick={()=>setPerguntas(ps=>ps.filter(x=>x.id!==p.id))}><Trash2 size={16}/></button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
            <label className="grid gap-1 text-sm font-semibold">Enunciado<input className={campo} maxLength={300} value={p.titulo} onChange={e=>alterarPergunta(p.id,x=>({...x,titulo:e.target.value}))}/></label>
            <label className="grid gap-1 text-sm font-semibold">Tipo de pergunta<select className={campo} value={p.tipo} onChange={e=>alterarPergunta(p.id,x=>mudarTipo(x,e.target.value as TipoPergunta))}>{Object.entries(TIPOS_PERGUNTA).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
          </div>
          {temOpcoes(p.tipo) && <div className="space-y-2">{(p.opcoes??[]).map((o,j)=><div key={j} className="flex gap-2">
            <input className={campo} value={o} aria-label={`Opção ${j+1}`} placeholder={`Opção ${j+1}`} maxLength={160} onChange={e=>alterarPergunta(p.id,x=>({...x,opcoes:x.opcoes?.map((v,k)=>k===j?e.target.value:v)}))}/>
            <button className={botao} type="button" aria-label={`Excluir opção ${j+1}`} onClick={()=>alterarPergunta(p.id,x=>({...x,opcoes:x.opcoes?.filter((_,k)=>k!==j)}))}><Trash2 size={14}/></button>
          </div>)}<button type="button" className={botao} disabled={(p.opcoes?.length??0)>=30} onClick={()=>alterarPergunta(p.id,x=>({...x,opcoes:[...(x.opcoes??[]),""]}))}><Plus size={16}/> Adicionar opção</button></div>}
          {p.tipo==="escala"&&<div className="flex flex-wrap gap-3">
            <label className="text-sm">De <select className={campo} value={p.min??1} onChange={e=>alterarPergunta(p.id,x=>({...x,min:Number(e.target.value)}))}>{[0,1].map(x=><option key={x}>{x}</option>)}</select></label>
            <label className="text-sm">Até <select className={campo} value={p.max??5} onChange={e=>alterarPergunta(p.id,x=>({...x,max:Number(e.target.value)}))}>{Array.from({length:9},(_,k)=>k+2).map(x=><option key={x}>{x}</option>)}</select></label>
          </div>}
          {p.tipo==="anexo"&&<p className="text-sm text-muted-foreground">Até 3 arquivos PDF, JPEG, PNG ou WebP, de até 10 MB cada. Os anexos ficam privados.</p>}
          <label className="flex min-h-9 w-fit items-center gap-2 text-sm font-medium"><input type="checkbox" checked={p.obrigatoria} onChange={e=>alterarPergunta(p.id,x=>({...x,obrigatoria:e.target.checked}))}/> Obrigatória</label>
        </article>)}
        <button type="button" className={botao} disabled={atual.perguntas.length>=50} onClick={()=>setPerguntas(ps=>[...ps,novaPergunta()])}><Plus size={17}/> Adicionar pergunta</button>
      </fieldset>}
      {aba==="visualizar"&&<div className={cartao}>
        <p className="mb-3 text-sm font-medium text-muted-foreground">Prévia: nada que você preencher aqui será salvo.</p>
        <Formulario pesquisa={atual} respostas={previa} setResposta={(id,v)=>setPrevia(x=>({...x,[id]:v}))}/>
      </div>}
      {aba==="respostas"&&<div className={cartao+" space-y-3"}>
        <h3 className="font-bold">Respostas recebidas</h3>
        {!respostas?<p role="status" className="text-sm">Carregando respostas…</p>:!respostas.length?<p className="text-sm">Nenhuma resposta nesta página.</p>:
          respostas.map((linha,i)=><details key={i} className="rounded-xl border p-3">
            <summary className="cursor-pointer font-semibold">{linha.clinica_nome} <span className="ml-1 text-xs text-muted-foreground">{formatarData(linha.respondida_em)}</span></summary>
            <dl className="mt-3 grid gap-3">{atual.perguntas.map(p=><div key={p.id}><dt className="text-sm font-bold">{p.titulo}</dt>
              <dd className="whitespace-pre-wrap break-words text-sm">{resultadoLegivel(linha.respostas[p.id],linha.anexos)}</dd>
              {p.tipo==="anexo"&&Array.isArray(linha.respostas[p.id])&&(linha.respostas[p.id] as string[]).map(id=><BaixarAnexo key={id} id={id} nome={linha.anexos?.find(a=>a.id===id)?.nome}/>)}
            </div>)}</dl>
          </details>)}
        <div className="flex gap-2"><button type="button" className={botao} disabled={!pular} onClick={()=>setPular(x=>Math.max(0,x-25))}>Anterior</button>
          <button type="button" className={botao} disabled={(respostas?.length??0)<25} onClick={()=>setPular(x=>x+25)}>Próxima</button></div>
      </div>}
      {atual.estado==="publicada"&&<div className={cartao+" space-y-2"}>
        <h3 className="font-bold">Compartilhar convite</h3>
        <p className="text-sm text-muted-foreground">O convite já está na Caixa de mensagens. Você também pode copiar o texto para enviar manualmente por e-mail ou WhatsApp.</p>
        <button type="button" className={botao} onClick={()=>{const link="https://app.oricse.com.br/caixa-de-mensagens?pesquisa="+encodeURIComponent(atual.id);
          void navigator.clipboard.writeText(`Olá! Temos uma pesquisa do ORICSE para você: ${atual.titulo}. Entre no ORICSE e abra a Caixa de mensagens para responder: ${link}`)
            .then(()=>setAvisoTexto("Convite copiado. Nenhuma mensagem foi enviada."))
            .catch(()=>setErro("Não foi possível copiar o convite neste navegador."));}}>Copiar convite</button>
      </div>}
      {atual.estado==="rascunho"&&aba==="perguntas"&&<div className={cartao+" space-y-3"}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={botao} disabled={ocupado} onClick={()=>void salvar()}>{ocupado?"Aguarde…":"Salvar rascunho"}</button>
          <button type="button" className={principal} disabled={!atual.id||ocupado||mudou||(!anexosAtivos&&atual.perguntas.some(p=>p.tipo==="anexo"))} onClick={()=>void prepararPublicacao()}><Send size={16}/> Publicar na Caixa de mensagens</button>
        </div>
        {(!atual.id||mudou)&&<p className="text-sm text-muted-foreground">Salve antes de publicar.</p>}
        {!anexosAtivos&&atual.perguntas.some(p=>p.tipo==="anexo")&&<div className={aviso+" space-y-2"}><p>Anexos privados ainda não foram liberados. Verifique o Drive para publicar este tipo de pergunta.</p><button type="button" className={botao} disabled={ocupado} onClick={()=>void ativarAnexos()}>Verificar e habilitar anexos</button></div>}
        <p className="text-xs text-muted-foreground">A publicação no app não dispara convites por e-mail ou WhatsApp.</p>
        {confirmar&&!mudou&&<div className={aviso+" space-y-2"} role="group" aria-label="Confirmar publicação">
          <p>Publicar o último rascunho salvo na caixa dos responsáveis pelos assinantes ativos? {publico!==null?`Público estimado: ${publico}.`:""}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={principal} disabled={ocupado||publico===0} onClick={()=>void publicar()}>Confirmar publicação no app</button>
            <button type="button" className={botao} disabled={ocupado} onClick={()=>setConfirmar(false)}>Cancelar</button>
          </div>
        </div>}
      </div>}
    </>}
    </div>
    </div>
  </section>;
}

function Formulario({pesquisa,respostas,setResposta,anexos=[],onAnexar,ocupado}:{pesquisa:Pesquisa;respostas:RespostasPesquisa;setResposta:(id:string,v:RespostaPesquisa)=>void;anexos?:AnexoPesquisa[];onAnexar?:(id:string,files:FileList)=>Promise<void>;ocupado?:boolean}) {
  return <div className="space-y-4">
    <div className="space-y-2"><h3 className="text-xl font-bold">{pesquisa.titulo||"Pesquisa sem título"}</h3>
      {pesquisa.descricao&&<p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{pesquisa.descricao}</p>}
    </div>
    {pesquisa.perguntas.map((p,i)=>{
      const v=respostas[p.id];
      const nome=p.titulo||`Pergunta ${i+1}`;
      const selecionados=Array.isArray(v)?v:[];
      const val=typeof v==="string"?v:"";
      function alternar(opcao:string,adicionar:boolean){
        setResposta(p.id,adicionar?[...selecionados,opcao]:selecionados.filter(x=>x!==opcao));
      }
      function combinarAnexo(e:ChangeEvent<HTMLInputElement>) {
        const files=e.currentTarget.files;
        if(files?.length&&onAnexar)void onAnexar(p.id,files);
        e.currentTarget.value="";
      }
      let controle:ReactNode;
      switch(p.tipo){
        case "paragrafo": controle=<textarea className={campo} rows={4} maxLength={5000} aria-label={nome} value={val} onChange={e=>setResposta(p.id,e.target.value)}/>;break;
        case "lista": controle=<select className={campo} aria-label={nome} value={val} onChange={e=>setResposta(p.id,e.target.value)}><option value="">Selecione</option>{p.opcoes?.filter(Boolean).map((item,j)=><option value={item} key={j}>{item}</option>)}</select>;break;
        case "unica": controle=<div className="grid gap-2">{p.opcoes?.filter(Boolean).map((item,j)=><label className="flex items-center gap-2 text-sm" key={j}><input type="radio" name={p.id} checked={val===item} onChange={()=>setResposta(p.id,item)}/>{item}</label>)}</div>;break;
        case "multipla": controle=<div className="grid gap-2">{p.opcoes?.filter(Boolean).map((item,j)=><label className="flex items-center gap-2 text-sm" key={j}><input type="checkbox" checked={selecionados.includes(item)} onChange={e=>alternar(item,e.target.checked)}/>{item}</label>)}</div>;break;
        case "escala": controle=<div className="flex flex-wrap gap-2">{Array.from({length:Math.max(0,Math.min(11,(p.max??5)-(p.min??1)+1))},(_,j)=>j+(p.min??1)).map(n=><label key={n} className="flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm"><input type="radio" name={p.id} checked={v===n} onChange={()=>setResposta(p.id,n)}/>{n}</label>)}</div>;break;
        case "anexo": controle=<div className="grid gap-2">
          {onAnexar?<label className={botao+" w-fit cursor-pointer"}><FileUp size={16}/> Anexar arquivos
            <input type="file" className="sr-only" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" disabled={ocupado||selecionados.length>=3} aria-label={`Anexar arquivos à pergunta ${i+1}`} onChange={combinarAnexo}/></label>:
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><FileUp size={16}/> Aqui o assinante poderá anexar arquivos.</p>}
          <p className="text-xs text-muted-foreground">PDF ou imagem. Até 3 arquivos de 10 MB cada.</p>
          {selecionados.map(id=><div className="flex items-center justify-between gap-2 rounded-lg bg-muted p-2 text-sm" key={id}>
            <span className="min-w-0 break-all">{anexos.find(a=>a.id===id)?.nome??"Arquivo anexado"}</span>
            <button type="button" className={botao} onClick={()=>alternar(id,false)}>Remover</button>
          </div>)}
        </div>;break;
        default: controle=<input type={p.tipo==="data"?"date":p.tipo==="horario"?"time":"text"} maxLength={300} className={campo} aria-label={nome} value={val} onChange={e=>setResposta(p.id,e.target.value)}/>;
      }
      return <fieldset className="space-y-2 rounded-xl border p-3" key={p.id}>
        <legend className="max-w-full break-words px-1 text-sm font-semibold">{i+1}. {nome} {p.obrigatoria&&<span className="text-destructive"> (obrigatória)</span>}</legend>{controle}
      </fieldset>;
    })}
  </div>;
}

async function sessao() {
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session?.access_token)throw new Error("Entre novamente para continuar.");
  return data.session.access_token;
}
async function converterArquivo(arquivo:File):Promise<string>{
  const bytes=new Uint8Array(await arquivo.arrayBuffer());
  let texto="";
  for(let i=0;i<bytes.length;i+=8192)texto+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(texto);
}

function BaixarAnexo({id,nome}:{id:string;nome?:string}) {
  const [ocupado,setOcupado]=useState(false);
  const [erro,setErro]=useState(false);
  async function baixar() {
    setOcupado(true);setErro(false);
    try{
      const {baixarAnexoPesquisa}=await import("@/lib/drive.functions");
      const dados=await baixarAnexoPesquisa({data:{accessToken:await sessao(),anexoId:id}});
      const bytes=Uint8Array.from(atob(dados.base64),c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:dados.mime}));
      const link=document.createElement("a");link.href=url;link.download=dados.nome;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setErro(true);}
    finally{setOcupado(false);}
  }
  return <div className="py-1"><button className={botao} type="button" disabled={ocupado} onClick={()=>void baixar()}>{ocupado?"Baixando…":nome?`Baixar ${nome}`:"Baixar arquivo"}</button>
    {erro&&<span role="alert" className="ml-2 text-xs text-destructive">Não foi possível baixar.</span>}</div>;
}

export function PesquisasNaCaixa({clinicaId,abrirId,obrigatoria,enviarObrigatoria,aoResponderObrigatoria}:{clinicaId:string;abrirId?:string;obrigatoria?:Pesquisa;enviarObrigatoria?:(respostas:RespostasPesquisa)=>Promise<string>;aoResponderObrigatoria?:()=>void|Promise<void>}) {
  const [lista,setLista]=useState<Pesquisa[]|null>(obrigatoria?[obrigatoria]:null);
  const [selecionada,setSelecionada]=useState<string|undefined>(abrirId);
  const [respostas,setRespostas]=useState<RespostasPesquisa>({});
  const [anexos,setAnexos]=useState<AnexoPesquisa[]>([]);
  const [ocupado,setOcupado]=useState(false);
  const [erro,setErro]=useState("");
  const [avisoTexto,setAvisoTexto]=useState("");

  useEffect(()=>{
    if(obrigatoria)return;
    let ativo=true;
    setLista(null);setSelecionada(abrirId);setRespostas({});setAnexos([]);setErro("");setAvisoTexto("");
    async function atualizar(){
      try {
        const dados=await rpc<Pesquisa[]>("oricse_pesquisas_minhas",{p_clinica_id:clinicaId});
        if(ativo)setLista(dados??[]);
      } catch{if(ativo)setLista(anteriores=>anteriores??[]);}
    }
    void atualizar();
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void atualizar();},45_000);
    return ()=>{ativo=false;clearInterval(timer);};
  },[clinicaId,abrirId,obrigatoria]);
  const atual=lista?.find(x=>x.id===selecionada);
  function abrir(p:Pesquisa) {
    const arquivos=p.anexos??[];
    setSelecionada(p.id);setErro("");setAvisoTexto("");setAnexos(arquivos);
    setRespostas(Object.fromEntries(p.perguntas.filter(x=>x.tipo==="anexo").map(q=>[q.id,arquivos.filter(a=>a.pergunta_id===q.id).map(a=>a.id)])));
  }
  useEffect(()=>{
    if(abrirId&&atual?.id===abrirId&&atual.anexos?.length&&!anexos.length&&!Object.keys(respostas).length) abrir(atual);
  },[abrirId,atual?.id]);
  function setResposta(id:string,v:RespostaPesquisa){setRespostas(r=>({...r,[id]:v}));}
  async function anexar(perguntaId:string,files:FileList){
    if(!atual||ocupado)return;
    const selecionadas=Array.from(files), anteriores=respostas[perguntaId];
    const ids=Array.isArray(anteriores)?anteriores:[];
    if(ids.length+selecionadas.length>3||selecionadas.some(a=>a.size<1||a.size>10*1024*1024)){
      setErro("Escolha até 3 arquivos de até 10 MB cada.");return;
    }
    setOcupado(true);setErro("");
    try{
      const {enviarAnexoPesquisa}=await import("@/lib/drive.functions");
      const accessToken=await sessao();
      for(const arquivo of selecionadas){
        const anexo=await enviarAnexoPesquisa({data:{accessToken,clinicaId,pesquisaId:atual.id,perguntaId,nome:arquivo.name,mime:arquivo.type,base64:await converterArquivo(arquivo)}});
        setAnexos(a=>[...a,anexo]);
        setRespostas(r=>{const v=r[perguntaId];return {...r,[perguntaId]:[...(Array.isArray(v)?v:[]),anexo.id]};});
      }
    }catch{setErro("Não foi possível anexar. Confira o tipo de arquivo e tente novamente.");}
    finally{setOcupado(false);}
  }
  async function enviar(e:FormEvent){
    e.preventDefault();
    if(!atual||ocupado||atual.respondida_em)return;
    const falta=faltaObrigatoria(atual.perguntas,respostas);
    if(falta){setErro(`Responda à pergunta obrigatória: ${falta.titulo}.`);return;}
    setOcupado(true);setErro("");
    const preenchidas=Object.fromEntries(Object.entries(respostas).filter(([,v])=>typeof v==="string"?v.trim().length>0:Array.isArray(v)?v.length>0:true));
    try{
      const em=obrigatoria&&enviarObrigatoria ? await enviarObrigatoria(preenchidas) : await rpc<string>("oricse_pesquisa_responder",{p_id:atual.id,p_clinica_id:clinicaId,p_respostas:preenchidas});
      if(!em)throw new Error();
      if(obrigatoria){await aoResponderObrigatoria?.();return;}
      setLista(l=>l?.map(p=>p.id===atual.id?{...p,respondida_em:em,respostas:preenchidas,anexos}:p)??[]);
      setSelecionada(undefined);setAvisoTexto("Resposta registrada. Obrigado!");
    }catch{setErro("Não foi possível enviar a resposta. Confira os campos e tente novamente.");}
    finally{setOcupado(false);}
  }
  if(!lista?.length&&!abrirId)return null;
  return <section className={cartao+" mb-3 space-y-3"} aria-label="Pesquisas recebidas">
    <div className="flex items-center gap-2 text-primary"><ClipboardList size={18}/><h2 className="font-bold">{obrigatoria?"Pesquisa obrigatória":"Pesquisas recebidas"}</h2></div>
    {erro&&<p role="alert" className={aviso}>{erro}</p>}
    {avisoTexto&&<p role="status" className="text-sm">{avisoTexto}</p>}
    {atual&&!atual.respondida_em?<form className="space-y-4" onSubmit={enviar}>
      {!obrigatoria&&<button type="button" className={botao} disabled={ocupado} onClick={()=>{setSelecionada(undefined);setErro("");}}>Voltar aos convites</button>}
      <Formulario pesquisa={atual} respostas={respostas} setResposta={setResposta} anexos={anexos} onAnexar={anexar} ocupado={ocupado}/>
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><LockKeyhole size={14}/> Suas respostas ficam visíveis apenas para a administração do ORICSE e para você.</div>
      <button type="submit" className={principal} disabled={ocupado}>{ocupado?"Aguarde…":"Enviar respostas"}</button>
    </form>:atual?.respondida_em?<div className="space-y-3">
      <button type="button" className={botao} onClick={()=>setSelecionada(undefined)}>Voltar aos convites</button>
      <h3 className="font-bold">{atual.titulo}</h3>
      <p className="text-sm text-muted-foreground">Resposta enviada em {formatarData(atual.respondida_em)}.</p>
      <dl className="grid gap-3">{atual.perguntas.map(p=><div className="rounded-xl border p-3" key={p.id}>
        <dt className="font-semibold">{p.titulo}</dt>
        <dd className="whitespace-pre-wrap break-words text-sm">{resultadoLegivel(atual.respostas?.[p.id],atual.anexos)}</dd>
        {p.tipo==="anexo"&&Array.isArray(atual.respostas?.[p.id])&&(atual.respostas?.[p.id] as string[]).map(id=><BaixarAnexo key={id} id={id} nome={atual.anexos?.find(a=>a.id===id)?.nome}/>)}
      </div>)}</dl>
    </div>:<>
      {abrirId&&lista&&!lista.some(p=>p.id===abrirId)&&<p className="text-sm text-muted-foreground">Este convite não está disponível para sua conta.</p>}
      {!lista&&<p role="status" className="text-sm">Carregando convites…</p>}
      {lista?.map(p=><div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
        <span className="text-sm font-semibold">{p.titulo}</span>
        {p.respondida_em?<button type="button" className={botao} onClick={()=>abrir(p)}>Ver resposta</button>:
          <button type="button" className={botao} onClick={()=>abrir(p)}>Responder</button>}
      </div>)}
    </>}
  </section>;
}
