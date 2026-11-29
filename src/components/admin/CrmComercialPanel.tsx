import { Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabaseBanco } from "@/integrations/supabase/client";
import { ETAPAS, STATUS_EMAIL, lerEmailsColados, lerLinhasComerciais, type Etapa, type LinhaContato, type StatusEmail } from "@/lib/oricse-crm-comercial";

type Contato = LinhaContato & {
  id: string;
  status: Etapa;
  status_email: StatusEmail;
  nao_contatar: boolean;
  observacao: string;
  atualizado_em: string;
};
const campos = "id,nome,cidade,uf,email,whatsapp,status,status_email,nao_contatar,observacao,atualizado_em";
const porPagina = 25;
const campo = "min-h-10 rounded-lg border bg-background px-3";
const botao = "inline-flex min-h-10 items-center justify-center rounded-lg border bg-background px-4 text-sm font-semibold disabled:opacity-50";
const principal = botao + " bg-primary text-primary-foreground";
const tabela = () => (supabaseBanco as any).from("oricse_crm_comercial_contatos");

function EditarContato({ contato, aoSalvar }: { contato: Contato; aoSalvar: () => void }) {
  const [status, setStatus] = useState(contato.status);
  const [statusEmail, setStatusEmail] = useState(contato.status_email);
  const [naoContatar, setNaoContatar] = useState(contato.nao_contatar);
  const [observacao, setObservacao] = useState(contato.observacao);
  const [salvando, setSalvando] = useState(false);
  async function salvar(event: FormEvent) {
    event.preventDefault();
    if (salvando) return;
    setSalvando(true);
    try {
      const { data, error } = await tabela()
        .update({ status, status_email: statusEmail, nao_contatar: naoContatar, observacao: observacao.trim() })
        .eq("id", contato.id)
        .eq("atualizado_em", contato.atualizado_em)
        .select("id");
      if (error) throw error;
      if (!data?.length) {
        toast.error("Este contato mudou. A lista será atualizada.");
      } else {
        toast.success("Contato atualizado.");
      }
      aoSalvar();
    } catch {
      toast.error("Não foi possível salvar o contato.");
    } finally {
      setSalvando(false);
    }
  }
  return (
    <form className="mt-4 grid gap-3 border-t pt-4" onSubmit={salvar}>
      <label className="grid gap-1 text-sm">
        Etapa
        <select className={campo} value={status} onChange={(e) => setStatus(e.target.value as Etapa)}>
          {Object.entries(ETAPAS).map(([id, titulo]) => <option key={id} value={id}>{titulo}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Status do e-mail
        <select className={campo} value={statusEmail} onChange={(e) => setStatusEmail(e.target.value as StatusEmail)}>
          {Object.entries(STATUS_EMAIL).map(([id, titulo]) => <option key={id} value={id}>{titulo}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Observação interna
        <textarea className={campo + " min-h-20 py-2"} value={observacao} maxLength={1500} onChange={(e) => setObservacao(e.target.value)} />
      </label>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" checked={naoContatar} onChange={(e) => setNaoContatar(e.target.checked)} /> Não contatar
      </label>
      <button type="submit" className={principal + " justify-self-start"} disabled={salvando}>{salvando ? "Salvando…" : "Salvar contato"}</button>
    </form>
  );
}

export function CrmComercialPanel() {
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [pagina, setPagina] = useState(0);
  const [total, setTotal] = useState(0);
  const [etapa, setEtapa] = useState("");
  const [filtroEmail, setFiltroEmail] = useState("");
  const [colados, setColados] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [falha, setFalha] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReturnType<typeof lerLinhasComerciais> | null>(null);
  const [importacao, setImportacao] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let cancelado = false;
    setCarregando(true);
    setFalha(false);
    void (async () => {
      try {
        let q = tabela().select(campos, { count: "exact" });
        if (etapa) q = q.eq("status", etapa);
        if (filtroEmail) q = q.eq("status_email", filtroEmail);
        if (filtro) q = q.or(`nome.ilike.%${filtro}%,cidade.ilike.%${filtro}%,email.ilike.%${filtro}%`);
        const { data, count, error } = await q.order("criado_em", { ascending: false })
          .order("id", { ascending: false }).range(pagina * porPagina, (pagina + 1) * porPagina - 1);
        if (error) throw error;
        if (cancelado) return;
        if (count && pagina * porPagina >= count) {
          setPagina(Math.floor((count - 1) / porPagina));
          return;
        }
        setContatos((data ?? []) as Contato[]);
        setTotal(count ?? 0);
      } catch {
        if (!cancelado) { setContatos([]); setTotal(0); setFalha(true); }
      } finally {
        if (!cancelado) setCarregando(false);
      }
    })();
    return () => { cancelado = true; };
  }, [etapa, filtroEmail, filtro, pagina, revisao]);

  async function preparar(arquivo: File) {
    setPreview(null);
    setImportacao(null);
    setColados("");
    setOcupado(true);
    try {
      if (!/\.xlsx$/i.test(arquivo.name) || arquivo.size > 2_000_000) {
        setImportacao("Escolha uma planilha .xlsx de até 2 MB.");
        return;
      }
      const { readSheet } = await import("read-excel-file/browser");
      setPreview(lerLinhasComerciais(await readSheet(arquivo)));
    } catch (error) {
      setImportacao(error instanceof Error && /cabeçalho|Use as colunas|A planilha/.test(error.message)
        ? error.message : "Não foi possível ler a planilha. Ela continua sem alterações.");
    } finally {
      setOcupado(false);
    }
  }

  async function importar() {
    if (ocupado || !preview?.validos.length) return;
    setOcupado(true);
    try {
      const { data, error } = await (supabaseBanco as any).rpc("oricse_crm_comercial_importar", { p_linhas: preview.validos });
      if (error || typeof data !== "number") throw new Error("Importação não confirmada.");
      setImportacao(`${data} importado(s). ${preview.validos.length - data} já no CRM. Nenhum e-mail enviado.`);
      setPreview(null);
      setColados("");
      setPagina(0);
      setRevisao((n) => n + 1);
    } catch {
      setImportacao("Não foi possível confirmar a importação. Atualize a lista antes de tentar novamente.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="grid gap-5" aria-labelledby="oricse-crm-comercial">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold" id="oricse-crm-comercial">CRM Comercial</h2>
          <p className="text-sm text-muted-foreground">Prospecção do Oricse. Área exclusiva do Admin Geral.</p>
        </div>
        <Link className={botao} to="/admin-solicitacoes-demonstracao">Solicitações de demonstração</Link>
      </header>

      <div className="grid gap-3 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">Importar contatos</h3>
        <label className="grid gap-2 text-sm">
          Planilha Excel com coluna E-mail. Nome, cidade, estado e WhatsApp são opcionais.
          <input type="file" accept=".xlsx" disabled={ocupado} onChange={(e) => {
            const arquivo = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (arquivo) void preparar(arquivo);
          }} />
        </label>
        <form className="grid gap-2" onSubmit={(e) => {
          e.preventDefault();
          setPreview(null);
          setImportacao(null);
          try { setPreview(lerEmailsColados(colados)); }
          catch { setImportacao("Cole de 1 a 1.500 e-mails, um por linha ou separados por vírgula."); }
        }}>
          <label className="grid gap-1 text-sm">Ou cole os endereços de e-mail
            <textarea className={campo + " min-h-20 py-2"} disabled={ocupado} value={colados}
              onChange={(e) => { setColados(e.target.value); setPreview(null); setImportacao(null); }} maxLength={400000} />
          </label>
          <button className={botao + " justify-self-start"} type="submit" disabled={ocupado || !colados.trim()}>Conferir lista</button>
        </form>
        {preview && <div className="grid gap-2 text-sm">
          <p>{preview.validos.length} prontos, {preview.invalidos} inválidos e {preview.duplicados} repetidos na planilha.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={principal} onClick={() => void importar()} disabled={ocupado || !preview.validos.length}>Confirmar importação</button>
            <button type="button" className={botao} onClick={() => setPreview(null)} disabled={ocupado}>Cancelar</button>
          </div>
        </div>}
        {ocupado && <p role="status" className="text-sm">Processando…</p>}
        {importacao && <p role="status" className="text-sm">{importacao}</p>}
        <p className="text-xs text-muted-foreground">A importação não envia mensagens e não autoriza envio comercial.</p>
      </div>

      <div className="grid gap-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="font-semibold">Contatos ({total})</h3>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
            e.preventDefault();
            setAberto(null);
            setPagina(0);
            setFiltro(busca.replace(/[^\p{L}\p{M}\p{N}@.+ -]/gu, " ").replace(/\s+/g, " ").trim());
          }}>
            <label className="grid gap-1 text-sm">Buscar nome, cidade ou e-mail
              <input className={campo} value={busca} maxLength={120} onChange={(e) => setBusca(e.target.value)} />
            </label>
            <button type="submit" className={botao}>Buscar</button>
          </form>
          <label className="grid gap-1 text-sm">Etapa
            <select className={campo} value={etapa} onChange={(e) => { setAberto(null); setPagina(0); setEtapa(e.target.value); }}>
              <option value="">Todas</option>
              {Object.entries(ETAPAS).map(([id,titulo]) => <option key={id} value={id}>{titulo}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Filtrar pelo status do e-mail">
          {[["", "Todos os e-mails"], ...Object.entries(STATUS_EMAIL)].map(([id, titulo]) => (
            <button type="button" key={id} aria-pressed={filtroEmail === id} className={filtroEmail === id ? principal : botao}
              onClick={() => { setAberto(null); setPagina(0); setFiltroEmail(id); }}>{titulo}</button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">O status do e-mail é atualizado manualmente nesta versão.</p>
        {falha ? <div role="alert" className="text-sm">Não foi possível carregar os contatos. <button type="button" className="underline" onClick={() => setRevisao((n) => n + 1)}>Tentar novamente</button></div>
          : carregando ? <p role="status" className="text-sm">Carregando contatos…</p>
          : contatos.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum contato encontrado.</p>
          : <ul className="grid gap-2">{contatos.map((contato) => <li key={contato.id} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold break-words">{contato.nome}{contato.cidade || contato.uf ? " · " + [contato.cidade, contato.uf].filter(Boolean).join("/") : ""}</p>
                <p className="break-all text-sm text-muted-foreground">{contato.email}{contato.whatsapp ? " · +" + contato.whatsapp : ""}</p>
                <p className="text-sm">{STATUS_EMAIL[contato.status_email]} · {ETAPAS[contato.status]}{contato.nao_contatar ? " · Não contatar" : ""}</p>
              </div>
              <button type="button" className={botao} aria-expanded={aberto === contato.id}
                aria-label={`Editar contato de ${contato.nome}`}
                onClick={() => setAberto((id) => id === contato.id ? null : contato.id)}>Editar</button>
            </div>
            {aberto === contato.id && <EditarContato key={contato.atualizado_em} contato={contato}
              aoSalvar={() => { setAberto(null); setRevisao((n) => n + 1); }} />}
          </li>)}</ul>}
        {total > porPagina && <nav aria-label="Páginas dos contatos" className="flex flex-wrap items-center gap-3">
          <button type="button" className={botao} disabled={pagina === 0 || carregando} onClick={() => setPagina((n) => n - 1)}>Anterior</button>
          <span className="text-sm">Página {pagina + 1} de {Math.ceil(total / porPagina)}</span>
          <button type="button" className={botao} disabled={(pagina + 1) * porPagina >= total || carregando} onClick={() => setPagina((n) => n + 1)}>Próxima</button>
        </nav>}
      </div>
    </section>
  );
}
