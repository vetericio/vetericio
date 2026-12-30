import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  LIMITE_PETS_AGENDA,
  sugerirProximaHora,
  type HorarioPetAgenda,
} from "@/lib/agenda-varios-pets";
import type { PetAgenda, TutorAgenda } from "./AgendaEscolherPaciente";

export type ServicoClinico = { id: string; nome: string };

type Props = {
  tutorId: string;
  primeiro: HorarioPetAgenda;
  outros: HorarioPetAgenda[];
  animais: PetAgenda[];
  tipos: string[];
  fimGrade: string;
  duracaoPadrao: (tipo: string) => number;
  pesquisar: (termo: string, tutorId: string) => Promise<{ t: TutorAgenda; a: PetAgenda | null }[]>;
  listarServicos: () => Promise<ServicoClinico[]>;
  aoAlterarServicoPrimeiro: (id: string) => void;
  aoAlterar: (outros: HorarioPetAgenda[]) => void;
};

const campo = "mt-1 min-h-11 w-full rounded-xl border bg-card px-3 font-normal";

export function AgendaOutrosPets({
  tutorId,
  primeiro,
  outros,
  animais,
  tipos,
  fimGrade,
  duracaoPadrao,
  pesquisar,
  listarServicos,
  aoAlterarServicoPrimeiro,
  aoAlterar,
}: Props) {
  const [pets, setPets] = useState<PetAgenda[]>([]);
  const [estado, setEstado] = useState<"fechado" | "buscando" | "aberto" | "erro">("fechado");
  const [petNovo, setPetNovo] = useState("");
  const [catalogo, setCatalogo] = useState<ServicoClinico[] | "erro" | null>(null);
  const multipet = outros.length > 0;
  useEffect(() => {
    if (!multipet) return;
    let ativo = true;
    void listarServicos().then(
      (dados) => {
        if (ativo) setCatalogo(dados);
      },
      () => {
        if (ativo) setCatalogo("erro");
      },
    );
    return () => {
      ativo = false;
    };
  }, [listarServicos, multipet]);
  const escolhidos = new Set([primeiro.animalId, ...outros.map((outro) => outro.animalId)]);
  const disponiveis = pets.filter((pet) => !escolhidos.has(pet.id));
  const selecionado = disponiveis.find((pet) => pet.id === petNovo);
  const noLimite = escolhidos.size >= LIMITE_PETS_AGENDA;

  async function abrir() {
    setEstado("buscando");
    try {
      const resultado = await pesquisar("", tutorId);
      const vinculados = new Map(
        animais.filter((pet) => pet.tutor_id === tutorId).map((pet) => [pet.id, pet]),
      );
      for (const linha of resultado) {
        if (linha.t.id === tutorId && linha.a?.tutor_id === tutorId) {
          vinculados.set(linha.a.id, linha.a);
        }
      }
      setPets([...vinculados.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
      setEstado("aberto");
    } catch {
      setEstado("erro");
    }
  }

  function adicionar() {
    if (!selecionado || noLimite) return;
    aoAlterar([
      ...outros,
      {
        animalId: selecionado.id,
        hora: sugerirProximaHora([primeiro, ...outros], fimGrade),
        duracaoMin: duracaoPadrao(primeiro.tipo),
        tipo: primeiro.tipo,
        observacoes: "",
      },
    ]);
    setPetNovo("");
    setEstado("fechado");
  }

  function atualizar(indice: number, patch: Partial<HorarioPetAgenda>) {
    aoAlterar(outros.map((outro, i) => (i === indice ? { ...outro, ...patch } : outro)));
  }

  return (
    <section aria-label="Mais pets do mesmo responsável pelo animal" className="mt-4 space-y-3">
      {outros.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Cada pet tem seu próprio horário na mesma data e agenda. Você pode editar ou cancelar cada
          atendimento separadamente depois de salvar. O pagamento dos pets adicionais começa como
          pendente.
        </p>
      )}
      {multipet && (
        <ServicoDoPet
          label="Serviço do primeiro pet (opcional)"
          value={primeiro.servicoId || ""}
          catalogo={catalogo}
          onChange={aoAlterarServicoPrimeiro}
        />
      )}
      {outros.map((outro, i) => {
        const nome = pets.find((pet) => pet.id === outro.animalId)?.nome || `Pet ${i + 2}`;
        return (
          <fieldset key={outro.animalId} className="min-w-0 rounded-xl border px-3 pb-3">
            <legend className="px-1 text-sm font-bold">{nome}</legend>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => aoAlterar(outros.filter((_, indice) => indice !== i))}
                className="inline-flex min-h-9 items-center gap-1 text-sm text-muted-foreground"
                aria-label={`Remover ${nome} deste agendamento`}
              >
                <X size={14} aria-hidden="true" /> Remover
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-sm font-bold">
                Tipo
                <select
                  className={campo}
                  value={outro.tipo}
                  onChange={(e) =>
                    atualizar(i, {
                      tipo: e.target.value,
                      duracaoMin: duracaoPadrao(e.target.value),
                    })
                  }
                >
                  {tipos.map((tipo) => (
                    <option key={tipo}>{tipo}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-bold">
                Hora
                <input
                  className={campo}
                  type="time"
                  value={outro.hora}
                  onChange={(e) => atualizar(i, { hora: e.target.value })}
                />
              </label>
              <label className="text-sm font-bold">
                Duração (min)
                <input
                  className={campo}
                  type="number"
                  min={5}
                  max={720}
                  step={5}
                  value={outro.duracaoMin || ""}
                  onChange={(e) => atualizar(i, { duracaoMin: Number(e.target.value) })}
                />
              </label>
              <div className="sm:col-span-3">
                <ServicoDoPet
                  label="Serviço (opcional)"
                  value={outro.servicoId || ""}
                  catalogo={catalogo}
                  onChange={(servicoId) => atualizar(i, { servicoId })}
                />
              </div>
              <label className="text-sm font-bold sm:col-span-3">
                Observações
                <textarea
                  className={campo + " p-2"}
                  rows={2}
                  maxLength={2000}
                  value={outro.observacoes}
                  onChange={(e) => atualizar(i, { observacoes: e.target.value })}
                />
              </label>
            </div>
          </fieldset>
        );
      })}
      {!noLimite && estado !== "aberto" && (
        <button
          type="button"
          disabled={estado === "buscando"}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold"
          onClick={() => void abrir()}
        >
          <Plus size={16} aria-hidden="true" />
          {estado === "buscando" ? "Buscando pets…" : "Adicionar outro pet deste responsável pelo animal"}
        </button>
      )}
      {estado === "erro" && (
        <p role="status" className="text-xs text-destructive">
          Não foi possível buscar os pets. Tente de novo; o primeiro horário não foi alterado.
        </p>
      )}
      {!noLimite && estado === "aberto" && (
        <div className="rounded-xl border p-3">
          {disponiveis.length > 0 ? (
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-36 flex-1 text-sm font-bold">
                Outro pet deste responsável pelo animal
                <select
                  className={campo}
                  value={selecionado?.id || ""}
                  onChange={(e) => setPetNovo(e.target.value)}
                >
                  <option value="">Selecione um pet</option>
                  {disponiveis.map((pet) => (
                    <option key={pet.id} value={pet.id}>
                      {pet.nome}
                      {pet.especie ? ` · ${pet.especie}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={!selecionado}
                onClick={adicionar}
                className="min-h-11 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-40"
              >
                Adicionar pet
              </button>
            </div>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              Não há outros pets disponíveis deste responsável pelo animal.
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setPetNovo("");
              setEstado("fechado");
            }}
            className="mt-2 text-sm font-bold text-muted-foreground"
          >
            Fechar seleção
          </button>
        </div>
      )}
    </section>
  );
}

function ServicoDoPet({
  label,
  value,
  catalogo,
  onChange,
}: {
  label: string;
  value: string;
  catalogo: ServicoClinico[] | "erro" | null;
  onChange: (id: string) => void;
}) {
  return (
    <label className="block text-sm font-bold">
      {label}
      <select
        className={campo}
        disabled={!value && !Array.isArray(catalogo)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Sem serviço específico</option>
        {value && (!Array.isArray(catalogo) || !catalogo.some((s) => s.id === value)) && (
          <option value={value} disabled>
            Serviço indisponível
          </option>
        )}
        {Array.isArray(catalogo) &&
          catalogo.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nome}
            </option>
          ))}
      </select>
      {catalogo === "erro" && (
        <span className="block text-xs font-normal text-muted-foreground">
          Não foi possível carregar os serviços. É possível agendar sem selecionar um.
        </span>
      )}
    </label>
  );
}
