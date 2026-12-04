import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BriefcaseBusiness, FileUp, ListFilter, Mail, MessageCircle, RefreshCw, Search, ShieldOff, Trash2, RotateCcw } from "lucide-react";
import { CrmWhatsAppContato } from "@/components/admin/CrmWhatsAppContato";
import { STATUS_WHATSAPP, type StatusWhatsApp } from "@/lib/oricse-crm-whatsapp";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CrmCampanhas } from "@/components/admin/CrmCampanhas";
import { NavegacaoCrm, VisaoComercialCrm, type SecaoCrm } from "@/components/admin/CrmComercialHub";
import { CrmDescadastros, type ConsultaDescadastroCrm } from "@/components/admin/CrmDescadastros";
import { CrmGmailConexao } from "@/components/admin/CrmGmailConexao";
import { AdminProgress } from "@/components/admin/AdminProgress";
import { supabaseBanco } from "@/integrations/supabase/client";
import { ESTADOS, ETAPAS, STATUS_EMAIL, conferirDuplicadosComerciais, lerEmailsColados, lerLinhasComerciais, type ContatoCadastrado, type Etapa, type LinhaContato, type StatusEmail } from "@/lib/oricse-crm-comercial";

type Contato = LinhaContato & {
  id: string;
  status: Etapa;
  status_email: StatusEmail;
  status_whatsapp: StatusWhatsApp;
  nao_contatar: boolean;
  observacao: string;
  atualizado_em: string;
  excluido_em: string | null;
};
const campos = "id,nome,cidade,uf,email,whatsapp,status,status_email,status_whatsapp,nao_contatar,observacao,atualizado_em,excluido_em";
const tamanhosPagina = [40, 80, 120] as const;
const campo = "min-h-10 rounded-lg border bg-background px-3";
const botao = "inline-flex min-h-10 items-center justify-center rounded-lg border bg-background px-4 text-sm font-semibold disabled:opacity-50";
const principal = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground shadow-sm disabled:opacity-50";
const tabela = () => (supabaseBanco as any).from("oricse_crm_comercial_contatos");

async function listarDescadastros({pagina,busca,motivo}: ConsultaDescadastroCrm) {
  const {data,error}=await (supabaseBanco as any).rpc("oricse_crm_listar_descadastros",{
    p_pagina:pagina-1,p_busca:busca,p_motivo:motivo,
  });
  const r=data?.[0];
  if(error||!r||typeof r.total!=="number"||!Array.isArray(r.registros))throw new Error("Lista indisponível.");
  return {total:r.total,registros:r.registros};
}

async function recadastrarEmailDescadastro(email:string) {
  const {data,error}=await (supabaseBanco as any).rpc("oricse_crm_recadastrar_email",{
    p_email:email,p_confirmou:true,
  });
  if(error)throw new Error("Recadastro não confirmado.");
  if(data==="reativado")return "reativado" as const;
  if(data==="restricao_contato")return "restricao_contato" as const;
  return "invalido" as const;
}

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
      {salvando && <AdminProgress label="Salvando contato…" />}
      <button type="submit" className={principal + " justify-self-start"} disabled={salvando}>{salvando ? "Salvando…" : "Salvar contato"}</button>
    </form>
  );
}

