import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronRight,
  Filter,
  ListChecks,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { AdminProgress } from "@/components/admin/AdminProgress";
import {
  ESTADOS,
  ETAPAS,
  STATUS_EMAIL,
  type Etapa,
  type StatusEmail,
} from "@/lib/oricse-crm-comercial";
import { STATUS_WHATSAPP, type StatusWhatsApp } from "@/lib/oricse-crm-whatsapp";

const ASSINATURAS = {
  ja_assinou: "Já assinou alguma vez",
  ativa: "Assinatura ativa",
  cancelada: "Assinatura cancelada",
  suspensa: "Assinatura suspensa",
  nunca_assinou: "Nunca assinou",
} as const;
type Assinatura = keyof typeof ASSINATURAS;

export type PublicoCrmCampanha =
  | { modo: "individuais"; emails: string[] }
  | {
      modo: "segmento";
      cidade?: string;
      uf?: string;
      status?: Etapa;
      status_email?: StatusEmail;
      assinatura?: Assinatura;
      resposta?: "sem_resposta";
      status_whatsapp?: StatusWhatsApp;
    }
  | { modo: "todos" };

type AmostraContato = {
  novo_cadastro?: boolean;
  id?: string;
  email: string;
  whatsapp?: string | null;
  nome?: string | null;
  cidade?: string | null;
  uf?: string | null;
  status?: string;
  status_email?: string;
};

export type PreviaPublicoCrmCampanha = {
  total: number;
  amostra: readonly AmostraContato[];
};

type Props = {
  canal?: "email" | "whatsapp";
  valor: PublicoCrmCampanha | null;
  onChange: (valor: PublicoCrmCampanha | null) => void;
  onConsultar?: (valor: PublicoCrmCampanha) => void | Promise<void>;
  aConsultar?: boolean;
  previa?: PreviaPublicoCrmCampanha | null;
  erro?: string | null;
};

