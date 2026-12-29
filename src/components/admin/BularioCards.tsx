import { ChevronDown, Search } from "lucide-react";
import { evidenciasApresentacoes } from "@/lib/bulario-apresentacoes-oficiais";
import { useEffect, useMemo, useRef, useState } from "react";
import { cardRotina, cardDocumental, catalogoRotina } from "@/lib/bulario-rotina";
import {
  apresentacoesPorMarca,
  calculadoraDose,
  contextoDeDoseAtivo,
  especieDoCard,
  filtrarCards,
  haDivergenciaDose,
  opcoesDoseContextualizadas,
  referenciasCard,
  rotuloEmSoro,
  selecaoPorObjetivo,
  seloDose,
  tituloCalculadora,
  topicos,
  type MedicamentoCard,
  type OpcaoContextualizada,
} from "@/lib/bulario-cards";

const VINHO = "#4A1826";
const VINHO_SUAVE = "#7A344C";
const OCRE = "#C59A5C";
const OFF_WHITE = "#FBF7F2";
const PAGINA = 60;

function Titulo({ texto, cor, corTexto = OFF_WHITE }: { texto: string; cor: string; corTexto?: string }) {
  return (
    <span
      className="inline-block rounded px-2 py-0.5 text-xs font-bold tracking-wide"
      style={{ background: cor, color: corTexto }}
    >
      {texto}
    </span>
  );
}

function Lista({ itens, colunas = false }: { itens: string[]; colunas?: boolean }) {
  return (
    <ul className={`mt-1 list-disc space-y-0.5 pl-4 text-sm leading-snug break-words ${colunas ? "md:columns-2 xl:columns-3 gap-x-6" : ""}`} style={{ overflowWrap: "anywhere" }}>
      {itens.map((item, indice) => (
        <li key={indice} className="break-inside-avoid mb-1">{item}</li>
      ))}
    </ul>
  );
}

type EspecieVisivel = "canino" | "felino";
type AlternanciaEspecie = {
  opcoes: EspecieVisivel[];
  aoSelecionar: (especie: EspecieVisivel) => void;
};
function rotuloEspecie(especie: EspecieVisivel) {
  return especie === "felino" ? "🐱 FELINO" : "🐶 CANINO";
}

