import { rotuloResponsavel } from "@/lib/terminologia-responsavel";
import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_COBRANCA } from "@/lib/demo-alvorada";
import { oricseStorage } from "@/lib/oricse-storage";
import { ComandaAtendimento } from "@/components/ComandaAtendimento";
import { BotaoImprimirOperacional } from "@/components/ImpressaoOperacional";
import { OrcamentosPortal } from "@/components/PortalOrcamentos";
import { useQuery } from "@tanstack/react-query";
import { usePendenciasHoje } from "@/hooks/usePendenciasHoje";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronRight,
  CircleDollarSign,
  PawPrint,
  Phone,
  Clock3,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { digitarCentavos } from "@/lib/moeda-centavos";
import { idAnimalDaFicha } from "@/lib/endereco-ficha-animal";
import { supabase, supabaseBanco } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/usePermissoes";
import { AprovarPrecoPorPeso } from "@/components/AprovarPrecoPorPeso";
import { faixasValidas, type AprovacaoPrecoPeso } from "@/lib/preco-por-peso";
import { type ItemCatalogo, type RegraComissao, percentualComissaoNaData } from "@/lib/comissoes";
import {
  type Comanda,
  type ItemComanda,
  type OrigemComanda,
  confirmarComandas,
  confirmarItensComanda,
  dataLocalISO,
  LANCAMENTOS_FINANCEIROS_KEY,
  lerComandas,
  parseValorMonetario,
  proximoNumeroComanda,
  registrarLancamentoComanda,
  saldoComanda,
  subtotalItemComanda,
  salvarComandas,
  textoEstoqueProduto,
  totalComanda,
  totalPagoComanda,
  validarQuantidadeProduto,
} from "@/lib/comandas";

export const Route = createFileRoute("/comandas")({
  component: Comandas,
  validateSearch: (search: Record<string, unknown>): {
    animalId?: string; comandaId?: string; origem?: string; pendencia?: "conferir-hoje";
  } => ({
    animalId: typeof search.animalId === "string" ? search.animalId : undefined,
    comandaId: typeof search.comandaId === "string" ? search.comandaId : undefined,
    origem: typeof search.origem === "string" ? search.origem : undefined,
    pendencia: search.pendencia === "conferir-hoje" ? "conferir-hoje" as const : undefined,
  }),
});

type Tutor = {
  id: string;
  nome: string;
  codigoPublico?: string;
  codigo_publico?: string;
  cpfCnpj?: string;
  telefone?: string;
  outroTelefone?: string;
};
type Animal = { id: string; nome: string; tutorId: string; especie?: string; sexo?: string; pesoKg: number | null };
type Responsavel = { id: string; nome: string };

const ORIGENS: OrigemComanda[] = ["Recepção", "Consultório", "Internação"];
const FORMAS_PAGAMENTO = [
  "Pix",
  "Dinheiro",
  "Cartão de débito",
  "Cartão de crédito",
  "Transferência",
  "Boleto",
  "Outro",
];

