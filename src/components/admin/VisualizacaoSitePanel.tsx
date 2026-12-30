import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, CalendarDays, Clock3, Globe2, MapPin, RefreshCw } from "lucide-react";
import { supabaseBanco } from "@/integrations/supabase/client";
import {
  FUSO_VISUALIZACOES, ROTA_LER_VISUALIZACOES,
  type IntervaloVisualizacoes, type RelatorioVisualizacoes,
} from "@/lib/oricse-visualizacoes";

const intervalos: [IntervaloVisualizacoes, string][] = [
  ["mes", "Mensal"], ["semana", "Semanal"], ["dia", "Diária"], ["hora", "Por hora"],
];
const numero = new Intl.NumberFormat("pt-BR");
const data = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_VISUALIZACOES, dateStyle: "short" });
const dataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_VISUALIZACOES, dateStyle: "short", timeStyle: "short" });
const mes = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "short", year: "numeric" });
const formatoLocal = (s: string) => data.format(new Date(s.slice(0, 10) + "T12:00:00-03:00"));
const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
const botao = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

async function buscarRelatorio(intervalo: IntervaloVisualizacoes, anterior: number, dia: string, signal: AbortSignal) {
  const sessao = await supabaseBanco.auth.getSession();
  const token = sessao.data.session?.access_token;
  if (!token) throw new Error("Entre novamente no Admin Geral.");
  const busca = new URLSearchParams({ intervalo, anterior: String(anterior) });
  if (intervalo === "hora" && dia) busca.set("data", dia);
  const resposta = await fetch(ROTA_LER_VISUALIZACOES + "?" + busca, {
    method: "POST", headers: { Authorization: "Bearer " + token }, credentials: "omit", signal,
  });
  const payload = await resposta.json();
  if (!resposta.ok || !payload || !Array.isArray(payload.serie)) {
    throw new Error(payload?.erro || "Não consegui carregar os dados. Tente atualizar.");
  }
  return payload as RelatorioVisualizacoes;
}

function rotuloPeriodo(valor: string, intervalo: IntervaloVisualizacoes) {
  if (intervalo === "hora") return valor.slice(11, 16);
  if (intervalo === "mes") return mes.format(new Date(valor.slice(0, 10) + "T12:00:00Z"));
  return (intervalo === "semana" ? "Semana de " : "") + formatoLocal(valor);
}

function Ranking({ lista }: { lista: RelatorioVisualizacoes["origem"] }) {
  const maior = Math.max(1, ...lista.map((item) => item.total));
  if (!lista.length) return <p className="text-sm text-slate-600">Ainda não há dados.</p>;
  return <ol className="grid gap-4">{lista.map(({ nome, total }) => <li key={nome} className="grid gap-1.5">
    <div className="flex justify-between gap-3 text-sm"><span className="break-words">{nome}</span><strong>{numero.format(total)}</strong></div>
    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><div className="h-full rounded-full bg-violet-600" style={{ width: (total / maior) * 100 + "%" }} /></div>
  </li>)}</ol>;
}

