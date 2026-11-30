import { ArrowDownRight, ArrowRight, BarChart3, CalendarDays, CircleHelp, LayoutGrid, Mail, MessageCircle, Network, Sparkles, UserRoundPlus, UsersRound, ShieldOff } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { ETAPAS, STATUS_EMAIL, type Etapa, type StatusEmail } from "@/lib/oricse-crm-comercial";

export const SECOES_CRM = [
  { id:"visao", titulo:"Visão geral", Icone:LayoutGrid },
  { id:"contatos", titulo:"Contatos", Icone:UsersRound },
  { id:"campanhas", titulo:"Criar campanha", Icone:Mail },
  { id:"consultar-campanha", titulo:"Consultar campanha", Icone:BarChart3 },
  { id:"canais", titulo:"Canais", Icone:Network },
  { id:"descadastros", titulo:"Descadastros", Icone:ShieldOff },
] as const;
export type SecaoCrm = typeof SECOES_CRM[number]["id"];
const f = (n:number|null|undefined)=>n == null ? "—" : n.toLocaleString("pt-BR");

export function NavegacaoCrm({ atual, trocar }:{atual:SecaoCrm; trocar:(s:SecaoCrm)=>void}) {
  return <nav aria-label="Áreas do CRM" className="grid grid-cols-2 gap-1.5 rounded-2xl border bg-card p-1.5 shadow-sm sm:grid-cols-3 lg:grid-cols-6">
    {SECOES_CRM.map(({id,titulo,Icone})=><button key={id} type="button" aria-current={id===atual?"page":undefined}
      className={"inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 "+
        (atual===id?"bg-primary text-primary-foreground shadow-sm":"text-muted-foreground hover:bg-muted hover:text-foreground")}
      onClick={()=>trocar(id)}><Icone size={16} aria-hidden="true"/>{titulo}</button>)}
  </nav>;
}

export function VisaoComercialCrm({ resumo, funil, contato, campanha, whatsapp, filtrarStatus, filtrarEtapa }:{
  resumo:Partial<Record<StatusEmail,number>>|null;funil:Partial<Record<Etapa,number>>|null;contato:()=>void;campanha:()=>void;whatsapp:()=>void;
  filtrarStatus:(s:StatusEmail)=>void;filtrarEtapa:(s:Etapa)=>void;
}) {
  const total=resumo?Object.values(resumo).reduce((a,b)=>a+b,0):null;
  const respondidos=resumo?.respondido;
  const enviados=resumo?((resumo.enviado??0)+(resumo.nao_respondido??0)+(resumo.respondido??0)):null;
  return <div className="grid gap-5">
    <header className="relative isolate overflow-hidden rounded-[1.75rem] bg-[#3c162c] px-5 py-7 text-[#fff9ef] shadow-lg sm:px-8 sm:py-9">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#903452,transparent_66%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-32 -z-10 h-[28rem] w-[28rem] rounded-[45%] border border-[#e6b1aa]/30 sm:-right-12">
        <div className="absolute inset-8 rounded-[44%] border border-[#e6b1aa]/25"><div className="absolute inset-8 rounded-[43%] border border-[#e6b1aa]/20" /></div>
      </div>
      <p className="mb-3 flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.24em] text-[#ffdecb]"><Sparkles size={16} aria-hidden="true" /> Oricse · Marketing</p>
      <h2 className="max-w-xl text-3xl font-black leading-tight tracking-tight sm:text-4xl" id="oricse-crm-comercial">Seu comercial, em um só lugar.</h2>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#f4dcdf] sm:text-base">Encontre o público certo, monte campanhas e acompanhe as oportunidades sem sair do Oricse.</p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <button type="button" onClick={campanha} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#fff3e5] px-4 text-sm font-black text-[#411a2b] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><Mail size={17} aria-hidden="true"/> Criar campanha <ArrowRight size={16} aria-hidden="true"/></button>
        <button type="button" onClick={contato} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/40 bg-white/5 px-4 text-sm font-bold text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><UserRoundPlus size={17} aria-hidden="true"/> Adicionar contatos</button>
      </div>
    </header>
    <div className="grid gap-3 sm:grid-cols-3" aria-label="Indicadores comerciais">
      {[
        {titulo:"Contatos na carteira",valor:total,texto:"Contatos ativos no CRM",Icone:UsersRound},
        {titulo:"E-mail já enviado",valor:enviados,texto:"Contatos com histórico de envio",Icone:Mail},
        {titulo:"Responderam",valor:respondidos,texto:"Respostas registradas no CRM",Icone:BarChart3},
      ].map(({titulo,valor,texto,Icone})=><article key={titulo} className="flex items-start gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:flex-col xl:flex-row">
        <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Icone size={18} aria-hidden="true"/></span>
        <div><p className="text-sm font-bold text-muted-foreground">{titulo}</p><p className="mt-1 text-3xl font-black tabular-nums tracking-tight">{f(valor)}</p><p className="text-xs text-muted-foreground">{texto}</p></div>
      </article>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Funil de oportunidades">
        <h3 className="flex items-center gap-2 font-extrabold"><BarChart3 size={19} aria-hidden="true" className="text-primary"/> Funil comercial</h3>
        <p className="mt-1 text-sm text-muted-foreground">Clique numa etapa para ver os contatos.</p>
        <ul className="mt-4 grid gap-1">
          {(Object.entries(ETAPAS) as [Etapa,string][]).map(([id,nome])=>{
            const n=funil?.[id];
            return <li key={id}><button type="button" onClick={()=>filtrarEtapa(id)} className="group grid w-full grid-cols-[minmax(80px,1fr)_2fr_40px] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold hover:bg-muted sm:text-sm">
              <span>{nome}</span><span className="h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary/70" style={{width:n!=null&&total?Math.min(100,n/total*100)+"%":"0%"}} /></span><span className="text-right tabular-nums">{f(n)}</span>
            </button></li>;
          })}
        </ul>
      </section>
      <section className="grid content-start gap-2 rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Atalhos comerciais">
        <h3 className="flex items-center gap-2 font-extrabold"><CircleHelp size={19} aria-hidden="true" className="text-primary"/> O que quer fazer?</h3>
        <button type="button" onClick={()=>filtrarStatus("nao_respondido")} className="mt-2 flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm font-semibold hover:bg-muted"><span>Ver quem não respondeu</span><ArrowDownRight size={16} aria-hidden="true" className="shrink-0 text-primary"/></button>
        <button type="button" onClick={whatsapp} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm font-semibold hover:bg-muted"><span className="flex items-center gap-2"><MessageCircle size={16} aria-hidden="true"/> Preparar WhatsApp</span><ArrowRight size={16} aria-hidden="true" className="shrink-0 text-primary"/></button>
        <Link to="/admin-solicitacoes-demonstracao" className="flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm font-semibold hover:bg-muted"><span className="flex items-center gap-2"><CalendarDays size={16} aria-hidden="true"/> Pedidos de demonstração</span><ArrowRight size={16} aria-hidden="true" className="shrink-0 text-primary"/></Link>
      </section>
    </div>
    <section aria-label="Etapas do e-mail" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {(Object.entries(STATUS_EMAIL) as [StatusEmail,string][]).map(([id,titulo])=><button key={id} type="button" onClick={()=>filtrarStatus(id)} className="flex flex-col gap-1 rounded-xl border bg-card px-3 py-2.5 text-left text-xs font-bold text-muted-foreground hover:border-primary/60">
        {titulo}<span className="text-xl font-black tabular-nums text-foreground">{f(resumo?.[id])}</span>
      </button>)}
    </section>
  </div>;
}
