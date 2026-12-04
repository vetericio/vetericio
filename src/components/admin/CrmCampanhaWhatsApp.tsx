import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, MessageCircle, RefreshCw, ShieldCheck, UsersRound } from "lucide-react";
import { AdminProgress } from "@/components/admin/AdminProgress";
import { linkWhatsAppComercial, MENSAGEM_ORICSE_WHATSAPP, STATUS_WHATSAPP, type StatusWhatsApp } from "@/lib/oricse-crm-whatsapp";

export type ContatoCampanhaWhatsApp = {
  id: string;
  nome: string | null;
  cidade: string | null;
  uf: string | null;
  whatsapp: string | null;
  status_whatsapp: StatusWhatsApp;
  nao_contatar: boolean;
};
export type PaginaCampanhaWhatsApp = { contatos: ContatoCampanhaWhatsApp[]; total: number };

export type PropsCrmCampanhaWhatsApp = {
  /** Muda quando o público é confirmado novamente; null até confirmar o público. */
  chavePublico: string | null;
  totalElegiveis: number;
  /** Paginação do público confirmado, começando em página 1. O servidor revalida a elegibilidade. */
  resolverPagina(params: { pagina: number; limite: number }): Promise<PaginaCampanhaWhatsApp>;
  /** Registra um envio manual já realizado. O servidor revalida Não contatar e grava auditoria. */
  marcarComoEnviado(id: string): Promise<void>;
  mensagemInicial?: string;
  campanhaSalva?: boolean;
  campanhaAtiva?: boolean;
  onSalvarCampanha?: (titulo: string, mensagem: string) => Promise<void>;
};

const maxMensagem = 800;
const limitePagina = 50;
const formatoBrasileiro = new Intl.NumberFormat("pt-BR");
const acao = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border bg-background px-3 text-sm font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-45";
const abrir = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-800 px-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600";
const exibirQuantidade = (n: number) => formatoBrasileiro.format(Math.max(0, Number.isFinite(n) ? Math.floor(n) : 0));
const nomePessoa = (c: ContatoCampanhaWhatsApp) => c.nome?.trim() || "Contato";
const telefone = (c: ContatoCampanhaWhatsApp) => c.whatsapp?.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, "+55 ($1) $2-$3") ?? "";
type Carga = {
  chave: string; pagina: number; limite: number; revisao: number;
  resultado: PaginaCampanhaWhatsApp | null;
};

