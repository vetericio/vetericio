import { BarChart3, BellRing, CheckCircle2, ClipboardList, Clock3, Megaphone, MessageCircle, PauseCircle, PlayCircle, Plus, Send, Sparkles, Users, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

import { supabaseBanco } from "@/integrations/supabase/client";

type Canal = "whatsapp" | "email" | "manual";
type Filtro = "todos" | "marketing" | "whatsapp" | "email" | "inativos" | "hotel" | "banho_tosa";
type Objetivo = "relacionamento" | "retencao" | "reativacao" | "vendas";
type Tutor = { id: string; nome: string; telefone?: string | null; outro_telefone?: string | null; email?: string | null; autoriza_marketing?: boolean; contato_preferencial?: string | null };
type Animal = { id: string; tutor_id: string; nome: string; especie?: string | null };
type Agenda = { tutor_id?: string | null; inicio?: string | null; estado?: string | null };
type Estadia = { tutor_id?: string | null; status?: string | null };
type BanhoTosa = { tutor_id?: string | null; status?: string | null };
type Cobranca = { tutor_id?: string | null; status?: string | null; valor?: number | null };
type Campanha = {
  id: string; nome: string; assunto: string; mensagem: string; canal: Canal; status: string;
  objetivo?: Objetivo | string; audiencia_estimada: number; enviados: number; created_at: string;
  agendada_para?: string | null; metadados?: { filtro?: Filtro; selecionados?: string[]; [key: string]: unknown } | null;
};
type EventoCampanha = { campanha_id?: string | null; status: string };
type CampanhaMetricas = { pendentes: number; enviados: number; ignorados: number; cancelados: number };
type Tarefa = { id: string; titulo: string; descricao?: string | null; status: string; vencimento_em?: string | null; prioridade: string };

type Base = { tutores: Tutor[]; animais: Animal[]; agenda: Agenda[]; hotel: Estadia[]; banho_tosa: BanhoTosa[]; cobrancas: Cobranca[] };

const filtros: Array<{ id: Filtro; nome: string; detalhe: string }> = [
  { id: "todos", nome: "Todos que autorizaram", detalhe: "Somente responsáveis pelos animais com consentimento de marketing" },
  { id: "marketing", nome: "Consentimento de marketing", detalhe: "Somente quem autorizou campanhas" },
  { id: "whatsapp", nome: "WhatsApp para campanhas", detalhe: "Número cadastrado e autorização de marketing" },
  { id: "email", nome: "Com e-mail", detalhe: "E-mail cadastrado" },
  { id: "inativos", nome: "Inativos há 90 dias", detalhe: "Oportunidade de reativação" },
  { id: "hotel", nome: "Hotelzinho", detalhe: "Já usaram ou têm estadia" },
  { id: "banho_tosa", nome: "Banho e tosa", detalhe: "Clientes do banho e tosa" },
];

const objetivos: Array<{ id: Objetivo; nome: string; detalhe: string }> = [
  { id: "relacionamento", nome: "Relacionamento", detalhe: "Fortaleça o vínculo" },
  { id: "retencao", nome: "Retenção", detalhe: "Traga o responsável pelo animal de volta" },
  { id: "reativacao", nome: "Reativação", detalhe: "Recupere clientes inativos" },
  { id: "vendas", nome: "Oportunidade", detalhe: "Divulgue serviços e campanhas" },
];

function moeda(valor = 0) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(valor || 0));
}

function dataCurta(valor?: string | null) {
  return valor ? new Date(valor).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "Sem prazo";
}

function dataHoraCompleta(valor?: string | null) {
  return valor ? new Date(valor).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Disponível agora";
}

function campanhaEstaEmOperacao(status: string) {
  return status === "pronta" || status === "agendada";
}

function tituloStatusCampanha(status: string) {
  if (status === "pronta") return "Ativa";
  if (status === "agendada") return "Programada";
  if (status === "pausada") return "Pausada";
  if (status === "encerrada") return "Encerrada";
  return "Rascunho";
}

function tituloObjetivo(objetivo?: string) {
  return objetivos.find((item) => item.id === objetivo)?.nome || "Relacionamento";
}

function tituloFiltro(filtro?: string) {
  return filtros.find((item) => item.id === filtro)?.nome || "Público personalizado";
}

function primeiroCanal(tutor: Tutor): Canal {
  if (tutor.telefone || tutor.outro_telefone) return "whatsapp";
  if (tutor.email) return "email";
  return "manual";
}

