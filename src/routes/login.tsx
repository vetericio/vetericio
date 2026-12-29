import { ContatosAtendimentoOricse } from "@/components/ContatosAtendimentoOricse";
import { whatsappAtendimentoOricse } from "@/lib/contato-oricse";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import {
  supabase,
  supabaseBanco,
  supabaseConfigurado,
  supabaseMensagemConfiguracao,
} from "@/integrations/supabase/client";
import { useSiteBranding } from "@/hooks/useSiteBranding";
import { ClinicLogin, PortalUnavailable } from "@/components/ClinicLogin";
import { hostDaPagina, useTenantContext } from "@/lib/tenant-context";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Entrar — Oricse" },
      { name: "description", content: "Acesse sua conta Oricse." },
      { property: "og:title", content: "Entrar — Oricse" },
      { property: "og:url", content: "https://oricse.com.br/login" },
    ],
  }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const tenant = useTenantContext();
  const { marca, logo_url } = useSiteBranding();
  const acessoDaPlataforma = ["oricse.com.br", "app.oricse.com.br", "oricse.vetericio.workers.dev"].includes(hostDaPagina());
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [entrando, setEntrando] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);

  // Servidor e navegador precisam começar no mesmo estado durante a hidratação.
  // Só mostramos um formulário quando a clínica ou a plataforma for resolvida.
  if (tenant.loading) {
    return (
      <main
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#FBF7F2] px-4"
        aria-busy="true"
      >
        <p role="status" className="text-sm text-[#786b73]">
          Carregando acesso…
        </p>
        <a href="/atualizar.html?next=%2Flogin" className="text-sm font-semibold text-primary underline">Se demorar, atualizar o acesso</a>
      </main>
    );
  }
  if (tenant.portal) return <ClinicLogin clinic={tenant.portal} />;
  if (tenant.error && !acessoDaPlataforma) return <PortalUnavailable message={tenant.error} />;

  async function entrar(event: FormEvent) {
    event.preventDefault();
    const identificador = usuario.trim();
    if (!identificador || !senha) {
      toast.error("Informe o @usuário e a senha.");
      return;
    }

    if (!/^@[a-z0-9][a-z0-9._-]*$/i.test(identificador)) {
      toast.error("O usuário deve começar com @. Exemplo: @seuusuario.");
      return;
    }

    const nome = identificador.slice(1).toLowerCase();

    if (!supabaseConfigurado) {
      toast.error(supabaseMensagemConfiguracao);
      return;
    }

    setEntrando(true);
    const email = `${nome}@vetericio.local`;
    try {
      const { data: login, error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password: senha,
      });
      if (loginError || !login.user) {
        toast.error("@usuário ou senha inválidos.");
        return;
      }

      // As duas consultas dependem apenas da sessão recém-criada. Executá-las
      // juntas preserva a validação de identidade e de vínculo sem somar duas
      // viagens de rede antes de abrir o painel.
      const [{ data: perfil, error: erroPerfil }, { data: contexto, error: erroContexto }] = await Promise.all([
        (supabaseBanco as any)
          .from("app_users")
          .select("role")
          .eq("user_id", login.user.id)
          .maybeSingle(),
        supabaseBanco.rpc("oricse_contexto_clinica_atual"),
      ]);
      if (erroPerfil || !perfil) throw new Error("Não foi possível validar sua conta. Tente novamente.");

      if (perfil.role !== "admin") {
        if (erroContexto) throw new Error("Não foi possível identificar a clínica vinculada. Tente novamente.");
        if (!contexto?.[0]?.clinica_id) {
          await supabase.auth.signOut();
          toast.error("Conta autenticada, mas sem clínica ativa vinculada. Solicite revisão ao administrador.");
          return;
        }
      }
      await navigate({ to: "/inicio" });
    } catch (error) {
      // Não manter uma sessão parcialmente validada, que acabaria na tela de bloqueio.
      await supabase.auth.signOut();
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir o acesso.");
    } finally {
      setEntrando(false);
    }
  }

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-[#FBF7F2] px-4 py-8 sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-[#C59A5C]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-48 -right-32 h-[32rem] w-[32rem] rounded-full bg-[#6F293B]/10 blur-3xl"
      />
      <div className="relative w-full max-w-[1000px]">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-muted-foreground transition hover:bg-white hover:text-foreground"
        >
          <ArrowLeft size={16} /> Voltar ao site
        </Link>
        <div className="grid overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-[0_30px_100px_-45px_rgba(111,41,59,0.28)] md:grid-cols-[0.92fr_1.08fr]">
          <section className="relative hidden flex-col justify-between overflow-hidden bg-[#faf7f4] p-9 text-[#2B0F18] md:flex lg:p-12">
            <div
              aria-hidden="true"
              className="absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10"
            />
            <div
              aria-hidden="true"
              className="absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10"
            />
            <div className="relative">
              <img
                src={logo_url}
                alt={`${marca}`}
                className="h-36 w-auto max-w-[320px] object-contain object-left lg:h-40 lg:max-w-[360px]"
              />
              <h1 className="mt-20 max-w-[13ch] font-display text-4xl font-semibold leading-tight lg:text-[2.7rem]">
                A rotina da sua clínica, em boas mãos.
              </h1>
              <p className="mt-4 max-w-sm text-base leading-6 text-[#786b73]">
                Acesse seus atendimentos, pacientes e ferramentas clínicas em um só lugar.
              </p>
            </div>
            <p className="relative text-sm text-[#786b73]">
              Acesso seguro e exclusivo para sua equipe.
            </p>
          </section>

          <form
            onSubmit={entrar}
            className="flex min-h-[540px] flex-col justify-center p-6 sm:p-10 lg:p-14"
          >
            <div className="mb-8 md:hidden">
              <img
                src={logo_url}
                alt={marca}
                className="mx-auto h-24 w-auto max-w-[280px] object-contain"
              />
            </div>
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground">
                Acesse sua conta
              </h2>
              <p className="mt-2 text-base leading-6 text-muted-foreground">
                Entre com os dados da sua clínica para continuar.
              </p>
            </div>

            <label className="mt-8 block text-sm font-semibold text-foreground">
              Usuário
              <span className="mt-2 flex min-h-12 items-center rounded-xl border border-border bg-[#FBF7F2] px-3 transition focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10">
                <span aria-hidden="true" className="shrink-0 text-lg">👤</span>
                <input
                  value={usuario}
                  onChange={(e) => setUsuario(e.target.value)}
                  placeholder="@"
                  autoComplete="username" inputMode="text" autoCapitalize="none" spellCheck={false}
                  aria-label="Usuário"
                  className="h-11 min-w-0 flex-1 bg-transparent px-2 outline-none placeholder:text-muted-foreground/60"
                />
              </span>
              {usuario.trim() && !usuario.trim().startsWith("@") && <span role="alert" className="mt-1 block text-xs text-destructive">O nome de usuário precisa começar com @. Exemplo: @seuusuario.</span>}
            </label>

            <label className="mt-5 block text-sm font-semibold text-foreground">
              Senha
              <span className="mt-2 flex min-h-12 items-center rounded-xl border border-border bg-[#FBF7F2] px-3 transition focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10">
                <LockKeyhole
                  aria-hidden="true"
                  size={18}
                  className="shrink-0 text-muted-foreground"
                />
                <input
                  type={mostrarSenha ? "text" : "password"}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Digite sua senha"
                  autoComplete="current-password"
                  className="h-11 min-w-0 flex-1 bg-transparent px-2 outline-none placeholder:text-muted-foreground/60"
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((visivel) => !visivel)}
                  aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                  className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>

            <a
              href={whatsappAtendimentoOricse("Olá, preciso recuperar minha senha da Oricse.")}
              target="_blank"
              rel="noreferrer"
              className="mt-3 w-fit text-sm font-semibold text-primary underline underline-offset-4"
            >
              Esqueci minha senha
            </a>

            <button
              disabled={entrando}
              className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:cursor-wait disabled:opacity-60"
            >
              {entrando ? (
                "Entrando..."
              ) : (
                <>
                  Entrar na Oricse <ArrowRight size={17} />
                </>
              )}
            </button>
            <ContatosAtendimentoOricse className="mt-5 flex flex-wrap justify-center gap-x-3 gap-y-2 text-sm not-italic text-muted-foreground" />
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Ainda não tem um plano?{" "}
              <Link to="/planos" className="font-semibold text-primary hover:underline">
                Conheça as opções
              </Link>
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}
