import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, RefreshCw, Search, ShieldCheck, Users, X } from "lucide-react";
import { CamposPessoa, limparUsuario, pessoaVazia } from "@/components/CamposPerfilEquipe";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import {
  criarPerfilEquipe,
  editarPerfilEquipe,
  excluirPerfilEquipe,
  lerPerfilEquipe,
  listarPerfisEquipe,
} from "@/lib/perfis-equipe.functions";

type Equipe = Awaited<ReturnType<typeof listarPerfisEquipe>>;
type Membro = Equipe["equipe"][number];
const cargos = {
  rt: "Responsável técnico (RT)",
  veterinario: "Veterinário",
  auxiliar_estagiario: "Auxiliar / Estagiário",
  recepcao: "Recepção",
} as const;
type Cargo = keyof typeof cargos;
const rotulos: Record<string, string> = {
  ...cargos,
  admin_clinica: "Admin da clínica",
  responsavel: "Responsável",
  usuario: "Usuário",
};
const ehCargo = (id: string): id is Cargo => Object.hasOwn(cargos, id);
const vazio = () => ({
  username: "",
  email: "",
  password: "",
  papel: "veterinario",
  pessoa: pessoaVazia(),
});
const input = "mt-1 min-h-11 w-full min-w-0 rounded-lg border bg-background px-3 font-normal";
const button =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-50";
const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50";

