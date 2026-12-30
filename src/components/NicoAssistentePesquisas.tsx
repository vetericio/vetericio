import {useEffect,useRef,useState} from "react";
import {ArrowUpRight, BookOpen, Sparkles, X} from "lucide-react";
import {CONTEXTO_NICO_PESQUISAS,OBJETIVOS_NICO,dicaDeRevisao,esclarecerPesquisa,montarPesquisaGuiada,type ObjetivoNico,type TelaNicoPesquisa} from "@/lib/oricse-nico-piloto";
import type {Pesquisa} from "@/lib/oricse-pesquisas-ui";

type Props={tela:TelaNicoPesquisa; pesquisa:Pesquisa|null; alteracoes:boolean; fechar:()=>void;
  abrir:(p:Pesquisa)=>void; navegar:(aba:"perguntas"|"visualizar")=>void};
const botao="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold focus-visible:outline-offset-2 disabled:opacity-50";
const campo="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm";

export function NicoAssistentePesquisas({tela,pesquisa,alteracoes,fechar,abrir,navegar}:Props){
  const [duvida,setDuvida]=useState("");
  const [ajuda,setAjuda]=useState("");
  const [assunto,setAssunto]=useState("");
  const [objetivo,setObjetivo]=useState<ObjetivoNico>("satisfacao");
  const [quantidade,setQuantidade]=useState<3|5>(5);
  const [sugestao,setSugestao]=useState<Pesquisa|null>(null);
  const [confirmar,setConfirmar]=useState(false);
  const titulo=useRef<HTMLHeadingElement>(null);
  const aqui=CONTEXTO_NICO_PESQUISAS[tela];
  useEffect(()=>{titulo.current?.focus();},[]);
  function gero(e:React.FormEvent){
    e.preventDefault();
    const p=montarPesquisaGuiada(assunto,objetivo,quantidade);
    setSugestao(p);setConfirmar(false);
  }
  function abre(){
    if(!sugestao)return;
    if(alteracoes&&!confirmar){setConfirmar(true);return;}
    abrir(sugestao);
  }
  return <aside id="nico-em-pesquisas" aria-labelledby="titulo-nico-pesquisas" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm"
    onKeyDown={e=>{if(e.key==="Escape")fechar();}}>
    <header className="flex items-start justify-between gap-3 bg-[linear-gradient(135deg,#542136,#712844)] p-4 text-white">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#fff5e9] font-bold text-[#702640]" aria-hidden="true"><Sparkles size={22}/></span>
        <div><h3 id="titulo-nico-pesquisas" ref={titulo} tabIndex={-1} className="text-lg font-bold outline-none">Nico</h3>
        <p className="text-sm text-white/85">Assistente de Pesquisas</p></div>
      </div>
      <button type="button" className="grid size-10 shrink-0 place-items-center rounded-xl text-white hover:bg-white/20" aria-label="Fechar Nico" onClick={fechar}><X size={20}/></button>
    </header>
    <div className="space-y-4 p-4">
      <div className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
        <p className="font-semibold">Você está em: {aqui.rotulo}</p>
        <p className="mt-1 text-muted-foreground">{aqui.dica}</p>
        {pesquisa&&tela==="editor"&&<>
          <p className="mt-2">{dicaDeRevisao(pesquisa)}</p>
          <button type="button" className={botao+" mt-2"} onClick={()=>navegar("visualizar")}><BookOpen size={15}/> Abrir prévia</button>
        </>}
        {tela==="previa"&&<button type="button" className={botao+" mt-2"} onClick={()=>navegar("perguntas")}>Voltar às perguntas</button>}
      </div>
      <form className="space-y-2" onSubmit={e=>{e.preventDefault();if(duvida.trim())setAjuda(esclarecerPesquisa(duvida,tela));}}>
        <label className="block space-y-1 text-sm font-medium">Pergunte sobre esta tela
          <input className={campo} value={duvida} onChange={e=>setDuvida(e.target.value)} maxLength={220} placeholder="Ex.: Como faço para anexar um arquivo?"/>
        </label>
        <button type="submit" className={botao} disabled={!duvida.trim()}>Perguntar</button>
        {ajuda&&<p className="rounded-xl border border-border p-3 text-sm" role="status">{ajuda}</p>}
      </form>
      <form onSubmit={gero} className="space-y-3 border-t border-border pt-4">
        <div><h4 className="font-semibold">Montar um rascunho</h4>
          <p className="text-sm text-muted-foreground">Modo guiado: usa modelos do ORICSE, sem enviar dados a uma IA.</p></div>
        <label className="block space-y-1 text-sm font-medium">Assunto
          <input className={campo} value={assunto} onChange={e=>{setAssunto(e.target.value);setSugestao(null);setConfirmar(false);}} minLength={3} maxLength={90} required placeholder="Ex.: Portal do Responsável pelo Animal"/>
        </label>
        <label className="block space-y-1 text-sm font-medium">O que você quer descobrir?
          <select className={campo} value={objetivo} onChange={e=>{setObjetivo(e.target.value as ObjetivoNico);setSugestao(null);setConfirmar(false);}}>
            {OBJETIVOS_NICO.map(o=><option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm font-medium">Quantidade de perguntas
          <select className={campo} value={quantidade} onChange={e=>{setQuantidade(e.target.value==="3"?3:5);setSugestao(null);setConfirmar(false);}}>
            <option value={5}>5 perguntas</option><option value={3}>3 perguntas</option>
          </select>
        </label>
        <button type="submit" disabled={assunto.trim().length<3} className={botao+" w-full bg-primary text-primary-foreground"}>Montar sugestão</button>
      </form>
      {sugestao&&<section aria-label="Sugestão de pesquisa" className="space-y-2 rounded-xl border border-border p-3">
        <h4 className="font-semibold" role="status">{sugestao.titulo}</h4>
        <ol className="list-decimal space-y-1 pl-5 text-sm">{sugestao.perguntas.map(p=><li key={p.id}>{p.titulo}</li>)}</ol>
        {confirmar&&<p role="alert" className="text-sm">Você tem alterações não salvas. Abrir um novo rascunho vai descartá-las.</p>}
        <button type="button" className={botao+" w-full"} onClick={abre}><ArrowUpRight size={15}/>{confirmar?"Descartar alterações e abrir novo":"Abrir no editor"}</button>
        {confirmar&&<button type="button" className={botao} onClick={()=>setConfirmar(false)}>Manter minhas alterações</button>}
        <p className="text-xs text-muted-foreground">Você revisa antes de salvar. Nada é enviado.</p>
      </section>}
    </div>
  </aside>;
}