function CabecalhoConsole({ nome, classe, felino, alternancia }: { nome: string; classe?: string; felino: boolean; alternancia?: AlternanciaEspecie }) {
  const atual = felino ? "felino" : "canino";
  return (
    <header data-bulario-console="08" className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-t-xl px-4 py-4 text-white sm:px-6 sm:py-5"
      style={{ background: "linear-gradient(105deg, #173d64 0%, #106e70 100%)" }}>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-xs font-bold uppercase tracking-widest text-[#d0eafa]">ORICSE / Bulário veterinário</p>
        <h3 className="mt-1 min-w-0 text-[clamp(1.75rem,4vw,3.5rem)] font-black uppercase leading-tight tracking-tight" style={{ overflowWrap: "anywhere" }}>{nome}</h3>
        {classe && <p className="mt-1 text-sm font-medium text-[#d0eafa]" style={{ overflowWrap: "anywhere" }}>{classe}</p>}
      </div>
      <div className="shrink-0 text-right">
        {alternancia && alternancia.opcoes.length > 1 ? (
          <div role="group" aria-label={`Espécie de ${nome}`} data-bulario-especie-card="true" className="flex flex-wrap justify-end gap-2">
            {alternancia.opcoes.map(especie => (
              <button key={especie} type="button" aria-pressed={atual === especie}
                onClick={() => alternancia.aoSelecionar(especie)}
                className="min-h-10 rounded-lg border px-3 py-2 text-sm font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:text-base"
                style={atual === especie ? { background: "#e0f5fa", color: "#16485e", borderColor: "#e0f5fa" } : { background: "transparent", color: "#ffffff", borderColor: "#a8d3dd" }}>
                {rotuloEspecie(especie)}
              </button>
            ))}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-lg bg-[#e0f5fa] px-3 py-2 text-base font-extrabold text-[#16485e] sm:text-xl">{rotuloEspecie(atual)}</span>
        )}
        <p className="mt-1 text-xs font-semibold text-[#d0eafa]">Consulta documental</p>
      </div>
    </header>
  );
}

function ApresentacoesTexto({ registro }: { registro: MedicamentoCard }) {
  const { oficiais, conflitos, marcasOcultas } = evidenciasApresentacoes(registro.principio_ativo, registro.especie);
  const anteriores = apresentacoesPorMarca(registro.apresentacoes).filter(
    (item) => !marcasOcultas.has(item.marca.trim().toLowerCase()),
  );
  const porMarca = new Map<string, typeof oficiais>();
  for (const item of oficiais) porMarca.set(item.marca, [...(porMarca.get(item.marca) ?? []), item]);
  return (
    <section aria-label="APRESENTAÇÃO: apresentações e concentrações" data-bulario-apresentacoes="texto" className="min-w-0 rounded-lg border border-[#b6d4e0] bg-[#eaf4f8] p-3 sm:p-4">
      <p className="font-extrabold tracking-wide text-[#16496c]">APRESENTAÇÕES E CONCENTRAÇÕES</p>
      {oficiais.length > 0 && <div className="mt-2 grid min-w-0 gap-x-5 gap-y-3 xl:grid-cols-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))" }}>
        {[...porMarca.entries()].map(([marca, itens]) => (
          <div key={marca} className="min-w-0">
            <b>{marca}</b>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[#344b5c]" style={{ overflowWrap: "anywhere" }}>
              {itens.map(item => <li key={item.fonte_url + item.apresentacao}>{item.apresentacao}
                <span className="block text-xs font-medium text-emerald-800">Fonte do fabricante localizada. Vigência MAPA pendente.</span>
              </li>)}
            </ul>
          </div>
        ))}
      </div>}
      {anteriores.length > 0 && <p className="mt-3 text-xs font-semibold text-slate-600">Apresentações do registro anterior (em revisão)</p>}
      <div className="mt-2 grid min-w-0 gap-x-5 gap-y-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))" }}>
        {anteriores.map((apresentacao, indice) => (
          <div key={indice} className="min-w-0" style={{ overflowWrap: "anywhere" }}>
            <b>{apresentacao.marca}</b>
            {apresentacao.itens.length > 0 && <ul className={`mt-1 list-disc space-y-1 pl-5 text-sm ${apresentacao.naoConfirmada ? "font-bold text-amber-800" : "text-[#344b5c]"}`}>
              {apresentacao.itens.map((item, i) => <li key={i}>{item}</li>)}
            </ul>}
          </div>
        ))}
      </div>
      {conflitos.length > 0 && <ul className="mt-3 space-y-1 text-xs text-amber-900">
        {conflitos.map(item => <li key={item.marca + item.status} className="rounded bg-amber-50 p-1.5" style={{ overflowWrap: "anywhere" }}><b>Revisão: {item.marca}.</b> {item.nota}</li>)}
      </ul>}
    </section>
  );
}