export function CrmComercialPanel() {
  const [secao,setSecao]=useState<SecaoCrm>("visao");
  const [canal,setCanal]=useState<"email"|"whatsapp">("email");
  const [campanhaEmail,setCampanhaEmail]=useState<string|null>(null);
  const [funil,setFunil]=useState<Partial<Record<Etapa,number>>|null>(null);
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [pagina, setPagina] = useState(0);
  const [porPagina, setPorPagina] = useState<(typeof tamanhosPagina)[number]>(40);
  const [total, setTotal] = useState(0);
  const [etapa, setEtapa] = useState("");
  const [filtroEmail, setFiltroEmail] = useState("");
  const [lixeira, setLixeira] = useState(false);
  const [exclusao, setExclusao] = useState<Contato | null>(null);
  const [movendo, setMovendo] = useState<string | null>(null);
  const [filtroWhatsApp, setFiltroWhatsApp] = useState("");
  const [whatsAberto, setWhatsAberto] = useState<string | null>(null);
  const [colados, setColados] = useState("");
  const [mostrarColar, setMostrarColar] = useState(false);
  const [arquivoNome, setArquivoNome] = useState("");
  const [filtroUf, setFiltroUf] = useState("");
  const [filtroBloqueio, setFiltroBloqueio] = useState("");
  const [resumo, setResumo] = useState<Partial<Record<StatusEmail, number>> | null>(null);
  const escolherArquivo = useRef<HTMLInputElement>(null);
  const areaImportacao = useRef<HTMLElement>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [falha, setFalha] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [preview, setPreview] = useState<(ReturnType<typeof lerLinhasComerciais> & Awaited<ReturnType<typeof conferirDuplicadosComerciais>>) | null>(null);
  const [importacao, setImportacao] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fase, setFase] = useState<"lendo" | "conferindo" | "revisao" | "importando" | "concluida" | null>(null);

  useEffect(() => {
    if(secao!=="contatos")return;
    let cancelado = false;
    setCarregando(true);
    setFalha(false);
    void (async () => {
      try {
        let q = tabela().select(campos, { count: "exact" });
        q = lixeira ? q.not("excluido_em", "is", null) : q.is("excluido_em", null);
        if (etapa) q = q.eq("status", etapa);
        if (filtroEmail) q = q.eq("status_email", filtroEmail);
        if (filtroWhatsApp) q = q.eq("status_whatsapp", filtroWhatsApp);
        if (filtroUf) q = q.eq("uf", filtroUf);
        if (filtroBloqueio) q = q.eq("nao_contatar", filtroBloqueio === "bloqueado");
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
  }, [etapa, filtroEmail, filtroWhatsApp, filtroUf, filtroBloqueio, filtro, pagina, porPagina, revisao, lixeira, secao]);

  useEffect(() => {
    let cancelado = false;
    void (async () => {
      try {
        const {data,error}=await (supabaseBanco as any).rpc("oricse_crm_comercial_resumo_v2");
        if(error||!data)throw new Error("Resumo indisponível");
        if(!cancelado){setResumo(data.email??{});setFunil(data.funil??{});}
      } catch {
        if (!cancelado) {setResumo(null);setFunil(null);}
      }
    })();
    return () => { cancelado = true; };
  }, [revisao]);

  useEffect(()=>{
    const p=new URLSearchParams(window.location.search);
    if(p.get("crm")==="campanhas")setSecao("campanhas");
    if(p.get("crm")==="consultar-campanha")setSecao("consultar-campanha");
    else if(p.get("gmail-crm"))setSecao("canais");
  },[]);

  function abrirCampanha(proximo: "email"|"whatsapp", email?:string) {
    setCanal(proximo);setCampanhaEmail(email??null);setSecao("campanhas");
  }
  function abrirImportacao() {
    setSecao("contatos");
    window.requestAnimationFrame(()=>areaImportacao.current?.scrollIntoView({behavior:"smooth",block:"start"}));
  }

  async function moverContato(contato: Contato, excluir: boolean) {
    if (movendo) return;
    setMovendo(contato.id);
    try {
      let operacao = tabela().update({ excluido_em: excluir ? new Date().toISOString() : null })
        .eq("id", contato.id).eq("atualizado_em", contato.atualizado_em);
      operacao = excluir ? operacao.is("excluido_em", null) : operacao.not("excluido_em", "is", null);
      const { data, error } = await operacao.select("id");
      if (error) throw error;
      if (!data?.length) toast.error("O contato mudou. Confira a lista atualizada.");
      else toast.success(excluir ? "Contato movido para a Lixeira." : "Contato restaurado.");
      setExclusao(null);
      setAberto(null);
      setWhatsAberto(null);
      setPagina(0);
      setRevisao((n) => n + 1);
    } catch {
      toast.error(excluir ? "Não foi possível excluir o contato." : "Não foi possível restaurar o contato.");
    } finally { setMovendo(null); }
  }

  function mudarLista(excluidos: boolean) {
    if (movendo) return;
    setLixeira(excluidos);
    setWhatsAberto(null); setAberto(null); setFiltroEmail("");
    setFiltroWhatsApp(""); setFiltroUf(""); setFiltroBloqueio(""); setEtapa(""); setFiltro(""); setBusca("");
    setPagina(0);
  }

  async function salvarStatusWhatsApp(contato: Contato, status: StatusWhatsApp) {
    try {
      const { data, error } = await tabela().update({ status_whatsapp: status })
        .eq("id", contato.id).eq("atualizado_em", contato.atualizado_em).select("id");
      if (error) throw error;
      if (!data?.length) {
        toast.error("Este contato mudou. Confira o status atualizado.");
      } else {
        toast.success("Status do WhatsApp atualizado.");
      }
      setRevisao((n) => n + 1);
    } catch {
      toast.error("Não foi possível salvar o status do WhatsApp.");
    }
  }

  function selecionarStatus(status: string) {
    setAberto(null);
    setPagina(0);
    setFiltroEmail(status);
  }

  async function conferir(resultado: ReturnType<typeof lerLinhasComerciais>) {
    setFase("conferindo");
    try {
      const duplicados = await conferirDuplicadosComerciais(resultado.candidatos, async (campo, valores) => {
        const consulta = tabela().select("id,nome,email,whatsapp,excluido_em");
        const { data, error } = await (valores.length === 1
          ? consulta.eq(campo, valores[0])
          : consulta.in(campo, valores));
        if (error) throw error;
        return (data ?? []) as ContatoCadastrado[];
      });
      setPreview({ ...resultado, ...duplicados });
      setFase("revisao");
    } catch {
      setFase(null);
      setImportacao("Não foi possível conferir quais contatos já existem. Nenhum contato foi salvo. Tente conferir novamente.");
    }
  }

  async function prepararColados(event: FormEvent) {
    event.preventDefault();
    if (ocupado) return;
    setPreview(null);
    setArquivoNome("");
    setImportacao(null);
    setOcupado(true);
    try {
      await conferir(lerEmailsColados(colados));
    } catch {
      setFase(null);
      setImportacao("Cole de 1 a 1.500 e-mails, um por linha ou separados por vírgula.");
    } finally {
      setOcupado(false);
    }
  }

  async function preparar(arquivo: File) {
    setMostrarColar(false);
    setArquivoNome(arquivo.name);
    areaImportacao.current?.scrollIntoView({ block: "nearest" });
    setPreview(null);
    setImportacao(null);
    setColados("");
    setFase("lendo");
    setOcupado(true);
    try {
      if (!/\.xlsx$/i.test(arquivo.name) || arquivo.size > 2_000_000) {
        setFase(null);
        setImportacao("Escolha uma planilha .xlsx de até 2 MB.");
        return;
      }
      const { lerExcelCrm } = await import("@/lib/oricse-crm-xlsx");
      await conferir(await lerExcelCrm(arquivo));
    } catch (error) {
      setFase(null);
      setImportacao(error instanceof Error && /cabeçalho|A planilha|O arquivo|demorou demais|iniciar a leitura/.test(error.message)
        ? error.message : "Não foi possível ler a planilha. Ela continua sem alterações.");
    } finally {
      setOcupado(false);
    }
  }

  async function importar() {
    if (ocupado || !preview?.novos.length) return;
    setImportacao(null);
    setFase("importando");
    setOcupado(true);
    try {
      const { data, error } = await (supabaseBanco as any).rpc("oricse_crm_comercial_importar", { p_linhas: preview.novos });
      if (error || typeof data !== "number") throw new Error("Importação não confirmada.");
      const entraramDurante = preview.novos.length - data;
      setImportacao(`${data} importado(s). ${preview.existentes.length + entraramDurante} já no CRM e não importado(s). Nenhum e-mail enviado.`);
      setPreview(null);
      setFase("concluida");
      setColados("");
      setPagina(0);
      setRevisao((n) => n + 1);
    } catch {
      setFase(null);
      setImportacao("Não foi possível confirmar a importação. Atualize a lista antes de tentar novamente.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="grid gap-4 pb-6" aria-label="CRM Comercial">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><BriefcaseBusiness size={20} aria-hidden="true" /></span>
          <div><h2 className="text-xl font-black tracking-tight">CRM Comercial</h2><p className="text-xs text-muted-foreground">Admin Geral · Marketing e relacionamento</p></div>
        </div>
      </header>
      <NavegacaoCrm atual={secao} trocar={setSecao} />
      {secao==="visao" && <VisaoComercialCrm resumo={resumo} funil={funil} contato={abrirImportacao}
        campanha={()=>abrirCampanha("email")} whatsapp={()=>abrirCampanha("whatsapp")}
        filtrarStatus={id=>{mudarLista(false);selecionarStatus(id);setSecao("contatos");}}
        filtrarEtapa={id=>{mudarLista(false);setEtapa(id);setSecao("contatos");}} />}
      {secao==="canais" && <div className="grid gap-4">
        <CrmGmailConexao aoAtualizar={()=>setRevisao(n=>n+1)} />
        <section aria-label="WhatsApp comercial" className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="flex items-center gap-2 font-extrabold"><MessageCircle size={18} aria-hidden="true" className="text-primary"/> WhatsApp comercial</h3>
          <p className="mt-1 text-sm text-muted-foreground">O Oricse prepara as mensagens. Você confere e envia uma por vez no WhatsApp da empresa.</p>
          <button type="button" className={botao+" mt-3"} onClick={()=>abrirCampanha("whatsapp")}>Preparar mensagens</button>
        </section>
      </div>}
      {secao==="descadastros" && <CrmDescadastros resolverPagina={listarDescadastros} recadastrarEmail={recadastrarEmailDescadastro} />}
      {secao==="campanhas" && <CrmCampanhas key="criar" revisao={revisao} canalInicial={canal} emailInicial={campanhaEmail} irParaConsulta={()=>setSecao("consultar-campanha")} />}
      {secao==="consultar-campanha" && <CrmCampanhas key="consultar" revisao={revisao} consulta />}
      {secao==="contatos" && <>
    <section ref={areaImportacao} aria-label="Importar contatos" className="grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-bold"><FileUp size={17} aria-hidden="true" /> Adicionar contatos</h3>
            <p className="mt-1 text-sm text-muted-foreground">Escolha um arquivo .xlsx com coluna E-mail. As outras colunas são opcionais.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={botao} disabled={ocupado} onClick={() => escolherArquivo.current?.click()}><FileUp size={16} aria-hidden="true" className="mr-2" /> Escolher planilha</button>
            <button type="button" className={botao} disabled={ocupado} aria-expanded={mostrarColar} onClick={() => setMostrarColar((valor) => !valor)}>Colar e-mails</button>
          </div>
        </div>
        <input ref={escolherArquivo} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-label="Planilha Excel de contatos" className="hidden" disabled={ocupado} onChange={(e) => {
            const arquivo = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (arquivo) void preparar(arquivo);
          }} />
        {arquivoNome && <p className="break-all text-sm font-medium">Arquivo escolhido: {arquivoNome}</p>}
        {mostrarColar && <form className="grid gap-2" onSubmit={(e) => void prepararColados(e)}>
          <label className="grid gap-1 text-sm">Cole os endereços de e-mail
            <textarea className={campo + " min-h-20 py-2"} disabled={ocupado} value={colados}
              onChange={(e) => { setColados(e.target.value); setPreview(null); setImportacao(null); setFase(null); }} maxLength={400000} />
          </label>
          <button className={botao + " justify-self-start"} type="submit" disabled={ocupado || !colados.trim()}>Conferir lista</button>
        </form>}
        {fase === "lendo" && <AdminProgress label="Lendo e conferindo a planilha…" detalhe="Aguarde. Ainda não estamos salvando contatos." />}
        {fase === "conferindo" && <AdminProgress label="Conferindo contatos já cadastrados…" detalhe="Nenhum contato foi salvo." />}
        {fase === "revisao" && <AdminProgress label="Conferência concluída" value={100} detalhe={preview?.novos.length ? "Revise os totais antes de salvar." : "Não há novos contatos para salvar."} />}
        {fase === "importando" && <AdminProgress label="Salvando contatos no CRM…" detalhe="Aguarde a confirmação. Não feche esta tela." />}
        {fase === "concluida" && <AdminProgress label="Importação concluída" value={100} />}
        {preview && <div className="grid gap-2 text-sm">
          <p>Novos: {preview.novos.length} · Já cadastrados: {preview.existentes.length} · Inválidos: {preview.invalidos} · Repetidos na lista: {preview.repetidosNaLista.length}.</p>
          {!!preview.existentes.length && <div role="status" className="grid gap-2 rounded-lg border bg-muted/40 p-3">
            <p className="font-semibold">{preview.existentes.length === 1 ? "Este contato já está cadastrado." : "Estes contatos já estão cadastrados."}</p>
            <p className="text-muted-foreground">Os contatos abaixo não serão importados nem alterados.</p>
            <ul className="grid max-h-56 gap-2 overflow-y-auto">
              {preview.existentes.map(({ linha, email, whatsapp }, i) => <li key={i} className="break-all border-t pt-2">
                <p className="font-semibold">{linha.email}</p>
                {email && <p>E-mail já cadastrado: {email.nome}{email.excluido_em ? " (na Lixeira)" : ""}.</p>}
                {whatsapp && <p>WhatsApp +{linha.whatsapp} já cadastrado: {whatsapp.nome}{whatsapp.excluido_em ? " (na Lixeira)" : ""}.</p>}
              </li>)}
            </ul>
          </div>}
          {!!preview.repetidosNaLista.length && <div role="status" className="grid gap-2 rounded-lg border bg-muted/40 p-3">
            <p className="font-semibold">Contatos repetidos nesta lista</p>
            <p className="text-muted-foreground">Confira abaixo quais linhas ficaram de fora e por quê.</p>
            <ul className="grid max-h-56 gap-2 overflow-y-auto">
              {preview.repetidosNaLista.map(({ linha, email, whatsapp }, i) => <li key={i} className="break-all border-t pt-2">
                <p className="font-semibold">{linha.email}</p>
                {email && <p>E-mail repetido na lista: {email.nome}.</p>}
                {whatsapp && <p>WhatsApp +{linha.whatsapp} repetido na lista: {whatsapp.email}.</p>}
              </li>)}
            </ul>
          </div>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={principal} onClick={() => void importar()} disabled={ocupado || !preview.novos.length}>Confirmar importação</button>
            <button type="button" className={botao} onClick={() => { setPreview(null); setFase(null); setArquivoNome(""); }} disabled={ocupado}>Cancelar</button>
          </div>
        </div>}
        {importacao && <p role="status" className="text-sm">{importacao}</p>}
        <p className="text-xs text-muted-foreground">A importação não envia mensagens.</p>
      </section>

      <div className="grid gap-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap gap-2" aria-label="Listas de contatos">
          <button type="button" aria-pressed={!lixeira} className={!lixeira ? principal : botao} onClick={() => mudarLista(false)}>Contatos ativos</button>
          <button type="button" aria-pressed={lixeira} className={lixeira ? principal : botao} onClick={() => mudarLista(true)}>
            <Trash2 size={16} className="mr-2" aria-hidden="true" /> Lixeira
          </button>
        </div>
        {movendo && <AdminProgress label="Atualizando a Lixeira…" />}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="flex items-center gap-2 font-bold"><ListFilter size={17} aria-hidden="true" /> {lixeira ? "Contatos na Lixeira" : "Contatos"} ({total.toLocaleString("pt-BR")})</h3>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
            e.preventDefault();
            setAberto(null);
            setPagina(0);
            setFiltro(busca.replace(/[^\p{L}\p{M}\p{N}@.+ -]/gu, " ").replace(/\s+/g, " ").trim());
          }}>
            <label className="grid gap-1 text-sm">Buscar nome, cidade ou e-mail
              <input className={campo} value={busca} maxLength={120} onChange={(e) => setBusca(e.target.value)} />
            </label>
            <button type="submit" className={botao}><Search size={16} aria-hidden="true" className="mr-2" /> Buscar</button>
          </form>
          <label className="grid gap-1 text-sm">Etapa
            <select className={campo} value={etapa} onChange={(e) => { setAberto(null); setPagina(0); setEtapa(e.target.value); }}>
              <option value="">Todas</option>
              {Object.entries(ETAPAS).map(([id,titulo]) => <option key={id} value={id}>{titulo}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-3">
          <label className="grid gap-1 text-sm">Status do WhatsApp
            <select className={campo} value={filtroWhatsApp} onChange={(e) => { setWhatsAberto(null); setAberto(null); setPagina(0); setFiltroWhatsApp(e.target.value); }}>
              <option value="">Todos</option>
              {Object.entries(STATUS_WHATSAPP).map(([id,titulo]) => <option key={id} value={id}>{titulo}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Estado
            <select className={campo} value={filtroUf} onChange={(e) => { setAberto(null); setPagina(0); setFiltroUf(e.target.value); }}>
              <option value="">Todos os estados</option>
              {ESTADOS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Preferência de contato
            <select className={campo} value={filtroBloqueio} onChange={(e) => { setAberto(null); setPagina(0); setFiltroBloqueio(e.target.value); }}>
              <option value="">Todos os contatos</option>
              <option value="bloqueado">Não contatar</option>
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {(filtroEmail || filtroWhatsApp || filtroUf || filtroBloqueio || etapa || filtro) && <button type="button" className={botao} onClick={() => {
              selecionarStatus(""); setFiltroWhatsApp(""); setWhatsAberto(null); setFiltroUf(""); setFiltroBloqueio(""); setEtapa(""); setFiltro(""); setBusca("");
            }}>Limpar filtros</button>}
            <button type="button" className={botao} disabled={carregando} onClick={() => setRevisao((n) => n + 1)}>
              <RefreshCw size={16} aria-hidden="true" className="mr-2" /> Atualizar
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">O status de e-mail também pode ser editado manualmente.</p>
          <label className="flex items-center gap-2 text-sm font-semibold">
            Contatos por página
            <select className={campo} value={porPagina} onChange={(e) => {
              const tamanho = tamanhosPagina.find((opcao) => String(opcao) === e.target.value);
              if (!tamanho) return;
              setAberto(null);
              setWhatsAberto(null);
              setPagina(0);
              setPorPagina(tamanho);
            }}>
              {tamanhosPagina.map((tamanho) => <option key={tamanho} value={tamanho}>{tamanho}</option>)}
            </select>
          </label>
        </div>
        {falha ? <div role="alert" className="text-sm">Não foi possível carregar os contatos. <button type="button" className="underline" onClick={() => setRevisao((n) => n + 1)}>Tentar novamente</button></div>
          : carregando ? <AdminProgress label="Carregando contatos…" />
          : contatos.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum contato encontrado.</p>
          : <ul className="grid gap-2">{contatos.map((contato) => <li key={contato.id} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold break-words">{contato.nome}{contato.cidade || contato.uf ? " · " + [contato.cidade, contato.uf].filter(Boolean).join("/") : ""}</p>
                <p className="break-all text-sm text-muted-foreground">{contato.email}{contato.whatsapp ? " · +" + contato.whatsapp : ""}</p>
                <p className="text-sm">E-mail: {STATUS_EMAIL[contato.status_email]} · {ETAPAS[contato.status]}{contato.nao_contatar && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-800"><ShieldOff size={12} aria-hidden="true" /> Não contatar</span>}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {lixeira ? <button type="button" className={botao} disabled={!!movendo} aria-label={`Restaurar contato de ${contato.nome}`}
                  onClick={() => void moverContato(contato, false)}><RotateCcw size={16} className="mr-2" aria-hidden="true" /> Restaurar</button> : <>
                {contato.whatsapp && <button type="button" className={botao} aria-expanded={whatsAberto === contato.id}
                  aria-label={`WhatsApp de ${contato.nome}`} onClick={() => { setAberto(null); setWhatsAberto((id) => id === contato.id ? null : contato.id); }}>
                  WhatsApp: {STATUS_WHATSAPP[contato.status_whatsapp]}
                </button>}
                {!contato.nao_contatar && <button type="button" className={botao} aria-label={`Criar campanha para ${contato.nome}`}
                  onClick={()=>abrirCampanha("email",contato.email)}><Mail size={16} aria-hidden="true" className="mr-2"/> Campanha</button>}
                <button type="button" className={botao} aria-expanded={aberto === contato.id}
                  aria-label={`Editar contato de ${contato.nome}`}
                  onClick={() => { setWhatsAberto(null); setAberto((id) => id === contato.id ? null : contato.id); }}>Editar</button>
                <button type="button" className={botao + " border-rose-200 text-rose-800"} disabled={!!movendo}
                  aria-label={`Excluir contato de ${contato.nome}`}
                  onClick={() => setExclusao(contato)}><Trash2 size={16} className="mr-2" aria-hidden="true" /> Excluir</button>
                </>}
              </div>
            </div>
            {!lixeira && whatsAberto === contato.id && <CrmWhatsAppContato key={contato.id} numero={contato.whatsapp}
              bloqueado={contato.nao_contatar} status={contato.status_whatsapp} salvar={(proximo) => salvarStatusWhatsApp(contato, proximo)} />}
            {!lixeira && aberto === contato.id && <EditarContato key={contato.atualizado_em} contato={contato}
              aoSalvar={() => { setAberto(null); setRevisao((n) => n + 1); }} />}
          </li>)}</ul>}
        {total > porPagina && <nav aria-label="Páginas dos contatos" className="flex flex-wrap items-center gap-3">
          <button type="button" className={botao} disabled={pagina === 0 || carregando} onClick={() => setPagina((n) => n - 1)}>Anterior</button>
          <span className="text-sm">Página {pagina + 1} de {Math.ceil(total / porPagina)}</span>
          <button type="button" className={botao} disabled={(pagina + 1) * porPagina >= total || carregando} onClick={() => setPagina((n) => n + 1)}>Próxima</button>
        </nav>}
      </div>
      </>}
      <Dialog open={!!exclusao} onOpenChange={(aberto) => { if (!aberto && !movendo) setExclusao(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir contato?</DialogTitle>
            <DialogDescription>{exclusao?.nome} vai para a Lixeira e poderá ser restaurado.</DialogDescription>
          </DialogHeader>
          {movendo && <AdminProgress label="Movendo contato para a Lixeira…" />}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={botao} disabled={!!movendo} onClick={() => setExclusao(null)}>Cancelar</button>
            <button type="button" className={botao + " border-rose-300 text-rose-800"} disabled={!!movendo}
              onClick={() => { if (exclusao) void moverContato(exclusao,true); }}>Excluir contato</button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
