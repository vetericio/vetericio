import { BookOpen, ChevronRight, ExternalLink, FlaskConical, Pill, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { BULARIO, buscarBulario } from "@/lib/bulario";
import { BularioFicha } from "./BularioFicha";
import { FICHAS_DOCUMENTAIS } from "@/lib/bulario-fichas-dados";

export function BularioAdminPanel() {
  const [termo, setTermo] = useState("");
  const [fichaId, setFichaId] = useState("");
  const [especie, setEspecie] = useState("");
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
  const fichaSelecionada = BULARIO.find((p) => p.id === fichaId);
  const campo =
    "mt-1 block min-h-11 w-full min-w-0 rounded-xl border bg-white px-3 text-sm text-slate-900 outline-none focus:border-primary";
  return (
    <section aria-label="Bulário ORICSE" className="space-y-4">
      {!fichaSelecionada && (
        <section className="rounded-2xl border bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primary">
                <BookOpen size={18} /> Biblioteca clínica
              </div>
              <h2 id="titulo-bulario" className="mt-1 text-2xl font-black sm:text-3xl">
                Bulário ORICSE
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Consulte indicações, administração, doses, apresentações e interações por espécie.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900">
              <FlaskConical size={15} /> Piloto · Admin Geral
            </span>
          </div>
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            Exclusivo para avaliação administrativa com dados fictícios. Base em curadoria; as bulas
            documentadas não constituem validação clínica. Não altera receitas nem prontuários.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Fichas", BULARIO.length],
              ["Apresentações", totalApresentacoes],
              ["Laboratórios", laboratorios.length],
              ["Classes", classes.length],
            ].map(([rotulo, valor]) => (
              <div key={rotulo} className="rounded-xl border bg-slate-50 p-3">
                <p className="text-xs font-medium text-muted-foreground">{rotulo}</p>
                <p className="mt-1 text-2xl font-black">{valor}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {fichaSelecionada ? (
        <BularioFicha
          key={fichaSelecionada.id}
          produto={fichaSelecionada}
          voltar={() => setFichaId("")}
        />
      ) : (
        <>
          <section className="rounded-2xl border bg-white p-4 shadow-sm">
            <label className="block text-sm font-semibold">
              Pesquisar no bulário
              <div className="mt-1 flex items-center gap-2 rounded-xl border px-3">
                <Search size={18} className="shrink-0 text-muted-foreground" />
                <input
                  value={termo}
                  onChange={(e) => setTermo(e.target.value)}
                  placeholder="Ex.: meloxicam, Otocalm, Elanco"
                  className="min-h-12 w-full min-w-0 outline-none"
                />
              </div>
            </label>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-sm font-semibold">
                Espécie
                <select
                  className={campo}
                  value={especie}
                  onChange={(e) => setEspecie(e.target.value)}
                >
                  <option value="">Todas</option>
                  <option>Canina</option>
                  <option>Felina</option>
                  <option>Bovina</option>
                </select>
              </label>
              <label className="text-sm font-semibold">
                Classe
                <select
                  className={campo}
                  value={classe}
                  onChange={(e) => setClasse(e.target.value)}
                >
                  <option value="">Todas</option>
                  {classes.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Laboratório
                <select
                  className={campo}
                  value={laboratorio}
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
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {filtradas.length}{" "}
                {filtradas.length === 1 ? "ficha encontrada" : "fichas encontradas"}
              </p>
              <button
                type="button"
                onClick={limpar}
                className="min-h-9 rounded-lg border px-3 text-xs font-bold"
              >
                Limpar filtros
              </button>
            </div>
          </section>
          {filtradas.length === 0 ? (
            <p className="rounded-xl border bg-white p-4 text-sm text-muted-foreground">
              Nenhuma ficha encontrada. Experimente outro termo ou limpe os filtros.
            </p>
          ) : null}
          <div className="grid gap-3 xl:grid-cols-2">
            {filtradas.map((p) => (
              <article
                key={p.id}
                className="min-w-0 space-y-3 rounded-2xl border bg-white p-4 shadow-sm"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="rounded-xl bg-primary/10 p-2 text-primary">
                    <Pill size={20} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-bold text-slate-900">{p.nome}</h3>
                    <p className="break-words text-sm text-muted-foreground">{p.ativo}</p>
                    <p className="mt-1 text-xs font-semibold">
                      {p.laboratorio} · {p.classe}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {p.especies.map((e) => (
                    <span
                      key={e}
                      className="rounded-full border px-2 py-1 text-xs font-semibold text-slate-700"
                    >
                      {e}
                    </span>
                  ))}
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Apresentações
                  </p>
                  <ul className="mt-1 space-y-1 text-sm">
                    {p.apresentacoes.map((a) => (
                      <li key={a} className="break-words">
                        {a}
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => setFichaId(p.id)}
                  className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl bg-primary px-4 text-left text-sm font-bold text-primary-foreground"
                >
                  Abrir ficha completa <ChevronRight size={18} />
                </button>
                <p className="text-xs font-semibold text-slate-600">
                  {FICHAS_DOCUMENTAIS[p.id]
                    ? "Dados documentais em revisão"
                    : "Ficha aguardando curadoria oficial"}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={p.fonte}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                    className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-sm font-semibold text-primary"
                  >
                    Fonte oficial <ExternalLink size={14} />
                  </a>
                </div>
                <p className="text-xs text-muted-foreground">
                  Fonte consultada: {p.conferidoEm.split("-").reverse().join("/")} · Revisão clínica
                  pendente
                </p>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
