import { useState, type FormEvent } from "react";
import { ArrowRight, ClipboardList, History, MapPin, UserRound } from "lucide-react";

export const setores = {
  recepcao: "Recepção",
  triagem: "Triagem",
  consultorio: "Consultório",
  exames: "Exames",
  internacao: "Internação",
  procedimento: "Procedimentos",
  alta: "Alta / saída",
};
export const passos = {
  triagem: "Fazer triagem",
  avaliacao: "Avaliar o paciente",
  exame: "Realizar exame",
  resultado: "Aguardar resultado",
  procedimento: "Realizar procedimento",
  monitoramento: "Monitorar o paciente",
  orientacoes: "Dar orientações de alta",
  liberacao: "Liberar o paciente",
};

type Edicao = {
  setor: keyof typeof setores;
  responsavelId: string;
  proximoPasso: keyof typeof passos;
};
type StatusJornada = "alterado" | "encerrado" | "voltou";
type Evento = Partial<Edicao> & {
  revisao: number;
  evento: StatusJornada | null;
  responsavelNome?: string | null;
  atualizadoEm?: string | null;
  autorNome?: string;
  chamadoEm?: string;
};
export type PacienteJornada = Evento & {
  id: string;
  animalId: string;
  animalNome: string;
  especie?: string;
  chegadaEm: string;
  chamadoEm: string;
};
export type JornadaTela = { pacientes: PacienteJornada[]; equipe: { id: string; nome: string }[] };
type Props = {
  dados: JornadaTela;
  carregando: boolean;
  somentePendenciasHoje?: boolean;
  indisponivel: boolean;
  operando: boolean;
  abrirFicha: (item: PacienteJornada) => void;
  atualizar: (item: PacienteJornada, evento: StatusJornada, edicao?: Edicao) => Promise<boolean>;
  historico: (id: string) => Promise<Evento[]>;
};

const formatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const dataHora = (iso?: string | null) => {
  const instante = new Date(iso || "");
  return Number.isNaN(instante.getTime()) ? "—" : formatter.format(instante);
};

function ordenarHistorico(
  paciente: PacienteJornada,
  eventos: Evento[],
): { id: string; instante: string; titulo: string; evento?: Evento }[] {
  const chamadas = new Set([
    paciente.chamadoEm,
    ...eventos.flatMap((e) => (e.chamadoEm ? [e.chamadoEm] : [])),
  ]);
  const marcos = [
    { id: "chegada", instante: paciente.chegadaEm, titulo: "Chegada" },
    ...Array.from(chamadas, (instante) => ({
      id: `chamada-${instante}`,
      instante,
      titulo: instante === paciente.chamadoEm ? "Chamada atual" : "Chamada anterior",
    })),
  ];
  const mudancas = eventos.map((e) => ({
    id: `mudanca-${e.revisao}`,
    instante: e.atualizadoEm || "",
    titulo:
      e.evento === "encerrado"
        ? "Encerrado na fila"
        : e.evento === "voltou"
          ? "Voltou à espera"
          : e.setor
            ? setores[e.setor]
            : "Destino atualizado",
    evento: e,
  }));
  return [...mudancas, ...marcos].sort((a, b) => Date.parse(b.instante) - Date.parse(a.instante));
}

const botao =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50";
const campo =
  "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground";

