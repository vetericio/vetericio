import { ChevronDown, Search } from "lucide-react";
import { evidenciasApresentacoes } from "@/lib/bulario-apresentacoes-oficiais";
import { useEffect, useMemo, useState } from "react";
import { cardRotina, cardDocumental, catalogoRotina } from "@/lib/bulario-rotina";
import {
  apresentacoesPorMarca,
  buscaApresentacao,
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
  type EspecieCard,
  type MedicamentoCard,
  type OpcaoContextualizada,
} from "@/lib/bulario-cards";

const VINHO = "#4A1826";
const VINHO_SUAVE = "#7A344C";
const OCRE = "#C59A5C";
const BEGE = "#E8DCC8";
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

function Lista({ itens }: { itens: string[] }) {
  return (
    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm leading-snug break-words">
      {itens.map((item, indice) => (
        <li key={indice}>{item}</li>
      ))}
    </ul>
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
    <div className="min-w-0 rounded-lg bg-white/70 p-2 text-left">
      <p className="text-xs font-extrabold tracking-wide">CALCULADORA</p>
      <p className="text-xs font-medium">Simulação matemática, não prescrição.</p>
      {rotuloEmSoro(opcao, registro.principio_ativo) ? (
        <p className="mt-1 rounded bg-sky-100 px-1.5 py-1 text-xs font-extrabold text-sky-900">
          {rotuloEmSoro(opcao, registro.principio_ativo)}.
        </p>
      ) : null}
      <label className="mt-1 block text-xs font-bold">
        Peso do animal (kg)
        <input
          value={peso}
          onChange={(e) => setPeso(e.target.value)}
          inputMode="decimal"
          placeholder="Ex.: 4,5"
          aria-label={`Peso do animal em kg para ${registro.principio_ativo}`}
          className="mt-1 min-h-9 w-full rounded-md border bg-white px-2 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
          style={{ borderColor: OCRE, color: VINHO }}
        />
      </label>
      <p className="mt-1.5 text-xs font-extrabold">{titulo}</p>
      {resultado.tipo === "resultado" ? (
        <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-sm leading-snug">
          {resultado.linhas.map((linha) => (
            <li key={linha}>
              <b>{linha}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-0.5 text-xs font-semibold">{resultado.texto}</p>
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
    <div className="min-w-0 rounded-lg bg-white/70 p-2 text-left">
      <p className="text-xs font-extrabold tracking-wide">CALCULADORA</p>
      <p className="mt-1 text-sm font-extrabold">PROTOCOLO</p>
      <p className="text-xs font-medium">Cálculo bloqueado. Referência documental, não prescrição.</p>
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
      <div className="mt-1 grid gap-1" role="radiogroup" aria-label={`Escolha a dose de ${registro.principio_ativo}`}>
        {opcoes.map((opcao, indice) => {
          if (!contextoDeDoseAtivo(opcao)) return null;
          const ativa = indice === selecionada;
          // Preserve unidades inteiras, inclusive taxas e unidades por animal.
          const faixa = opcao.doseMinima === opcao.doseMaxima
            ? opcao.doseMinima : `${opcao.doseMinima} a ${opcao.doseMaxima}`;
          return (
            <button key={`${opcao.fonte}:${indice}`} type="button" role="radio" aria-checked={ativa}
              onClick={() => aoSelecionar(indice)}
              className="min-w-0 rounded-md border px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:ring-offset-1"
              style={ativa ? { background: VINHO, borderColor: VINHO, color: OFF_WHITE }
                : { background: "rgba(255,255,255,0.85)", borderColor: OCRE, color: VINHO }}>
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

function ResultadoApresentacao({registro, termo}: {registro: MedicamentoCard; termo: string}) {
  const {encontrados, marcaSemApresentacao} = buscaApresentacao(registro, termo);
  if (encontrados.length) return (
    <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs break-words" aria-label="Apresentação localizada na referência">
      <b>APRESENTAÇÃO LOCALIZADA NA REFERÊNCIA</b>
      <Lista itens={encontrados}/>
      <p className="mt-1">Confira a embalagem e a espécie. Não confirma disponibilidade ou uso clínico.</p>
    </div>
  );
  if (marcaSemApresentacao) return (
    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-900" aria-label="Apresentação não localizada">
      Nome encontrado. Apresentação pesquisada não localizada na referência; confira as apresentações abaixo.
    </p>
  );
  return null;
}

export function BularioCard({ registro, termo = "" }: { registro: MedicamentoCard; termo?: string }) {
  const especial=cardRotina(registro);
  if(especial){
    const felino=registro.especie==="gato";
    const documental=cardDocumental(especial);
    return (
      <article aria-label={`Card de ${registro.principio_ativo}, ${felino?"felino":"canino"}`} className="min-w-0 rounded-xl border bg-white p-3 shadow-sm" style={{borderColor:"#e5dccb"}}>
        <header className="flex flex-wrap items-center gap-2 border-b border-[#e5dccb] pb-1.5">
          <h3 className="text-lg font-extrabold break-words">{especial.nome}</h3>
          <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{background:felino?VINHO_SUAVE:VINHO,color:OFF_WHITE}}>{felino?"🐱 FELINO":"🐶 CANINO"}</span>
          {documental && <p className="text-xs text-muted-foreground">{especial.composicao}</p>}
        </header>
        <ResultadoApresentacao registro={registro} termo={termo}/>
        <section className="mt-2"><Titulo texto="PARA QUE SERVE" cor={VINHO}/><p className="mt-1 text-sm leading-snug">{especial.finalidade}</p></section>
        {documental ? <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <section><Titulo texto="APRESENTAÇÕES" cor={OCRE} corTexto={VINHO}/><Lista itens={especial.apresentacoes}/>{especial.registro && <p className="mt-1 text-xs">{especial.registro}</p>}</section>
          <section aria-label="Posologia documental" className="rounded-lg p-2" style={{background:BEGE,color:VINHO}}>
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
      </article>
    );
  }
  return <BularioCardCompleto registro={registro} termo={termo}/>;
}

function BularioCardCompleto({ registro, termo }: { registro: MedicamentoCard; termo: string }) {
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
  const { oficiais, conflitos, marcasOcultas } = evidenciasApresentacoes(registro.principio_ativo, registro.especie);
  const anteriores = apresentacoesPorMarca(registro.apresentacoes).filter(
    (item) => !marcasOcultas.has(item.marca.trim().toLowerCase()),
  );
  return (
    <article aria-label={`Card de ${registro.principio_ativo}, ${felino ? "felino" : "canino"}`}
      className="min-w-0 rounded-xl border bg-white p-2.5 shadow-sm sm:p-3" style={{ borderColor: "#e5dccb" }}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[#e5dccb] pb-1.5">
        <h3 className="min-w-0 break-words text-lg font-extrabold leading-tight">{registro.principio_ativo}</h3>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold"
          style={{ background: felino ? VINHO_SUAVE : VINHO, color: OFF_WHITE }}
        >
          {felino ? "🐱 FELINO" : "🐶 CANINO"}
        </span>
        <p className="min-w-0 break-words text-xs text-muted-foreground">{registro.classe_terapeutica}</p>
      </header>
      <ResultadoApresentacao registro={registro} termo={termo}/>

      <div className="mt-2 grid min-w-0 gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-2">
          <section>
            <Titulo texto="INDICAÇÕES" cor={VINHO} />
            <Lista itens={topicos(registro.indicacoes)} />
          </section>
          <section>
            <Titulo texto="APRESENTAÇÃO" cor={OCRE} corTexto={VINHO} />
            {oficiais.length > 0 && (
              <ul className="mt-1 list-disc space-y-1 pl-4 text-sm leading-snug break-words">
                {oficiais.map((item) => (
                  <li key={item.marca + item.fonte_url + item.apresentacao}>
                    <b>{item.marca}</b>{": "}{item.apresentacao}
                    <span className="block text-xs font-medium text-emerald-800">Fonte do fabricante localizada. Vigência MAPA pendente.</span>
                  </li>
                ))}
              </ul>
            )}
            {anteriores.length > 0 && oficiais.length > 0 && (
              <p className="mt-1 text-xs font-semibold text-muted-foreground">Outras apresentações do registro anterior</p>
            )}
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm leading-snug break-words">
              {anteriores.map((apresentacao, indice) => (
                <li key={indice}>
                  <b>{apresentacao.marca}</b>
                  {apresentacao.itens.length > 0 ? (
                    <span className={apresentacao.naoConfirmada ? "font-bold text-amber-700" : undefined}>
                      {": "}{apresentacao.itens.join(", ")}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            {conflitos.length > 0 && <ul className="mt-1 space-y-1 text-xs text-amber-900">
              {conflitos.map((item) => <li key={item.marca + item.status} className="rounded bg-amber-50 p-1.5"><b>Revisão: {item.marca}.</b> {item.nota}</li>)}
            </ul>}
          </section>
        </div>

        <section aria-label="Posologia e calculadora"
          className="grid min-w-0 content-start gap-1.5 rounded-lg p-2 sm:grid-cols-2"
          style={{ background: BEGE, color: VINHO }}
        >
          <div className="min-w-0">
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
          {opcao && podeSimular ? <Calculadora key={`${selecionada}:${registro.especie}`} registro={registro} opcao={opcao} /> :
            opcao?.tipo === "protocolo" ? <ProtocoloCalculadora registro={registro} opcao={opcao} /> :
            <div className="min-w-0 rounded-lg bg-white/70 p-2 text-left">
              <p className="text-xs font-extrabold">CALCULADORA</p>
              <p className="mt-1 text-xs font-semibold">{opcao?.tipo === "limite" ? "Cálculo bloqueado: limite, não é dose." : !opcao ? "Cálculo bloqueado: finalidade pendente de conferência." : "Cálculo bloqueado nesta dose."}</p>
            </div>}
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
          {selecao.mostrarSeletor ? <SeletorDose registro={registro} opcoes={opcoes} selecionada={selecionada}
            aoSelecionar={setSelecionada} exibirFontes={divergencia} /> : null}
        </section>

        <div className="min-w-0 space-y-1.5 md:col-span-2 xl:col-span-1">
          <section className="rounded-lg p-2 text-xs" style={{ background: "#FDECEC", color: "#7A1020" }}>
            <b>⚠️ CONTRAINDICAÇÕES:</b>
            <Lista itens={topicos(registro.contraindicacoes)} />
          </section>
          <section className="rounded-lg p-2 text-xs" style={{ background: "#FFF4E0", color: "#7A4A00" }}>
            <b>🔀 INTERAÇÕES:</b>
            <Lista itens={topicos(registro.interacoes)} />
          </section>
          {selo.tipo === "divergencia" ? (
            <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">
              Comparação histórica de valores: finalidade ainda não reconciliada.
            </p>
          ) : null}
        </div>
      </div>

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
          className="shrink-0 rounded-full px-2 py-0.5 font-bold"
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
    </article>
  );
}

export function BularioCards() {
  const [registros, setRegistros] = useState<MedicamentoCard[] | null>(null);
  const [termo, setTermo] = useState("");
  const [especie, setEspecie] = useState<EspecieCard>("todos");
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

  const contagens = useMemo(() => {
    const todos = registros ?? [];
    return {
      canino: todos.filter((r) => especieDoCard(r) === "canino").length,
      felino: todos.filter((r) => especieDoCard(r) === "felino").length,
      todos: todos.length,
    };
  }, [registros]);

  const filtrados = useMemo(
    () => filtrarCards(registros ?? [], termo, especie),
    [registros, termo, especie],
  );

  const botoes: { valor: EspecieCard; rotulo: string; total: number }[] = [
    { valor: "canino", rotulo: "🐶 CANINO", total: contagens.canino },
    { valor: "felino", rotulo: "🐱 FELINO", total: contagens.felino },
    { valor: "todos", rotulo: "TODOS", total: contagens.todos },
  ];

  return (
    <section aria-label="Cards de medicamentos" className="space-y-2">
      <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm font-bold text-red-900">
        Uso clínico bloqueado até revisão do médico-veterinário responsável. Card de referência,
        não é prescrição.
      </p>

      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Selecionar espécie">
        {botoes.map((botao) => (
          <button
            key={botao.valor}
            type="button"
            aria-pressed={especie === botao.valor}
            onClick={() => {
              setEspecie(botao.valor);
              setLimite(PAGINA);
            }}
            className="min-h-10 rounded-lg border px-1.5 py-1.5 text-sm font-bold"
            style={
              especie === botao.valor
                ? { background: VINHO, borderColor: VINHO, color: OFF_WHITE }
                : { background: "#ffffff", borderColor: VINHO, color: VINHO }
            }
          >
            {botao.rotulo}
            <small className="mt-1 block text-xs font-bold opacity-85">
              {botao.total} cards
            </small>
          </button>
        ))}
      </div>

      <label className="block text-sm font-semibold">
        Buscar por princípio, marca ou apresentação
        <span className="mt-1 flex items-center gap-2 rounded-xl border bg-white px-3 focus-within:border-primary">
          <Search size={20} className="shrink-0 text-muted-foreground" />
          <input
            value={termo}
            onChange={(e) => {
              setTermo(e.target.value);
              setLimite(PAGINA);
            }}
            placeholder="Ex.: meloxicam, Maxicam 0,2%"
            className="min-h-10 w-full min-w-0 text-sm outline-none"
          />
        </span>
      </label>

      <p aria-live="polite" className="text-sm font-semibold text-slate-700">
        {registros === null
          ? "Carregando cards..."
          : `${filtrados.length} ${filtrados.length === 1 ? "encontrado" : "encontrados"} · mostrando ${Math.min(limite, filtrados.length)}`}
      </p>

      {registros !== null && filtrados.length === 0 ? (
        <p className="rounded-xl border bg-white p-4 text-sm text-muted-foreground">
          Nenhum card encontrado. Experimente outro termo ou toque em TODOS.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {filtrados.slice(0, limite).map((registro) => (
            <BularioCard
              key={`${registro.principio_ativo}:${registro.especie}`}
              registro={registro}
              termo={termo}
            />
          ))}
        </div>
      )}

      {filtrados.length > limite ? (
        <button
          type="button"
          onClick={() => setLimite((atual) => atual + PAGINA)}
          className="min-h-12 w-full rounded-2xl border-[3px] bg-white text-lg font-black"
          style={{ borderColor: VINHO, color: VINHO }}
        >
          Mostrar mais cards ({filtrados.length - limite} restantes)
        </button>
      ) : null}
    </section>
  );
}