export function VisualizacaoSitePanel() {
  const [intervalo, setIntervalo] = useState<IntervaloVisualizacoes>("dia");
  const [anterior, setAnterior] = useState(0);
  const [dia, setDia] = useState("");
  const q = useQuery({
    queryKey: ["oricse-visualizacoes-site", intervalo, anterior, dia],
    queryFn: ({ signal }) => buscarRelatorio(intervalo, anterior, dia, signal),
    staleTime: 30_000, retry: false,
  });
  const r = q.data;
  const indicadores = r ? [["Desde o início da medição", r.total], ["Este mês", r.mes], ["Esta semana", r.semana], ["Hoje", r.hoje], ["Nesta hora", r.hora]] as const : [];
  return <section className="grid gap-4 pb-6" aria-labelledby="visualizacao-site-titulo">
    <header className={card + " flex flex-wrap items-center justify-between gap-3"}>
      <div><p className="text-xs font-bold uppercase tracking-widest text-violet-700">Site público</p>
        <h2 id="visualizacao-site-titulo" className="mt-1 text-2xl font-black tracking-tight">Visualização do site</h2>
        <p className="mt-1 text-sm text-slate-600">Páginas públicas de oricse.com.br. Não inclui Admin, clínicas nem Portal do Responsável pelo Animal.</p>
      </div>
      <button type="button" className={botao} onClick={() => void q.refetch()} disabled={q.isFetching}><RefreshCw size={16} aria-hidden /> Atualizar</button>
    </header>
    {q.isFetching && <div className={card} role="status"><p className="mb-2 text-sm font-medium">Carregando visualizações…</p><progress className="block h-2 w-full accent-violet-700" aria-label="Carregando visualizações do site" /></div>}
    {q.error && <p className={card + " text-sm text-red-800"} role="alert">{q.error.message}</p>}
    {r && <>
      <aside className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-slate-700">
        {r.inicio ? <>Primeira visualização registrada: <strong>{dataHora.format(new Date(r.inicio))}</strong>. O período anterior não está incluído.</>
          : <>Aguardando a primeira visualização registrada. Não há histórico anterior disponível neste painel.</>}
        {" "}Horário de Brasília. Visualizações não são visitantes únicos.
      </aside>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {indicadores.map(([titulo, valor]) => <article key={titulo} className={card}><p className="text-sm font-semibold text-slate-600">{titulo}</p><p className="mt-2 text-2xl font-black tabular-nums">{r.inicio ? numero.format(valor) : "—"}</p></article>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {([["Melhor dia", r.melhorDia], ["Pior dia", r.piorDia]] as const).map(([titulo, melhor]) => <article key={titulo} className={card}>
          <h3 className="flex items-center gap-2 font-bold"><CalendarDays size={17} aria-hidden />{titulo}</h3>
          <p className="mt-2 text-sm text-slate-700">{melhor ? <>{formatoLocal(melhor.periodo)} · <strong>{numero.format(melhor.total)}</strong> visualizações{melhor.empates > 1 ? ` (empate entre ${melhor.empates} dias)` : ""}</> : "Ainda não há um dia completo para comparar."}</p>
          <p className="mt-1 text-xs text-slate-600">Desconsidera o primeiro dia parcial e o dia de hoje.</p>
        </article>)}
      </div>
      <section className={card} aria-labelledby="historico-visualizacoes">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="historico-visualizacoes" className="flex items-center gap-2 font-bold"><BarChart3 size={18} aria-hidden /> Histórico de visualizações</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Agrupar visualizações">
            {intervalos.map(([valor, rotulo]) => <button type="button" key={valor} className={botao + (valor === intervalo ? " !border-violet-700 !bg-violet-50 text-violet-800" : "")} aria-pressed={valor === intervalo} onClick={() => { setIntervalo(valor); setAnterior(0); }}>{rotulo}</button>)}
          </div>
        </div>
        {intervalo === "hora" && <label className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold"><Clock3 size={17} aria-hidden /> Dia
          <input type="date" className={botao} value={dia || r.dataRelatorio} min={r.inicio ? new Intl.DateTimeFormat("en-CA", {timeZone:FUSO_VISUALIZACOES}).format(new Date(r.inicio)) : undefined} max={r.atualizado ? new Intl.DateTimeFormat("en-CA", {timeZone:FUSO_VISUALIZACOES}).format(new Date(r.atualizado)) : undefined} onChange={(e) => setDia(e.target.value)} />
        </label>}
        {!r.serie.length ? <p className="mt-4 text-sm text-slate-600">Sem registros para exibir neste período.</p> :
          <table className="mt-4 w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-600"><th scope="col" className="py-2 text-left">Período</th><th scope="col" className="py-2 text-right">Visualizações</th></tr></thead>
            <tbody>{r.serie.map((p) => <tr key={p.periodo} className="border-b border-slate-100"><th scope="row" className="py-2 text-left font-medium">{rotuloPeriodo(p.periodo, intervalo)}</th><td className="py-2 text-right tabular-nums">{numero.format(p.total)}</td></tr>)}</tbody>
          </table>}
        {intervalo !== "hora" && (r.temAnteriores || anterior > 0) && <div className="mt-3 flex flex-wrap gap-2"><button className={botao} type="button" disabled={!r.temAnteriores || anterior + 15 > 2000} onClick={() => setAnterior(anterior + 15)}>Mais antigos</button><button className={botao} type="button" disabled={!anterior} onClick={() => setAnterior(Math.max(0, anterior - 15))}>Mais recentes</button></div>}
      </section>
      <div className="grid gap-3 md:grid-cols-2">
        <section className={card} aria-label="Origem das visualizações"><h3 className="mb-1 flex items-center gap-2 font-bold"><Globe2 size={18} aria-hidden /> De onde vieram</h3>
          <p className="mb-4 text-xs text-slate-600">Desde a primeira medição. Alguns aplicativos e navegadores não informam a origem.</p><Ranking lista={r.origem} /></section>
        <section className={card} aria-label="Cidades das visualizações"><h3 className="mb-1 flex items-center gap-2 font-bold"><MapPin size={18} aria-hidden /> Cidades</h3>
          <p className="mb-4 text-xs text-slate-600">Até 30 cidades com mais visualizações desde o início da medição. A localização é aproximada.</p><Ranking lista={r.cidades} /></section>
      </div>
      <p className="text-xs text-slate-600">Atualizado em {dataHora.format(new Date(r.atualizado))}.</p>
    </>}
  </section>;
}