function Cartao({
  item,
  equipe,
  operando,
  indisponivel,
  abrirFicha,
  atualizar,
  historico,
}: Omit<Props, "dados" | "carregando"> & {
  item: PacienteJornada;
  equipe: JornadaTela["equipe"];
}) {
  const [edicao, setEdicao] = useState<{ base: PacienteJornada; valores: Partial<Edicao> } | null>(
    null,
  );
  const [painel, setPainel] = useState<"fechado" | "carregando" | "erro" | Evento[]>("fechado");
  const [confirmacao, setConfirmacao] = useState<"encerrado" | "voltou" | null>(null);
  const finalizado = item.evento === "encerrado";
  const encaminhado = item.evento === "alterado";
  const desatualizado =
    !!edicao && (edicao.base.revisao !== item.revisao || edicao.base.chamadoEm !== item.chamadoEm);

  async function carregarHistorico() {
    setPainel("carregando");
    try {
      setPainel(await historico(item.id));
    } catch {
      setPainel("erro");
    }
  }

  async function salvar(evento: StatusJornada, base = item, valores?: Edicao) {
    if (!(await atualizar(base, evento, valores))) return;
    setEdicao(null);
    setConfirmacao(null);
    if (painel !== "fechado") void carregarHistorico();
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edicao || desatualizado) return;
    const { setor, responsavelId, proximoPasso } = edicao.valores;
    if (setor && responsavelId && proximoPasso)
      void salvar("alterado", edicao.base, { setor, responsavelId, proximoPasso });
  }

  return (
    <article className="border-b border-border/70 p-4 last:border-0 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="break-words text-base font-bold">
          {item.animalNome}
          {item.especie && (
            <span className="ml-2 text-xs font-medium text-muted-foreground"> {item.especie}</span>
          )}
        </h3>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-bold ${encaminhado ? "bg-primary/10 text-primary" : "bg-muted text-foreground"}`}
        >
          {finalizado
            ? "Encerrado na fila"
            : encaminhado
              ? "Em acompanhamento"
              : "Chamado, sem destino"}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Chamado em {dataHora(item.chamadoEm)}
        {item.atualizadoEm ? ` · Atualizado em ${dataHora(item.atualizadoEm)}` : ""}
      </p>
      {!finalizado && (
        <dl className="mt-3 grid gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <MapPin aria-hidden="true" size={14} /> Setor atual
            </dt>
            <dd className="mt-1 text-sm font-bold">
              {item.setor ? setores[item.setor] : "Não definido"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <UserRound aria-hidden="true" size={14} /> Responsável
            </dt>
            <dd className="mt-1 break-words text-sm font-bold">
              {item.responsavelNome || "Não atribuído"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <ArrowRight aria-hidden="true" size={14} /> Próximo passo
            </dt>
            <dd className="mt-1 text-sm font-bold">
              {item.proximoPasso ? passos[item.proximoPasso] : "Atualizar destino"}
            </dd>
          </div>
        </dl>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {!finalizado && !edicao && (
          <button
            type="button"
            className={`${botao} border-primary bg-primary text-primary-foreground hover:bg-primary/90`}
            disabled={operando || indisponivel}
            onClick={() => {
              setConfirmacao(null);
              setEdicao({
                base: item,
                valores: {
                  setor: item.setor ?? undefined,
                  responsavelId: item.responsavelId ?? "",
                  proximoPasso: item.proximoPasso ?? undefined,
                },
              });
            }}
          >
            {encaminhado ? "Atualizar jornada" : "Definir destino"}
          </button>
        )}
        <button
          type="button"
          className={botao}
          disabled={operando || indisponivel}
          onClick={() => abrirFicha(item)}
        >
          Abrir ficha
        </button>
        <button
          type="button"
          className={botao}
          aria-expanded={painel !== "fechado"}
          onClick={() => (painel === "fechado" ? void carregarHistorico() : setPainel("fechado"))}
        >
          <History aria-hidden="true" size={16} /> Histórico
        </button>
        {!finalizado && !edicao && !confirmacao && (
          <>
            <button
              type="button"
              className={botao}
              disabled={operando || indisponivel}
              onClick={() => setConfirmacao("voltou")}
            >
              Voltar à espera
            </button>
            <button
              type="button"
              className={botao}
              disabled={operando || indisponivel}
              onClick={() => setConfirmacao("encerrado")}
            >
              Encerrar na fila
            </button>
          </>
        )}
      </div>
      {confirmacao && !finalizado && (
        <div className="mt-3 rounded-xl border p-3 text-sm">
          <p>
            {confirmacao === "encerrado"
              ? "Encerrar só o acompanhamento na fila? Isso não dá alta clínica nem altera o prontuário."
              : `Voltar ${item.animalNome} para a fila de espera? A trajetória registrada será preservada.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className={botao}
              onClick={() => void salvar(confirmacao)}
              disabled={operando || indisponivel}
            >
              Confirmar
            </button>
            <button type="button" className={botao} onClick={() => setConfirmacao(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {edicao && !finalizado && (
        <form onSubmit={enviar} className="mt-3 rounded-xl border p-3">
          <fieldset disabled={operando || indisponivel} className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold">
              Setor atual
              <select
                autoFocus
                className={campo}
                required
                value={edicao.valores.setor ?? ""}
                onChange={(e) =>
                  setEdicao({
                    ...edicao,
                    valores: { ...edicao.valores, setor: e.target.value as Edicao["setor"] },
                  })
                }
              >
                <option value="">Selecione o setor</option>
                {Object.entries(setores).map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Responsável
              <select
                className={campo}
                required
                value={edicao.valores.responsavelId ?? ""}
                onChange={(e) =>
                  setEdicao({
                    ...edicao,
                    valores: { ...edicao.valores, responsavelId: e.target.value },
                  })
                }
              >
                <option value="">Selecione alguém da equipe</option>
                {equipe.map(({ id, nome }) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Próximo passo
              <select
                className={campo}
                required
                value={edicao.valores.proximoPasso ?? ""}
                onChange={(e) =>
                  setEdicao({
                    ...edicao,
                    valores: {
                      ...edicao.valores,
                      proximoPasso: e.target.value as Edicao["proximoPasso"],
                    },
                  })
                }
              >
                <option value="">Selecione o que vem depois</option>
                {Object.entries(passos).map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          {equipe.length === 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              Não há usuários ativos para atribuir nesta clínica.
            </p>
          )}
          {desatualizado && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              Outra pessoa atualizou essa jornada. Cancele e abra novamente para ver os dados
              atuais.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="submit"
              className={`${botao} bg-primary text-primary-foreground hover:bg-primary/90`}
              disabled={operando || indisponivel || !equipe.length || desatualizado}
            >
              Salvar jornada
            </button>
            <button type="button" className={botao} onClick={() => setEdicao(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {painel !== "fechado" && (
        <div className="mt-3 rounded-xl border bg-background p-3 text-sm">
          <p className="font-bold">Histórico da fila</p>
          {painel === "carregando" ? (
            <p role="status" className="mt-1">
              Buscando histórico…
            </p>
          ) : painel === "erro" ? (
            <>
              <p role="alert" className="mt-1">
                Não foi possível carregar as alterações.
              </p>
              <button
                type="button"
                className={`${botao} mt-2`}
                onClick={() => void carregarHistorico()}
              >
                Tentar novamente
              </button>
            </>
          ) : (
            <ol className="mt-2 space-y-1">
              {ordenarHistorico(item, painel).map((linha) => {
                const e = linha.evento;
                return (
                  <li key={linha.id} className="break-words">
                    <strong>{linha.titulo}</strong>
                    {e?.responsavelNome && ` · Responsável: ${e.responsavelNome}`}
                    {e?.proximoPasso && ` · Próximo: ${passos[e.proximoPasso]}`}
                    <span className="block text-xs text-muted-foreground">
                      {dataHora(linha.instante)}
                      {e?.autorNome && ` · Atualizado por ${e.autorNome}`}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}

export function JornadaPacientes({ dados, carregando, somentePendenciasHoje, ...acoes }: Props) {
  const agora = Date.now();
  const finalizados = dados.pacientes.filter((p) => p.evento === "encerrado");
  const antigos = dados.pacientes.filter(
    (p) => !somentePendenciasHoje && !p.evento && agora - new Date(p.chamadoEm).getTime() > 86_400_000,
  );
  const idsAntigos = new Set(antigos.map((p) => p.id));
  const ativos = dados.pacientes.filter((p) => p.evento !== "encerrado" && !idsAntigos.has(p.id));
  const cartoes = (itens: PacienteJornada[]) =>
    itens.map((item) => <Cartao key={item.id} item={item} equipe={dados.equipe} {...acoes} />);
  return (
    <section
      aria-labelledby="jornada-titulo"
      className="mt-5 min-w-0 rounded-2xl border bg-card shadow-sm"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
        <div>
          <h2 id="jornada-titulo" className="flex items-center gap-2 font-bold">
            <ClipboardList size={19} className="text-primary" aria-hidden="true" /> Após a chamada
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Acompanhe onde o paciente está e o que acontece depois.
          </p>
        </div>
        {!carregando && !acoes.indisponivel && (
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
            {ativos.length} em acompanhamento
            {antigos.length > 0 && ` · ${antigos.length} para revisar`}
          </span>
        )}
      </header>
      {carregando ? (
        <p className="p-5 text-sm text-muted-foreground">Carregando a jornada…</p>
      ) : (
        <>
          {acoes.indisponivel && (
            <p role="alert" className="p-4 text-sm text-destructive">
              Não foi possível atualizar a jornada agora. Se houver dados na tela, podem estar
              desatualizados.
            </p>
          )}
          {ativos.length > 0 ? (
            cartoes(ativos)
          ) : !acoes.indisponivel ? (
            <p className="p-5 text-sm text-muted-foreground">
              {somentePendenciasHoje ? "Nenhum paciente chamado sem responsável hoje." : "Nenhum paciente em acompanhamento no momento."}
            </p>
          ) : null}
          {antigos.length > 0 && (
            <details className="border-t">
              <summary className="cursor-pointer px-4 py-3 text-sm font-bold sm:px-5">
                Chamadas há mais de 24 h sem destino ({antigos.length})
              </summary>
              <p className="px-4 pb-3 text-sm text-muted-foreground sm:px-5">
                Esses registros continuam abertos. Atualize o destino ou encerre o acompanhamento se
                já tiver terminado.
              </p>
              {cartoes(antigos)}
            </details>
          )}
          {finalizados.length > 0 && (
            <details className="border-t">
              <summary className="cursor-pointer px-4 py-3 text-sm font-bold sm:px-5">
                Histórico de atendimentos encerrados ({finalizados.length})
              </summary>
              {cartoes(finalizados)}
            </details>
          )}
        </>
      )}
    </section>
  );
}
