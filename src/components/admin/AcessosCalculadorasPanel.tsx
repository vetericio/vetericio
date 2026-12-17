import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, RefreshCw } from "lucide-react";
import { supabaseBanco } from "@/integrations/supabase/client";
import { rotaLerCalc, type PainelAcessosCalc, type PaginaCalc } from "@/public-calculadoras/metricas";

const nomes:Record<PaginaCalc,string>={vitrine:"Vitrine",fluidos:"Taxa de infusão",transfusao:"Transfusão sanguínea",norepinefrina:"Norepinefrina"};
const acoes={calcular:"Calculou",limpar:"Limpou os campos",conhecer:"Abriu o link Conheça o ORICSE"};
const fmt=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"});
const fnum=new Intl.NumberFormat("pt-BR");
const horario=(s:string)=>fmt.format(new Date(s));
const duracao=(s:number)=>s>0 ? (s>=60?`${Math.floor(s/60)} min ${s%60} s`:`${s} s`):"—";
const box="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const controle="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold focus-visible:outline-2 disabled:opacity-50";

async function obter(dias:number,sinal:AbortSignal) {
  const sessao=await supabaseBanco.auth.getSession();
  const token=sessao.data.session?.access_token;
  if(!token)throw new Error("Entre novamente no Admin Geral.");
  const r=await fetch(`${rotaLerCalc}?dias=${dias}`,{method:"POST",headers:{Authorization:"Bearer "+token},credentials:"omit",cache:"no-store",signal:sinal});
  const j=await r.json().catch(()=>null);
  if(!r.ok||!j||!Array.isArray(j.lista)||typeof j.total!=="number")throw new Error(j?.erro||"Não consegui carregar os acessos.");
  return j as PainelAcessosCalc;
}

export function AcessosCalculadorasPanel(){
  const [dias,setDias]=useState(7);
  const q=useQuery({queryKey:["calc-vitrine-acessos",dias],queryFn:({signal})=>obter(dias,signal),staleTime:20000,retry:false});
  const r=q.data;
  return <section aria-labelledby="acessos-calculadoras" className="grid gap-4 pb-6">
    <header className={box+" flex flex-wrap items-center justify-between gap-3"}>
      <div><h2 id="acessos-calculadoras" className="flex items-center gap-2 text-xl font-black"><BarChart3 size={21} aria-hidden/>Acessos das calculadoras</h2>
        <p className="mt-1 text-sm text-slate-600">Só a vitrine pública e os três links diretos. Horários de Brasília.</p></div>
      <button type="button" className={controle} onClick={()=>void q.refetch()} disabled={q.isFetching}><RefreshCw size={16} aria-hidden/>Atualizar</button>
    </header>
    <fieldset className="flex flex-wrap gap-2"><legend className="sr-only">Período</legend>
      {([[1,"Hoje"],[7,"7 dias"],[30,"30 dias"]] as const).map(([n,rotulo])=><button key={n} type="button" className={controle+(n===dias?" border-primary bg-primary/5 text-primary":" bg-white")} aria-pressed={n===dias} onClick={()=>setDias(n)}>{rotulo}</button>)}
    </fieldset>
    {q.isFetching&&<p role="status" className={box}>Carregando acessos…</p>}
    {q.error&&<p role="alert" className={box+" text-red-800"}>{q.error.message}</p>}
    {r&&<>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {([["Aberturas",fnum.format(r.total)],["Navegadores com permissão",fnum.format(r.navegadores)],["Navegadores com 2+ aberturas",fnum.format(r.retornos)],["Tempo ativo médio",duracao(r.tempoMedio)]] as const).map(([k,v])=><article key={k} className={box}><h3 className="text-sm text-slate-600">{k}</h3><p className="mt-1 text-xl font-bold tabular-nums">{v}</p></article>)}
      </div>
      <section className={box} aria-label="Aberturas por endereço">
        <h3 className="font-bold">Por endereço</h3>
        <dl className="mt-2 grid gap-1 sm:grid-cols-2">{Object.entries(nomes).map(([p,n])=><div key={p} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"><dt>{n}</dt><dd className="font-bold">{fnum.format(r.paginas[p as PaginaCalc]??0)}</dd></div>)}</dl>
        <p className="mt-3 text-xs leading-5 text-slate-600">Aberturas incluem recargas, não pessoas únicas. A medição começa após a ativação; não há histórico retroativo. O tempo médio considera aberturas com tempo registrado.</p>
      </section>
      <section className={box} aria-labelledby="calc-registros">
        <h3 id="calc-registros" className="font-bold">Últimos acessos com permissão</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">Até 100 aberturas no período. Cidade aproximada, IP parcial (sem guardar o IP completo) e ações sem os valores dos cálculos.</p>
        {!r.lista.length&&<p className="mt-4 text-sm text-slate-600">Ainda não há acessos com permissão neste período.</p>}
        <ul className="mt-3 space-y-2">{r.lista.map(v=><li key={v.id} className="rounded-xl border p-3">
          <div className="flex flex-wrap items-start justify-between gap-1">
            <p className="font-semibold">{nomes[v.pagina]??v.pagina}</p>
            <time className="text-xs text-slate-600" dateTime={v.abriu_em}>{horario(v.abriu_em)}</time>
          </div>
          <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            <div><dt className="inline text-slate-600">Local: </dt><dd className="inline">{[v.cidade,v.regiao,v.pais].filter(Boolean).join(" · ")||"Não identificado"}</dd></div>
            <div><dt className="inline text-slate-600">IP parcial: </dt><dd className="inline break-all font-mono text-xs">{v.rede||"Não disponível"}</dd></div>
            <div><dt className="inline text-slate-600">Aberturas do navegador: </dt><dd className="inline">{v.aberturas_navegador}</dd></div>
            <div><dt className="inline text-slate-600">Tempo ativo nesta página: </dt><dd className="inline">{duracao(v.ativo_s)}</dd></div>
          </dl>
          {v.acoes.length>0&&<details className="mt-2 text-sm"><summary className="cursor-pointer font-semibold">O que fez ({v.acoes.length})</summary>
            <ul className="mt-1 space-y-1 text-slate-700">{v.acoes.map(e=><li key={e.em}><time dateTime={e.em}>{horario(e.em)}</time> · {acoes[e.acao]}</li>)}</ul>
          </details>}
        </li>)}</ul>
      </section>
    </>}
  </section>;
}