function Calculadora({
  registro,
  opcao,
}: {
  registro: MedicamentoCard;
  opcao: OpcaoContextualizada;
}) {
  const [peso, setPeso] = useState("");
  // A calculadora acompanha a dose selecionada no card.
  const resultado = calculadoraDose(
    {
      dose_minima: opcao.doseMinima,
      dose_maxima: opcao.doseMaxima,
      viaFrequenciaTexto: opcao.viaFrequenciaTexto,
      limiteDiario: opcao.limiteDiario,
    },
    peso,
  );
  const titulo = tituloCalculadora({
    dose_minima: opcao.doseMinima,
    dose_maxima: opcao.doseMaxima,
  });
  return (
    <div data-bulario-calculadora="console" className="min-w-0 rounded-xl border-2 border-[#4f95aa] bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <p className="font-extrabold tracking-wide text-[#154767]">CALCULADORA DE DOSE</p>
        <p className="text-xs font-medium text-slate-600">Simulação matemática, não prescrição.</p>
      </div>
      {rotuloEmSoro(opcao, registro.principio_ativo) ? (
        <p className="mt-2 rounded bg-sky-100 px-2 py-1 text-xs font-extrabold text-sky-900">
          {rotuloEmSoro(opcao, registro.principio_ativo)}.
        </p>
      ) : null}
      {resultado.tipo === "aviso" ? (
        <p role="status" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">{resultado.texto}</p>
      ) : (
        <div className="mt-3 grid min-w-0 grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.15fr)_minmax(0,1.1fr)]">
          <label className="flex min-w-0 flex-col font-bold text-[#154767]">
            <span className="block text-xs uppercase tracking-wide">01 Peso do animal (kg)</span>
            <span className="mt-2 flex min-w-0 flex-1 items-center gap-1 rounded-lg border-2 border-[#237d97] bg-[#f2fafd] px-3 py-2 focus-within:ring-2 focus-within:ring-[#237d97]">
              <input
                value={peso}
                onChange={(e) => setPeso(e.target.value)}
                inputMode="decimal"
                placeholder="0,0"
                aria-label={`Peso do animal em kg para ${registro.principio_ativo}`}
                className="min-h-16 w-full min-w-0 bg-transparent text-4xl font-black text-[#153b57] outline-none placeholder:text-[#456b7f] sm:text-5xl"
              />
              <span className="shrink-0 text-lg text-[#1b5973]">kg</span>
            </span>
          </label>
          <div className="flex min-w-0 flex-col">
            <p className="text-xs font-bold uppercase tracking-wide text-[#154767]">02 {titulo}</p>
            <div role="status" aria-live="polite" aria-atomic="true" className="mt-2 min-h-20 flex-1 rounded-lg bg-[#226f8b] p-3 text-white" style={{ overflowWrap: "anywhere" }}>
              {resultado.tipo === "resultado" ? (
                <ul className="space-y-1">
                  {resultado.linhas.map((linha) => <li key={linha} className="text-xl font-extrabold leading-tight sm:text-2xl">{linha}</li>)}
                </ul>
              ) : <><p className="text-3xl font-black">···</p><p className="mt-1 text-xs">{resultado.texto}</p></>}
            </div>
          </div>
          <div className="flex min-w-0 flex-col">
            <p className="text-xs font-bold uppercase tracking-wide text-[#154767]">03 mL / comprimido</p>
            <div className="mt-2 min-h-20 flex-1 rounded-lg border border-amber-200 bg-[#fff4d9] p-3 text-amber-950">
              <p className="text-xl font-extrabold">Em revisão</p>
              <p className="mt-1 text-xs leading-snug">Conversão não disponível neste card. Consulte fichas detalhadas quando houver apresentação e esquema documentados.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function topicosProtocolo(nota: string): string[] {
  return nota
    .split(/;\s*/)
    .map((parte) => parte.trim())
    .filter(Boolean)
    .map((parte) => parte.endsWith(".") ? parte : `${parte}.`);
}

function ProtocoloCalculadora({
  registro,
  opcao,
}: {
  registro: MedicamentoCard;
  opcao: OpcaoContextualizada;
}) {
  const faixa = opcao.doseMinima === opcao.doseMaxima
    ? opcao.doseMinima
    : `${opcao.doseMinima} a ${opcao.doseMaxima}`;
  return (
    <div className="min-w-0 rounded-lg border border-[#4f95aa] bg-white p-3 text-left">
      <p className="text-xs font-extrabold tracking-wide">CALCULADORA</p>
      <p className="mt-1 text-sm font-extrabold">PROTOCOLO</p>
      <p className="mt-1 text-xs font-semibold">Cálculo bloqueado nesta dose. Protocolo de referência, confira a fonte.</p>
      {rotuloEmSoro(opcao, registro.principio_ativo) ? (
        <p className="mt-1 rounded bg-sky-100 px-1.5 py-1 text-xs font-extrabold text-sky-900">
          {rotuloEmSoro(opcao, registro.principio_ativo)}.
        </p>
      ) : null}
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm leading-snug break-words">
        <li><b>Situação:</b> {opcao.contexto}</li>
        <li><b>Dose:</b> {faixa}</li>
        <li><b>Via e frequência:</b> {opcao.viaFrequenciaTexto}</li>
        {topicosProtocolo(opcao.nota).map((topico) => (
          <li key={topico}>{topico}</li>
        ))}
        <li><b>Fonte:</b> {opcao.fonte}</li>
      </ul>
    </div>
  );
}

function SeletorDose({
  registro, opcoes, selecionada, aoSelecionar, exibirFontes,
}: {
  registro: MedicamentoCard;
  opcoes: OpcaoContextualizada[];
  selecionada: number | null;
  aoSelecionar: (indice: number) => void;
  exibirFontes: boolean;
}) {
  return (
    <div className="min-w-0 col-span-full">
      <p className="text-xs font-extrabold tracking-wide">ESCOLHA A DOSE</p>
      <div className="mt-1 grid gap-1" role="radiogroup" aria-label={`Escolha a dose de ${registro.principio_ativo}`}
        onKeyDown={(event) => {
          const botoes = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]'));
          const atual = botoes.indexOf(event.target as HTMLButtonElement);
          if (atual < 0 || !botoes.length) return;
          let proximo = atual;
          if (event.key === "ArrowRight" || event.key === "ArrowDown") proximo = (atual + 1) % botoes.length;
          else if (event.key === "ArrowLeft" || event.key === "ArrowUp") proximo = (atual - 1 + botoes.length) % botoes.length;
          else if (event.key === "Home") proximo = 0;
          else if (event.key === "End") proximo = botoes.length - 1;
          else return;
          event.preventDefault();
          botoes[proximo].focus();
          botoes[proximo].click();
        }}>
        {opcoes.map((opcao, indice) => {
          if (!contextoDeDoseAtivo(opcao)) return null;
          const ativa = indice === selecionada;
          // Preserve unidades inteiras, inclusive taxas e unidades por animal.
          const faixa = opcao.doseMinima === opcao.doseMaxima
            ? opcao.doseMinima : `${opcao.doseMinima} a ${opcao.doseMaxima}`;
          return (
            <button key={`${opcao.fonte}:${indice}`} type="button" role="radio" aria-checked={ativa}
              tabIndex={ativa ? 0 : -1}
              onClick={() => aoSelecionar(indice)}
              className="min-w-0 rounded-md border px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:ring-offset-1"
              style={ativa ? { background: "#226f8b", borderColor: "#226f8b", color: "#ffffff" }
                : { background: "rgba(255,255,255,0.85)", borderColor: "#8bbac9", color: "#154767" }}>
              <span className="block break-words text-sm font-extrabold">{opcao.contexto}</span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <b className="text-sm">{faixa}</b>
                <span className="text-xs font-bold">{opcao.viaFrequenciaTexto}</span>
                {opcao.tipo === "limite" ? <span className="text-xs font-bold">LIMITE, NÃO É DOSE</span> : null}
                {opcao.tipo === "protocolo" ? <span className="text-xs font-bold">PROTOCOLO NA CALCULADORA</span> : null}
                {opcao.tipo === "dose" && !opcao.simulavel ? <span className="text-xs font-bold">REVISÃO CLÍNICA, CÁLCULO BLOQUEADO</span> : null}
                {opcao.tipo === "pendente" ? <span className="text-xs font-bold">PENDENTE, CÁLCULO BLOQUEADO</span> : null}
                {rotuloEmSoro(opcao, registro.principio_ativo) ? (
                  <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-xs font-extrabold text-sky-900">
                    {rotuloEmSoro(opcao, registro.principio_ativo)}
                  </span>
                ) : null}
                {ativa ? <span className="text-xs font-bold">SELECIONADA</span> : null}
              </span>
              {opcao.nota && <span className="mt-0.5 block break-words text-xs">{opcao.nota}</span>}
              {exibirFontes && <span className="mt-0.5 block break-words text-xs font-medium">Fonte: {opcao.fonte}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function BularioCard({ registro, alternancia }: { registro: MedicamentoCard; alternancia?: AlternanciaEspecie }) {
  const especial=cardRotina(registro);
  if(especial){
    const felino=registro.especie==="gato";
    const documental=cardDocumental(especial);
    return (
      <article aria-label={`Card de ${registro.principio_ativo}, ${felino?"felino":"canino"}`} className="min-w-0 overflow-hidden rounded-xl border border-[#b6cad6] bg-[#f6fbfc] shadow-sm">
        <CabecalhoConsole nome={especial.nome} classe={documental ? especial.composicao : undefined} felino={felino} alternancia={alternancia} />
        <div className="min-w-0 space-y-3 p-3 sm:p-4">
        <section className="mt-2"><Titulo texto="PARA QUE SERVE" cor={VINHO}/><p className="mt-1 text-sm leading-snug">{especial.finalidade}</p></section>
        {documental ? <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <section data-bulario-apresentacoes="texto" className="col-span-full min-w-0 rounded-lg border border-[#b6d4e0] bg-[#eaf4f8] p-3"><p className="font-extrabold text-[#16496c]">APRESENTAÇÕES E CONCENTRAÇÕES</p><b>{especial.nome}</b><Lista itens={especial.apresentacoes}/>{especial.registro && <p className="mt-1 text-xs">{especial.registro}</p>}</section>
          <section aria-label="Posologia documental" className="col-span-full rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <b className="text-xs">ADMINISTRAÇÃO E DOSES DOCUMENTADAS</b><Lista itens={especial.protocolos}/>
            <p className="mt-1 text-xs font-bold">Cálculo bloqueado. Referência documental, não prescrição.</p>
          </section>
          <section className="rounded-lg bg-red-50 p-2 text-xs"><b>CONTRAINDICAÇÕES E PRECAUÇÕES</b><Lista itens={especial.contraindicacoes}/></section>
          <section className="rounded-lg bg-amber-50 p-2 text-xs"><b>INTERAÇÕES</b><Lista itens={especial.interacoes}/></section>
          <p className="sm:col-span-2 text-xs font-semibold text-amber-900">{especial.ressalva}</p>
        </div> : <p className="mt-2 rounded bg-amber-50 p-1.5 text-xs font-semibold text-amber-900">Finalidade em revisão clínica. Ficha informativa, sem dose ou calculadora.</p>}
        <footer className="mt-2 border-t border-[#e5dccb] pt-1.5 text-xs text-muted-foreground">
          <details aria-label="Fontes registradas" className="group">
            <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 font-bold [&::-webkit-details-marker]:hidden"><ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180"/>Fontes ({especial.fontes.length})</summary>
            <ul className="space-y-1 break-words" style={{overflowWrap:"anywhere"}}>{especial.fontes.map(fonte=><li key={fonte}>{fonte.startsWith("https://")?<a href={fonte} target="_blank" rel="noopener noreferrer" className="underline">{fonte}</a>:fonte}</li>)}</ul>
            <p className="mt-1">Uso clínico bloqueado até revisão do médico-veterinário responsável.</p>
          </details>
        </footer>
        </div>
      </article>
    );
  }
  return <BularioCardCompleto registro={registro} alternancia={alternancia}/>;
}

function BularioCardCompleto({ registro, alternancia }: { registro: MedicamentoCard; alternancia?: AlternanciaEspecie }) {
  const felino = especieDoCard(registro) === "felino";
  const selo = seloDose(registro);
  const { opcoes, alerta } = opcoesDoseContextualizadas(registro);
  const selecao = selecaoPorObjetivo(registro, opcoes);
  const [selecionada, setSelecionada] = useState<number>(selecao.indicePadrao);
  const candidata = opcoes[selecionada];
  const opcao = candidata && contextoDeDoseAtivo(candidata) ? candidata : opcoes[selecao.indicePadrao];
  // Só comparar referências quando existe a mesma finalidade e contexto conferidos.
  // Opções históricas sem finalidade não provam divergência clínica.
  const grupos = new Map<string, OpcaoContextualizada[]>();
  for (const o of opcoes.filter((o) => o.tipo === "dose" && o.simulavel)) {
    const chave = JSON.stringify([o.contexto, o.viaFrequenciaTexto, o.tipo]);
    grupos.set(chave, [...(grupos.get(chave) ?? []), o]);
  }
  const divergencia = [...grupos.values()].some((g) =>
    new Set(g.map((o) => o.fonte)).size > 1 && haDivergenciaDose(g, ""),
  );
  const podeSimular = opcao?.tipo === "dose" && opcao.simulavel;
  const fontes = referenciasCard(registro);
  return (
    <article aria-label={`Card de ${registro.principio_ativo}, ${felino ? "felino" : "canino"}`}
      className="min-w-0 overflow-hidden rounded-xl border border-[#b6cad6] bg-[#f6fbfc] shadow-sm" style={{ overflowWrap: "anywhere" }}>
      <CabecalhoConsole nome={registro.principio_ativo} classe={registro.classe_terapeutica} felino={felino} alternancia={alternancia} />
      <div className="min-w-0 space-y-3 p-3 sm:p-4">
        <section aria-label="Posologia e calculadora" className="grid min-w-0 gap-3 text-[#154767]">
          {selecao.mostrarSeletor ? <SeletorDose registro={registro} opcoes={opcoes} selecionada={selecionada}
            aoSelecionar={setSelecionada} exibirFontes={divergencia} /> : null}
          {opcao && podeSimular ? <Calculadora key={`${registro.principio_ativo}:${registro.especie}:${selecionada}`} registro={registro} opcao={opcao} /> :
            opcao?.tipo === "protocolo" ? <ProtocoloCalculadora registro={registro} opcao={opcao} /> :
            <div className="min-w-0 rounded-lg border border-amber-200 bg-amber-50 p-3 text-left text-amber-950">
              <p className="text-xs font-extrabold">CALCULADORA</p>
              <p role="status" className="mt-1 text-sm font-semibold">{opcao?.tipo === "limite" ? "Cálculo bloqueado: limite, não é dose." : !opcao ? "Cálculo bloqueado: finalidade pendente de conferência." : "Cálculo bloqueado nesta dose."}</p>
            </div>}

          <div className="min-w-0 space-y-1">
            <p className="text-xs font-extrabold tracking-wide">POSOLOGIA</p>
            {opcao ? <>
              <p className="mt-1 text-sm font-bold">{opcao.contexto}</p>
              <ul className="mt-1 space-y-1 text-sm leading-snug">
                <li className="rounded-md bg-white/60 px-2 py-1">Dose mínima: <b>{opcao.doseMinima}</b></li>
                <li className="rounded-md bg-white/60 px-2 py-1">Dose máxima: <b>{opcao.doseMaxima}</b></li>
              </ul>
              <p className="mt-1 text-sm font-bold break-words">{opcao.viaFrequenciaTexto}</p>
              {rotuloEmSoro(opcao, registro.principio_ativo) ? (
                <p className="mt-1 rounded-md bg-sky-100 px-2 py-1 text-sm font-extrabold text-sky-900">
                  {rotuloEmSoro(opcao, registro.principio_ativo)}
                </p>
              ) : null}
              {opcao.tipo === "limite" ? <p className="mt-1 text-sm font-extrabold">LIMITE, NÃO É DOSE</p> : null}
              {opcao.tipo !== "protocolo" && opcao.nota && <p className="mt-1 text-xs font-semibold break-words">{opcao.nota}</p>}
              {divergencia && <p className="mt-0.5 text-xs font-semibold break-words">Fonte: {opcao.fonte}</p>}
            </> : <p className="mt-1 text-sm font-bold">Finalidade em revisão. Nenhuma dose disponível para este contexto.</p>}
          </div>
          {alerta && <p className="col-span-full rounded-md bg-amber-50 p-2 text-xs font-semibold text-amber-900">{opcao ? alerta : "Dados históricos preservados para auditoria. Consulte as fontes registradas para conferência."}</p>}
          {!selecao.mostrarSeletor && opcoes.some((o, i) => i !== selecionada && contextoDeDoseAtivo(o)) ? (
            <section aria-label="Outras informações posológicas" className="col-span-full rounded-md bg-white/60 p-2 text-xs">
              <p className="font-extrabold">OUTRAS INFORMAÇÕES POSOLÓGICAS</p>
              <ul className="mt-1 space-y-1">
                {opcoes.map((o, i) => i === selecionada || !contextoDeDoseAtivo(o) ? null : (
                  <li key={i} className="rounded border border-[#e5dccb] p-1.5 break-words">
                    <b>{o.contexto}</b>: {o.doseMinima === o.doseMaxima ? o.doseMinima : `${o.doseMinima} a ${o.doseMaxima}`}. {o.viaFrequenciaTexto}.
                    {o.tipo === "limite" ? " LIMITE, NÃO É DOSE." : o.tipo === "protocolo" ? " PROTOCOLO NA CALCULADORA." : " Outra opção não selecionada."}
                    {o.nota && <span className="block">{o.nota}</span>}
                    {divergencia && <span className="block">Fonte: {o.fonte}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}


        </section>
        <ApresentacoesTexto registro={registro} />
        <section className="min-w-0">
          <p className="text-xs font-extrabold tracking-wide">PARA QUE SERVE / INDICAÇÕES</p>
          <Lista itens={topicos(registro.indicacoes)} />
        </section>
          <section className="min-w-0 rounded-lg bg-red-50 p-3 text-red-950">
            <b>⚠️ CONTRAINDICAÇÕES:</b>
            <Lista itens={topicos(registro.contraindicacoes)} colunas />
          </section>
          <section className="min-w-0 border-t border-[#b6d4e0] pt-3 text-amber-950">
            <b>🔀 INTERAÇÕES:</b>
            <Lista itens={topicos(registro.interacoes)} colunas />
          </section>
          {selo.tipo === "divergencia" ? (
            <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">
              Comparação histórica de valores: finalidade ainda não reconciliada.
            </p>
          ) : null}

      <footer className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-[#e5dccb] pt-1.5 text-xs text-muted-foreground">
        <details aria-label="Fontes registradas" className="group min-w-0 flex-1 basis-48" style={{ maxWidth: "100%", overflowWrap: "anywhere" }}>
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded font-bold focus-visible:outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180" />
            Fontes ({fontes.length})
          </summary>
          {fontes.length ? (
            <ul className="mt-1 grid min-w-0 grid-cols-1 gap-x-3 gap-y-0.5 lg:grid-cols-2">
              {fontes.map((fonte) => (
                <li key={fonte.texto} className="min-w-0 break-words" style={{ overflowWrap: "anywhere" }}>
                  <span className="font-semibold">{fonte.papeis.join(" / ")}: </span>
                  {fonte.href ? (
                    <a className="underline underline-offset-2" href={fonte.href} target="_blank" rel="noopener noreferrer">{fonte.texto}</a>
                  ) : fonte.texto}
                </li>
              ))}
            </ul>
          ) : <p>Não há referência registrada.</p>}
          <p className="mt-1">Referências registradas não equivalem a validação clínica.</p>
        </details>
        <span
          className="min-w-0 rounded-full px-2 py-0.5 font-bold"
          style={
            selo.tipo === "ok"
              ? { background: "#E6F4EA", color: "#137333" }
              : selo.tipo === "divergencia"
                ? { background: "#FFF4E0", color: "#7A4A00" }
                : { background: "#eeeeee", color: "#666666" }
          }
        >
          {selo.tipo === "ok" ? "Referência em revisão clínica" : selo.texto}
        </span>
      </footer>

      </div>
    </article>
  );
}

export type GrupoBulario = {
  principio: string;
  registros: MedicamentoCard[];
  correspondencias: MedicamentoCard[];
};

/** Conserva fichas por espécie. A busca por marca continua respeitando o filtro de cada ficha. */
export function agruparCardsPorPrincipio(registros: MedicamentoCard[], termo: string): GrupoBulario[] {
  const porPrincipio = new Map<string, MedicamentoCard[]>();
  for (const registro of registros) {
    const chave = registro.principio_ativo;
    porPrincipio.set(chave, [...(porPrincipio.get(chave) ?? []), registro]);
  }
  const correspondencias = filtrarCards(registros, termo, "todos");
  const grupos = new Map<string, GrupoBulario>();
  for (const ficha of correspondencias) {
    const chave = ficha.principio_ativo;
    const grupo = grupos.get(chave) ?? { principio: chave, registros: porPrincipio.get(chave) ?? [ficha], correspondencias: [] };
    grupo.correspondencias.push(ficha);
    grupos.set(chave, grupo);
  }
  return [...grupos.values()];
}

export function CardPorEspecie({ grupo }: { grupo: GrupoBulario }) {
  // O primeiro resultado da busca determina a espécie inicial, sem propagar marca ou dose.
  const primeira = grupo.correspondencias[0] ?? grupo.registros[0];
  const inicial = primeira ? especieDoCard(primeira) : "canino";
  const [selecionada, setSelecionada] = useState<EspecieVisivel>(inicial);
  const area = useRef<HTMLDivElement>(null);
  const focoAposTroca = useRef(false);
  useEffect(() => {
    if (!focoAposTroca.current) return;
    focoAposTroca.current = false;
    area.current?.querySelector<HTMLButtonElement>('[data-bulario-especie-card] button[aria-pressed="true"]')?.focus();
  }, [selecionada]);
  const opcoes = (["canino", "felino"] as const).filter(especie => grupo.registros.some(r => especieDoCard(r) === especie));
  const registro = grupo.registros.find(r => especieDoCard(r) === selecionada) ?? grupo.registros[0];
  if (!registro) return null;
  return <div ref={area} data-bulario-grupo={grupo.principio} className="min-w-0">
    <BularioCard
      key={`${registro.principio_ativo}:${registro.especie}`}
      registro={registro}
      alternancia={{ opcoes, aoSelecionar: (especie) => {
        if (especie === selecionada) return;
        focoAposTroca.current = true;
        setSelecionada(especie);
      } }}
    />
  </div>;
}

export function BularioCards() {
  const [registros, setRegistros] = useState<MedicamentoCard[] | null>(null);
  const [termo, setTermo] = useState("");
  const [limite, setLimite] = useState(PAGINA);

  useEffect(() => {
    let ativo = true;
    import("@/lib/bulario-medicamentos.json").then((modulo) => {
      if (ativo) setRegistros(catalogoRotina(modulo.default as MedicamentoCard[]));
    });
    return () => {
      ativo = false;
    };
  }, []);

  const grupos = useMemo(() => agruparCardsPorPrincipio(registros ?? [], termo), [registros, termo]);

  return (
    <section aria-label="Cards de medicamentos" className="space-y-2">
      <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm font-bold text-red-900">
        Uso liberado somente nos registros conferidos no Bretas 5ª edição. Os demais seguem bloqueados. Card de referência, não é prescrição.
      </p>

      <p className="text-xs font-medium text-slate-600">TODOS os princípios ativos. Escolha CANINO ou FELINO diretamente no card quando houver ficha para ambas as espécies.</p>

      <label className="block text-sm font-semibold">
        Buscar por princípio ou marca
        <span className="mt-1 flex items-center gap-2 rounded-xl border bg-white px-3 focus-within:border-primary">
          <Search size={20} className="shrink-0 text-muted-foreground" />
          <input
            value={termo}
            onChange={(e) => {
              setTermo(e.target.value);
              setLimite(PAGINA);
            }}
            placeholder="Ex.: meloxicam, Maxicam, dipirona"
            className="min-h-10 w-full min-w-0 text-sm outline-none"
          />
        </span>
      </label>

      <p aria-live="polite" className="text-sm font-semibold text-slate-700">
        {registros === null
          ? "Carregando cards..."
          : `${grupos.length} ${grupos.length === 1 ? "medicamento encontrado" : "medicamentos encontrados"} · mostrando ${Math.min(limite, grupos.length)}`}
      </p>

      {registros !== null && grupos.length === 0 ? (
        <p className="rounded-xl border bg-white p-4 text-sm text-muted-foreground">
          Nenhum card encontrado. Experimente outro princípio ou nome comercial.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {grupos.slice(0, limite).map(grupo => <CardPorEspecie key={`${grupo.principio}:${termo}`} grupo={grupo} />)}
        </div>
      )}

      {grupos.length > limite ? (
        <button
          type="button"
          onClick={() => setLimite((atual) => atual + PAGINA)}
          className="min-h-12 w-full rounded-2xl border-[3px] bg-white text-lg font-black"
          style={{ borderColor: VINHO, color: VINHO }}
        >
          Mostrar mais cards ({grupos.length - limite} restantes)
        </button>
      ) : null}
    </section>
  );
}