export function CrmCampanhaWhatsApp({
  chavePublico, totalElegiveis, resolverPagina, marcarComoEnviado, mensagemInicial, campanhaSalva=false, campanhaAtiva=true, onSalvarCampanha,
}: PropsCrmCampanhaWhatsApp) {
  const id = useId();
  const [mensagem, setMensagem] = useState(mensagemInicial ?? MENSAGEM_ORICSE_WHATSAPP);
  const [tituloCampanha,setTituloCampanha]=useState("");
  const [salvandoCampanha,setSalvandoCampanha]=useState(false);
  const [erroCampanha,setErroCampanha]=useState("");
  const [navegacao, setNavegacao] = useState<{ chave: string; pagina: number } | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [selecao, setSelecao] = useState<{ escopo: string; ids: string[] } | null>(null);
  const caixaPagina = useRef<HTMLInputElement>(null);
  const [movidos, setMovidos] = useState<{ chave: string; ids: string[] } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const travaRegistro = useRef(false);
  const [retorno, setRetorno] = useState<{ chave: string; texto: string; falha?: boolean } | null>(null);
  const resolverAtual = useRef(resolverPagina);
  useEffect(() => { resolverAtual.current = resolverPagina; }, [resolverPagina]);
  const barraLista = useRef<HTMLElement>(null);
  const pagina = chavePublico && navegacao?.chave === chavePublico ? navegacao.pagina : 1;
  const atual = carga?.chave === chavePublico && carga.pagina === pagina &&
    carga.limite === limitePagina && carga.revisao === revisao ? carga : null;
  const aguardando = Boolean(chavePublico && !atual);
  const daPagina = atual?.resultado?.contatos ?? [];
  const idsMovidos = movidos?.chave === chavePublico ? movidos?.ids ?? [] : [];
  const posicoes = new Map(idsMovidos.map((id, indice) => [id, indice]));
  const contatos = [...daPagina].sort((a, b) => {
    const posicao = (c: ContatoCampanhaWhatsApp) =>
      posicoes.has(c.id) ? 2 + posicoes.get(c.id)! : c.status_whatsapp === "enviado" ? 1 : 0;
    return posicao(a) - posicao(b);
  });
  const escopoSelecao = chavePublico ? JSON.stringify([chavePublico, pagina, revisao]) : "";
  const podeRegistrar = (contato: ContatoCampanhaWhatsApp) =>
    Boolean(chavePublico && campanhaAtiva) && contato.status_whatsapp === "nao_enviado" &&
    !posicoes.has(contato.id) &&
    linkWhatsAppComercial(contato.whatsapp, "Registro manual", true, contato.nao_contatar) !== null;
  const elegiveis = contatos.filter(podeRegistrar);
  const idsSelecionados = new Set(selecao?.escopo === escopoSelecao ? selecao?.ids ?? [] : []);
  const selecionados = elegiveis.filter(contato => idsSelecionados.has(contato.id));
  const todosSelecionados = elegiveis.length > 0 && selecionados.length === elegiveis.length;
  useEffect(() => {
    if (caixaPagina.current) caixaPagina.current.indeterminate = selecionados.length > 0 && !todosSelecionados;
  }, [selecionados.length, todosSelecionados]);
  const total = atual?.resultado?.total ?? totalElegiveis;
  const totalPaginas = Math.max(1, Math.ceil(total / limitePagina));

  useEffect(() => {
    if (!chavePublico) return;
    let ativo = true;
    const base = { chave: chavePublico, pagina, limite: limitePagina, revisao };
    void (async () => {
      try {
        const resultado = await resolverAtual.current({ pagina, limite: limitePagina });
        if (!Array.isArray(resultado.contatos) || !Number.isSafeInteger(resultado.total) || resultado.total < 0) throw new Error();
        if (!ativo) return;
        const ultima = Math.max(1, Math.ceil(resultado.total / limitePagina));
        if (ultima < pagina) {
          setNavegacao({ chave: chavePublico, pagina: ultima });
          return;
        }
        setCarga({ ...base, resultado });
      } catch {
        if (ativo) setCarga({ ...base, resultado: null });
      }
    })();
    return () => { ativo = false; };
  }, [chavePublico, pagina, revisao]);

  function mudarPagina(proxima: number) {
    if (!chavePublico || proxima < 1 || proxima > totalPaginas || proxima === pagina || salvando) return;
    setSelecao(null);
    setNavegacao({ chave: chavePublico, pagina: proxima });
    barraLista.current?.focus({ preventScroll: true });
  }
  function selecionarContato(id: string, marcado: boolean) {
    const ids = new Set(selecionados.map(contato => contato.id));
    if (marcado) ids.add(id);
    else ids.delete(id);
    setSelecao({ escopo: escopoSelecao, ids: [...ids] });
  }
  async function registrarEnvios(incluir: ContatoCampanhaWhatsApp[], emLote = false) {
    const alvos = incluir.filter(podeRegistrar);
    if (!chavePublico || travaRegistro.current || alvos.length === 0) return;
    const chave = chavePublico;
    const ids = alvos.map(contato => contato.id);
    const idsAlvo = new Set(ids);
    const falhas: string[] = [];
    travaRegistro.current = true;
    setSalvando(true);
    setRetorno(null);
    setMovidos(anterior => ({
      chave, ids: [...(anterior?.chave === chave ? anterior.ids : []), ...ids],
    }));
    barraLista.current?.focus({ preventScroll: true });
    try {
      // A campanha atualiza seu contador e estado após cada registro. Grave em série.
      for (const contato of alvos) {
        try { await marcarComoEnviado(contato.id); }
        catch { falhas.push(contato.id); }
      }
      const falharam = new Set(falhas);
      if (falhas.length) {
        setMovidos(anterior => anterior?.chave === chave
          ? { chave, ids: anterior.ids.filter(id => !falharam.has(id)) }
          : anterior);
      }
      setSelecao(anterior => anterior?.escopo === escopoSelecao
        ? { escopo: escopoSelecao, ids: anterior.ids.filter(id => !idsAlvo.has(id) || falharam.has(id)) }
        : anterior);
      if (emLote) {
        const feitos = alvos.length - falhas.length;
        setRetorno({
          chave, falha: falhas.length > 0,
          texto: feitos + (feitos === 1 ? " envio registrado." : " envios registrados.") +
            (falhas.length ? " " + falhas.length + (falhas.length === 1 ? " contato não foi registrado e segue selecionado." : " contatos não foram registrados e seguem selecionados.") + " Confira em Atualizar antes de tentar de novo." : ""),
        });
      } else {
        const nome = nomePessoa(alvos[0]);
        setRetorno(falhas.length
          ? { chave, texto: nome + ": não foi possível registrar. Confira em Atualizar antes de tentar de novo.", falha: true }
          : { chave, texto: nome + ": envio registrado no CRM." });
      }
    } finally {
      travaRegistro.current = false;
      setSalvando(false);
    }
  }
  async function salvarCampanha() {
    if (!onSalvarCampanha || !tituloCampanha.trim() || !mensagem.trim() || salvandoCampanha) return;
    setSalvandoCampanha(true);setErroCampanha("");
    try { await onSalvarCampanha(tituloCampanha.trim(),mensagem.trim()); }
    catch { setErroCampanha("Não foi possível salvar. Confira o público e tente novamente."); }
    finally { setSalvandoCampanha(false); }
  }

  return <section className="grid min-w-0 gap-4" aria-labelledby={id + "-titulo"}>
    <header className="overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 px-5 py-5 text-white sm:px-6 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-emerald-300/30 bg-emerald-500/15 text-emerald-200">
            <MessageCircle size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[.16em] text-emerald-200">CRM Comercial</p>
            <h3 id={id + "-titulo"} className="mt-1 text-lg font-bold leading-tight sm:text-xl">Campanha no WhatsApp</h3>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-emerald-50/90">{campanhaSalva ? "Retome os contatos pendentes quando quiser. O envio continua manual no WhatsApp da empresa." : "Escreva uma mensagem e abra uma conversa por vez. Salve a campanha para retomar depois."}</p>
          </div>
        </div>
        {chavePublico && <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/25 bg-emerald-100/10 px-3 py-1.5 text-xs font-semibold">
          <UsersRound size={15} aria-hidden="true" /> {exibirQuantidade(total)} {total === 1 ? "contato no público" : "contatos no público"}
        </span>}
      </div>
    </header>

    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(17rem,.85fr)_minmax(0,1.15fr)]">
      <div className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <div>
          <h4 className="text-sm font-bold">Mensagem</h4>
          <p id={id + "-explicacao"} className="mt-1 text-sm text-muted-foreground">O mesmo texto vai preenchido em cada conversa. Você pode conferir e editar no WhatsApp antes de enviar.</p>
        </div>
        <label className="sr-only" htmlFor={id + "-mensagem"}>Mensagem de WhatsApp</label>
        <textarea id={id + "-mensagem"} aria-describedby={id + "-explicacao " + id + "-contador"} value={mensagem}
          className="min-h-36 w-full min-w-0 resize-y rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
          rows={5} maxLength={maxMensagem} placeholder="Digite a mensagem que aparecerá no WhatsApp"
          readOnly={campanhaSalva} onChange={event => setMensagem(event.target.value)} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id={id + "-contador"} className="text-xs tabular-nums text-muted-foreground">{mensagem.length}/{maxMensagem} caracteres</p>
          <button type="button" className="rounded text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40"
            disabled={campanhaSalva || mensagem === MENSAGEM_ORICSE_WHATSAPP} onClick={() => setMensagem(MENSAGEM_ORICSE_WHATSAPP)}>Usar mensagem padrão</button>
        </div>
        {onSalvarCampanha && !campanhaSalva && <div className="grid gap-2 border-t pt-3">
          <label className="grid gap-1 text-sm font-semibold">Nome da campanha
            <input className="min-h-10 rounded-lg border bg-background px-3 font-normal" maxLength={120} value={tituloCampanha}
              onChange={e=>setTituloCampanha(e.target.value)} placeholder="Ex.: Apresentação Oricse" />
          </label>
          <button type="button" className={abrir} disabled={!tituloCampanha.trim() || !mensagem.trim() || salvandoCampanha}
            onClick={()=>void salvarCampanha()}>{salvandoCampanha ? "Salvando…" : "Salvar em campanhas ativas"}</button>
          {erroCampanha && <p role="alert" className="text-sm text-destructive">{erroCampanha}</p>}
        </div>}
        <p className="flex items-start gap-2 rounded-xl border border-emerald-700/20 bg-emerald-500/5 p-3 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck size={16} className="shrink-0 text-emerald-800 dark:text-emerald-300" aria-hidden="true" />
          A lista respeita os filtros e não inclui contatos bloqueados. Confira a conta da empresa antes de enviar.
        </p>
      </div>

      <section ref={barraLista} tabIndex={-1} className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 shadow-sm outline-none" aria-labelledby={id + "-publico"}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 id={id + "-publico"} className="text-sm font-bold">Conversas do público selecionado</h4>
            <p className="mt-1 text-xs text-muted-foreground">Depois do envio manual, registre o contato no CRM.</p>
          </div>
          {chavePublico && <button type="button" className={acao} disabled={aguardando || salvando}
            onClick={() => { setSelecao(null); setRetorno(null); setRevisao(n => n + 1); }}><RefreshCw size={15} aria-hidden="true" /> Atualizar</button>}
        </div>
        {retorno?.chave === chavePublico && (retorno.falha
          ? <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">{retorno.texto}</p>
          : <p role="status" className="sr-only">{retorno.texto}</p>)}
        {!chavePublico && <div className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
          <UsersRound size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Selecione e confirme o público no filtro para ver os contatos aqui.
        </div>}
        {aguardando && <AdminProgress label="Carregando contatos do WhatsApp…" />}
        {atual && !atual.resultado && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">Não foi possível carregar os contatos. Clique em Atualizar para tentar novamente.</p>}
        {atual?.resultado && contatos.length === 0 && <p className="rounded-lg border border-dashed bg-muted/30 p-3 text-sm text-muted-foreground">Nenhum contato disponível para este público.</p>}
        {atual?.resultado && contatos.length > 0 && <>
          {elegiveis.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2">
            <label className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold">
              <input ref={caixaPagina} type="checkbox" className="size-4 accent-emerald-700"
                disabled={salvando} checked={todosSelecionados}
                onChange={e => setSelecao({ escopo: escopoSelecao, ids: e.target.checked ? elegiveis.map(contato => contato.id) : [] })} />
              Selecionar todos da página
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs tabular-nums text-muted-foreground">{selecionados.length} {selecionados.length === 1 ? "selecionado" : "selecionados"}</span>
              <button type="button" className={acao} disabled={salvando || selecionados.length === 0}
                onClick={() => void registrarEnvios(selecionados, true)}>Marcar selecionados como enviados</button>
            </div>
          </div>}
          <ul className="grid gap-2">
            {contatos.map(contato => {
              const autorizado = Boolean(chavePublico) && campanhaAtiva;
              const valido = linkWhatsAppComercial(contato.whatsapp, "Registro manual", true, contato.nao_contatar) !== null;
              const href = linkWhatsAppComercial(contato.whatsapp, mensagem, autorizado, contato.nao_contatar);
              const enviado = contato.status_whatsapp === "enviado" || posicoes.has(contato.id);
              const nome = nomePessoa(contato);
              const local = [contato.cidade, contato.uf].filter(Boolean).join(" • ");
              return <li key={contato.id} className="grid min-w-0 gap-3 rounded-xl border bg-background/80 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {podeRegistrar(contato) && <input type="checkbox" className="size-4 shrink-0 accent-emerald-700"
                      disabled={salvando} checked={idsSelecionados.has(contato.id)}
                      aria-label={"Selecionar " + nome} onChange={e => selecionarContato(contato.id, e.target.checked)} />}
                    <p className="min-w-0 break-words text-sm font-bold">{nome}</p>
                    {contato.nao_contatar
                      ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">Não contatar</span>
                      : <span className={enviado
                        ? "inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
                        : "rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground"}>
                          {enviado && <Check size={12} aria-hidden="true" />} {enviado ? STATUS_WHATSAPP.enviado : STATUS_WHATSAPP.nao_enviado}
                        </span>}
                  </div>
                  <p className="mt-1 break-words text-xs text-muted-foreground">
                    {[local, contato.nao_contatar ? "" : valido ? telefone(contato) : "Sem WhatsApp válido"].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {!contato.nao_contatar && valido && <div className="flex flex-wrap gap-2 sm:justify-end">
                  {href
                    ? <a href={href} target="_blank" rel="noopener noreferrer" className={abrir}
                        aria-label={"Abrir conversa no WhatsApp com " + nome + " em nova aba"}>Abrir WhatsApp <ArrowUpRight size={15} aria-hidden="true" /></a>
                    : <button disabled type="button" className={acao}>Abrir WhatsApp</button>}
                  {!enviado && <button type="button" disabled={!autorizado || salvando} className={acao} onClick={() => void registrarEnvios([contato])}
                    aria-label={"Marcar envio para " + nome + " como enviado"}>Marcar como enviado</button>}
                </div>}
              </li>;
            })}
          </ul>
        </>}
        {atual?.resultado && totalPaginas > 1 && <nav aria-label="Páginas de contatos do WhatsApp" className="flex min-w-0 flex-wrap items-center justify-between gap-2 pt-1">
          <button type="button" className={acao} disabled={pagina <= 1 || salvando} onClick={() => mudarPagina(pagina - 1)}>
            <ArrowLeft size={16} aria-hidden="true" /> Anterior
          </button>
          <p className="text-xs tabular-nums text-muted-foreground">Página {pagina} de {totalPaginas}</p>
          <button type="button" className={acao} disabled={pagina >= totalPaginas || salvando} onClick={() => mudarPagina(pagina + 1)}>
            Próxima <ArrowRight size={16} aria-hidden="true" />
          </button>
        </nav>}
      </section>
    </div>

  </section>;
}