const MAX_EMAILS = 2500;
const TAMANHO_AMOSTRA = 10;
const EMAIL =
  /^[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+(?:\.[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+)*@(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?$/i;
const campo =
  "min-h-11 w-full rounded-xl border border-[#ddccce] bg-white/90 px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-[#93415a] focus-visible:ring-offset-1 dark:border-border dark:bg-background";
const fmt = new Intl.NumberFormat("pt-BR");
const modos = [
  {
    id: "individuais",
    Icone: Mail,
    titulo: "Escolher e-mails",
    detalhe: "Indique um ou vários endereços exatos.",
  },
  {
    id: "segmento",
    Icone: Filter,
    titulo: "Filtrar público",
    detalhe: "Recorte a base por região, etapa ou status.",
  },
  {
    id: "todos",
    Icone: UsersRound,
    titulo: "Todos",
    detalhe: "Inclua toda a base autorizada.",
  },
] as const;

function campoOpcional<T extends string>(v: T | ""): T | undefined {
  return v === "" ? undefined : v;
}

function segmentoAConsultar(s: Extract<PublicoCrmCampanha, { modo: "segmento" }>) {
  const cidade = s.cidade?.trim();
  return {
    modo: "segmento" as const,
    ...(cidade ? { cidade } : {}),
    ...(s.uf ? { uf: s.uf } : {}),
    ...(s.status ? { status: s.status } : {}),
    ...(s.status_email ? { status_email: s.status_email } : {}),
    ...(s.assinatura ? { assinatura: s.assinatura } : {}),
    ...(s.resposta ? { resposta: s.resposta } : {}),
    ...(s.status_whatsapp ? { status_whatsapp: s.status_whatsapp } : {}),
  };
}

export function CrmPublicoCampanha({
  canal = "email",
  valor,
  onChange,
  onConsultar,
  aConsultar = false,
  previa,
  erro,
}: Props) {
  const id = useId();
  const [digitados, setDigitados] = useState("");
  const [falhaEmails, setFalhaEmails] = useState("");
  const [falhaConsulta, setFalhaConsulta] = useState("");
  const [publicoAlterado, setPublicoAlterado] = useState(false);
  const [aConsultarLocal, setAConsultarLocal] = useState(false);
  const emConsulta = useRef(false);
  const entradaEmails = useRef<HTMLTextAreaElement>(null);
  const ocupado = aConsultar || aConsultarLocal;
  const whatsapp = canal === "whatsapp";
  const precisaAdicionar = valor?.modo === "individuais" && Boolean(digitados.trim());
  const normalizado = valor?.modo === "segmento" ? segmentoAConsultar(valor) : valor;
  const valido =
    normalizado?.modo === "todos" ||
    (normalizado?.modo === "individuais" &&
      normalizado.emails.length > 0 &&
      normalizado.emails.length <= MAX_EMAILS &&
      !precisaAdicionar) ||
    (normalizado?.modo === "segmento" &&
      Boolean(
        normalizado.cidade ||
        normalizado.uf ||
        normalizado.status ||
        normalizado.status_email ||
        normalizado.assinatura ||
        normalizado.resposta ||
        normalizado.status_whatsapp,
      ));
  const previaVisivel =
    !publicoAlterado &&
    !ocupado &&
    !erro &&
    !falhaConsulta &&
    previa &&
    valor &&
    valido &&
    Number.isSafeInteger(previa.total) &&
    previa.total >= 0 &&
    Array.isArray(previa.amostra)
      ? previa
      : null;
  const amostra = previaVisivel
    ? previaVisivel.amostra.slice(0, Math.min(previaVisivel.total, TAMANHO_AMOSTRA))
    : [];

  function mudar(proximo: PublicoCrmCampanha | null) {
    setPublicoAlterado(true);
    setFalhaEmails("");
    setFalhaConsulta("");
    onChange(proximo);
  }

  function escolher(modo: PublicoCrmCampanha["modo"]) {
    setDigitados("");
    if (modo === "individuais") mudar({ modo, emails: [] });
    else if (modo === "segmento") mudar({ modo });
    else mudar({ modo });
  }

  function adicionar() {
    if (ocupado || valor?.modo !== "individuais") return;
    const entradas = digitados
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (!entradas.length) return;
    if (entradas.some((e) => e.length > 254 || e.indexOf("@") > 64 || !EMAIL.test(e))) {
      setFalhaEmails(
        "Confira os endereços. Use apenas e-mails, separados por vírgula, espaço ou linha.",
      );
      return;
    }
    const emails = Array.from(new Set([...valor.emails, ...entradas]));
    if (emails.length > MAX_EMAILS) {
      setFalhaEmails("Escolha até 2.500 e-mails nesta seleção.");
      return;
    }
    if (emails.length !== valor.emails.length) mudar({ modo: "individuais", emails });
    else setFalhaEmails("");
    setDigitados("");
    entradaEmails.current?.focus();
  }

  function teclado(evento: KeyboardEvent<HTMLTextAreaElement>) {
    if (evento.key !== "Enter" || evento.shiftKey || evento.nativeEvent.isComposing) return;
    evento.preventDefault();
    adicionar();
  }

  async function consultar() {
    if (!onConsultar || !normalizado || !valido || ocupado || emConsulta.current) return;
    setPublicoAlterado(false);
    setFalhaConsulta("");
    emConsulta.current = true;
    setAConsultarLocal(true);
    try {
      await onConsultar(normalizado);
    } catch {
      setFalhaConsulta("Não foi possível consultar o público. Tente novamente.");
    } finally {
      emConsulta.current = false;
      setAConsultarLocal(false);
    }
  }

  const falha = falhaConsulta || (!publicoAlterado ? erro : "");
  return (
    <section
      className="overflow-hidden rounded-3xl border border-[#e5d2d2] bg-[#fdf8f2] text-foreground shadow-sm dark:border-border dark:bg-card"
      aria-labelledby={id + "-titulo"}
      aria-busy={ocupado}
    >
      <div className="relative isolate overflow-hidden bg-[#4a1e31] px-5 py-5 text-white sm:px-7 sm:py-6">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-24 -z-10 size-64 rounded-full border-[48px] border-[#713448]"
        />
        <div className="flex items-start gap-3 sm:gap-4">
          <span aria-hidden="true" className="mt-0.5 rounded-xl bg-white/10 p-2.5 text-[#ffe1cf]">
            <ListChecks size={21} />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ffe1cf]">
              Passo 1 <span aria-hidden="true">/</span> Público
            </p>
            <h3 id={id + "-titulo"} className="mt-1 text-xl font-bold leading-tight sm:text-2xl">
              Quem vai receber?
            </h3>
            <p className="mt-1 text-sm text-[#f6e4eb]">
              Escolha o público antes de escrever a campanha.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 p-4 sm:p-6">
        <fieldset className="min-w-0 space-y-2" disabled={ocupado}>
          <legend className="sr-only">Como você quer selecionar os destinatários?</legend>
          <div className="grid gap-2.5 lg:grid-cols-3">
            {modos.map(({ id: modo, Icone, titulo, detalhe }) => {
              const selecionado = valor?.modo === modo;
              return (
                <label
                  key={modo}
                  className={`group flex min-h-20 cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors focus-within:ring-2 focus-within:ring-[#93415a] focus-within:ring-offset-1 sm:p-4 ${
                    selecionado
                      ? "border-[#87445c] bg-[#f5e5ea] dark:border-[#ba7890] dark:bg-[#3d2530]"
                      : "border-[#eadbda] bg-white/80 hover:border-[#b894a0] dark:border-border dark:bg-background"
                  } ${ocupado ? "cursor-wait opacity-70" : ""}`}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name={id + "-modo"}
                    checked={selecionado}
                    onChange={() => escolher(modo)}
                  />
                  <span
                    className="shrink-0 rounded-lg bg-[#f4e6e6] p-2 text-[#72384e] dark:bg-[#533140] dark:text-[#f8cbdc]"
                    aria-hidden="true"
                  >
                    <Icone size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{titulo}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                      {whatsapp && modo === "individuais"
                        ? "Encontre os contatos pelos e-mails cadastrados."
                        : detalhe}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border ${
                      selecionado ? "border-[#703249] bg-[#703249] text-white" : "border-[#ac8b96]"
                    }`}
                  >
                    {selecionado && <Check size={11} strokeWidth={3} />}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {!valor && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <ChevronRight size={16} aria-hidden="true" /> Escolha uma opção para começar.
          </p>
        )}

        {valor?.modo === "individuais" && (
          <fieldset
            className="min-w-0 space-y-3 rounded-2xl border bg-white/80 p-4 dark:bg-background"
            disabled={ocupado}
          >
            <legend className="sr-only">Endereços exatos</legend>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <label className="grid gap-1.5 text-sm font-semibold">
                Endereços de e-mail
                <textarea
                  ref={entradaEmails}
                  rows={2}
                  maxLength={130000}
                  value={digitados}
                  className={campo + " min-h-16 resize-y py-2.5"}
                  placeholder="exemplo@empresa.com.br"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby={id + "-ajuda-emails"}
                  aria-invalid={Boolean(falhaEmails)}
                  onChange={(e) => {
                    setDigitados(e.target.value);
                    setFalhaEmails("");
                  }}
                  onKeyDown={teclado}
                />
              </label>
              <button
                type="button"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 self-end rounded-xl border bg-background px-3.5 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                disabled={!digitados.trim() || ocupado}
                onClick={adicionar}
              >
                <Plus size={16} aria-hidden="true" /> Adicionar
              </button>
            </div>
            <p id={id + "-ajuda-emails"} className="text-xs leading-relaxed text-muted-foreground">
              Digite ou cole até 2.500 endereços. Separe por vírgula, espaço ou linha e clique em
              Adicionar. {whatsapp && "O Oricse procura o WhatsApp vinculado a cada e-mail."}
            </p>
            {falhaEmails && (
              <p role="alert" className="text-sm text-destructive">
                {falhaEmails}
              </p>
            )}
            {valor.emails.length > 0 && (
              <>
                <p className="text-xs font-semibold">
                  {valor.emails.length === 1
                    ? "1 endereço na seleção"
                    : `${fmt.format(valor.emails.length)} endereços na seleção`}
                </p>
                <ul
                  aria-label="E-mails selecionados"
                  className="flex max-h-36 flex-wrap gap-1.5 overflow-auto py-1"
                >
                  {valor.emails.map((email) => (
                    <li
                      key={email}
                      className="inline-flex max-w-full items-center gap-1 rounded-xl border border-[#e7d3dc] bg-[#f8edf1] pl-2.5 text-xs text-[#59293d] dark:border-border dark:bg-muted dark:text-foreground"
                    >
                      <span className="min-w-0 break-all">{email}</span>
                      <button
                        type="button"
                        aria-label={`Remover ${email}`}
                        className="grid min-h-9 min-w-9 shrink-0 place-items-center rounded-xl hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#93415a]"
                        onClick={() =>
                          mudar({
                            modo: "individuais",
                            emails: valor.emails.filter((item) => item !== email),
                          })
                        }
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </fieldset>
        )}

        {valor?.modo === "segmento" && (
          <fieldset
            className="min-w-0 space-y-3 rounded-2xl border bg-white/80 p-4 dark:bg-background"
            disabled={ocupado}
          >
            <legend className="sr-only">Filtros de público</legend>
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <label className="grid gap-1.5 text-sm font-semibold">
                Cidade
                <input
                  type="text"
                  className={campo}
                  maxLength={120}
                  placeholder="Qualquer cidade"
                  value={valor.cidade ?? ""}
                  onChange={(e) => mudar({ ...valor, cidade: campoOpcional(e.target.value) })}
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                UF
                <select
                  className={campo}
                  value={valor.uf ?? ""}
                  onChange={(e) => mudar({ ...valor, uf: campoOpcional(e.target.value) })}
                >
                  <option value="">Qualquer UF</option>
                  {ESTADOS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Etapa do CRM
                <select
                  className={campo}
                  value={valor.status ?? ""}
                  onChange={(e) =>
                    mudar({ ...valor, status: campoOpcional(e.target.value as Etapa | "") })
                  }
                >
                  <option value="">Qualquer etapa</option>
                  {Object.entries(ETAPAS).map(([chave, nome]) => (
                    <option key={chave} value={chave}>
                      {nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Status do e-mail
                <select
                  className={campo}
                  value={valor.status_email ?? ""}
                  onChange={(e) =>
                    mudar({
                      ...valor,
                      status_email: campoOpcional(e.target.value as StatusEmail | ""),
                    })
                  }
                >
                  <option value="">Qualquer status</option>
                  {Object.entries(STATUS_EMAIL).map(([chave, nome]) => (
                    <option key={chave} value={chave}>
                      {nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Assinatura do Oricse
                <select
                  className={campo}
                  value={valor.assinatura ?? ""}
                  onChange={(e) =>
                    mudar({
                      ...valor,
                      assinatura: campoOpcional(e.target.value as Assinatura | ""),
                    })
                  }
                >
                  <option value="">Qualquer assinatura</option>
                  {Object.entries(ASSINATURAS).map(([chave, nome]) => (
                    <option key={chave} value={chave}>
                      {nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Histórico de resposta
                <select
                  className={campo}
                  value={valor.resposta ?? ""}
                  onChange={(e) =>
                    mudar({
                      ...valor,
                      resposta: campoOpcional(e.target.value as "sem_resposta" | ""),
                    })
                  }
                >
                  <option value="">Qualquer situação</option>
                  <option value="sem_resposta">Sem resposta de e-mail</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Status do WhatsApp
                <select
                  className={campo}
                  value={valor.status_whatsapp ?? ""}
                  onChange={(e) =>
                    mudar({
                      ...valor,
                      status_whatsapp: campoOpcional(e.target.value as StatusWhatsApp | ""),
                    })
                  }
                >
                  <option value="">Qualquer status</option>
                  {Object.entries(STATUS_WHATSAPP).map(([chave, nome]) => (
                    <option key={chave} value={chave}>
                      {nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Preencha pelo menos um filtro. Os contatos precisam corresponder a todos os filtros
              informados.
            </p>
          </fieldset>
        )}

        {valor?.modo === "todos" && (
          <div className="rounded-2xl border border-[#e4c8d0] bg-[#f8eaf0] p-4 text-sm text-[#59293d] dark:border-border dark:bg-muted dark:text-foreground">
            <p className="font-bold">Você selecionou todos os contatos autorizados.</p>
            <p className="mt-1">
              Confira o total antes de seguir. Consultar o público não envia{" "}
              {whatsapp ? "mensagens" : "e-mails"}.
            </p>
          </div>
        )}

        {valor && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex max-w-xl items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck
                size={16}
                className="shrink-0 text-[#77415a] dark:text-[#efadc5]"
                aria-hidden="true"
              />
              {whatsapp
                ? "Só entram contatos com WhatsApp autorizado."
                : valor?.modo === "individuais"
                  ? "Digite apenas e-mails autorizados. Endereços novos serão cadastrados ao confirmar o agendamento."
                  : "Só entram contatos com autorização para receber campanhas."}{" "}
              Contatos bloqueados ficam de fora.
            </p>
            <button
              type="button"
              disabled={!valido || ocupado || !onConsultar}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#662c42] px-4 text-sm font-bold text-white transition-colors hover:bg-[#502036] focus-visible:ring-2 focus-visible:ring-[#93415a] focus-visible:ring-offset-2 disabled:opacity-50 sm:w-auto"
              onClick={() => void consultar()}
            >
              <Search size={16} aria-hidden="true" /> Consultar público{" "}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        )}
        {valor && !onConsultar && (
          <p className="text-xs text-muted-foreground">A consulta de público está indisponível.</p>
        )}
        {ocupado && <AdminProgress label="Conferindo destinatários autorizados…" />}
        {falha && (
          <p role="alert" className="text-sm text-destructive">
            {falha}
          </p>
        )}

        {previaVisivel && (
          <div className="grid gap-3 rounded-2xl border border-[#e2cbd3] bg-white/90 p-4 dark:border-border dark:bg-background sm:p-5">
            <div className="flex items-start gap-2.5" role="status" aria-live="polite">
              <span className="rounded-lg bg-[#f6e8ec] p-2 text-[#764359] dark:bg-muted dark:text-foreground">
                <BadgeCheck size={17} aria-hidden="true" />
              </span>
              <div>
                <p className="font-bold">
                  {previaVisivel.total === 1
                    ? "1 destinatário autorizado"
                    : `${fmt.format(previaVisivel.total)} destinatários autorizados`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {previaVisivel.total === 0
                    ? "Escolha outros endereços ou ajuste os filtros para continuar."
                    : whatsapp
                      ? "Número consultado no CRM. Nenhuma mensagem foi aberta ou enviada."
                      : "Número consultado no CRM. Nenhum e-mail foi enviado."}
                </p>
              </div>
            </div>
            {amostra.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold text-muted-foreground">
                  {amostra.length < previaVisivel.total
                    ? `Amostra: ${fmt.format(amostra.length)} de ${fmt.format(previaVisivel.total)} destinatários`
                    : "Destinatários"}
                </p>
                <ul className="divide-y rounded-xl border px-3">
                  {amostra.map((contato, i) => (
                    <li
                      key={contato.id ?? contato.email + i}
                      className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2 text-sm"
                    >
                      <span className="min-w-0 break-all">
                        {contato.nome && contato.nome !== contato.email && (
                          <span className="block font-semibold">{contato.nome}</span>
                        )}
                        <span>{contato.email}</span>
                        {contato.novo_cadastro && <span className="ml-2 rounded-full bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">Novo cadastro</span>}
                        {whatsapp && contato.whatsapp && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            {contato.whatsapp}
                          </span>
                        )}
                      </span>
                      {(contato.cidade || contato.uf) && (
                        <span className="self-center text-xs text-muted-foreground">
                          {[contato.cidade, contato.uf].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