function dinheiro(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dataHora(valor: string): string {
  const data = new Date(valor);
  return Number.isNaN(data.getTime())
    ? "—"
    : data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function numeroFormatado(numero: number): string {
  return String(numero).padStart(5, "0");
}

function origemDaBusca(origem?: string): OrigemComanda {
  return (
    ORIGENS.find(
      (item) => item.toLocaleLowerCase("pt-BR") === origem?.toLocaleLowerCase("pt-BR"),
    ) || "Recepção"
  );
}

export function Comandas() {
  const { animalId: animalDaFichaId, comandaId, origem, pendencia } = Route.useSearch();
  const apenasPendencias = pendencia === "conferir-hoje" && !animalDaFichaId;
  const idAnimalValido = idAnimalDaFicha(animalDaFichaId)?.toLowerCase();
  const demoAlvorada = useDemoAlvorada();
  const [comandasCanonicas, setComandasCanonicas] = useState<Comanda[]>([]);
  const [escopoCanonico, setEscopoCanonico] = useState("");
  const [erroCanonicoEscopo, setErroCanonicoEscopo] = useState("");
  const requisicaoCanonica = useRef(0);
  const [comandas, setComandas] = useState<Comanda[]>(lerComandas);
  const { clinicaId, usuarioId, adminGlobal, carregando: carregandoPermissoes, pode } =
    usePermissoes();
  const [tutores, setTutores] = useState<Tutor[]>([]);
  const [carregandoCadastros, setCarregandoCadastros] = useState(true);
  const [erroCadastros, setErroCadastros] = useState("");
  const telefoneTutor = (id: string): string => {
    const tutor = tutores.find(t => t.id === id);
    return tutor?.telefone || tutor?.outroTelefone || "Telefone não informado";
  };
  const [animais, setAnimais] = useState<Animal[]>([]);
  const [comandaSelecionadaId, setComandaSelecionadaId] = useState<string | null>(comandaId ?? null);
  const [busca, setBusca] = useState("");
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [origemNova, setOrigemNova] = useState<OrigemComanda>(() => origemDaBusca(origem));
  const [tutorIdNovo, setTutorIdNovo] = useState("");
  const [animalIdNovo, setAnimalIdNovo] = useState("");
  const [descricaoItem, setDescricaoItem] = useState("");
  const [catalogoItemId, setCatalogoItemId] = useState("");
  const [quantidadeItem, setQuantidadeItem] = useState("1");
  const [valorItem, setValorItem] = useState("");
  const [precoPesoAprovado, setPrecoPesoAprovado] = useState<AprovacaoPrecoPeso | null>(null);
  const [gravandoItem, setGravandoItem] = useState(false);
  const gravandoItemRef = useRef(false);
  const detalhesRef = useRef<HTMLElement>(null);
  const [valorPagamento, setValorPagamento] = useState("");
  const [formaPagamento, setFormaPagamento] = useState(FORMAS_PAGAMENTO[0] || "Pix");
  const [modalCortesia, setModalCortesia] = useState(false);
  const [justificativaCortesia, setJustificativaCortesia] = useState("");

  const clinicaDisponivel = !carregandoPermissoes && Boolean(clinicaId && usuarioId);
  const janelaHoje = usePendenciasHoje(clinicaId, usuarioId,
    clinicaDisponivel && apenasPendencias && pode("caixa.comandas"));
  const inicioPendencias = janelaHoje.dados?.comandas != null ? janelaHoje.dados.inicio : undefined;
  const fimPendencias = janelaHoje.dados?.comandas != null ? janelaHoje.dados.fim : undefined;
  const escopoAtualCanonico = JSON.stringify([clinicaId, usuarioId, animalDaFichaId,
    apenasPendencias, inicioPendencias, fimPendencias]);
  const consultaCatalogo = useQuery({
    queryKey: ["comandas", "catalogo", usuarioId, clinicaId],
    enabled: clinicaDisponivel,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const itens: ItemCatalogo[] = [];
      const tamanhoPagina = 500;
      for (let inicio = 0; ; inicio += tamanhoPagina) {
        const { data, error } = await supabaseBanco
          .from("oricse_catalogo_itens")
          .select("id,clinica_id,tipo,nome,categoria,valor,estoque_atual,estoque_minimo,ativo,faixas_peso,venda_por_peso")
          .eq("clinica_id", clinicaId)
          .eq("ativo", true)
          .order("nome")
          .order("id")
          .range(inicio, inicio + tamanhoPagina - 1)
          .abortSignal(signal);
        if (error) throw error;
        const pagina = (data || []) as ItemCatalogo[];
        itens.push(...pagina);
        if (pagina.length < tamanhoPagina) return itens;
      }
    },
  });
  const consultaComissao = useQuery({
    queryKey: ["comandas", "comissao", usuarioId, clinicaId],
    enabled: clinicaDisponivel,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("oricse_regras_comissao")
        .select("*")
        .eq("clinica_id", clinicaId);
      if (error) throw error;
      return (data || []) as RegraComissao[];
    },
  });
  const consultaResponsavel = useQuery({
    queryKey: ["comandas", "responsavel", usuarioId, clinicaId, adminGlobal],
    enabled: clinicaDisponivel,
    queryFn: async () => {
      const [perfil, vinculo, sessao] = await Promise.all([
        supabase.from("app_users").select("username,email").eq("user_id", usuarioId).maybeSingle(),
        adminGlobal ? null : supabase.from("clinica_usuarios").select("papel")
          .eq("clinica_id", clinicaId).eq("user_id", usuarioId).eq("ativo", true).maybeSingle(),
        supabase.auth.getSession(),
      ]);
      if (perfil.error) throw perfil.error;
      if (vinculo?.error) throw vinculo.error;
      if (sessao.error) throw sessao.error;
      const usuario = sessao.data.session?.user;
      if (usuario?.id !== usuarioId) throw new Error("A sessão da comanda mudou.");
      const responsavel: Responsavel = {
        id: usuarioId,
        nome: perfil.data?.username ? `@${perfil.data.username}` : perfil.data?.email || usuario.email || usuarioId,
      };
      return { responsavel, podeEditarFechada: adminGlobal || vinculo?.data?.papel === "rt" };
    },
  });

  const catalogo = clinicaDisponivel ? consultaCatalogo.data ?? [] : [];
  const regrasComissao = clinicaDisponivel ? consultaComissao.data ?? [] : [];
  const responsavel = (clinicaDisponivel && consultaResponsavel.data?.responsavel) || {
    id: "", nome: "Equipe clínica",
  };
  const podeEditarFechada =
    clinicaDisponivel && (adminGlobal || consultaResponsavel.data?.podeEditarFechada === true);
  const carregandoResponsavel = carregandoPermissoes ||
    (clinicaDisponivel && consultaResponsavel.isPending);
  const carregandoCatalogo = carregandoPermissoes || (clinicaDisponivel && consultaCatalogo.isPending);
  const carregandoConfiguracaoComissao = carregandoPermissoes ||
    (clinicaDisponivel && consultaComissao.isPending);
  const erroConfiguracaoComissao = clinicaDisponivel && consultaComissao.isError;

  useEffect(() => {
    setCatalogoItemId("");
    setDescricaoItem("");
    setQuantidadeItem("1");
    setValorItem("");
    setPrecoPesoAprovado(null);
  }, [clinicaId, usuarioId]);

  useEffect(() => {
    const atualizar = () => setComandas(lerComandas());
    window.addEventListener("storage", atualizar);
    window.addEventListener("oricse-comandas-atualizadas", atualizar);
    return () => {
      window.removeEventListener("storage", atualizar);
      window.removeEventListener("oricse-comandas-atualizadas", atualizar);
    };
  }, []);

  // Cadastros pertencem à clínica ativa no banco; armazenamento local não é a fonte de verdade.
  useEffect(() => {
    if (carregandoPermissoes) return;
    let ativo = true;
    setTutores([]);
    setAnimais([]);
    setTutorIdNovo("");
    setAnimalIdNovo("");
    setCarregandoCadastros(true);
    setErroCadastros("");
    if (!clinicaId) {
      setErroCadastros("Selecione uma clínica para consultar animais e responsáveis pelos animais.");
      setCarregandoCadastros(false);
      return;
    }
    void (async () => {
      try {
        const consultarTutores = () => supabaseBanco.from("tutores")
          .select("id,nome,codigo_publico,cpf,telefone,dados").eq("clinica_id", clinicaId);
        const consultarAnimais = () => supabaseBanco.from("oricse_animais")
          .select("id,nome,tutor_id,especie,sexo,peso_kg,dados").eq("clinica_id", clinicaId);
        let tutoresResp;
        let animaisResp;
        if (animalDaFichaId) {
          if (!idAnimalValido) {
            if (ativo) setErroCadastros("O link da ficha tem uma identificação de animal inválida.");
            return;
          }
          animaisResp = await consultarAnimais().eq("id", idAnimalValido);
          if (animaisResp.error) throw animaisResp.error;
          const animalDaFicha = animaisResp.data?.[0];
          if (!animalDaFicha?.tutor_id) {
            if (ativo) setErroCadastros("O animal da ficha precisa estar cadastrado com um responsável pelo animal nesta clínica.");
            return;
          }
          if (!ativo) return;
          tutoresResp = await consultarTutores().eq("id", animalDaFicha.tutor_id);
          if (tutoresResp.error) throw tutoresResp.error;
          if (!ativo) return;
          if (!tutoresResp.data?.length) {
            setErroCadastros("O responsável pelo animal vinculado não foi encontrado nesta clínica.");
            return;
          }
          setTutorIdNovo(animalDaFicha.tutor_id);
          setAnimalIdNovo(animalDaFicha.id);
        } else {
          [tutoresResp, animaisResp] = await Promise.all([
            consultarTutores().order("nome"),
            consultarAnimais().order("nome"),
          ]);
        }
        if (tutoresResp.error) throw tutoresResp.error;
        if (animaisResp.error) throw animaisResp.error;
        if (!ativo) return;
        setTutores((tutoresResp.data || []).map((t: any) => ({
          id: String(t.id), nome: String(t.nome || t.dados?.nome || "Responsável pelo animal"),
          codigoPublico: t.codigo_publico || t.dados?.codigoPublico,
          telefone: t.telefone || t.dados?.telefone || "",
          outroTelefone: t.dados?.outroTelefone || "",
          cpfCnpj: t.cpf || t.dados?.cpfCnpj || "",
        })));
        setAnimais((animaisResp.data || []).map((a: any) => ({
          id: String(a.id), nome: String(a.nome || a.dados?.nome || "Animal"),
          tutorId: String(a.tutor_id || a.dados?.tutorId || ""),
          especie: String(a.especie || a.dados?.especie || ""),
          sexo: String(a.sexo || a.dados?.sexo || ""),
          pesoKg: a.peso_kg == null ? null : Number(a.peso_kg),
        })));
        setErroCadastros("");
      } catch (error) {
        if (!ativo) return;
        console.error("Falha ao carregar animais e responsáveis pelos animais para comandas:", error);
        setErroCadastros("Não foi possível carregar os cadastros da clínica. Atualize a página.");
      } finally {
        if (ativo) setCarregandoCadastros(false);
      }
    })();
    return () => { ativo = false; };
  }, [clinicaId, usuarioId, carregandoPermissoes, animalDaFichaId, idAnimalValido]);

  const animaisDoTutor = useMemo(
    () =>
      animais
        .filter((animal) => animal.tutorId === tutorIdNovo)
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [animais, tutorIdNovo],
  );

  const carregarCanonicas = useCallback(async () => {
    const consultaId = ++requisicaoCanonica.current;
    if (!clinicaId || (animalDaFichaId && !idAnimalValido)
      || (apenasPendencias && (!inicioPendencias || !fimPendencias))) {
      setComandasCanonicas([]);
      return;
    }
    const consulta = supabaseBanco.from("oricse_portal_comandas")
      .select("id,numero,status,tutor_id,animal_id,aberta_em,finalizada_em,itens,pagamentos,atendimento_registro_id,orcamento_portal_id")
      .eq("clinica_id",clinicaId).or("atendimento_registro_id.not.is.null,orcamento_portal_id.not.is.null");
    const consultaEscopada = idAnimalValido ? consulta.eq("animal_id", idAnimalValido) : consulta;
    if (apenasPendencias && inicioPendencias && fimPendencias) {
      consultaEscopada.not("atendimento_registro_id", "is", null).is("orcamento_portal_id", null)
        .eq("status", "Aberta").gt("saldo", 0).gte("aberta_em", inicioPendencias).lt("aberta_em", fimPendencias);
    }
    const { data, error } = await consultaEscopada
      .order("aberta_em",{ascending:false}).limit(500)
      .overrideTypes<{id:string;numero:number;status:string;tutor_id:string;animal_id:string;aberta_em:string;finalizada_em:string|null;
        itens:Comanda["itens"];pagamentos:Comanda["pagamentos"];atendimento_registro_id:string|null;orcamento_portal_id:string|null}[], { merge: false }>();
    if (requisicaoCanonica.current !== consultaId) return;
    if (error) {
      console.error("Falha ao consultar comandas do atendimento:",error);
      if (apenasPendencias) {
        setComandasCanonicas([]);
        setErroCanonicoEscopo(escopoAtualCanonico);
      }
      return;
    }
    setErroCanonicoEscopo("");
    setEscopoCanonico(escopoAtualCanonico);
    setComandasCanonicas((data || []).map(c => ({
      id:c.id,numero:c.numero,status:c.status==="Finalizada"?"Finalizada":"Aberta",origem:c.orcamento_portal_id?"Orçamento do Portal":"Consultório",
      tutorId:c.tutor_id,tutorNome:tutores.find(t=>t.id===c.tutor_id)?.nome || "Responsável pelo animal",
      animalId:c.animal_id,animalNome:animais.find(a=>a.id===c.animal_id)?.nome || "Animal",
      abertaEm:c.aberta_em,finalizadaEm:c.finalizada_em||undefined,abertaPor:"Equipe clínica",abertaPorId:"",
      itens:c.itens as unknown as Comanda["itens"],pagamentos:c.pagamentos as unknown as Comanda["pagamentos"],
      atendimentoRegistroId:c.atendimento_registro_id||undefined,
      orcamentoPortalId:c.orcamento_portal_id||undefined,
    })));
  },[clinicaId,tutores,animais,animalDaFichaId,idAnimalValido,
    apenasPendencias,inicioPendencias,fimPendencias,escopoAtualCanonico]);
  useEffect(()=>{
    void carregarCanonicas();
    window.addEventListener("focus",carregarCanonicas);
    window.addEventListener("oricse:caixa-alterado",carregarCanonicas);
    const timer=window.setInterval(carregarCanonicas,15000);
    return ()=>{
      requisicaoCanonica.current += 1;
      window.removeEventListener("focus",carregarCanonicas);
      window.removeEventListener("oricse:caixa-alterado",carregarCanonicas);
      window.clearInterval(timer);
    };
  },[carregarCanonicas]);
  const comandasVisiveis = useMemo(
    () => apenasPendencias
      ? (escopoAtualCanonico === escopoCanonico ? comandasCanonicas : [])
      : [...comandas, ...comandasCanonicas].filter((comanda) => !animalDaFichaId || comanda.animalId === idAnimalValido),
    [comandas, comandasCanonicas, animalDaFichaId, idAnimalValido, apenasPendencias, escopoAtualCanonico, escopoCanonico],
  );

  useEffect(() => {
    if (animalDaFichaId && comandaSelecionadaId) detalhesRef.current?.scrollIntoView({ block: "start" });
  }, [animalDaFichaId, comandaSelecionadaId]);

  const comandasFiltradas = useMemo(() => {
    const consulta = busca.trim().toLocaleLowerCase("pt-BR");
    return comandasVisiveis
      .filter((comanda) =>
        mostrarHistorico && !apenasPendencias ? comanda.status === "Finalizada" : comanda.status === "Aberta",
      )
      .filter(
        (comanda) =>
          !consulta ||
          [
            comanda.tutorNome,
            comanda.animalNome,
            comanda.abertaPor,
            `#${numeroFormatado(comanda.numero)}`,
          ].some((valor) => valor.toLocaleLowerCase("pt-BR").includes(consulta)),
      )
      .sort((a, b) => b.abertaEm.localeCompare(a.abertaEm));
  }, [busca, comandasVisiveis, mostrarHistorico, apenasPendencias]);

  const comandaSelecionada = comandasVisiveis.find((comanda) => comanda.id === comandaSelecionadaId);
  const podeImprimirComanda = clinicaDisponivel && (adminGlobal || pode("caixa.comandas"));
  const itemSelecionado = catalogo.find((item) => item.id === catalogoItemId);
  const produtoSelecionado = itemSelecionado?.tipo === "produto" ? itemSelecionado : undefined;
  const passoQuantidade = produtoSelecionado ? 0.001 : 0.01;
  const servicoComFaixas = itemSelecionado?.tipo === "servico" &&
    faixasValidas(itemSelecionado.faixas_peso).length > 0 ? itemSelecionado : undefined;

  function salvarEstado(proximas: Comanda[]): boolean {
    try {
      salvarComandas(proximas);
      setComandas(proximas);
      return true;
    } catch (error) {
      console.error("Não foi possível salvar as comandas:", error);
      toast.error(
        "Não foi possível salvar a comanda. Verifique o espaço disponível e tente novamente.",
      );
      return false;
    }
  }

  async function abrirComanda(evento: FormEvent) {
    evento.preventDefault();
    if (gravandoItemRef.current || !clinicaDisponivel || !pode("caixa.comandas") ||
      carregandoCadastros || erroCadastros) return;
    const tutor = tutores.find((item) => item.id === tutorIdNovo);
    const animal = animaisDoTutor.find((item) => item.id === animalIdNovo);
    if (!tutor) return void toast.error("Selecione o responsável pelo animal.");
    if (!animal || (animalDaFichaId && animal.id !== idAnimalValido)) {
      return void toast.error("Confirme o animal da comanda.");
    }
    if (!responsavel.id)
      return void toast.error(
        "Não foi possível identificar o usuário responsável. Atualize a página ou entre novamente.",
      );

    const comandasAtuais = animalDaFichaId ? lerComandas() : comandas;
    const nova: Comanda = {
      id: crypto.randomUUID(),
      numero: proximoNumeroComanda(comandasAtuais),
      status: "Aberta",
      origem: origemNova,
      tutorId: tutor.id,
      tutorNome: tutor.nome,
      animalId: animal.id,
      animalNome: animal.nome,
      abertaEm: new Date().toISOString(),
      abertaPor: responsavel.nome,
      abertaPorId: responsavel.id,
      itens: [],
      pagamentos: [],
    };
    const proximas = [nova, ...comandasAtuais];
    if (animalDaFichaId) {
      gravandoItemRef.current = true;
      setGravandoItem(true);
      try {
        await confirmarComandas(proximas, clinicaId);
        setComandas(proximas);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível confirmar a abertura da comanda.");
        return;
      } finally {
        gravandoItemRef.current = false;
        setGravandoItem(false);
      }
    } else {
      if (!salvarEstado(proximas)) return;
      setTutorIdNovo("");
      setAnimalIdNovo("");
    }
    setMostrarHistorico(false);
    setComandaSelecionadaId(nova.id);
    setDescricaoItem("");
    toast.success(`Comanda #${numeroFormatado(nova.numero)} aberta para ${animal.nome}.`);
  }

  async function salvarItens(anterior: Comanda, itens: ItemComanda[]) {
    if (gravandoItemRef.current || !clinicaDisponivel) return false;
    gravandoItemRef.current = true;
    setGravandoItem(true);
    try {
      await confirmarItensComanda(anterior, { ...anterior, itens }, clinicaId);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível confirmar a alteração.");
      return false;
    } finally {
      void consultaCatalogo.refetch();
      gravandoItemRef.current = false;
      setGravandoItem(false);
    }
  }

  async function adicionarItem(evento: FormEvent) {
    evento.preventDefault();
    if (gravandoItemRef.current || !comandaSelecionada || comandaSelecionada.status !== "Aberta") return;
    if (!clinicaDisponivel || !responsavel.id)
      return void toast.error("Não foi possível identificar o responsável da clínica ativa.");
    if (carregandoConfiguracaoComissao || erroConfiguracaoComissao) return;
    if (catalogoItemId && (!itemSelecionado || consultaCatalogo.isError))
      return void toast.error("Selecione novamente um item disponível no catálogo.");
    if (servicoComFaixas && (!precoPesoAprovado ||
      !Number.isFinite(precoPesoAprovado.valorAprovado) ||
      Number(valorItem) !== precoPesoAprovado.valorAprovado)) {
      return void toast.error("Confira o perfil do paciente e aprove o valor antes de incluir o serviço.");
    }
    const quantidade = Number(quantidadeItem);
    const valorInformado = parseValorMonetario(valorItem);
    const unitario = Math.round((valorInformado + Number.EPSILON) * 100) / 100;
    if (!descricaoItem.trim()) return void toast.error("Informe o item ou serviço.");
    if (!Number.isFinite(quantidade) || quantidade <= 0)
      return void toast.error("Informe uma quantidade válida.");
    if (produtoSelecionado) {
      const erroQuantidade = validarQuantidadeProduto(quantidade, produtoSelecionado.venda_por_peso === true);
      if (erroQuantidade) return void toast.error(erroQuantidade);
    }
    if (!Number.isFinite(unitario) || unitario <= 0)
      return void toast.error("Informe um valor válido.");

    const criadoEm = new Date();
    const diaComissao = criadoEm.getDay();
    const percentual = percentualComissaoNaData(regrasComissao, catalogoItemId || null, criadoEm);
    const valorComissao = Math.round(quantidade * unitario * percentual) / 100;
    const item: ItemComanda = {
      id: crypto.randomUUID(),
      descricao: descricaoItem.trim(),
      quantidade,
      valorUnitario: unitario,
      criadoEm: criadoEm.toISOString(),
      criadoPor: responsavel.nome,
      ...(catalogoItemId ? { catalogoItemId } : {}),
      ...(produtoSelecionado?.venda_por_peso ? { vendaPorPeso: true } : {}),
      ...(servicoComFaixas && precoPesoAprovado ? { precoPorPeso: precoPesoAprovado } : {}),
      tipo: itemSelecionado?.tipo || "avulso",
      diaComissao,
      percentualComissao: percentual,
      valorComissao,
      comissaoFuncionarioId: responsavel.id,
      comissaoFuncionario: responsavel.nome,
    };
    if (!await salvarItens(comandaSelecionada, [...comandaSelecionada.itens, item])) return;
    setDescricaoItem("");
    setCatalogoItemId("");
    setPrecoPesoAprovado(null);
    setQuantidadeItem("1");
    setValorItem("");
    toast.success("Item incluído na comanda.");
  }

  async function removerItem(itemId: string) {
    if (gravandoItemRef.current || !comandaSelecionada || comandaSelecionada.status !== "Aberta") return;
    const itens = comandaSelecionada.itens.filter((item) => item.id !== itemId);
    const novoTotal = totalComanda({ ...comandaSelecionada, itens });
    if (novoTotal < totalPagoComanda(comandaSelecionada)) {
      return void toast.error(
        "Não é possível remover este item porque o total ficaria menor que o valor já pago.",
      );
    }
    if (await salvarItens(comandaSelecionada, itens)) toast.success("Item removido da comanda.");
  }

  function registrarPagamento(evento: FormEvent) {
    evento.preventDefault();
    if (gravandoItemRef.current) return;
    if (demoAlvorada) return void toast.info(AVISO_DEMO_COBRANCA);
    if (!comandaSelecionada || comandaSelecionada.status !== "Aberta") return;
    const valorBruto = parseValorMonetario(valorPagamento);
    const valor = Math.round((valorBruto + Number.EPSILON) * 100) / 100;
    if (!Number.isFinite(valor) || valor <= 0)
      return void toast.error("Informe um valor de pagamento válido.");
    const saldo = saldoComanda(comandaSelecionada);
    if (valor > saldo + 0.009)
      return void toast.error(`O pagamento não pode exceder o saldo de ${dinheiro(saldo)}.`);

    const pagamento = {
      id: crypto.randomUUID(),
      valor,
      formaPagamento,
      data: new Date().toISOString(),
      registradoPor: responsavel.nome,
    };
    const lancamentosAntes = oricseStorage.getItem(LANCAMENTOS_FINANCEIROS_KEY);
    try {
      registrarLancamentoComanda({
        id: `comanda-pagamento-${pagamento.id}`,
        tipo: "Entrada",
        descricao: `Pagamento da comanda #${numeroFormatado(comandaSelecionada.numero)} · ${comandaSelecionada.animalNome}`,
        categoria: "Pagamento de comanda",
        valor,
        data: dataLocalISO(new Date(pagamento.data)),
        formaPagamento,
        tutor: comandaSelecionada.tutorNome,
        tutorId: comandaSelecionada.tutorId,
        status: "Pago",
        comandaId: comandaSelecionada.id,
        registradoPor: responsavel.nome,
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível registrar o pagamento.",
      );
      return;
    }
    const atualizada = {
      ...comandaSelecionada,
      pagamentos: [...comandaSelecionada.pagamentos, pagamento],
    };
    if (
      !salvarEstado(
        comandas.map((comanda) => (comanda.id === atualizada.id ? atualizada : comanda)),
      )
    ) {
      try {
        if (lancamentosAntes === null) oricseStorage.removeItem(LANCAMENTOS_FINANCEIROS_KEY);
        else oricseStorage.setItem(LANCAMENTOS_FINANCEIROS_KEY, lancamentosAntes);
      } catch (error) {
        console.error("Não foi possível restaurar o caixa após falha ao salvar a comanda:", error);
        toast.error("O pagamento foi lançado no caixa, mas a comanda não foi atualizada.");
      }
      return;
    }
    setValorPagamento("");
    toast.success("Pagamento registrado no caixa.");
  }

  function alterarLancamentosPagamento(
    pagamentoId: string,
    alterar: (l: Record<string, unknown>) => Record<string, unknown> | null,
  ) {
    const lista = JSON.parse(oricseStorage.getItem(LANCAMENTOS_FINANCEIROS_KEY) || "[]");
    const nova = (Array.isArray(lista) ? lista : []).flatMap((l: Record<string, unknown>) => {
      if (l.id !== `comanda-pagamento-${pagamentoId}`) return [l];
      const r = alterar(l);
      return r ? [r] : [];
    });
    oricseStorage.setItem(LANCAMENTOS_FINANCEIROS_KEY, JSON.stringify(nova));
  }

  function podeAlterarPagamentos() {
    return !!comandaSelecionada && (comandaSelecionada.status === "Aberta" || podeEditarFechada);
  }

  function trocarFormaPagamento(pagamentoId: string, forma: string) {
    if (gravandoItemRef.current || !comandaSelecionada || !podeAlterarPagamentos()) return;
    try {
      alterarLancamentosPagamento(pagamentoId, (l) => ({ ...l, formaPagamento: forma }));
    } catch {
      return void toast.error("Não foi possível atualizar o caixa.");
    }
    const atualizada = {
      ...comandaSelecionada,
      pagamentos: comandaSelecionada.pagamentos.map((p) =>
        p.id === pagamentoId ? { ...p, formaPagamento: forma } : p,
      ),
    };
    salvarEstado(comandas.map((c) => (c.id === atualizada.id ? atualizada : c)));
    toast.success("Forma de pagamento corrigida.");
  }

  function removerPagamento(pagamentoId: string) {
    if (gravandoItemRef.current || !comandaSelecionada || !podeAlterarPagamentos()) return;
    if (!window.confirm("Remover este pagamento? Ele também sai do caixa.")) return;
    try {
      alterarLancamentosPagamento(pagamentoId, () => null);
    } catch {
      return void toast.error("Não foi possível atualizar o caixa.");
    }
    const atualizada = {
      ...comandaSelecionada,
      pagamentos: comandaSelecionada.pagamentos.filter((p) => p.id !== pagamentoId),
    };
    salvarEstado(comandas.map((c) => (c.id === atualizada.id ? atualizada : c)));
    toast.success("Pagamento removido.");
  }

  function finalizarComanda() {
    if (gravandoItemRef.current) return;
    if (!comandaSelecionada || comandaSelecionada.status !== "Aberta") return;
    if (!comandaSelecionada.itens.length)
      return void toast.error("Inclua ao menos um item ou serviço antes de finalizar.");
    if (saldoComanda(comandaSelecionada) > 0.009) {
      setJustificativaCortesia("");
      setModalCortesia(true);
      return;
    }
    const finalizada: Comanda = {
      ...comandaSelecionada,
      status: "Finalizada",
      finalizadaEm: new Date().toISOString(),
      finalizadaPor: responsavel.nome,
      finalizadaPorId: responsavel.id,
    };
    if (
      !salvarEstado(
        comandas.map((comanda) => (comanda.id === finalizada.id ? finalizada : comanda)),
      )
    )
      return;
    toast.success("Comanda finalizada.");
  }

  function finalizarComCortesia(evento: FormEvent) {
    evento.preventDefault();
    if (gravandoItemRef.current) return;
    if (!comandaSelecionada || comandaSelecionada.status !== "Aberta") return;
    const saldo = saldoComanda(comandaSelecionada);
    const justificativa = justificativaCortesia.trim();
    if (saldo <= 0.009)
      return void toast.error("Esta comanda já está quitada. Finalize pelo botão principal.");
    if (!justificativa) return void toast.error("Informe o motivo da cortesia para registro.");
    if (!responsavel.id)
      return void toast.error("Não foi possível identificar o usuário responsável.");

    const cortesia = {
      justificativa,
      valor: saldo,
      registradaEm: new Date().toISOString(),
      registradaPor: responsavel.nome,
      registradaPorId: responsavel.id,
    };
    try {
      registrarLancamentoComanda({
        id: `comanda-cortesia-${comandaSelecionada.id}`,
        tipo: "Saída",
        descricao: `Cortesia da clínica · comanda #${numeroFormatado(comandaSelecionada.numero)}`,
        categoria: "Cortesia concedida",
        valor: saldo,
        data: dataLocalISO(new Date(cortesia.registradaEm)),
        formaPagamento: "Cortesia",
        tutor: comandaSelecionada.tutorNome,
        tutorId: comandaSelecionada.tutorId,
        status: "Pago",
        observacao: `${comandaSelecionada.animalNome} · ${justificativa} · Autorizada por ${responsavel.nome}.`,
        comandaId: comandaSelecionada.id,
        registradoPor: responsavel.nome,
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível registrar a cortesia no caixa.",
      );
      return;
    }
    const finalizada: Comanda = {
      ...comandaSelecionada,
      status: "Finalizada",
      cortesia,
      finalizadaEm: cortesia.registradaEm,
      finalizadaPor: responsavel.nome,
      finalizadaPorId: responsavel.id,
    };
    if (
      !salvarEstado(
        comandas.map((comanda) => (comanda.id === finalizada.id ? finalizada : comanda)),
      )
    )
      return;
    setModalCortesia(false);
    toast.success("Cortesia registrada como despesa da clínica e comanda finalizada.");
  }

  const inputClass =
    "min-h-11 w-full rounded-xl border bg-white px-3 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10";
  const percentualPrevistoComissao = percentualComissaoNaData(
    regrasComissao,
    catalogoItemId || null,
    new Date(),
  );
  const valorPrevistoComissao =
    (Number(quantidadeItem) *
      (Number.isFinite(parseValorMonetario(valorItem)) ? parseValorMonetario(valorItem) : 0) *
      percentualPrevistoComissao) /
    100;

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <a
        href={animalDaFichaId ? `/animal?animalId=${encodeURIComponent(animalDaFichaId)}&aba=Comanda` : "/financeiro"}
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft size={17} /> {animalDaFichaId ? "Voltar à ficha do animal" : "Voltar ao financeiro"}
      </a>
      <header className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
            Atendimento · financeiro
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{apenasPendencias ? "Comandas a conferir hoje" : "Comandas"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {apenasPendencias ? "Atendimentos finalizados hoje com saldo em aberto."
              : "Organize os serviços, pagamentos e o fechamento de cada atendimento."}
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-xs text-muted-foreground">
          <ShieldCheck size={16} className="text-primary" />
          {responsavel.nome}
        </div>
      </header>

      {!apenasPendencias && !animalDaFichaId && clinicaId && pode("caixa.comandas") && !demoAlvorada && <div className="mt-6">
        <OrcamentosPortal key={clinicaId} clinicaId={clinicaId} abrirComanda={(id) => {
          void carregarCanonicas().then(() => {
            setMostrarHistorico(false);
            setComandaSelecionadaId(id);
            requestAnimationFrame(() => document.getElementById("comanda-canonica-detalhes")?.scrollIntoView({ block: "start" }));
          });
        }} />
      </div>}
      <div className={`mt-6 grid gap-5 ${apenasPendencias ? "" : "lg:grid-cols-[minmax(280px,.82fr)_minmax(0,1.5fr)]"}`}>
        {!apenasPendencias && <section className="h-fit rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <Plus size={18} className="text-primary" />
            <h2 className="font-bold">Abrir comanda</h2>
          </div>
          <form onSubmit={abrirComanda} className="space-y-3">
            <label className="block text-sm font-semibold">
              Local de abertura
              <select
                value={origemNova}
                onChange={(evento) => setOrigemNova(evento.target.value as OrigemComanda)}
                className={`${inputClass} mt-1`}
              >
                {ORIGENS.map((origem) => (
                  <option key={origem} value={origem}>{rotuloResponsavel(origem)}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Responsável pelo animal
              <select
                value={tutorIdNovo}
                disabled={Boolean(animalDaFichaId)}
                onChange={(evento) => {
                  setTutorIdNovo(evento.target.value);
                  setAnimalIdNovo("");
                }}
                className={`${inputClass} mt-1`}
              >
                <option value="">Selecione o responsável pelo animal</option>
                {[...tutores]
                  .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
                  .map((tutor) => (
                    <option key={tutor.id} value={tutor.id}>
                      {tutor.nome}
                      {tutor.codigoPublico || tutor.codigo_publico
                        ? ` · ${tutor.codigoPublico || tutor.codigo_publico}`
                        : ""}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Animal
              <select
                value={animalIdNovo}
                onChange={(evento) => setAnimalIdNovo(evento.target.value)}
                disabled={Boolean(animalDaFichaId) || !tutorIdNovo || carregandoCadastros}
                className={`${inputClass} mt-1 disabled:bg-muted/40`}
              >
                <option value="">
                  {tutorIdNovo ? "Selecione o animal" : "Escolha primeiro o responsável pelo animal"}
                </option>
                {animaisDoTutor.map((animal) => (
                  <option key={animal.id} value={animal.id}>
                    {animal.nome}
                    {animal.especie ? ` · ${animal.especie}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={gravandoItem || carregandoResponsavel || carregandoCadastros || !!erroCadastros ||
                !responsavel.id || !pode("caixa.comandas") || Boolean(animalDaFichaId && !animalIdNovo)}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-bold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ReceiptText size={17} /> Criar comanda
            </button>
          </form>
          {carregandoCadastros ? <p className="mt-3 text-xs text-muted-foreground">Carregando animais e responsáveis pelos animais…</p> : erroCadastros ? <p role="alert" className="mt-3 text-xs text-destructive">{erroCadastros}</p> : tutores.length === 0 ? <p className="mt-3 text-xs text-muted-foreground">Nenhum responsável pelo animal cadastrado nesta clínica.</p> : null}
        </section>}

        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            {apenasPendencias ? (
              <Link to="/comandas" search={{ pendencia: undefined }} className="inline-flex min-h-11 items-center font-semibold text-primary">Ver todas as comandas</Link>
            ) : <div className="inline-flex rounded-xl border bg-white p-1">
              <button
                type="button"
                onClick={() => {
                  setMostrarHistorico(false);
                  setComandaSelecionadaId(null);
                }}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${!mostrarHistorico ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                Abertas ({comandasVisiveis.filter((comanda) => comanda.status === "Aberta").length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMostrarHistorico(true);
                  setComandaSelecionadaId(null);
                }}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${mostrarHistorico ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                Finalizadas
              </button>
            </div>}
            <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                value={busca}
                onChange={(evento) => setBusca(evento.target.value)}
                placeholder="Responsável pelo animal, animal ou comanda"
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>

          {apenasPendencias && (janelaHoje.estado !== "pronto" || !inicioPendencias
            || escopoCanonico !== escopoAtualCanonico || erroCanonicoEscopo === escopoAtualCanonico) ? (
            <p role="status" className="rounded-xl border bg-card p-4 text-sm">
              {janelaHoje.estado === "erro" || janelaHoje.estado === "sem-acesso"
                || erroCanonicoEscopo === escopoAtualCanonico || (janelaHoje.estado === "pronto" && !inicioPendencias)
                ? "Não foi possível consultar as comandas de hoje." : "Verificando comandas…"}
            </p>
          ) : (comandaSelecionada?.atendimentoRegistroId || comandaSelecionada?.orcamentoPortalId) && clinicaId ? (
            <div className="min-w-0" id="comanda-canonica-detalhes">
              <button type="button" className="text-sm font-bold text-primary" onClick={()=>setComandaSelecionadaId(null)}>Voltar à lista</button>
              <ComandaAtendimento key={`${clinicaId}:${comandaSelecionada.id}`} id={comandaSelecionada.id} clinicaId={clinicaId}
                animalNome={comandaSelecionada.animalNome} tutorNome={comandaSelecionada.tutorNome}
                orcamento={Boolean(comandaSelecionada.orcamentoPortalId)} />
              {comandaSelecionada.orcamentoPortalId && <ul aria-label="Itens do orçamento aprovado" className="mb-4 list-disc space-y-1 pl-5 text-sm">
                {comandaSelecionada.itens.map(i => <li key={i.id}>{i.quantidade} × {i.descricao} · {dinheiro(i.valorUnitario)} por unidade</li>)}
              </ul>}
              <a className="text-sm font-semibold text-primary underline" href={`/animal?animalId=${comandaSelecionada.animalId}&comandaId=${comandaSelecionada.id}`}>Abrir ficha e documentos de {comandaSelecionada.animalNome}</a>
            </div>
          ) : comandaSelecionada ? (
            <section ref={detalhesRef} className="scroll-mt-4 overflow-hidden rounded-2xl border bg-white shadow-sm">
              <header className="flex flex-wrap items-start justify-between gap-3 border-b bg-primary/[0.025] p-4 sm:p-5">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setComandaSelecionadaId(null)}
                    className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft size={14} /> Voltar à lista
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold">
                      Comanda #{numeroFormatado(comandaSelecionada.numero)}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-bold ${comandaSelecionada.status === "Aberta" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}
                    >
                      {comandaSelecionada.status}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold">
                    {comandaSelecionada.animalNome}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {comandaSelecionada.tutorNome}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {rotuloResponsavel(comandaSelecionada.origem)} · Aberta {dataHora(comandaSelecionada.abertaEm)} por{" "}
                    {comandaSelecionada.abertaPor}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                {podeImprimirComanda && (
                  <BotaoImprimirOperacional rotulo="Imprimir comanda" montar={() => {
                    const atual = lerComandas().find(comanda => comanda.id === comandaSelecionada.id);
                    if (!atual) throw new Error("A comanda não está disponível na clínica ativa. Atualize a lista.");
                    return {
                      titulo: `Comanda #${numeroFormatado(atual.numero)}`,
                      campos: [["Animal", atual.animalNome], ["Responsável pelo animal", atual.tutorNome], ["Abertura", dataHora(atual.abertaEm)], ["Status", atual.status]],
                      colunas: ["Item", "Quantidade", "Valor unitário", "Subtotal"],
                      itens: atual.itens.map(item => [item.descricao,
                        `${item.quantidade.toLocaleString("pt-BR")}${item.vendaPorPeso ? " kg" : ""}`,
                        `${dinheiro(item.valorUnitario)}${item.vendaPorPeso ? "/kg" : ""}`, dinheiro(subtotalItemComanda(item))]),
                      totais: [["Total", dinheiro(totalComanda(atual))], ["Pago", dinheiro(totalPagoComanda(atual))], ["Em aberto", dinheiro(saldoComanda(atual))]],
                    };
                  }} />
                )}
                {comandaSelecionada.status === "Aberta" && (
                  <button
                    type="button"
                    onClick={finalizarComanda}
                    disabled={gravandoItem}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-primary/25 bg-white px-3 font-semibold text-primary transition hover:bg-primary/5"
                  >
                    <Check size={16} /> Finalizar comanda
                  </button>
                )}
                </div>
              </header>

              <div className="grid grid-cols-3 gap-2 border-b p-3 sm:gap-3 sm:p-4">
                <Resumo valor={dinheiro(totalComanda(comandaSelecionada))} rotulo="Total" />
                <Resumo valor={dinheiro(totalPagoComanda(comandaSelecionada))} rotulo="Pago" />
                <Resumo
                  valor={dinheiro(saldoComanda(comandaSelecionada))}
                  rotulo="Em aberto"
                  destaque={saldoComanda(comandaSelecionada) > 0.009}
                />
              </div>

              <div className="p-4 sm:p-5">
                {comandaSelecionada.status === "Aberta" && (
                  <form onSubmit={adicionarItem} aria-busy={gravandoItem}
                    className="mb-5 rounded-xl border bg-muted/15 p-3">
                    <h3 className="mb-2 text-sm font-bold">Adicionar serviço ou produto</h3>
                    <fieldset disabled={gravandoItem} className="contents">
                    <select
                      value={catalogoItemId}
                      disabled={!clinicaDisponivel || carregandoCatalogo || consultaCatalogo.isError || catalogo.length === 0}
                      onChange={(evento) => {
                        const id = evento.target.value;
                        const selecionado = catalogo.find((item) => item.id === id);
                        setCatalogoItemId(id);
                        setPrecoPesoAprovado(null);
                        if (selecionado) {
                          setDescricaoItem(selecionado.nome);
                          setValorItem(faixasValidas(selecionado.faixas_peso).length ? "" : String(selecionado.valor));
                        } else {
                          setDescricaoItem("");
                          setValorItem("");
                        }
                      }}
                      aria-label="Selecionar serviço ou produto cadastrado"
                      className={`${inputClass} mb-2`}
                    >
                      <option value="">
                        {carregandoCatalogo ? "Carregando catálogo…"
                          : !clinicaDisponivel ? "Selecione uma clínica para consultar o catálogo"
                          : consultaCatalogo.isError ? "Catálogo indisponível"
                          : catalogo.length === 0 ? "Nenhum serviço ou produto ativo no Estoque"
                          : "Escolha do catálogo ou digite um item avulso"}
                      </option>
                      {catalogo.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.nome} · {item.tipo === "servico" ? "Serviço" : "Produto"} ·{" "}
                          {faixasValidas(item.faixas_peso).length ? "Preço configurado: aprovar" : dinheiro(item.valor)}
                          {item.tipo === "produto" && ` · ${textoEstoqueProduto(item.estoque_atual, item.venda_por_peso === true)}`}
                        </option>
                      ))}
                    </select>
                    {clinicaDisponivel && consultaCatalogo.isError && (
                      <p role="alert" className="mb-2 text-xs text-destructive">
                        Não foi possível carregar o catálogo.{" "}
                        <button type="button" className="font-semibold underline"
                          disabled={consultaCatalogo.isFetching}
                          onClick={() => void consultaCatalogo.refetch()}>
                          Tentar novamente
                        </button>
                      </p>
                    )}
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_88px_120px_auto]">
                      <input
                        value={descricaoItem}
                        readOnly={Boolean(produtoSelecionado)}
                        onChange={(evento) => {
                          setDescricaoItem(evento.target.value);
                          setPrecoPesoAprovado(null);
                          if (
                            catalogoItemId &&
                            evento.target.value !==
                              catalogo.find((item) => item.id === catalogoItemId)?.nome
                          ) {
                            setCatalogoItemId("");
                          }
                        }}
                        placeholder="Ex.: Consulta, medicação, diária..."
                        aria-label="Descrição do item"
                        className={inputClass}
                      />
                      <input
                        type="number"
                        min={passoQuantidade}
                        step={passoQuantidade}
                        value={quantidadeItem}
                        onChange={(evento) => setQuantidadeItem(evento.target.value)}
                        aria-label={produtoSelecionado?.venda_por_peso ? "Quantidade em kg" : "Quantidade"}
                        className={inputClass}
                      />
                      <input
                        value={valorItem}
                        onChange={(evento) => setValorItem(digitarCentavos(evento.target.value))}
                        disabled={Boolean(servicoComFaixas)}
                        inputMode="decimal"
                        placeholder={produtoSelecionado?.venda_por_peso ? "Valor por kg" : "Valor unitário"}
                        aria-label={produtoSelecionado?.venda_por_peso ? "Valor por kg" : "Valor unitário"}
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={!clinicaDisponivel || !responsavel.id || carregandoConfiguracaoComissao ||
                          erroConfiguracaoComissao || Boolean(catalogoItemId && (!itemSelecionado || consultaCatalogo.isError))}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        <Plus size={16} /> {gravandoItem ? "Confirmando…" : "Incluir"}
                      </button>
                    </div>
                    {produtoSelecionado && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {textoEstoqueProduto(produtoSelecionado.estoque_atual, produtoSelecionado.venda_por_peso === true)}
                        {" · "}O estoque é atualizado ao incluir o produto.
                      </p>
                    )}
                    {servicoComFaixas && <div className="mt-3">
                      <AprovarPrecoPorPeso
                        item={servicoComFaixas}
                        pesoInicial={animais.find(a => a.id === comandaSelecionada.animalId)?.pesoKg ?? null}
                        especie={animais.find(a => a.id === comandaSelecionada.animalId)?.especie}
                        sexo={animais.find(a => a.id === comandaSelecionada.animalId)?.sexo}
                        aprovadoPor={responsavel.nome}
                        onAprovar={aprovacao => {
                          setPrecoPesoAprovado(aprovacao);
                          setValorItem(String(aprovacao.valorAprovado));
                          toast.success("Preço aprovado. Clique em Incluir para lançar na comanda.");
                        }}
                        onCancelar={() => {
                          setCatalogoItemId("");
                          setPrecoPesoAprovado(null);
                          setDescricaoItem("");
                          setValorItem("");
                        }}
                      />
                      {precoPesoAprovado && <p className="mt-2 text-xs font-bold text-primary">
                        Valor aprovado por {precoPesoAprovado.aprovadoPor}: {precoPesoAprovado.faixaEscolhida}.
                      </p>}
                    </div>}
                    {erroConfiguracaoComissao ? (
                      <p role="alert" className="mt-2 text-xs text-destructive">
                        Não foi possível carregar as regras de comissão.{" "}
                        <button type="button" className="font-semibold underline"
                          disabled={consultaComissao.isFetching}
                          onClick={() => void consultaComissao.refetch()}>
                          Tentar novamente
                        </button>
                      </p>
                    ) : clinicaDisponivel && consultaResponsavel.isError ? (
                      <p role="alert" className="mt-2 text-xs text-destructive">
                        Não foi possível identificar o responsável da comanda.{" "}
                        <button type="button" className="font-semibold underline"
                          disabled={consultaResponsavel.isFetching}
                          onClick={() => void consultaResponsavel.refetch()}>
                          Tentar novamente
                        </button>
                      </p>
                    ) : carregandoConfiguracaoComissao ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Carregando regras de comissão…
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Comissão prevista: {percentualPrevistoComissao}% (
                        {dinheiro(valorPrevistoComissao)}) · atribuída a{" "}
                        {comandaSelecionada.abertaPor}
                      </p>
                    )}
                    </fieldset>
                  </form>
                )}

                <div>
                  <h3 className="mb-2 text-sm font-bold">Itens da comanda</h3>
                  {comandaSelecionada.itens.length ? (
                    <div className="divide-y rounded-xl border">
                      {comandaSelecionada.itens.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 px-3 py-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{item.descricao}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.quantidade}{item.vendaPorPeso ? " kg" : ""} × {dinheiro(item.valorUnitario)}
                              {item.vendaPorPeso ? "/kg" : ""}
                              {item.percentualComissao !== undefined && (
                                <>
                                  {" · "}
                                  {item.percentualComissao}% comissão (
                                  {dinheiro(item.valorComissao || 0)}) para{" "}
                                  {item.comissaoFuncionario || comandaSelecionada.abertaPor}
                                </>
                              )}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <strong className="text-sm">
                              {dinheiro(item.quantidade * item.valorUnitario)}
                            </strong>
                            {comandaSelecionada.status === "Aberta" && (
                              <button
                                type="button"
                                onClick={() => removerItem(item.id)}
                                disabled={gravandoItem}
                                title="Remover item"
                                aria-label={`Remover ${item.descricao}`}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed px-3 py-5 text-center text-sm text-muted-foreground">
                      Ainda não há itens nesta comanda.
                    </p>
                  )}
                </div>

                {comandaSelecionada.status === "Aberta" && (
                  <form
                    onSubmit={registrarPagamento}
                    className="mt-5 rounded-xl border bg-muted/15 p-3"
                  >
                    <h3 className="mb-2 text-sm font-bold">Registrar pagamento</h3>
                    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <input
                        value={valorPagamento}
                        onChange={(evento) => setValorPagamento(digitarCentavos(evento.target.value))}
                        inputMode="decimal"
                        placeholder={`Até ${dinheiro(saldoComanda(comandaSelecionada))}`}
                        aria-label="Valor do pagamento"
                        className={inputClass}
                      />
                      <select
                        value={formaPagamento}
                        onChange={(evento) => setFormaPagamento(evento.target.value)}
                        aria-label="Forma de pagamento"
                        className={inputClass}
                      >
                        {FORMAS_PAGAMENTO.map((forma) => (
                          <option key={forma}>{forma}</option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={gravandoItem || saldoComanda(comandaSelecionada) <= 0.009}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <CircleDollarSign size={16} /> Registrar
                      </button>
                    </div>
                  </form>
                )}

                {comandaSelecionada.pagamentos.length > 0 && (
                  <div className="mt-5">
                    <h3 className="mb-2 text-sm font-bold">Pagamentos</h3>
                    <div className="divide-y rounded-xl border">
                      {comandaSelecionada.pagamentos.map((pagamento) => (
                        <div
                          key={pagamento.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                        >
                          <div>
                            <span className="font-semibold">
                              {dinheiro(pagamento.valor)} · {pagamento.formaPagamento}
                            </span>
                            <p className="text-xs text-muted-foreground">
                              {dataHora(pagamento.data)} por {pagamento.registradoPor}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {podeAlterarPagamentos() ? (
                              <>
                                <select
                                  value={pagamento.formaPagamento}
                                  disabled={gravandoItem}
                                  onChange={(e) => trocarFormaPagamento(pagamento.id, e.target.value)}
                                  aria-label="Corrigir forma de pagamento"
                                  className="rounded-lg border bg-white px-2 py-1 text-xs"
                                >
                                  {FORMAS_PAGAMENTO.map((forma) => (
                                    <option key={forma}>{forma}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => removerPagamento(pagamento.id)}
                                  disabled={gravandoItem}
                                  title="Remover pagamento"
                                  aria-label="Remover pagamento"
                                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            ) : null}
                            <BadgeCheck size={17} className="text-emerald-700" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {comandaSelecionada.cortesia && (
                  <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm">
                    <p className="font-bold text-amber-950">
                      Cortesia da clínica · {dinheiro(comandaSelecionada.cortesia.valor)}
                    </p>
                    <p className="mt-1 text-amber-900">
                      {comandaSelecionada.cortesia.justificativa}
                    </p>
                    <p className="mt-1 text-xs text-amber-800">
                      Registrada por {comandaSelecionada.cortesia.registradaPor} ·{" "}
                      {dataHora(comandaSelecionada.cortesia.registradaEm)} · contabilizada como
                      despesa da clínica
                    </p>
                  </div>
                )}

                {comandaSelecionada.status === "Finalizada" && (
                  <div className="mt-5 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                    <BadgeCheck size={17} className="mt-0.5 shrink-0" />
                    <p>
                      Finalizada por {comandaSelecionada.finalizadaPor || "Equipe clínica"} ·{" "}
                      {comandaSelecionada.finalizadaEm
                        ? dataHora(comandaSelecionada.finalizadaEm)
                        : "—"}
                    </p>
                  </div>
                )}
              </div>
            </section>
          ) : (
            <div className="space-y-4">
              {comandasFiltradas.length ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {comandasFiltradas.map(comanda => (
                    <button key={comanda.id} type="button" onClick={() => setComandaSelecionadaId(comanda.id)}
                      className="group flex min-w-0 flex-col justify-between gap-4 rounded-2xl border bg-card p-5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold tracking-wide text-muted-foreground">COMANDA #{numeroFormatado(comanda.numero)}</span>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${comanda.status === "Aberta" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"}`}>{comanda.status}</span>
                        </div>
                        <div>
                          <h3 className="flex items-center gap-2 break-words text-lg font-bold tracking-tight"><PawPrint size={19} className="shrink-0 text-primary" />{comanda.animalNome || "Paciente não informado"}</h3>
                          <p className="mt-2 break-words text-sm font-medium">{comanda.tutorNome || "Responsável pelo animal não informado"}</p>
                          <p className="mt-1 break-all text-xs text-muted-foreground">ID: {comanda.tutorId || "Não informado"}</p>
                        </div>
                        <div className="space-y-2 border-t pt-3 text-sm text-muted-foreground">
                          <p className="flex items-center gap-2"><Phone size={15} className="shrink-0" />{telefoneTutor(comanda.tutorId)}</p>
                          <p className="flex items-center gap-2"><Clock3 size={15} className="shrink-0" />Criada em {dataHora(comanda.abertaEm)}</p>
                          <p className="text-xs">Origem: {rotuloResponsavel(comanda.origem)}</p>
                        </div>
                      </div>
                      <div className="flex items-end justify-between gap-2 border-t pt-4">
                        <div>
                          <p className="text-xs text-muted-foreground">Valor total</p>
                          <p className="text-xl font-bold tabular-nums">{dinheiro(totalComanda(comanda))}</p>
                          <p className="text-xs text-muted-foreground">Em aberto: {dinheiro(saldoComanda(comanda))}</p>
                        </div>
                        <span className="text-xs font-semibold text-primary group-hover:underline">Ver comanda →</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed bg-white px-5 py-12 text-center">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/5 text-primary">
                    <PawPrint size={22} />
                  </span>
                  <h2 className="mt-3 font-bold">
                    {mostrarHistorico ? "Nenhuma comanda finalizada" : "Tudo em dia por aqui"}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {mostrarHistorico
                      ? "As comandas concluídas aparecerão neste histórico."
                      : "Abra uma comanda para começar a registrar os itens e pagamentos do atendimento."}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {modalCortesia && comandaSelecionada && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
          onMouseDown={(evento) => {
            if (evento.currentTarget === evento.target) setModalCortesia(false);
          }}
        >
          <form
            onSubmit={finalizarComCortesia}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
                  Exceção de fechamento
                </p>
                <h2 className="mt-1 text-xl font-bold">Registrar cortesia da clínica</h2>
              </div>
              <button
                type="button"
                onClick={() => setModalCortesia(false)}
                aria-label="Fechar"
                className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 rounded-xl bg-amber-50 p-3">
              <p className="text-sm text-amber-950">
                O saldo de <strong>{dinheiro(saldoComanda(comandaSelecionada))}</strong> será
                lançado como despesa da clínica. A comanda ficará quitada e esta ação será vinculada
                ao seu usuário.
              </p>
            </div>
            <label className="mt-4 block text-sm font-semibold">
              Justificativa obrigatória
              <textarea
                autoFocus
                value={justificativaCortesia}
                onChange={(evento) => setJustificativaCortesia(evento.target.value)}
                placeholder="Descreva o motivo da cortesia..."
                className="mt-1 min-h-24 w-full resize-y rounded-xl border bg-white p-3 font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </label>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck size={14} /> Responsável: {responsavel.nome}
            </p>
            <div className="mt-5 flex flex-col-reverse justify-end gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => setModalCortesia(false)}
                className="min-h-10 rounded-xl border px-4 text-sm font-semibold"
              >
                Voltar à comanda
              </button>
              <button
                type="submit"
                disabled={gravandoItem}
                className="min-h-10 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"
              >
                Registrar cortesia e finalizar
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

function Resumo({
  valor,
  rotulo,
  destaque = false,
}: {
  valor: string;
  rotulo: string;
  destaque?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl p-3 ${destaque ? "bg-amber-50 text-amber-950" : "bg-muted/35"}`}
    >
      <p className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">{rotulo}</p>
      <p
        className={`mt-1 truncate text-sm font-bold sm:text-lg ${destaque ? "text-amber-800" : ""}`}
      >
        {valor}
      </p>
    </div>
  );
}