export function PerfisEquipeClinica({ clinicaId }: { clinicaId: string }) {
  const [equipe, setEquipe] = useState<Equipe | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState(vazio);
  const [modo, setModo] = useState<"novo" | Membro | null>(null);
  const [remover, setRemover] = useState<Membro | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const args = useCallback(
    async () => ({ clinicaId, accessToken: await tokenConfiguracoesClinica() }),
    [clinicaId],
  );
  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      setEquipe(await listarPerfisEquipe({ data: await args() }));
    } catch {
      setEquipe(null);
      setErro("Não foi possível carregar os perfis da clínica.");
    } finally {
      setCarregando(false);
    }
  }, [args]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const livre = equipe?.limite != null ? Math.max(0, equipe.limite - equipe.ativos) : 0;
  const termos = busca.trim().toLocaleLowerCase("pt-BR");
  const lista =
    equipe?.equipe.filter((p) =>
      [`@${p.username}`, p.email, rotulos[p.papel]].some((x) =>
        x?.toLocaleLowerCase("pt-BR").includes(termos),
      ),
    ) || [];
  const tratar = (e: unknown, fallback: string) => {
    const texto = e instanceof Error ? e.message : "";
    setErro(texto && !/\[\s*\{|internal server|\bserver fn\b/i.test(texto) ? texto : fallback);
  };

  async function abrir(membro: Membro) {
    setErro("");
    setAviso("");
    setOcupado(true);
    try {
      const p = await lerPerfilEquipe({ data: { ...(await args()), userId: membro.id } });
      setForm({ ...p, password: "" });
      setModo(membro);
    } catch (e) {
      tratar(e, "Não foi possível abrir o perfil.");
    } finally {
      setOcupado(false);
    }
  }
  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modo || ocupado) return;
    setErro("");
    setAviso("");
    if (!ehCargo(form.papel)) {
      setErro("Escolha um cargo para este perfil.");
      return;
    }
    if (
      modo === "novo" &&
      !/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{6,72}$/.test(form.password)
    ) {
      setErro("Use 6 a 72 caracteres, com maiúscula, minúscula, número e símbolo.");
      return;
    }
    setOcupado(true);
    try {
      const dados = {
        ...(await args()),
        email: form.email,
        papel: form.papel,
        pessoa: form.pessoa,
      };
      if (modo === "novo")
        await criarPerfilEquipe({
          data: { ...dados, username: form.username, password: form.password },
        });
      else await editarPerfilEquipe({ data: { ...dados, userId: modo.id } });
      setForm(vazio());
      setModo(null);
      await carregar();
      setAviso(modo === "novo" ? "Perfil cadastrado." : "Perfil atualizado.");
    } catch (e) {
      tratar(e, "Confira os campos para salvar o perfil.");
    } finally {
      setOcupado(false);
    }
  }
  async function excluir() {
    if (!remover || ocupado) return;
    setErro("");
    setAviso("");
    setOcupado(true);
    try {
      await excluirPerfilEquipe({ data: { ...(await args()), userId: remover.id } });
      setRemover(null);
      await carregar();
      setAviso("Acesso removido. O histórico da clínica foi preservado.");
    } catch (e) {
      tratar(e, "Não foi possível remover o acesso.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section aria-labelledby="titulo-perfis-equipe" className="space-y-4">
      <header className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              <ShieldCheck size={15} /> Administração da equipe
            </p>
            <h2 id="titulo-perfis-equipe" className="mt-1 text-2xl font-bold tracking-tight">
              Perfis da equipe
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Cadastre e gerencie quem tem acesso à clínica.
            </p>
          </div>
          <button
            type="button"
            className={primary}
            disabled={
              (!livre && equipe?.limite !== null) ||
              ocupado ||
              carregando ||
              modo !== null ||
              remover !== null
            }
            onClick={() => {
              setErro("");
              setAviso("");
              setForm(vazio());
              setModo("novo");
            }}
          >
            <Plus size={18} /> Novo perfil
          </button>
        </div>
        {equipe && (
          <div className="mt-5 rounded-xl bg-muted/50 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-2 font-semibold">
                <Users size={16} />
                {equipe.ativos}
                {equipe.limite === null ? "" : ` de ${equipe.limite}`} perfis em uso
              </span>
              <span className="text-muted-foreground">
                {equipe.limite === null
                  ? "Perfis ilimitados"
                  : livre
                    ? `${livre} ${livre === 1 ? "vaga disponível" : "vagas disponíveis"}`
                    : "Limite do plano atingido"}
              </span>
            </div>
            {equipe.limite !== null && (
              <progress
                aria-label="Perfis em uso"
                className="h-2 w-full overflow-hidden rounded-full accent-primary"
                value={Math.min(equipe.ativos, equipe.limite)}
                max={equipe.limite}
              />
            )}
          </div>
        )}
      </header>
      {carregando && (
        <p role="status" className="text-sm text-muted-foreground">
          Carregando perfis…
        </p>
      )}
      {ocupado && (
        <p role="status" className="text-sm text-muted-foreground">
          Processando…
        </p>
      )}
      {erro && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-card p-3 text-sm text-destructive"
        >
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className="rounded-lg border bg-card p-3 text-sm">
          {aviso}
        </p>
      )}
      {modo !== null && (
        <form
          onSubmit={salvar}
          className="scroll-mt-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-bold">
              {modo === "novo" ? "Novo perfil" : "Editar perfil"}
            </h3>
            <button
              type="button"
              aria-label="Fechar formulário"
              className={button}
              disabled={ocupado}
              onClick={() => {
                setModo(null);
                setForm(vazio());
                setErro("");
              }}
            >
              <X size={17} />
            </button>
          </div>
          <fieldset disabled={ocupado} className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="text-sm font-semibold">
              @usuário
              <input
                required
                readOnly={modo !== "novo"}
                minLength={3}
                maxLength={40}
                className={input}
                value={form.username}
                autoComplete="off"
                onChange={(e) => setForm({ ...form, username: limparUsuario(e.target.value) })}
              />
              {modo !== "novo" && (
                <span className="text-xs font-normal text-muted-foreground">
                  Alterações de login são feitas pelo Admin da plataforma.
                </span>
              )}
            </label>
            <label className="text-sm font-semibold">
              E-mail
              <input
                required
                type="email"
                className={input}
                value={form.email}
                autoComplete="off"
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label className="text-sm font-semibold">
              Cargo
              <select
                className={input}
                value={form.papel}
                onChange={(e) => setForm({ ...form, papel: e.target.value })}
                disabled={!equipe?.global && modo !== "novo" && modo.papel === "rt"}
              >
                {!ehCargo(form.papel) && (
                  <option value={form.papel} disabled>
                    {rotulos[form.papel] || form.papel} · escolha o cargo atual
                  </option>
                )}
                {Object.entries(cargos)
                  .filter(([p]) => p !== "rt" || equipe?.global || form.papel === "rt")
                  .map(([p, rotulo]) => (
                    <option key={p} value={p}>
                      {rotulo}
                    </option>
                  ))}
              </select>
            </label>
            {modo === "novo" && (
              <label className="text-sm font-semibold">
                Senha inicial
                <input
                  required
                  minLength={6}
                  maxLength={72}
                  type="password"
                  className={input}
                  value={form.password}
                  autoComplete="new-password"
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Maiúscula, minúscula, número e símbolo.
                </span>
              </label>
            )}
            <CamposPessoa value={form.pessoa} onChange={(pessoa) => setForm({ ...form, pessoa })} />
          </fieldset>
          <button className={primary + " mt-4"} disabled={ocupado} type="submit">
            {modo === "novo" ? "Cadastrar perfil" : "Salvar alterações"}
          </button>
        </form>
      )}
      {remover && (
        <section
          aria-label="Confirmação de exclusão"
          className="rounded-xl border border-destructive/40 bg-card p-4"
        >
          <h3 className="font-bold">Remover acesso de @{remover.username}?</h3>
          <p className="my-2 text-sm text-muted-foreground">
            O perfil deixa de acessar esta clínica e libera uma vaga. Os registros já feitos
            permanecem.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={ocupado}
              onClick={() => setRemover(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className={button + " text-destructive"}
              disabled={ocupado}
              onClick={() => void excluir()}
            >
              Confirmar exclusão
            </button>
          </div>
        </section>
      )}
      {!equipe && !carregando && (
        <button type="button" className={button} onClick={() => void carregar()}>
          <RefreshCw size={16} /> Tentar novamente
        </button>
      )}
      {equipe && (
        <section aria-label="Equipe cadastrada" className="rounded-xl border bg-card p-4">
          <label className="flex items-center gap-2 rounded-lg border px-3 text-muted-foreground">
            <Search size={16} />
            <span className="sr-only">Buscar perfis</span>
            <input
              className="min-h-11 w-full bg-transparent text-sm text-foreground outline-none"
              placeholder="Buscar por @usuário, e-mail ou cargo"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <ul className="mt-3 divide-y">
            {lista.map((p) => {
              const editar = p.protegido || (!equipe.global && p.papel === "rt" && !p.proprio);
              const excluir = p.protegido || p.proprio || (!equipe.global && p.papel === "rt");
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-all text-sm font-semibold">
                      {p.username ? `@${p.username}` : "Acesso sem @usuário"}
                      {p.proprio && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">Você</span>
                      )}
                    </p>
                    <p className="break-all text-xs text-muted-foreground">{p.email}</p>
                    <span className="mt-1 inline-flex rounded-md bg-muted px-2 py-0.5 text-xs">
                      {rotulos[p.papel] || p.papel}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={button}
                      disabled={editar || ocupado || modo !== null || remover !== null}
                      onClick={() => void abrir(p)}
                    >
                      <Pencil size={14} /> Editar
                    </button>
                    <button
                      type="button"
                      className={button + " text-destructive"}
                      disabled={excluir || ocupado || modo !== null || remover !== null}
                      onClick={() => {
                        setErro("");
                        setAviso("");
                        setRemover(p);
                      }}
                    >
                      Excluir
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {lista.length === 0 && (
            <p className="py-4 text-sm text-muted-foreground">
              {termos ? "Nenhum perfil encontrado." : "Nenhum perfil ativo."}
            </p>
          )}
        </section>
      )}
    </section>
  );
}