export function Crm360Panel({ clinicaId, podeCampanhas, podeOperar, onAbrirFila }: { clinicaId: string; podeCampanhas: boolean; podeOperar: boolean; onAbrirFila: () => void }) {
  const [base, setBase] = useState<Base>({ tutores: [], animais: [], agenda: [], hotel: [], banho_tosa: [], cobrancas: [] });
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [filtro, setFiltro] = useState<Filtro>("marketing");
  const [revisandoCampanha, setRevisandoCampanha] = useState(false);
  const [selecionadosBrutos, setSelecionados] = useState<string[]>([]);
  const [clinicaDaBase, setClinicaDaBase] = useState("");
  const clinicaInicializada = useRef("");
  const rodadaBase = useRef(0);
  const contextoAtual = useRef(clinicaId);
  const mutacaoPermitida = () => !!clinicaId && contextoAtual.current === clinicaId && clinicaDaBase === clinicaId && !carregando;
  const [paginaPublico, setPaginaPublico] = useState(0);
  const revisaoBotao = useRef<HTMLButtonElement | null>(null);
  const [nome, setNome] = useState("");
  const [assunto, setAssunto] = useState("");
  const [mensagem, setMensagem] = useState("Olá, {{tutor}}! Temos uma novidade especial para você e seu pet. Fale com a nossa equipe para aproveitar.");
  const [canal, setCanal] = useState<Canal>("whatsapp");
  const [objetivo, setObjetivo] = useState<Objetivo>("relacionamento");
  const [agendadaPara, setAgendadaPara] = useState("");
  const [novaTarefa, setNovaTarefa] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [publicando, setPublicando] = useState(false);
  const [alterandoCampanha, setAlterandoCampanha] = useState<string | null>(null);
  const [eventosCampanhas, setEventosCampanhas] = useState<EventoCampanha[]>([]);

  const carregar = useCallback(async () => {
    if (!clinicaId || contextoAtual.current !== clinicaId) return;
    const rodada = ++rodadaBase.current;
    setCarregando(true);
    const [baseResult, campanhasResult, tarefasResult, eventosResult] = await Promise.all([
      (supabaseBanco as any).rpc("oricse_crm_360_base", { p_clinica_id: clinicaId }),
      (supabaseBanco as any).from("oricse_crm_campanhas").select("*").eq("clinica_id", clinicaId).order("created_at", { ascending: false }).limit(100),
      (supabaseBanco as any).from("oricse_crm_tarefas").select("*").eq("clinica_id", clinicaId).order("vencimento_em", { ascending: true, nullsFirst: false }).limit(12),
      (supabaseBanco as any).from("oricse_crm_eventos").select("campanha_id,status").eq("clinica_id", clinicaId).not("campanha_id", "is", null),
    ]);
    if (rodada !== rodadaBase.current || contextoAtual.current !== clinicaId) return;
    setCarregando(false);
    if (baseResult.error || campanhasResult.error || tarefasResult.error || eventosResult.error) {
      toast.error(baseResult.error?.message || campanhasResult.error?.message || tarefasResult.error?.message || eventosResult.error?.message || "Não foi possível carregar o CRM 360.");
      return;
    }
    setClinicaDaBase(clinicaId);
    setBase(baseResult.data || { tutores: [], animais: [], agenda: [], hotel: [], banho_tosa: [], cobrancas: [] });
    setCampanhas(campanhasResult.data || []);
    setTarefas(tarefasResult.data || []);
    setEventosCampanhas(eventosResult.data || []);
  }, [clinicaId]);

  useEffect(() => {
    contextoAtual.current = clinicaId;
    void carregar();
    return () => { rodadaBase.current += 1; contextoAtual.current = ""; };
  }, [carregar, clinicaId]);

  const porTutor = useMemo(() => new Map(base.tutores.map((tutor) => [tutor.id, tutor])), [base.tutores]);
  // Número disponível e autorização para campanha são informações distintas.
  // Não supor consentimento de marketing a partir do telefone ou de lembretes clínicos.
  const totaisWhatsApp = useMemo(() => {
    const comNumero = base.tutores.filter(tutor => Boolean(String(tutor.telefone || tutor.outro_telefone || "").replace(/\D/g, "")));
    return {
      cadastrados: comNumero.length,
      autorizadosCampanhas: comNumero.filter(tutor => tutor.autoriza_marketing === true).length,
    };
  }, [base.tutores]);
  const alvo = useMemo(() => {
    if (clinicaDaBase !== clinicaId) return [];
    const hoje = Date.now();
    const usadosHotel = new Set(base.hotel.filter((item) => item.status !== "cancelado").map((item) => item.tutor_id).filter(Boolean));
    const usadosBanho = new Set(base.banho_tosa.filter((item) => item.status !== "cancelado").map((item) => item.tutor_id).filter(Boolean));
    const ultimoAgendamento = new Map<string, number>();
    base.agenda.filter((item) => item.tutor_id && item.inicio && item.estado !== "cancelado").forEach((item) => {
      const data = new Date(item.inicio || "").getTime();
      if (data < hoje) ultimoAgendamento.set(item.tutor_id as string, Math.max(ultimoAgendamento.get(item.tutor_id as string) || 0, data));
    });
    return base.tutores.filter((tutor) => {
      // Consentimento explícito obrigatório independentemente do filtro.
      if (tutor.autoriza_marketing !== true) return false;
      if (filtro === "marketing") return true;
      if (filtro === "whatsapp") return Boolean(tutor.telefone || tutor.outro_telefone);
      if (filtro === "email") return Boolean(tutor.email);
      if (filtro === "hotel") return usadosHotel.has(tutor.id);
      if (filtro === "banho_tosa") return usadosBanho.has(tutor.id);
      if (filtro === "inativos") {
        const ultimo = ultimoAgendamento.get(tutor.id) || 0;
        return ultimo > 0 && hoje - ultimo > 90 * 86400000;
      }
      return true;
    });
  }, [base, filtro, clinicaDaBase, clinicaId]);

  const idsElegiveis = useMemo(() => new Set(alvo.map(tutor => tutor.id)), [alvo]);
  const selecionados = selecionadosBrutos.filter(id => idsElegiveis.has(id));
  const quantidadePorPagina = 100;
  const ultimaPagina = Math.max(0, Math.ceil(alvo.length / quantidadePorPagina) - 1);
  const paginaExibida = Math.min(ultimaPagina, paginaPublico);

  useEffect(() => {
    if (clinicaDaBase !== clinicaId || carregando) return;
    if (clinicaInicializada.current !== clinicaId) {
      clinicaInicializada.current = clinicaId;
      setSelecionados(Array.from(idsElegiveis));
      setPaginaPublico(0);
      return;
    }
    // Atualizar o mesmo filtro só remove quem deixou de ser elegível.
    // Um destinatário novo ou desmarcado nunca é incluído por atualização da consulta.
    setSelecionados(lista => lista.filter(id => idsElegiveis.has(id)));
    setPaginaPublico(pagina => Math.min(pagina, ultimaPagina));
  }, [carregando, clinicaDaBase, clinicaId, idsElegiveis, ultimaPagina]);

  useEffect(() => { setPaginaPublico(0); }, [filtro, clinicaId]);

  const inicioPagina = paginaExibida * quantidadePorPagina;
  const fimPagina = Math.min(alvo.length, inicioPagina + quantidadePorPagina);
  const receitaEmAberto = useMemo(() => base.cobrancas.filter((item) => !["pago", "cancelado"].includes(String(item.status).toLowerCase())).reduce((soma, item) => soma + Number(item.valor || 0), 0), [base.cobrancas]);
  const metricasPorCampanha = useMemo(() => {
    const resultado = new Map<string, CampanhaMetricas>();
    eventosCampanhas.forEach((evento) => {
      if (!evento.campanha_id) return;
      const atual = resultado.get(evento.campanha_id) || { pendentes: 0, enviados: 0, ignorados: 0, cancelados: 0 };
      if (evento.status === "enviado") atual.enviados += 1;
      else if (evento.status === "ignorado") atual.ignorados += 1;
      else if (evento.status === "cancelado") atual.cancelados += 1;
      else atual.pendentes += 1;
      resultado.set(evento.campanha_id, atual);
    });
    return resultado;
  }, [eventosCampanhas]);
  const campanhasAtivasAgora = useMemo(() => campanhas.filter((item) => item.status === "pronta"), [campanhas]);
  const campanhasProgramadas = useMemo(() => campanhas.filter((item) => item.status === "agendada"), [campanhas]);
  const campanhasEmOperacao = useMemo(() => campanhas.filter((item) => campanhaEstaEmOperacao(item.status)), [campanhas]);
  const notificacoesPendentes = useMemo(() => eventosCampanhas.filter((item) => item.status === "pendente").length, [eventosCampanhas]);

  function alternarTutor(id: string) {
    setSelecionados((lista) => lista.includes(id) ? lista.filter((item) => item !== id) : [...lista, id]);
  }

  async function publicarCampanha() {
    if (!mutacaoPermitida() || !podeCampanhas || publicando) return;
    if (!nome.trim() || !assunto.trim() || !mensagem.trim()) return void toast.error("Dê um nome, assunto e mensagem para a campanha.");
    const elegiveis = selecionados.filter(id => porTutor.get(id)?.autoriza_marketing === true);
    if (!elegiveis.length) return void toast.error("Selecione ao menos um responsável pelo animal que autorizou campanhas.");
    const programacao = agendadaPara ? new Date(agendadaPara) : null;
    if (programacao && Number.isNaN(programacao.getTime())) return void toast.error("Informe uma data e hora válidas para a campanha.");
    const programadaNoFuturo = Boolean(programacao && programacao.getTime() > Date.now());
    setPublicando(true);
    const destinatarios = elegiveis.map((id) => {
      const tutor = porTutor.get(id);
      return {
        tutor_id: id,
        nome: tutor?.nome || "Responsável pelo animal",
        telefone: tutor?.telefone || tutor?.outro_telefone || "",
        email: tutor?.email || "",
        canal: canal === "manual" ? primeiroCanal(tutor || { id: "", nome: "" }) : canal,
      };
    });
    const { data: criada, error: erroCriar } = await (supabaseBanco as any)
      .from("oricse_crm_campanhas")
      .insert({ clinica_id: clinicaId, nome: nome.trim(), objetivo, assunto: assunto.trim(), mensagem: mensagem.trim(), canal, status: "rascunho", agendada_para: programacao?.toISOString() || null, metadados: { filtro, selecionados, objetivo, origem: "crm_360" } })
      .select("id")
      .single();
    if (contextoAtual.current !== clinicaId) return;
    if (erroCriar || !criada?.id) {
      setPublicando(false);
      return void toast.error(erroCriar?.message || "Não foi possível confirmar o rascunho da campanha.");
    }
    const { error } = await (supabaseBanco as any).rpc("oricse_crm_campanha_publicar", { p_campanha_id: criada.id, p_destinatarios: destinatarios });
    if (contextoAtual.current !== clinicaId) return;
    setPublicando(false);
    if (error) return void toast.error(error.message);
    setRevisandoCampanha(false);
    toast.success(programadaNoFuturo ? "Campanha programada para " + dataHoraCompleta(programacao?.toISOString()) + "." : "Campanha ativada para " + destinatarios.length + " responsáveis pelos animais. Os envios estão na fila CRM.");
    setNome(""); setAssunto(""); setObjetivo("relacionamento"); setAgendadaPara(""); setMensagem("Olá, {{tutor}}! Temos uma novidade especial para você e seu pet. Fale com a nossa equipe para aproveitar.");
    await carregar();
    if (!programadaNoFuturo && contextoAtual.current === clinicaId) onAbrirFila();
  }

  async function alterarStatusCampanha(campanha: Campanha, status: "pronta" | "agendada" | "pausada" | "encerrada") {
    if (!mutacaoPermitida() || !podeCampanhas) return;
    setAlterandoCampanha(campanha.id);
    const { error } = await (supabaseBanco as any)
      .from("oricse_crm_campanhas")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", campanha.id)
      .eq("clinica_id", clinicaId);
    if (contextoAtual.current !== clinicaId) return;
    setAlterandoCampanha(null);
    if (error) return void toast.error(error.message);
    toast.success(status === "pausada" ? "Campanha pausada. Ela saiu da operação da equipe." : status === "encerrada" ? "Campanha encerrada." : status === "agendada" ? "Campanha programada novamente." : "Campanha retomada e ativa.");
    await carregar();
  }

  async function adicionarTarefa() {
    if (!mutacaoPermitida() || !novaTarefa.trim() || !podeOperar) return;
    const { error } = await (supabaseBanco as any).from("oricse_crm_tarefas").insert({ clinica_id: clinicaId, titulo: novaTarefa.trim(), status: "aberta", prioridade: "normal" });
    if (contextoAtual.current !== clinicaId) return;
    if (error) return void toast.error(error.message);
    setNovaTarefa("");
    await carregar();
  }

  async function concluirTarefa(tarefa: Tarefa) {
    if (!mutacaoPermitida() || !podeOperar) return;
    const { error } = await (supabaseBanco as any).from("oricse_crm_tarefas").update({ status: tarefa.status === "concluida" ? "aberta" : "concluida", concluida_em: tarefa.status === "concluida" ? null : new Date().toISOString() }).eq("id", tarefa.id).eq("clinica_id", clinicaId);
    if (contextoAtual.current !== clinicaId) return;
    if (error) return void toast.error(error.message);
    await carregar();
  }

  return <section className="mt-6 space-y-5">
    <div className="rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-primary"><Sparkles size={19}/><span className="text-xs font-black uppercase tracking-[0.16em]">CRM 360</span></div>
          <h2 className="mt-1 text-2xl font-black tracking-tight">Campanhas, jornada e retenção em uma só operação</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Transforme agenda, Portal do Responsável pelo Animal, hotelzinho, banho e tosa e financeiro em ações de relacionamento rastreáveis.</p>
        </div>
        <button type="button" onClick={() => void carregar()} className="rounded-xl border px-3 py-2 text-sm font-bold">Atualizar dados</button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<Users size={18}/>} titulo="Base ativa" valor={base.tutores.length} detalhe="responsáveis pelos animais no relacionamento" />
        <Metric icon={<Megaphone size={18}/>} titulo="Em operação" valor={campanhasEmOperacao.length} detalhe={notificacoesPendentes + " contatos na fila"} />
        <Metric icon={<BellRing size={18}/>} titulo="Portal do Responsável pelo Animal" valor="Links seguros" detalhe="exames e documentos entram na fila" />
        <Metric icon={<BarChart3 size={18}/>} titulo="Em aberto" valor={moeda(receitaEmAberto)} detalhe="sinal para cobrança humanizada" />
      </div>
    </div>

    <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-primary"><Megaphone size={20}/><span className="text-xs font-black uppercase tracking-[0.16em]">Operação de campanhas</span></div>
          <h3 className="mt-1 text-xl font-black">Campanhas separadas e simultâneas</h3>
          <p className="mt-1 text-sm text-muted-foreground">{campanhasAtivasAgora.length + " ativa(s) agora · " + campanhasProgramadas.length + " programada(s). Cada campanha mantém seu próprio público, fila e resultado."}</p>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-black text-primary">{campanhasEmOperacao.length + " em operação"}</span>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {campanhas.map((campanha) => <CampaignCard key={campanha.id} campanha={campanha} metricas={metricasPorCampanha.get(campanha.id) || { pendentes: 0, enviados: Number(campanha.enviados || 0), ignorados: 0, cancelados: 0 }} podeCampanhas={podeCampanhas} alterando={alterandoCampanha === campanha.id} onMudarStatus={alterarStatusCampanha} />)}
        {!campanhas.length && <div className="rounded-2xl border border-dashed bg-muted/20 p-8 text-center"><Megaphone className="mx-auto text-muted-foreground" size={24}/><p className="mt-3 text-sm font-black">Nenhuma campanha criada</p><p className="mt-1 text-xs text-muted-foreground">Crie a primeira abaixo. Ela ficará separada das próximas e poderá operar ao mesmo tempo.</p></div>}
      </div>
    </section>

    <div className="grid gap-5 xl:grid-cols-[1.45fr_.85fr]">
      <section className="rounded-3xl border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-2"><Megaphone className="text-primary" size={20}/><div><h3 className="font-black">Nova campanha segmentada</h3><p className="text-xs text-muted-foreground">Crie a mensagem, escolha o público e envie para a fila com um clique.</p></div></div>
        <div className="mt-4 rounded-xl border bg-muted/10 p-3">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">1. Escolha uma campanha pronta</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {([
              ["Vacinação", "Vamos cuidar da vacinação?", "Olá, {{tutor}}! Quer conversar com a equipe sobre o acompanhamento vacinal do seu pet?", "relacionamento"],
              ["Check-up", "Saúde em dia", "Olá, {{tutor}}! Que tal conversar sobre uma avaliação preventiva para seu pet? Nossa equipe está à disposição.", "retencao"],
              ["Saúde bucal", "Cuidados com a saúde bucal", "Olá, {{tutor}}! A saúde bucal faz parte do bem-estar dos pets. Podemos orientar sobre avaliação odontológica.", "relacionamento"],
              ["Novidades", "Novidades da clínica", "Olá, {{tutor}}! Temos novidades na clínica e gostaríamos de compartilhar com você. Entre em contato quando quiser!", "relacionamento"],
            ] as Array<[string,string,string,Objetivo]>).map(([rotulo,chamada,texto,objetivoModelo]) =>
              <button key={rotulo} type="button" onClick={()=>{
                setNome(rotulo); setAssunto(chamada); setMensagem(texto); setObjetivo(objetivoModelo);
              }} className="min-h-10 rounded-xl border bg-card px-3 text-xs font-bold hover:border-primary">
                {rotulo}
              </button>)}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Escolha um exemplo e edite como quiser. Nenhuma campanha é publicada sem confirmação.</p>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Input label="Nome interno" value={nome} onChange={setNome} placeholder="Ex.: Semana da saúde bucal" />
          <Input label="Assunto / chamada" value={assunto} onChange={setAssunto} placeholder="Condição especial para seu pet" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-bold">Objetivo comercial<select value={objetivo} onChange={(e) => setObjetivo(e.target.value as Objetivo)} className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm font-normal">{objetivos.map((item) => <option key={item.id} value={item.id}>{item.nome + " · " + item.detalhe}</option>)}</select></label>
          <label className="block text-xs font-bold">Programar para depois <span className="font-normal text-muted-foreground">(opcional)</span><input type="datetime-local" value={agendadaPara} onChange={(e) => setAgendadaPara(e.target.value)} className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm font-normal"/></label>
        </div>
        <label className="mt-3 block text-xs font-bold">Canal preferido<select value={canal} onChange={(e) => setCanal(e.target.value as Canal)} className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm font-normal"><option value="whatsapp">WhatsApp Business</option><option value="email">E-mail</option><option value="manual">Melhor contato cadastrado</option></select></label>
        <label className="mt-3 block text-xs font-bold">Mensagem<textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={4} className="mt-1 w-full rounded-xl border bg-background p-3 text-sm font-normal"/></label>
        <p className="mt-1 text-[11px] text-muted-foreground">Use {"{{tutor}}"} para personalizar a mensagem. O contato é aberto somente pela equipe, na fila do CRM.</p>

        <div className="mt-5 text-xs font-bold uppercase tracking-wider text-primary">2. Escolha o público</div>
        <p className="mt-1 text-xs text-muted-foreground">
          WhatsApp cadastrado não significa autorização para campanhas.
          Lembretes clínicos autorizados continuam disponíveis em Retornos e cuidados.
          Campanhas promocionais exigem consentimento específico de marketing, conferido novamente pelo servidor.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs" role="status" aria-live="polite">
          <span className="rounded-lg border bg-background px-3 py-2 font-semibold">WhatsApp cadastrado: {totaisWhatsApp.cadastrados}</span>
          <span className="rounded-lg border bg-background px-3 py-2 font-semibold">WhatsApp autorizado para campanhas: {totaisWhatsApp.autorizadosCampanhas}</span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {filtros.map((item) => <button key={item.id} type="button" onClick={() => setFiltro(item.id)} aria-pressed={filtro === item.id} className={`rounded-xl border p-3 text-left transition ${filtro === item.id ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}><p className="text-sm font-black">{item.nome}</p><p className="mt-1 text-xs text-muted-foreground">{item.detalhe}</p></button>)}
        </div>

        <div className="mt-4 rounded-2xl border bg-muted/20 p-3">
          <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-black">{selecionados.length} de {alvo.length} responsáveis pelos animais selecionado(s)</p><p className="text-xs text-muted-foreground">Apenas estes contatos receberão esta campanha.</p></div><button type="button" onClick={() => setSelecionados(selecionados.length === alvo.length ? [] : alvo.map((tutor) => tutor.id))} className="text-xs font-bold text-primary">{selecionados.length === alvo.length ? "Limpar" : "Selecionar todos"}</button></div>
          <div className="mt-3 max-h-44 space-y-1 overflow-y-auto pr-1">
            {alvo.slice(inicioPagina, fimPagina).map((tutor) => <label key={tutor.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-background"><span className="min-w-0"><span className="block truncate font-semibold">{tutor.nome}</span><span className="block truncate text-xs text-muted-foreground">{tutor.telefone || tutor.outro_telefone || tutor.email || "Sem contato digital"}</span></span><input type="checkbox" checked={selecionados.includes(tutor.id)} onChange={() => alternarTutor(tutor.id)} /></label>)}
            {!alvo.length && <p className="py-4 text-center text-sm text-muted-foreground">
              {filtro === "whatsapp" && totaisWhatsApp.cadastrados > 0
                ? `Há ${totaisWhatsApp.cadastrados} responsáveis pelos animais com WhatsApp cadastrado, mas nenhum com autorização de marketing para campanhas. Para acompanhamento clínico, use Retornos e cuidados.`
                : "Nenhum responsável pelo animal atende a este filtro de campanha. Verifique a autorização de marketing no cadastro do responsável pelo animal."}
            </p>}
          </div>
          {alvo.length > quantidadePorPagina && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span role="status">Responsáveis pelos animais {inicioPagina + 1} a {fimPagina} de {alvo.length}</span>
            <div className="flex gap-2">
              <button type="button" disabled={paginaExibida === 0} onClick={()=>setPaginaPublico(p=>Math.max(0,p-1))} className="min-h-10 rounded-lg border px-3 disabled:opacity-50">Página anterior</button>
              <button type="button" disabled={fimPagina >= alvo.length} onClick={()=>setPaginaPublico(p=>p+1)} className="min-h-10 rounded-lg border px-3 disabled:opacity-50">Próxima página</button>
            </div>
          </div>}
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-wider text-primary">3. Confira antes de criar a fila</p>
        <button ref={revisaoBotao} type="button" disabled={!podeCampanhas || publicando || carregando || selecionados.length === 0}
          onClick={() => {
            if (!nome.trim() || !assunto.trim() || !mensagem.trim())
              return void toast.error("Preencha o nome, o assunto e a mensagem.");
            setRevisandoCampanha(true);
          }}
          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">
          <Send size={17}/> Revisar campanha ({selecionados.length} responsáveis pelos animais)
        </button>
        <Dialog open={revisandoCampanha} onOpenChange={aberto=>{if(!aberto&&!publicando)setRevisandoCampanha(false);}}>
          <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl bg-card p-5"
            onCloseAutoFocus={e=>{e.preventDefault();revisaoBotao.current?.focus();}}>
            <DialogTitle className="text-xl font-black">Confirmar campanha</DialogTitle>
            <p className="mt-2 text-sm">Campanha: <strong>{nome}</strong></p>
            <p className="mt-1 text-sm">Destinatários com autorização: <strong>{selecionados.filter(id=>porTutor.get(id)?.autoriza_marketing === true).length}</strong></p>
            <DialogDescription>Esta ação cria contatos na fila da equipe. Não envia WhatsApp ou e-mail automaticamente.</DialogDescription>
            <div className="mt-3 rounded-xl border bg-muted/20 p-3">
              <p className="text-xs font-semibold">Prévia da mensagem</p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{mensagem.replaceAll("{{tutor}}",porTutor.get(selecionados[0])?.nome || "Responsável pelo animal")}</p>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" disabled={publicando} onClick={()=>setRevisandoCampanha(false)}
                className="min-h-11 rounded-xl border px-4 text-sm font-bold">Voltar e editar</button>
              <button type="button" disabled={publicando || carregando || !selecionados.length || !podeCampanhas} onClick={() => void publicarCampanha()}
                className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40">
                {publicando ? "Criando..." : "Confirmar e criar fila"}
              </button>
            </div>
          </DialogContent>
        </Dialog>
        {!podeCampanhas && <p className="mt-2 text-xs text-amber-700">Seu perfil pode visualizar o CRM, mas não possui permissão para publicar campanhas.</p>}
      </section>

      <aside className="space-y-5">
        <section className="rounded-3xl border bg-card p-5 shadow-sm">
          <div className="flex items-center gap-2"><ClipboardList className="text-primary" size={20}/><h3 className="font-black">Plano de ação da equipe</h3></div>
          <div className="mt-3 flex gap-2"><input value={novaTarefa} onChange={(e) => setNovaTarefa(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void adicionarTarefa(); }} placeholder="Nova ação de relacionamento" className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm"/><button type="button" onClick={() => void adicionarTarefa()} disabled={!podeOperar} className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground"><Plus size={18}/></button></div>
          <div className="mt-3 space-y-2">{tarefas.map((tarefa) => <button type="button" key={tarefa.id} onClick={() => void concluirTarefa(tarefa)} className="flex w-full items-start gap-2 rounded-xl border p-3 text-left"><CheckCircle2 size={17} className={tarefa.status === "concluida" ? "mt-0.5 text-emerald-600" : "mt-0.5 text-muted-foreground"}/><span><span className={`block text-sm font-bold ${tarefa.status === "concluida" ? "line-through text-muted-foreground" : ""}`}>{tarefa.titulo}</span><span className="text-xs text-muted-foreground">{dataCurta(tarefa.vencimento_em)} · {tarefa.prioridade}</span></span></button>)}{!tarefas.length && <p className="py-4 text-center text-sm text-muted-foreground">Defina a próxima ação do time.</p>}</div>
        </section>
        <section className="rounded-3xl border bg-card p-5 shadow-sm">
          <div className="flex items-center gap-2"><Clock3 className="text-primary" size={20}/><h3 className="font-black">Boas práticas de operação</h3></div>
          <div className="mt-3 space-y-2 text-sm text-muted-foreground">
            <p className="rounded-xl border bg-muted/20 p-3"><span className="font-black text-foreground">Várias ativas:</span> campanhas não se substituem; cada uma tem público e fila próprios.</p>
            <p className="rounded-xl border bg-muted/20 p-3"><span className="font-black text-foreground">Consentimento:</span> use o filtro de marketing para ofertas e comunicações promocionais.</p>
            <p className="rounded-xl border bg-muted/20 p-3"><span className="font-black text-foreground">Controle:</span> pause ou encerre uma campanha sem tocar nas demais.</p>
          </div>
        </section>
      </aside>
    </div>
  </section>;
}

function CampaignCard({ campanha, metricas, podeCampanhas, alterando, onMudarStatus }: {
  campanha: Campanha;
  metricas: CampanhaMetricas;
  podeCampanhas: boolean;
  alterando: boolean;
  onMudarStatus: (campanha: Campanha, status: "pronta" | "agendada" | "pausada" | "encerrada") => Promise<void>;
}) {
  const status = campanha.status || "rascunho";
  const programadaNoFuturo = Boolean(campanha.agendada_para && new Date(campanha.agendada_para).getTime() > Date.now());
  const corStatus = status === "pronta"
    ? "bg-emerald-100 text-emerald-800"
    : status === "agendada"
      ? "bg-sky-100 text-sky-800"
      : status === "pausada"
        ? "bg-amber-100 text-amber-800"
        : "bg-muted text-muted-foreground";
  const canal = campanha.canal === "whatsapp" ? "WhatsApp" : campanha.canal === "email" ? "E-mail" : "Manual";
  const retomarComo = programadaNoFuturo ? "agendada" : "pronta";

  return <article className="rounded-2xl border bg-background p-4 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-primary">{tituloObjetivo(campanha.objetivo)}</span><span className={"rounded-full px-2.5 py-1 text-[10px] font-black " + corStatus}>{tituloStatusCampanha(status)}</span></div>
        <h4 className="mt-2 truncate text-base font-black">{campanha.nome}</h4>
        <p className="mt-1 text-xs text-muted-foreground">{campanha.assunto || "Sem chamada definida"}</p>
      </div>
      <span className="rounded-lg border px-2 py-1 text-[11px] font-bold text-muted-foreground">{canal}</span>
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      <div className="rounded-xl bg-muted/35 p-2.5"><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Público</p><p className="mt-1 text-lg font-black">{campanha.audiencia_estimada || 0}</p></div>
      <div className="rounded-xl bg-muted/35 p-2.5"><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Na fila</p><p className="mt-1 text-lg font-black">{metricas.pendentes}</p></div>
      <div className="rounded-xl bg-muted/35 p-2.5"><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Enviadas</p><p className="mt-1 text-lg font-black">{metricas.enviados}</p></div>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{tituloFiltro(campanha.metadados?.filtro)}</span><span>{status === "agendada" ? "Programada: " + dataHoraCompleta(campanha.agendada_para) : "Criada: " + dataHoraCompleta(campanha.created_at)}</span></div>
    {podeCampanhas && status !== "encerrada" && <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
      {(status === "pronta" || status === "agendada") && <button type="button" disabled={alterando} onClick={() => void onMudarStatus(campanha, "pausada")} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold disabled:opacity-50"><PauseCircle size={15}/> Pausar</button>}
      {status === "pausada" && <button type="button" disabled={alterando} onClick={() => void onMudarStatus(campanha, retomarComo)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"><PlayCircle size={15}/> {programadaNoFuturo ? "Retomar programação" : "Retomar"}</button>}
      {(status === "pronta" || status === "agendada" || status === "pausada") && <button type="button" disabled={alterando} onClick={() => void onMudarStatus(campanha, "encerrada")} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold text-muted-foreground disabled:opacity-50"><XCircle size={15}/> Encerrar</button>}
    </div>}
  </article>;
}

function Metric({ icon, titulo, valor, detalhe }: { icon: ReactNode; titulo: string; valor: ReactNode; detalhe: string }) {
  return <div className="rounded-2xl border bg-background p-4"><div className="flex items-center gap-2 text-primary">{icon}<span className="text-xs font-black uppercase tracking-wide">{titulo}</span></div><p className="mt-2 text-2xl font-black">{valor}</p><p className="mt-1 text-xs text-muted-foreground">{detalhe}</p></div>;
}

function Input({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return <label className="block text-xs font-bold">{label}<input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm font-normal"/></label>;
}
