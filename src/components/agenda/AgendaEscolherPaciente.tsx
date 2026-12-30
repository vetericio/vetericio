import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, UserPlus, PawPrint } from "lucide-react";
import { normalizarBuscaAgenda } from "@/lib/agenda-operacional";
import { RevisarTutorPossivel } from "@/components/tutores/RevisarTutorPossivel";
import {
  buscarSugestoesTutor,
  consultasSugestoesTutor,
  type SugestoesTutor,
} from "@/lib/sugestoes-tutor";

export type TutorAgenda = {
  id: string;
  nome: string;
  telefone?: string | null;
  codigo_publico?: string | null;
};
export type PetAgenda = { id: string; tutor_id: string; nome: string; especie?: string | null };
type Opcao = { t: TutorAgenda; a: PetAgenda | null };
type Props = {
  tutores: TutorAgenda[];
  animais: PetAgenda[];
  tutorId: string;
  animalId: string;
  aoEscolher: (tutor: TutorAgenda | null, pet: PetAgenda | null) => void;
  pesquisar?: (termo: string, tutorId: string) => Promise<Opcao[]>;
  aoNovoTutor?: () => void;
  aoNovoPet?: () => void;
  bloqueado?: boolean;
};
export function AgendaEscolherPaciente({
  tutores,
  animais,
  tutorId,
  animalId,
  aoEscolher,
  aoNovoTutor,
  aoNovoPet,
  bloqueado,
  pesquisar,
}: Props) {
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState(!animalId);
  const [painel, setPainel] = useState<{
    pesquisar: Props["pesquisar"];
    resultado: SugestoesTutor;
  } | null>(null);
  const revisao = painel?.pesquisar === pesquisar ? painel?.resultado : null;
  const [checandoNovo, setChecandoNovo] = useState(false);
  const buscaEmCurso = useRef(false);
  const execucao = useRef(0);
  useEffect(
    () => () => {
      ++execucao.current;
    },
    [pesquisar, bloqueado],
  );
  const [remotas, setRemotas] = useState<{ chave: string; opcoes: Opcao[]; erro: boolean } | null>(
    null,
  );
  const termoRemoto = busca.trim();
  const chaveRemota = tutorId + ":" + termoRemoto;
  const consultaRemota =
    !!pesquisar && !bloqueado && aberta && (termoRemoto.length >= 2 || !!tutorId);
  useEffect(() => {
    if (!consultaRemota || !pesquisar) return;
    let ativa = true;
    const timer = setTimeout(
      () =>
        void pesquisar(termoRemoto, tutorId).then(
          (opcoes) => {
            if (ativa) setRemotas({ chave: chaveRemota, opcoes, erro: false });
          },
          () => {
            if (ativa) setRemotas({ chave: chaveRemota, opcoes: [], erro: true });
          },
        ),
      200,
    );
    return () => {
      ativa = false;
      clearTimeout(timer);
    };
  }, [chaveRemota, consultaRemota, pesquisar, termoRemoto, tutorId]);
  const tutor = tutores.find((t) => t.id === tutorId);
  const pet = animais.find((a) => a.id === animalId);
  const opcoes = useMemo(() => {
    const termo = normalizarBuscaAgenda(busca);
    const digitos = termo.replace(/\D/g, "");
    const porId = new Map(tutores.map((t) => [t.id, t]));
    const bate = (t?: TutorAgenda, a?: PetAgenda) =>
      !termo ||
      [t?.nome, t?.codigo_publico, a?.nome].some(
        (v) => v && normalizarBuscaAgenda(v).includes(termo),
      ) ||
      (digitos.length >= 3 && !!t?.telefone?.replace(/\D/g, "").includes(digitos));
    return [
      ...animais.flatMap((a) => {
        const t = porId.get(a.tutor_id);
        return t && bate(t, a) && (!tutorId || t.id === tutorId) ? [{ t, a }] : [];
      }),
      ...(tutorId || !termo ? [] : tutores.filter((t) => bate(t)).map((t) => ({ t, a: null }))),
    ].slice(0, 12);
  }, [busca, tutores, animais, tutorId]);
  const remotoAtual = consultaRemota && remotas?.chave === chaveRemota ? remotas : null;
  const exibir = remotoAtual && !remotoAtual.erro ? remotoAtual.opcoes : opcoes;

  async function revisarNovoTutor() {
    if (!aoNovoTutor || buscaEmCurso.current || bloqueado || tutorId) return;
    const ehNome = /\p{L}/u.test(busca);
    const nome = ehNome ? busca : "";
    const telefone = ehNome ? "" : busca;
    if (!consultasSugestoesTutor(nome, telefone).length) {
      aoNovoTutor();
      return;
    }
    const rodada = ++execucao.current;
    setChecandoNovo(true);
    buscaEmCurso.current = true;
    const converter = ({ t, a }: Opcao) => ({ tutor: { ...t, codigo: t.codigo_publico }, pet: a });
    const tutoresPorId = new Map(tutores.map((t) => [t.id, t]));
    const locais = [
      ...tutores.map((t) => converter({ t, a: null })),
      ...animais.flatMap((a) => {
        const t = tutoresPorId.get(a.tutor_id);
        return t ? [converter({ t, a })] : [];
      }),
    ];
    const resultado = await buscarSugestoesTutor(
      nome,
      telefone,
      locais,
      pesquisar ? async (termo) => (await pesquisar(termo, "")).map(converter) : undefined,
    );
    setChecandoNovo(false);
    buscaEmCurso.current = false;
    if (rodada !== execucao.current) return;
    if (resultado.candidatos.length || resultado.buscaIncompleta)
      setPainel({ pesquisar, resultado });
    else aoNovoTutor();
  }
  return (
    <section className="mt-4 rounded-xl border bg-secondary/20 p-3" aria-label="Responsável pelo animal e paciente">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">Responsável pelo animal e paciente</p>
        {!bloqueado && (
          <div className="flex flex-wrap gap-2">
            {!tutorId && aoNovoTutor && !revisao && (
              <button
                type="button"
                onClick={() => void revisarNovoTutor()}
                disabled={checandoNovo}
                className="inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-1 text-xs font-semibold"
              >
                <UserPlus size={14} /> {checandoNovo ? "Conferindo…" : "Novo responsável pelo animal"}
              </button>
            )}
            {tutor && aoNovoPet && (
              <button
                type="button"
                onClick={aoNovoPet}
                className="inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-1 text-xs font-semibold"
              >
                <PawPrint size={14} /> Novo animal
              </button>
            )}
          </div>
        )}
      </div>
      {tutorId && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
          <span>
            <strong>{pet?.nome || "Selecione o animal"}</strong> ·{" "}
            {tutor?.nome || "Responsável pelo animal vinculado"}
          </span>
          {!bloqueado && (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs font-bold text-primary"
              onClick={() => {
                aoEscolher(null, null);
                setBusca("");
                setPainel(null);
                setAberta(true);
              }}
            >
              <X size={14} /> Trocar responsável pelo animal ou animal
            </button>
          )}
        </div>
      )}
      {!bloqueado && revisao && !tutorId && (
        <div className="mt-3">
          <RevisarTutorPossivel
            resultado={revisao}
            antesDoFormulario
            voltar={() => setPainel(null)}
            continuar={() => {
              setPainel(null);
              aoNovoTutor?.();
            }}
            escolher={(candidato) => {
              aoEscolher(
                { id: candidato.id, nome: candidato.nome, codigo_publico: candidato.codigo },
                null,
              );
              setPainel(null);
              setBusca("");
              setAberta(true);
            }}
          />
        </div>
      )}
      {!bloqueado && !revisao && (!animalId || aberta) && (
        <>
          <label className="mt-3 block text-xs font-semibold">
            Buscar animal ou responsável pelo animal
            <span className="relative mt-1 block">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-3 text-muted-foreground"
              />
              <input
                value={busca}
                disabled={checandoNovo}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setAberta(true);
                }}
                placeholder={tutorId ? "Nome do animal deste responsável pelo animal" : "Nome, telefone ou código"}
                className="min-h-10 w-full rounded-lg border bg-card pl-9 pr-3 text-sm"
              />
            </span>
          </label>
          <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto">
            {exibir.map(({ t, a }) => (
              <li key={a?.id || t.id}>
                <button
                  type="button"
                  disabled={checandoNovo}
                  onClick={() => {
                    aoEscolher(t, a);
                    setBusca("");
                    setAberta(!a);
                  }}
                  className="w-full rounded-lg border bg-card px-3 py-2 text-left text-xs hover:border-primary"
                >
                  <strong>{a?.nome || t.nome}</strong>
                  {a && <span> · {t.nome}</span>}
                  {!a && <span> · Responsável pelo animal</span>}
                </button>
              </li>
            ))}
            {!exibir.length && (
              <li className="px-1 text-xs text-muted-foreground">
                {consultaRemota && !remotoAtual
                  ? "Buscando…"
                  : remotoAtual?.erro
                    ? "Não foi possível buscar no servidor. Altere o termo para tentar novamente."
                    : "Nenhum resultado. Confira a busca ou cadastre com a permissão de recepção."}
              </li>
            )}
          </ul>
        </>
      )}
    </section>
  );
}
