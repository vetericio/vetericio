import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CalendarClock, ListFilter, Mail, RefreshCw, Search, ShieldOff } from "lucide-react";
import { AdminProgress } from "@/components/admin/AdminProgress";

export const MOTIVOS_DESCADASTRO_CRM = {
  nao_interessa: "Não tenho interesse",
  frequencia: "Recebia e-mails com muita frequência",
  conteudo: "O conteúdo não era relevante",
  nao_solicitei: "Não solicitei esses e-mails",
  ja_uso_outro: "Já uso outro sistema",
  nao_uso_mais: "Não uso mais o Oricse",
  destinatario_errado: "Destinatário errado",
  momento: "Não é o momento",
  preco: "Preço",
  preferencia_canal: "Prefiro outro canal",
  outros: "Outro motivo",
} as const;
export type MotivoDescadastroCrm = keyof typeof MOTIVOS_DESCADASTRO_CRM;
export type RegistroDescadastroCrm = {
  email: string | null;
  motivo: string | null;
  detalhe: string | null;
  descadastrado_em: string;
  reativado_em?: string | null;
};
export type ConsultaDescadastroCrm = {
  /** Página começa em 1. A integração adapta para offsets internos. */
  pagina: number;
  limite: 50;
  busca: string;
  motivo: MotivoDescadastroCrm | "";
};
export type PropsCrmDescadastros = {
  recadastrarEmail(email:string):Promise<"reativado"|"restricao_contato"|"invalido">;
  resolverPagina(consulta: ConsultaDescadastroCrm): Promise<{ registros: RegistroDescadastroCrm[]; total: number }>;
};

const LIMITE = 50 as const;
const dataHoraBrasilia = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo",
});
const numero = new Intl.NumberFormat("pt-BR");
const campo = "min-h-11 w-full min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary/75";
const acao = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-background px-3 text-sm font-bold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/75 disabled:cursor-not-allowed disabled:opacity-45";
const principal = acao + " border-primary bg-primary text-primary-foreground hover:bg-primary/90";

type Filtros = Pick<ConsultaDescadastroCrm, "busca" | "motivo">;
const vazios: Filtros = { busca: "", motivo: "" };
type Visao = { pagina: number; filtros: Filtros; revisao: number };
type Carga = Visao & { resultado: { registros: RegistroDescadastroCrm[]; total: number } | null };

function eMotivo(valor: string): valor is MotivoDescadastroCrm {
  return Object.hasOwn(MOTIVOS_DESCADASTRO_CRM, valor);
}
function nomeMotivo(valor: string | null) {
  return valor && eMotivo(valor) ? MOTIVOS_DESCADASTRO_CRM[valor] : "Motivo não informado";
}
function exibirData(valor: string) {
  const tempo = Date.parse(valor);
  return Number.isFinite(tempo) ? { data: new Date(tempo).toISOString(), texto: dataHoraBrasilia.format(tempo) } : null;
}

