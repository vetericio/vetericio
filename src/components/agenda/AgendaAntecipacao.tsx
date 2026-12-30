import { useEffect, useRef, useState } from "react";

export type CandidatoAntecipacao = {
  agendamento_id: string;
  inicio: string;
  duracao: number;
  pet: string;
  tutor: string;
  tipo: string;
};

export function PreferenciaAntecipacao({
  ler,
  salvar,
}: {
  ler: () => Promise<boolean>;
  salvar: (marcado: boolean) => Promise<boolean>;
}) {
  const [estado, setEstado] = useState<boolean | null>(null);
  const [esperando, setEsperando] = useState(true);
  const [erro, setErro] = useState("");
  const [revisao, setRevisao] = useState(0);

  useEffect(() => {
    let ativo = true;
    void ler().then(
      (marcado) => {
        if (ativo) {
          setEstado(marcado);
          setEsperando(false);
        }
      },
      () => {
        if (ativo) {
          setErro("Não foi possível consultar a lista de espera.");
          setEsperando(false);
        }
      },
    );
    return () => {
      ativo = false;
    };
  }, [ler, revisao]);

  async function alterar(marcado: boolean) {
    setEsperando(true);
    setErro("");
    try {
      setEstado(await salvar(marcado));
    } catch {
      setErro("Não foi possível confirmar a mudança. Confira antes de tentar novamente.");
      setEstado(null);
    } finally {
      setEsperando(false);
    }
  }

  return (
    <section className="mt-4 rounded-xl border p-3">
      <label className="flex gap-2 text-sm font-bold">
        <input
          type="checkbox"
          checked={estado === true}
          disabled={esperando || estado === null}
          onChange={(e) => void alterar(e.target.checked)}
          aria-describedby="agenda-frase-antecipacao"
        />
        Responsável pelo animal aceita antecipar este atendimento
      </label>
      <p id="agenda-frase-antecipacao" className="mt-1 text-xs text-muted-foreground">
        Marque só se o responsável pelo animal pediu ou aceitou. O horário atual não muda e nenhuma mensagem é
        enviada.
      </p>
      {esperando && (
        <p role="status" className="mt-1 text-xs text-muted-foreground">
          Conferindo lista de espera…
        </p>
      )}
      {!esperando && erro && (
        <div role="status" className="mt-1 text-xs text-destructive">
          {erro}
          <button
            type="button"
            onClick={() => {
              setErro("");
              setEsperando(true);
              setRevisao((v) => v + 1);
            }}
            className="ml-2 min-h-9 font-semibold underline"
          >
            Tentar novamente
          </button>
        </div>
      )}
    </section>
  );
}

export function ListaAntecipacao({
  titulo,
  formatarInicio,
  carregar,
  escolher,
  fechar,
}: {
  titulo: string;
  formatarInicio: (inicio: string) => string;
  carregar: () => Promise<CandidatoAntecipacao[]>;
  escolher: (candidato: CandidatoAntecipacao) => Promise<void>;
  fechar: () => void;
}) {
  const [estado, setEstado] = useState<CandidatoAntecipacao[] | "erro" | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [abrindo, setAbrindo] = useState(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    void carregar().then(
      (lista) => {
        if (ativo) setEstado(lista);
      },
      () => {
        if (ativo) setEstado("erro");
      },
    );
    return () => {
      ativo = false;
    };
  }, [carregar, revisao]);

  async function abrir(candidato: CandidatoAntecipacao) {
    setErro("");
    setAbrindo(true);
    try {
      await escolher(candidato);
    } catch {
      setErro(
        "O horário não está mais disponível para este pet. Atualize a lista e tente novamente.",
      );
    } finally {
      setAbrindo(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="agenda-lista-antecipacao"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !abrindo) fechar();
        }}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border bg-card p-5 shadow-xl"
      >
        <h3
          ref={tituloRef}
          tabIndex={-1}
          id="agenda-lista-antecipacao"
          className="text-xl font-black"
        >
          Lista de espera
        </h3>
        <p className="mt-1 text-sm font-semibold">Horário liberado: {titulo}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          São atendimentos futuros de responsáveis pelos animais que aceitaram antecipar. Escolha um para revisar. Nada
          é movido e nenhum aviso é enviado automaticamente.
        </p>
        {estado === null && (
          <p role="status" className="mt-4 text-sm">
            Verificando a disponibilidade…
          </p>
        )}
        {estado === "erro" && (
          <p role="status" className="mt-4 text-sm text-destructive">
            Não foi possível verificar a lista agora.
          </p>
        )}
        {Array.isArray(estado) &&
          (estado.length ? (
            <ul className="mt-4 grid gap-2">
              {estado.map((item) => (
                <li key={item.agendamento_id}>
                  <button
                    type="button"
                    disabled={abrindo}
                    onClick={() => void abrir(item)}
                    className="block min-h-11 w-full rounded-xl border px-3 py-2 text-left text-sm disabled:opacity-50"
                  >
                    <strong className="block break-words">
                      {item.pet} · {item.tutor}
                    </strong>
                    <span className="block text-xs text-muted-foreground">
                      {item.tipo} · {item.duracao} min
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Atual: {formatarInicio(item.inicio)}
                    </span>
                    <span className="block text-xs font-semibold text-primary">
                      Revisar antecipação
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="mt-4 text-sm">
              Nenhum pet da lista de espera cabe neste horário agora. Nenhum agendamento foi
              alterado.
            </p>
          ))}
        {erro && (
          <p role="status" className="mt-3 text-sm text-destructive">
            {erro}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={estado === null || abrindo}
            onClick={() => {
              setErro("");
              setEstado(null);
              setRevisao((v) => v + 1);
            }}
            className="min-h-11 rounded-xl border px-3 text-sm font-bold"
          >
            Atualizar lista
          </button>
          <button
            type="button"
            disabled={abrindo}
            onClick={fechar}
            className="min-h-11 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground"
          >
            Fechar
          </button>
        </div>
      </section>
    </div>
  );
}
