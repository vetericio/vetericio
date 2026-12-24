import { BookOpen, FlaskConical, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { BULARIO, buscarBulario, type EspecieBulario } from "@/lib/bulario";
import { BularioCards } from "./BularioCards";
import { BularioFicha } from "./BularioFicha";

export function BularioAdminPanel() {
  const [visao, setVisao] = useState<"cards" | "fichas">("cards");
  const [termo, setTermo] = useState("");
  const [especie, setEspecie] = useState<EspecieBulario | "">("");
  const [classe, setClasse] = useState("");
  const [laboratorio, setLaboratorio] = useState("");
  const classes = useMemo(
    () => [...new Set(BULARIO.map((p) => p.classe))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [],
  );
  const laboratorios = useMemo(
    () =>
      [...new Set(BULARIO.map((p) => p.laboratorio))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [],
  );
  const totalApresentacoes = BULARIO.reduce((total, p) => total + p.apresentacoes.length, 0);
  const filtradas = useMemo(
    () =>
      buscarBulario(termo, especie || undefined, classe || undefined).filter(
        (p) => !laboratorio || p.laboratorio === laboratorio,
      ),
    [termo, especie, classe, laboratorio],
  );
  const limpar = () => {
    setTermo("");
    setEspecie("");
    setClasse("");
    setLaboratorio("");
  };
  const campo =
    "mt-1 block min-h-10 w-full min-w-0 rounded-xl border bg-white px-3 text-sm text-slate-900 outline-none focus:border-primary";

  return (
    <section aria-label="Bulário ORICSE" className="space-y-4">
      <section className="rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="titulo-bulario" className="flex items-center gap-2 text-2xl font-black">
            <BookOpen size={22} className="text-primary" /> Bulário ORICSE
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900">
            <FlaskConical size={14} /> Piloto · Admin Geral
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {BULARIO.length} fichas · {totalApresentacoes} apresentações
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Visão do bulário">
          <button
            type="button"
            aria-pressed={visao === "cards"}
            onClick={() => setVisao("cards")}
            className={
              visao === "cards"
                ? "min-h-12 rounded-xl bg-primary px-3 text-base font-black text-primary-foreground"
                : "min-h-12 rounded-xl border bg-white px-3 text-base font-black"
            }
          >
            Cards de medicamentos
          </button>
          <button
            type="button"
            aria-pressed={visao === "fichas"}
            onClick={() => setVisao("fichas")}
            className={
              visao === "fichas"
                ? "min-h-12 rounded-xl bg-primary px-3 text-base font-black text-primary-foreground"
                : "min-h-12 rounded-xl border bg-white px-3 text-base font-black"
            }
          >
            Fichas detalhadas
          </button>
        </div>
        {visao === "fichas" ? (
          <>
        <label className="mt-4 block text-sm font-semibold">
          Pesquisar no bulário
          <div className="mt-1 flex items-center gap-2 rounded-xl border px-3 focus-within:border-primary">
            <Search size={20} className="shrink-0 text-muted-foreground" />
            <input
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Ex.: meloxicam, Otocalm, Elanco"
              className="min-h-12 w-full min-w-0 text-base outline-none"
            />
          </div>
        </label>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className="col-span-2 text-xs font-semibold sm:col-span-1">
            Espécie
            <select
              className={campo}
              value={especie}
              aria-label="Espécie"
              onChange={(e) => setEspecie(e.target.value as EspecieBulario | "")}
            >
              <option value="">Todas</option>
              <option value="Canina">Cão</option>
              <option value="Felina">Gato</option>
              <option value="Bovina">Bovino</option>
            </select>
          </label>
          <label className="text-xs font-semibold">
            Classe
            <select className={campo} value={classe} onChange={(e) => setClasse(e.target.value)}>
              <option value="">Todas</option>
              {classes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Laboratório
            <select
              className={campo}
              value={laboratorio}
              aria-label="Laboratório"
              onChange={(e) => setLaboratorio(e.target.value)}
            >
              <option value="">Todos</option>
              {laboratorios.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p aria-live="polite" className="text-sm font-semibold text-slate-700">
            {filtradas.length} {filtradas.length === 1 ? "ficha encontrada" : "fichas encontradas"}
          </p>
          <button
            type="button"
            onClick={limpar}
            className="min-h-9 rounded-lg border px-3 text-xs font-bold"
          >
            Limpar filtros
          </button>
        </div>
        <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
          Avaliação administrativa com dados fictícios. Indicações e doses em revisão. Não altera
          receitas nem prontuários.
        </p>
          </>
        ) : (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
            Cards aprovados pelo Fabrício em 23/12/2026. Uso clínico bloqueado até revisão do
            médico-veterinário responsável. Não altera receitas nem prontuários.
          </p>
        )}
      </section>
      {visao === "cards" ? <BularioCards /> : null}
      {visao === "fichas" && filtradas.length === 0 ? (
        <p className="rounded-xl border bg-white p-4 text-sm text-muted-foreground">
          Nenhuma ficha encontrada. Experimente outro termo ou limpe os filtros.
        </p>
      ) : visao === "fichas" ? (
        <div className="grid gap-4">
          {filtradas.map((p) => (
            <BularioFicha
              key={`${p.id}:${especie}`}
              produto={p}
              especieFiltro={especie || undefined}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
