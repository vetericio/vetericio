import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  apresentacoesPorMarca,
  calculadoraDose,
  especieDoCard,
  filtrarCards,
  indiceDosePadrao,
  opcoesDose,
  seloDose,
  topicos,
  type EspecieCard,
  type MedicamentoCard,
  type OpcaoDose,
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
      className="inline-block rounded-lg px-3 py-1 text-base font-black tracking-wide"
      style={{ background: cor, color: corTexto }}
    >
      {texto}
    </span>
  );
}

function Lista({ itens }: { itens: string[] }) {
  return (
    <ul className="mt-3 list-disc space-y-1 pl-6 text-lg leading-relaxed">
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
  opcao: OpcaoDose;
}) {
  const [peso, setPeso] = useState("");
  // A calculadora acompanha a dose selecionada no card.
  const resultado = calculadoraDose(
    { dose_minima: opcao.doseMinima, dose_maxima: opcao.doseMaxima },
    peso,
  );
  return (
    <div className="rounded-xl bg-white/70 p-4 text-left">
      <p className="text-center text-sm font-extrabold tracking-widest">CALCULADORA</p>
      <label className="mt-3 block text-base font-bold">
        Peso do animal (kg)
        <input
          value={peso}
          onChange={(e) => setPeso(e.target.value)}
          inputMode="decimal"
          placeholder="Ex.: 4,5"
          aria-label={`Peso do animal em kg para ${registro.principio_ativo}`}
          className="mt-1 min-h-12 w-full rounded-xl border-2 bg-white px-3 text-xl font-bold outline-none"
          style={{ borderColor: OCRE, color: VINHO }}
        />
      </label>
      <p className="mt-3 text-base font-extrabold">Quantas mg por dose</p>
      {resultado.tipo === "resultado" ? (
        <ul className="mt-1 list-disc space-y-1 pl-6 text-lg leading-relaxed">
          {resultado.linhas.map((linha) => (
            <li key={linha}>
              <b>{linha}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-base font-semibold">{resultado.texto}</p>
      )}
    </div>
  );
}

function SeletorDose({
  registro,
  opcoes,
  selecionada,
  aoSelecionar,
}: {
  registro: MedicamentoCard;
  opcoes: OpcaoDose[];
  selecionada: number;
  aoSelecionar: (indice: number) => void;
}) {
  if (opcoes.length < 2) return null;
  return (
    <div className="min-[520px]:col-span-2">
      <p className="text-center text-sm font-extrabold tracking-widest">ESCOLHA A DOSE</p>
      <div
        className="mt-3 grid gap-2"
        role="radiogroup"
        aria-label={`Escolha a dose de ${registro.principio_ativo}`}
      >
        {opcoes.map((opcao, indice) => {
          const ativa = indice === selecionada;
          const faixa =
            opcao.doseMinima === opcao.doseMaxima
              ? opcao.doseMinima
              : `${opcao.doseMinima.replace(/\s+\S+$/, "")} a ${opcao.doseMaxima}`;
          return (
            <button
              key={`${opcao.fonte}:${opcao.doseMinima}:${opcao.doseMaxima}:${indice}`}
              type="button"
              role="radio"
              aria-checked={ativa}
              onClick={() => aoSelecionar(indice)}
              className="rounded-xl border-[3px] px-4 py-3 text-left"
              style={
                ativa
                  ? { background: VINHO, borderColor: VINHO, color: OFF_WHITE }
                  : opcao.bretas
                    ? { background: "#ffffff", borderColor: OCRE, color: VINHO }
                    : { background: "rgba(255,255,255,0.6)", borderColor: "transparent", color: VINHO }
              }
            >
              <span className="flex flex-wrap items-center gap-2">
                <b className="text-[20px]">{faixa}</b>
                <span className="text-[15px] font-bold">{opcao.viaFrequenciaTexto}</span>
                {opcao.bretas ? (
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[13px] font-black"
                    style={
                      ativa
                        ? { background: OCRE, color: VINHO }
                        : { background: VINHO, color: OFF_WHITE }
                    }
                  >
                    ★ Bretas, dose certa
                  </span>
                ) : null}
                {ativa ? <span className="text-[13px] font-black">SELECIONADA</span> : null}
              </span>
              <span className="mt-0.5 block text-[14px] font-semibold opacity-85">
                Fonte: {opcao.fonte}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Card({ registro }: { registro: MedicamentoCard }) {
  const felino = especieDoCard(registro) === "felino";
  const selo = seloDose(registro);
  const opcoes = opcoesDose(registro);
  const [selecionada, setSelecionada] = useState(() => indiceDosePadrao(registro, opcoes));
  const opcao = opcoes[selecionada] ?? opcoes[0];
  const fontes = [registro.fonte_dose_principal, registro.fonte_url, registro.fonte_apresentacoes]
    .filter(Boolean)
    .join(" · ");
  return (
    <article className="rounded-[20px] border bg-white p-5 shadow-sm" style={{ borderColor: "#e5dccb" }}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[28px] font-extrabold leading-tight">{registro.principio_ativo}</h3>
        <span
          className="whitespace-nowrap rounded-full px-3.5 py-1.5 text-[15px] font-bold"
          style={{ background: felino ? VINHO_SUAVE : VINHO, color: OFF_WHITE }}
        >
          {felino ? "🐱 FELINO" : "🐶 CANINO"}
        </span>
      </div>
      <p className="mt-1 text-[15px] text-muted-foreground">{registro.classe_terapeutica}</p>

      <section className="mt-5">
        <Titulo texto="INDICAÇÕES" cor={VINHO} />
        <Lista itens={topicos(registro.indicacoes)} />
      </section>

      <section
        className="mt-5 grid gap-3 rounded-2xl p-4 min-[520px]:grid-cols-2"
        style={{ background: BEGE, color: VINHO }}
      >
        <div>
          <p className="text-center text-sm font-extrabold tracking-widest">POSOLOGIA</p>
          <ul className="mt-3 space-y-2 text-xl">
            <li className="rounded-xl bg-white/60 px-4 py-2.5">
              Dose mínima: <b className="text-[22px]">{opcao.doseMinima}</b>
            </li>
            <li className="rounded-xl bg-white/60 px-4 py-2.5">
              Dose máxima: <b className="text-[22px]">{opcao.doseMaxima}</b>
            </li>
          </ul>
          <p className="mt-3 text-center text-[17px] font-bold">{opcao.viaFrequenciaTexto}</p>
          <p className="mt-1 text-center text-[14px] font-semibold">Fonte: {opcao.fonte}</p>
          {registro.posologia_bula ? (
            <p className="mt-2 text-sm font-semibold">Bula: {registro.posologia_bula}</p>
          ) : null}
        </div>
        <Calculadora registro={registro} opcao={opcao} />
        <SeletorDose
          registro={registro}
          opcoes={opcoes}
          selecionada={selecionada}
          aoSelecionar={setSelecionada}
        />
      </section>

      <section className="mt-5">
        <Titulo texto="APRESENTAÇÃO" cor={OCRE} corTexto={VINHO} />
        <ul className="mt-3 list-disc space-y-2.5 pl-6 text-lg leading-relaxed">
          {apresentacoesPorMarca(registro.apresentacoes).map((apresentacao, indice) => (
            <li key={indice}>
              <b>{apresentacao.marca}</b>
              {apresentacao.itens.length > 0 ? (
                <>
                  <br />
                  <span className={apresentacao.naoConfirmada ? "font-bold text-amber-700" : undefined}>
                    {apresentacao.itens.join(", ")}
                  </span>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5 rounded-2xl p-4 text-base" style={{ background: "#FDECEC", color: "#7A1020" }}>
        <b>⚠️ CONTRAINDICAÇÕES:</b>
        <Lista itens={topicos(registro.contraindicacoes)} />
      </section>

      <section className="mt-3 rounded-2xl p-4 text-base" style={{ background: "#FFF4E0", color: "#7A4A00" }}>
        <b>🔀 INTERAÇÕES:</b>
        <Lista itens={topicos(registro.interacoes)} />
      </section>

      {selo.tipo === "divergencia" ? (
        <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          {registro.dose_conferida.replace(/^DIVERGENCIA:\s*/, "Divergência: ")}
        </p>
      ) : null}

      <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
        <span className="min-w-0 break-all">Fontes: {fontes}</span>
        <span
          className="whitespace-nowrap rounded-full px-3 py-1 font-extrabold"
          style={
            selo.tipo === "ok"
              ? { background: "#E6F4EA", color: "#137333" }
              : selo.tipo === "divergencia"
                ? { background: "#FFF4E0", color: "#7A4A00" }
                : { background: "#eeeeee", color: "#666666" }
          }
        >
          {selo.texto}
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
      if (ativo) setRegistros(modulo.default as MedicamentoCard[]);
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
    <section aria-label="Cards de medicamentos" className="space-y-4">
      <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-base font-bold text-red-900">
        Uso clínico bloqueado até revisão do médico-veterinário responsável. Card de referência,
        não é prescrição.
      </p>

      <div className="grid grid-cols-3 gap-3" role="group" aria-label="Selecionar espécie">
        {botoes.map((botao) => (
          <button
            key={botao.valor}
            type="button"
            aria-pressed={especie === botao.valor}
            onClick={() => {
              setEspecie(botao.valor);
              setLimite(PAGINA);
            }}
            className="rounded-[18px] border-[3px] px-2 py-5 text-[22px] font-black"
            style={
              especie === botao.valor
                ? { background: VINHO, borderColor: VINHO, color: OFF_WHITE }
                : { background: "#ffffff", borderColor: VINHO, color: VINHO }
            }
          >
            {botao.rotulo}
            <small className="mt-1 block text-[15px] font-bold opacity-85">
              {botao.total} cards
            </small>
          </button>
        ))}
      </div>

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
            className="min-h-12 w-full min-w-0 text-base outline-none"
          />
        </span>
      </label>

      <p aria-live="polite" className="text-sm font-semibold text-slate-700">
        {registros === null
          ? "Carregando cards..."
          : `${filtrados.length} ${filtrados.length === 1 ? "card visível" : "cards visíveis"}`}
      </p>

      {registros !== null && filtrados.length === 0 ? (
        <p className="rounded-xl border bg-white p-4 text-sm text-muted-foreground">
          Nenhum card encontrado. Experimente outro termo ou toque em TODOS.
        </p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filtrados.slice(0, limite).map((registro) => (
            <Card
              key={`${registro.principio_ativo}:${registro.especie}`}
              registro={registro}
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