export function CrmDescadastros({ resolverPagina, recadastrarEmail }: PropsCrmDescadastros) {
  const id = useId();
  const [entrada, setEntrada] = useState<Filtros>(vazios);
  const [visao, setVisao] = useState<Visao>({ pagina: 1, filtros: vazios, revisao: 0 });
  const [carga, setCarga] = useState<Carga | null>(null);
  const [recadastro,setRecadastro]=useState<string|null>(null);
  const [salvando,setSalvando]=useState(false);
  const [retorno,setRetorno]=useState("");
  const lista = useRef<HTMLElement>(null);
  const atual = carga && carga.pagina === visao.pagina && carga.revisao === visao.revisao &&
    carga.filtros.busca === visao.filtros.busca && carga.filtros.motivo === visao.filtros.motivo ? carga : null;
  const filtrado = Boolean(visao.filtros.busca || visao.filtros.motivo);
  const total = atual?.resultado?.total;
  const paginas = Math.max(1, Math.ceil((total ?? 0) / LIMITE));
  const registros = atual?.resultado?.registros ?? [];

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const resultado = await resolverPagina({ ...visao.filtros, pagina: visao.pagina, limite: LIMITE });
        if (!Array.isArray(resultado.registros) || resultado.registros.length > LIMITE ||
            !Number.isSafeInteger(resultado.total) || resultado.total < 0) throw new Error();
        if (!ativo) return;
        const ultima = Math.max(1, Math.ceil(resultado.total / LIMITE));
        if (ultima < visao.pagina) {
          setVisao(v => ({ ...v, pagina: ultima }));
          return;
        }
        setCarga({ ...visao, resultado });
      } catch {
        if (ativo) setCarga({ ...visao, resultado: null });
      }
    })();
    return () => { ativo = false; };
  }, [resolverPagina, visao]);

  function filtrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const filtros = { busca: entrada.busca.trim(), motivo: entrada.motivo };
    setVisao(v => ({ pagina: 1, filtros, revisao: v.revisao + 1 }));
  }
  function limpar() {
    setEntrada(vazios);
    setVisao(v => ({ pagina: 1, filtros: vazios, revisao: v.revisao + 1 }));
  }
  function mudarPagina(proxima: number) {
    if (proxima < 1 || proxima > paginas || proxima === visao.pagina) return;
    setVisao(v => ({ ...v, pagina: proxima }));
    lista.current?.focus({ preventScroll: true });
  }
  function atualizar() {
    setVisao(v => ({ ...v, revisao: v.revisao + 1 }));
  }

  async function confirmarRecadastro(email:string) {
    if(salvando)return;
    setSalvando(true);setRetorno("");
    try {
      const r=await recadastrarEmail(email);
      if(r==="restricao_contato") {
        setRetorno("O contato está na Lixeira ou marcado como Não contatar. Confira em Contatos.");
      } else if(r==="reativado") {
        setRetorno("E-mail recadastrado. O histórico foi mantido.");
        setRecadastro(null);atualizar();
      } else {setRetorno("Não foi possível confirmar o recadastro. Atualize a lista.");}
    } catch {setRetorno("Não foi possível confirmar o recadastro. Tente novamente.");}
    finally {setSalvando(false);}
  }
  return <section className="grid min-w-0 gap-4" aria-labelledby={id + "-titulo"}>
    <header className="relative isolate overflow-hidden rounded-[1.5rem] bg-[#3c162c] px-5 py-6 text-[#fff9ef] shadow-lg sm:px-7">
      <span className="pointer-events-none absolute -right-12 -top-24 -z-10 size-64 rounded-full border-[32px] border-[#93415a]/45" aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-[#ffdecb]">
            <ShieldOff size={21} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[.2em] text-[#ffdecb]">CRM Comercial</p>
            <h3 id={id + "-titulo"} className="mt-1 break-words text-xl font-black tracking-tight sm:text-2xl">Descadastros de e-mail</h3>
            <p className="mt-1 max-w-lg text-sm leading-relaxed text-[#f4dcdf]">Consulte quando cada e-mail saiu das campanhas e o motivo, se informado.</p>
          </div>
        </div>
        {total !== undefined && <p className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold" role="status">
          <span>{numero.format(total)} {total === 1 ? "registro" : "registros"}</span>{filtrado && <span>com os filtros</span>}
        </p>}
      </div>
    </header>

    <form onSubmit={filtrar} className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Filtros dos descadastros">
      <div className="flex items-start gap-2">
        <ListFilter size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <div><h4 className="text-sm font-extrabold">Buscar registros</h4><p className="mt-0.5 text-xs text-muted-foreground">Busque por e-mail ou escolha um motivo.</p></div>
      </div>
      <div className="grid min-w-0 gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          E-mail
          <input type="search" className={campo} value={entrada.busca} maxLength={254} placeholder="exemplo@empresa.com.br"
            onChange={e => setEntrada(v => ({ ...v, busca: e.target.value }))}
            autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Motivo
          <select className={campo} value={entrada.motivo}
            onChange={e => setEntrada(v => ({ ...v, motivo: eMotivo(e.target.value) ? e.target.value : "" }))}>
            <option value="">Todos os motivos</option>
            {Object.entries(MOTIVOS_DESCADASTRO_CRM).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={principal} type="submit"><Search size={16} aria-hidden="true" /> Buscar</button>
          {(filtrado || entrada.busca || entrada.motivo) && <button className={acao} type="button" onClick={limpar}>Limpar filtros</button>}
        </div>
      </div>
    </form>

    <section ref={lista} tabIndex={-1} className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 shadow-sm outline-none sm:p-5"
      aria-labelledby={id + "-registros"} aria-busy={!atual}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 id={id + "-registros"} className="text-sm font-extrabold">Histórico de descadastros</h4>
          <p className="mt-1 text-xs text-muted-foreground">O e-mail fica bloqueado até você registrar uma nova autorização.</p>
        </div>
        <button className={acao} type="button" onClick={atualizar} disabled={!atual}><RefreshCw size={15} aria-hidden="true" /> Atualizar</button>
      </div>
      {retorno && <p role="status" className="rounded-lg border p-2 text-sm">{retorno}</p>}
      {salvando && <AdminProgress label="Recadastrando e-mail…" />}
      {!atual && <AdminProgress label="Carregando descadastros…" />}
      {atual && !atual.resultado && <p role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">Não foi possível carregar os descadastros. Clique em Atualizar para tentar novamente.</p>}
      {atual?.resultado && !registros.length && <p className="rounded-xl border border-dashed bg-muted/30 p-4 text-sm text-muted-foreground">
        {filtrado ? "Nenhum registro combina com os filtros." : "Ainda não há descadastros registrados."}
      </p>}
      {!!registros.length && <ul className="grid min-w-0 gap-2">
        {registros.map((registro, posicao) => {
          const data = exibirData(registro.descadastrado_em);
          const detalhe = registro.detalhe?.trim();
          return <li key={[registro.email, registro.descadastrado_em, posicao].join("|")}
            className="grid min-w-0 gap-3 rounded-xl border bg-background/80 p-3.5 md:grid-cols-[minmax(0,1fr)_minmax(0,.85fr)_minmax(0,.6fr)]">
            <div className="flex min-w-0 items-start gap-2">
              <Mail size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">E-mail</p>
                <p className="break-all text-sm font-bold">{registro.email || "E-mail não disponível"}</p>
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Motivo</p>
              <p className="break-words text-sm font-semibold">{nomeMotivo(registro.motivo)}</p>
            </div>
            <div className="flex min-w-0 items-start gap-2">
              <CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Horário de Brasília</p>
                {data ? <time dateTime={data.data} className="break-words text-sm">{data.texto}</time>
                  : <p className="text-sm">Data não disponível</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm md:col-span-3">
              {registro.reativado_em ? <p className="font-semibold text-emerald-700">Recadastrado</p>
                : <p className="font-semibold text-muted-foreground">E-mail bloqueado</p>}
              {!registro.reativado_em && registro.email && (recadastro===registro.email
                ? <><p className="basis-full">O contato autorizou voltar a receber e-mails do Oricse?</p>
                  <button type="button" className={principal} disabled={salvando} onClick={()=>void confirmarRecadastro(registro.email!)}>Confirmar nova autorização</button>
                  <button type="button" className={acao} disabled={salvando} onClick={()=>setRecadastro(null)}>Cancelar</button></>
                : <button type="button" className={acao} disabled={salvando} onClick={()=>{setRetorno("");setRecadastro(registro.email);}}>Recadastrar e-mail</button>)}
            </div>
            {detalhe && <details className="min-w-0 border-t border-border/65 pt-2 md:col-span-3">
              <summary className="w-fit cursor-pointer rounded text-xs font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/75">Ver detalhe informado</summary>
              <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-3 text-sm text-foreground [overflow-wrap:anywhere]">{detalhe}</p>
            </details>}
          </li>;
        })}
      </ul>}
      {atual?.resultado && paginas > 1 && <nav aria-label="Páginas de descadastros" className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button className={acao} type="button" disabled={visao.pagina <= 1} onClick={() => mudarPagina(visao.pagina - 1)}><ArrowLeft size={16} aria-hidden="true" /> Anterior</button>
        <p className="text-xs tabular-nums text-muted-foreground">Página {visao.pagina} de {paginas}</p>
        <button className={acao} type="button" disabled={visao.pagina >= paginas} onClick={() => mudarPagina(visao.pagina + 1)}>Próxima <ArrowRight size={16} aria-hidden="true" /></button>
      </nav>}
    </section>
  </section>;
}
