import { ExtratoComissao } from "@/components/ExtratoComissao";
import { descarregarOricseStorage, oricseStorage } from "@/lib/oricse-storage";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { ArrowDown, ArrowLeft, ArrowUp, PackagePlus, Pencil, Plus, Trash2, Wrench, X } from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { LeitorCodigoBarrasCamera } from "@/components/LeitorCodigoBarrasCamera";
import { InventarioEstoque } from "@/components/InventarioEstoque";

import {
  DIAS_SEMANA,
  type DiaSemana,
  type ItemCatalogo,
  type ProfissionalClinica,
  type RegraComissao,
  type RemuneracaoFuncionario,
} from "@/lib/comissoes";
import { supabase, supabaseBanco } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/usePermissoes";
import { encontrarServicoConsulta, SERVICO_CONSULTA_PADRAO } from "@/lib/consulta-catalogo";
import { agruparFaixasPorCondicao, faixasValidas, tituloFaixa, validarFaixasPeso, type FaixaPrecoPeso } from "@/lib/preco-por-peso";

export const Route = createFileRoute("/estoque")({ component: AreaEstoque });

function AreaEstoque() {
  const { hash } = useLocation();
  const secao = hash.replace(/^#/, "");
  return <Estoque abaInicial={secao === "estoque" || secao === "historico" ? secao : "catalogo"} />;
}

type Aba = "catalogo" | "cadastro" | "estoque" | "historico" | "comissoes" | "equipe" | "pagamentos";
type ItemForm = {
  id?: string;
  consultaPadrao?: boolean;
  tipo: "servico" | "produto";
  nome: string;
  categoria: string;
  valor: string;
  estoque_atual: string;
  estoque_minimo: string;
  codigo_barras: string;
  venda_por_peso: boolean;
  preco_por_peso: boolean;
  faixas_peso: { ateKg: string; valor: string; especie: "" | "Cão" | "Gato"; sexo: "" | "Macho" | "Fêmea" }[];
};

const CATEGORIAS_SERVICOS = ["Consultas", "Vacinação", "Vermifugação", "Exames laboratoriais", "Diagnóstico por imagem", "Cirurgias", "Internação", "Procedimentos", "Odontologia", "Banho e tosa", "Atendimento domiciliar", "Outros"];
const CATEGORIAS_PRODUTOS = ["Medicamentos", "Vacinas", "Vermífugos", "Antiparasitários", "Rações", "Petiscos", "Higiene e limpeza", "Acessórios", "Brinquedos", "Suplementos", "Materiais hospitalares", "Outros"];

function formatarCentavos(valor: string) {
  const digitos = valor.replace(/\D/g, "").slice(0, 12);
  return (Number(digitos || "0") / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function formatarValorExistente(valor: number) {
  return formatarCentavos(String(Math.round(valor * 100)));
}
// O editor aceita "280,00", "280.00", "R$ 280,00" e "1.280,00".
// Não converte a cada tecla, para evitar que o cursor salte durante a edição.
function interpretarPrecoEditavel(valor: string): number {
  const texto = valor.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!texto) return Number.NaN;
  const normalizado = texto.includes(",")
    ? texto.replace(/\./g, "").replace(",", ".")
    : texto;
  return Number(normalizado);
}
const FORM_VAZIO: ItemForm = {
  tipo: "servico",
  nome: "",
  categoria: "",
  valor: "",
  estoque_atual: "",
  estoque_minimo: "",
  codigo_barras: "",
  venda_por_peso: false,
  preco_por_peso: false,
  faixas_peso: [],
};

function dinheiro(valor: number) {
  return Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

type PropsEstoque = { area?: "estoque" | "rh"; abaInicial?: Aba };
type ContextoEstoque = Pick<ReturnType<typeof usePermissoes>, "clinicaId" | "clinicaNome" | "usuarioId" | "adminGlobal" | "pode">;

export function Estoque({ area = "estoque", abaInicial }: PropsEstoque) {
  const contexto = usePermissoes();
  const { clinicaId, usuarioId, adminGlobal, carregando, recarregar } = contexto;
  const [trocando, setTrocando] = useState(false);
  const trocaEmAndamento = useRef(false);
  const clinicas = useQuery({
    queryKey: ["estoque", "clinicas", usuarioId],
    enabled: Boolean(usuarioId && adminGlobal && !carregando),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabaseBanco.from("clinicas")
        .select("id,nome").eq("status", "ativa").is("excluido_em", null)
        .order("nome").abortSignal(signal);
      if (error) throw error;
      return data ?? [];
    },
  });

  async function trocarClinica(novaClinica: string) {
    if (!adminGlobal || trocaEmAndamento.current || novaClinica === clinicaId ||
      !clinicas.data?.some((clinica) => clinica.id === novaClinica)) return;
    trocaEmAndamento.current = true;
    setTrocando(true);
    try {
      await descarregarOricseStorage();
      const { data, error } = await supabaseBanco.rpc("oricse_clinica_ativa_definir", { p_clinica: novaClinica });
      if (error || data !== novaClinica) throw new Error(error?.message || "A troca de clínica não foi confirmada.");
      // Reabre a sessão visual usando o contexto que também orienta o Caixa.
      window.location.reload();
    } catch (error) {
      trocaEmAndamento.current = false;
      setTrocando(false);
      toast.error(error instanceof Error ? error.message : "Não foi possível trocar a clínica.");
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6">
      <Link to="/financeiro" className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground">
        <ArrowLeft size={17} /> Financeiro
      </Link>
      {adminGlobal && (
        <div className="mb-5 rounded-2xl border bg-card p-4">
          <label htmlFor="clinica-admin-estoque" className="mb-2 block text-sm font-semibold">
            Administração geral · Clínica ativa
          </label>
          <select id="clinica-admin-estoque" value={clinicaId}
            disabled={trocando || carregando || clinicas.isPending || clinicas.isError}
            onChange={(evento) => void trocarClinica(evento.target.value)}
            className="w-full rounded-xl border bg-background px-3 py-3 sm:max-w-md">
            <option value="">Selecione a clínica</option>
            {clinicaId && !clinicas.data?.some((clinica) => clinica.id === clinicaId) &&
              <option value={clinicaId}>{contexto.clinicaNome || "Clínica ativa"}</option>}
            {clinicas.data?.map((clinica) => <option key={clinica.id} value={clinica.id}>{clinica.nome}</option>)}
          </select>
          {clinicas.isError && <p role="alert" className="mt-2 text-sm text-destructive">
            Falha ao carregar as clínicas.{" "}
            <button type="button" className="underline" onClick={() => void clinicas.refetch()}>Tentar novamente</button>
          </p>}
        </div>
      )}
      {carregando || trocando ? (
        <p role="status" className="py-2 text-sm text-muted-foreground">Carregando a clínica ativa…</p>
      ) : clinicaId && usuarioId ? (
        <EstoqueDaClinica key={usuarioId + ":" + clinicaId + ":" + area}
          area={area} abaInicial={abaInicial} contexto={contexto} />
      ) : (
        <p role="alert" className="py-2 text-sm text-muted-foreground">
          Selecione uma clínica ativa para acessar esta área.{" "}
          <Link to="/inicio" className="underline">Ir para o início</Link>{" · "}
          <button type="button" className="underline" onClick={() => void recarregar()}>Tentar novamente</button>
        </p>
      )}
    </main>
  );
}

function EstoqueDaClinica({ area, abaInicial, contexto }: PropsEstoque & { contexto: ContextoEstoque }) {
  const { clinicaId, clinicaNome, usuarioId, pode, adminGlobal: eAdmin } = contexto;
  const [itens, setItens] = useState<ItemCatalogo[]>([]);
  const [regras, setRegras] = useState<RegraComissao[]>([]);
  const [profissionais, setProfissionais] = useState<ProfissionalClinica[]>([]);
  const [remuneracoes, setRemuneracoes] = useState<RemuneracaoFuncionario[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroDados, setErroDados] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [modal, setModal] = useState<ItemForm | null>(null);
  const [agruparAberto, setAgruparAberto] = useState(false);
  const [nomeGrupo, setNomeGrupo] = useState("");
  const [servicosParaAgrupar, setServicosParaAgrupar] = useState<{id:string;ateKg:string}[]>([]);
  const [agrupando, setAgrupando] = useState(false);
  const [quantidadesEstoque, setQuantidadesEstoque] = useState<Record<string, string>>({});
  const [salvandoEstoque, setSalvandoEstoque] = useState<string | null>(null);
  const [historicoEstoque, setHistoricoEstoque] = useState<Array<{id:string;item_nome:string;tipo:string;quantidade:number;estoque_anterior:number;estoque_posterior:number;registrado_em:string}>>([]);
  const [historicoVendas, setHistoricoVendas] = useState<Array<{id:string;forma_pagamento:string;valor_centavos:number;registrada_em:string}>>([]);
  const [historicoItensVenda, setHistoricoItensVenda] = useState<Array<{venda_id:string;nome_snapshot:string;quantidade:number}>>([]);
  const [historicoCaixa, setHistoricoCaixa] = useState<Array<{id:string;origem_tipo:string;origem_id:string;setor:string;tipo:string;status:string;descricao:string;valor_centavos:number;forma_pagamento:string;registrado_em:string}>>([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [erroHistorico, setErroHistorico] = useState("");

  const [ordenacaoEstoque, setOrdenacaoEstoque] = useState<"categoria" | "alfabetica" | "maior" | "menor">("categoria");
  const [categoriaEstoque, setCategoriaEstoque] = useState("todas");
  const [regraItemId, setRegraItemId] = useState("");
  const [regraDia, setRegraDia] = useState("");
  const [regraPercentual, setRegraPercentual] = useState("");
  const [funcionarioId, setFuncionarioId] = useState("");
  const [servicoId, setServicoId] = useState("");
  const [percentualRemuneracao, setPercentualRemuneracao] = useState("");
  const podeGerenciarCatalogo = eAdmin || pode("estoque.catalogo.gerenciar");
  const podeMovimentarEstoque = eAdmin || pode("estoque.movimentar");
  const podeVerCatalogo = eAdmin || pode("estoque.catalogo.visualizar") || podeGerenciarCatalogo || podeMovimentarEstoque;
  const podeVerCaixa = eAdmin || pode("caixa.financeiro.visualizar") || pode("caixa.financeiro.gerenciar") || pode("caixa.comandas");
  const podeGerenciarPagamentos = eAdmin || pode("equipe.pagamentos.gerenciar");
  const podeVerPagamentos = eAdmin || pode("equipe.pagamentos.visualizar") || podeGerenciarPagamentos;

  const abasPermitidas = useMemo(() => {
    const lista: Array<[Aba, string]> = [];
    if (area === "estoque" && podeVerCatalogo) lista.push(["catalogo", "Serviços e produtos"]);
    if (area === "estoque" && (podeVerCatalogo || podeMovimentarEstoque)) lista.push(["estoque", "Estoque"]);
    if (area === "estoque" && podeVerCatalogo) lista.push(["historico", "Histórico"]);
    if (area === "rh" && podeVerPagamentos) {
      lista.push(["comissoes", "Comissões da equipe"]);
      lista.push(["equipe", "Comissões por colaborador"]);
      lista.push(["pagamentos", "Jornada"]);
    }
    return lista;
  }, [area, podeGerenciarCatalogo, podeMovimentarEstoque, podeVerCatalogo, podeVerPagamentos]);

  const abaSolicitada = abaInicial || (area === "rh" ? "comissoes" : "catalogo");
  const aba: Aba = abasPermitidas.some(([id]) => id === abaSolicitada)
    ? abaSolicitada : abasPermitidas[0]?.[0] || abaSolicitada;

  const servicos = useMemo(
    () => itens.filter((item) => item.tipo === "servico" && item.ativo),
    [itens],
  );
  const consultaCadastrada = encontrarServicoConsulta(servicos);
  const produtos = useMemo(
    () => itens.filter((item) => item.tipo === "produto" && item.ativo),
    [itens],
  );

  const categoriasEstoque = useMemo(() => [...new Set(produtos.map(p => p.categoria?.trim() || "Sem categoria"))].sort((a,b) => a.localeCompare(b, "pt-BR")), [produtos]);
  const produtosEstoque = useMemo(() => {
    const lista = produtos.filter(p => categoriaEstoque === "todas" || (p.categoria?.trim() || "Sem categoria") === categoriaEstoque);
    const nome = (a: ItemCatalogo, b: ItemCatalogo) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
    return [...lista].sort((a,b) => {
      if (ordenacaoEstoque === "categoria") return (a.categoria?.trim() || "Sem categoria").localeCompare(b.categoria?.trim() || "Sem categoria", "pt-BR", { sensitivity: "base" }) || nome(a,b);
      if (ordenacaoEstoque === "maior") return Number(b.estoque_atual ?? 0) - Number(a.estoque_atual ?? 0) || nome(a,b);
      if (ordenacaoEstoque === "menor") return Number(a.estoque_atual ?? 0) - Number(b.estoque_atual ?? 0) || nome(a,b);
      return nome(a,b);
    });
  }, [produtos, categoriaEstoque, ordenacaoEstoque]);

  async function ajustarEstoque(item: ItemCatalogo, operacao: "entrada" | "saida") {
    if (!podeMovimentarEstoque || !clinicaId || item.tipo !== "produto") return;
    const quantidade = Number((quantidadesEstoque[item.id] || "").replace(",", "."));
    if (!Number.isFinite(quantidade) || quantidade <= 0) return void toast.error("Informe uma quantidade maior que zero.");
    if (operacao === "saida" && quantidade > Number(item.estoque_atual ?? 0)) return void toast.error("Saída maior que o estoque disponível.");
    setSalvandoEstoque(item.id);
    try {
      const { error } = await (supabaseBanco as any).rpc("oricse_movimentar_estoque", {
        p_clinica_id: clinicaId,
        p_item_id: item.id,
        p_delta: operacao === "entrada" ? quantidade : -quantidade,
      });
      if (error) throw error;
      setQuantidadesEstoque(prev => ({ ...prev, [item.id]: "" }));
      await carregarDados(clinicaId);
      toast.success(operacao === "entrada" ? "Entrada registrada no estoque." : "Saída registrada no estoque.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao atualizar estoque.");
      await carregarDados(clinicaId);
    } finally {
      setSalvandoEstoque(null);
    }
  }

  async function carregarHistorico(clinica: string) {
    setCarregandoHistorico(true); setErroHistorico("");
    try {
      const [estoqueResult, caixaResult, vendasResult, itensVendaResult] = await Promise.all([
        (supabaseBanco as any).from("oricse_historico_estoque")
          .select("id,item_nome,tipo,quantidade,estoque_anterior,estoque_posterior,registrado_em")
          .eq("clinica_id",clinica).order("registrado_em",{ascending:false}).limit(1000),
        podeVerCaixa ? (supabaseBanco as any).from("oricse_caixa_lancamentos")
          .select("id,origem_tipo,origem_id,setor,tipo,status,descricao,valor_centavos,forma_pagamento,registrado_em")
          .eq("clinica_id",clinica).order("registrado_em",{ascending:false}).limit(1000)
          : Promise.resolve({data:[],error:null}),
        podeVerCaixa ? (supabaseBanco as any).from("oricse_vendas_expressas")
          .select("id,forma_pagamento,valor_centavos,registrada_em")
          .eq("clinica_id",clinica).order("registrada_em",{ascending:false}).limit(1000)
          : Promise.resolve({data:[],error:null}),
        podeVerCaixa ? (supabaseBanco as any).from("oricse_vendas_expressas_itens")
          .select("venda_id,nome_snapshot,quantidade").eq("clinica_id",clinica).limit(2000)
          : Promise.resolve({data:[],error:null}),
      ]);
      if (estoqueResult.error) throw estoqueResult.error;
      setHistoricoEstoque(estoqueResult.data || []);
      if (caixaResult.error) setErroHistorico("O Caixa não liberou a consulta dos dados financeiros para este usuário; o histórico de estoque permanece disponível.");
      setHistoricoCaixa(caixaResult.error ? [] : caixaResult.data || []);
      setHistoricoVendas(vendasResult.error ? [] : vendasResult.data || []);
      setHistoricoItensVenda(itensVendaResult.error ? [] : itensVendaResult.data || []);
    } catch (error) {
      setErroHistorico(error instanceof Error ? error.message : "Não foi possível consultar as movimentações.");
    } finally { setCarregandoHistorico(false); }
  }
  useEffect(() => {
    if (area === "estoque" && aba === "historico" && clinicaId && podeVerCatalogo) void carregarHistorico(clinicaId);
  }, [area, aba, clinicaId, podeVerCatalogo, podeVerCaixa]);

  const carregarDados = useCallback(async (clinica: string, aindaAtivo: () => boolean = () => true) => {
    const itensCarregados: ItemCatalogo[] = [];
    const tamanhoPagina = 500;
    for (let inicio = 0; aindaAtivo(); inicio += tamanhoPagina) {
      const { data, error } = await supabaseBanco.from("oricse_catalogo_itens").select("*")
        .eq("clinica_id", clinica).order("nome").order("id")
        .range(inicio, inicio + tamanhoPagina - 1);
      if (error) throw error;
      const pagina = (data || []) as ItemCatalogo[];
      itensCarregados.push(...pagina);
      if (pagina.length < tamanhoPagina) break;
    }
    if (!aindaAtivo()) return;
    setItens(itensCarregados);
    if (area !== "rh") return;

    const [regrasResult, vinculosResult, remuneracoesResult] = await Promise.all([
      supabase.from("oricse_regras_comissao").select("*").eq("clinica_id",clinica),
      supabase.from("clinica_usuarios").select("user_id,papel").eq("clinica_id",clinica).eq("ativo",true),
      supabase.from("oricse_remuneracao_funcionario").select("*").eq("clinica_id",clinica),
    ]);
    if (regrasResult.error) throw regrasResult.error;
    if (vinculosResult.error) throw vinculosResult.error;
    if (remuneracoesResult.error) throw remuneracoesResult.error;
    const vinculos = vinculosResult.data || [];
    const ids = vinculos.map((item)=>item.user_id);
    const {data: perfisResult,error: erroPerfis} = ids.length
      ? await supabase.from("app_users").select("user_id,username,email").in("user_id",ids)
      : {data: [],error:null};
    if (erroPerfis) throw erroPerfis;
    if (!aindaAtivo()) return;
    const papeis = new Map(vinculos.map(item=>[item.user_id,item.papel]));
    setRegras((regrasResult.data || []) as RegraComissao[]);
    setRemuneracoes((remuneracoesResult.data || []) as RemuneracaoFuncionario[]);
    setProfissionais((perfisResult || []).map((perfil:any)=>({
      user_id:perfil.user_id,
      nome:perfil.username ? `@${perfil.username}` : perfil.email || "Funcionário",
      papel:String(papeis.get(perfil.user_id) || ""),
    })).sort((a:ProfissionalClinica,b:ProfissionalClinica)=>a.nome.localeCompare(b.nome,"pt-BR")));
  }, [area]);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErroDados("");
    void carregarDados(clinicaId, () => ativo)
      .catch((error: unknown) => {
        if (ativo) {
          console.error("Falha ao carregar dados da clínica ativa:", error);
          setErroDados("Não foi possível carregar os dados da clínica ativa.");
        }
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [carregarDados, clinicaId, tentativa]);

  function iniciarCadastro(tipo: ItemForm["tipo"]) {
    if (!podeGerenciarCatalogo) return void toast.error("Seu usuário não pode gerenciar o catálogo.");
    setModal({ ...FORM_VAZIO, tipo });
  }

  function configurarConsultaPadrao() {
    if (!podeGerenciarCatalogo || consultaCadastrada) return;
    setModal({ ...FORM_VAZIO, ...SERVICO_CONSULTA_PADRAO, consultaPadrao: true });
  }

  async function salvarItem(event: FormEvent) {
    event.preventDefault();
    if (!podeGerenciarCatalogo) return void toast.error("Seu usuário não pode gerenciar o catálogo.");
    if (!modal || !clinicaId) return;
    const nome = modal.nome.trim();
    const convertido = modal.faixas_peso.map((faixa, indice): FaixaPrecoPeso => ({
      ateKg: faixa.ateKg.trim() ? Number(faixa.ateKg.replace(",", ".")) : null,
      valor: interpretarPrecoEditavel(faixa.valor),
      especie: faixa.especie || null,
      sexo: faixa.sexo || null,
    }));
    if (modal.tipo === "servico" && modal.preco_por_peso) {
      if (modal.faixas_peso.some(faixa => !faixa.valor.trim()) ||
        modal.faixas_peso.some(faixa => faixa.ateKg.trim() && Number(faixa.ateKg.replace(",", ".")) <= 0)) {
        return void toast.error("Informe um preço válido e, quando usar peso, um limite maior que zero.");
      }
      const erroFaixas = validarFaixasPeso(convertido);
      if (erroFaixas) return void toast.error(erroFaixas);
    }
    const valor = modal.tipo === "servico" && modal.preco_por_peso
      ? convertido[0].valor
      : Number(modal.valor.replace(/[^\d,]/g, "").replace(",", "."));
    const estoqueAtual = modal.tipo === "produto" && modal.estoque_atual !== "" ? Number(modal.estoque_atual.replace(",", ".")) : null;
    const estoqueMinimo = modal.tipo === "produto" && modal.estoque_minimo !== "" ? Number(modal.estoque_minimo.replace(",", ".")) : null;
    if (!nome) return void toast.error("Informe o nome.");
    if (modal.consultaPadrao && !modal.preco_por_peso && !modal.valor.trim()) {
      return void toast.error("Informe o preço da consulta.");
    }
    if (!Number.isFinite(valor) || valor < 0) return void toast.error("Informe um preço válido.");
    if ([estoqueAtual, estoqueMinimo].some((quantidade) => quantidade !== null && (!Number.isFinite(quantidade) || quantidade < 0))) {
      return void toast.error("Informe quantidades de estoque válidas.");
    }
    const payload = {
      clinica_id: clinicaId,
      tipo: modal.tipo,
      nome,
      categoria: modal.categoria.trim(),
      valor: Math.round(valor * 100) / 100,
      estoque_atual: estoqueAtual,
      estoque_minimo: estoqueMinimo,
      codigo_barras: modal.tipo === "produto" ? modal.codigo_barras.trim() || null : null,
      venda_por_peso: modal.tipo === "produto" && modal.venda_por_peso,
      faixas_peso: modal.tipo === "servico" && modal.preco_por_peso ? convertido : [],
      updated_at: new Date().toISOString(),
      ...(modal.id ? {} : { criado_por: usuarioId }),
    };
    const { error } = modal.id
      ? await (supabaseBanco as any).from("oricse_catalogo_itens").update(payload).eq("id", modal.id).eq("clinica_id", clinicaId)
      : await (supabaseBanco as any).from("oricse_catalogo_itens").insert(payload);
    if (error) return void toast.error(`Não foi possível salvar: ${error.message}`);
    setModal(null);
    try {
      await carregarDados(clinicaId);
    } catch (recarregarErro) {
      toast.error("Produto salvo, mas a lista não pôde ser atualizada. Recarregue a página.");
      return;
    }
    toast.success(modal.id ? "Item atualizado." : "Item cadastrado.");
  }

  async function agruparServicosExistentes() {
    if (!podeGerenciarCatalogo || !clinicaId || agrupando) return;
    if (nomeGrupo.trim().length < 3) return void toast.error("Dê um nome ao serviço agrupado.");
    const escolhidos = servicosParaAgrupar.map((selecionado,indice) => {
      const original = servicos.find(item=>item.id===selecionado.id);
      return {
        id:selecionado.id,
        ateKg:indice === servicosParaAgrupar.length-1 ? null : Number(selecionado.ateKg.replace(",",".")),
        valor:Number(original?.valor),
      };
    });
    const faixas = escolhidos.map(({ateKg,valor})=>({ateKg,valor}));
    if (servicosParaAgrupar.slice(0,-1).some(f=>!f.ateKg.trim()))
      return void toast.error("Informe o limite de peso de cada faixa.");
    const erro=validarFaixasPeso(faixas);
    if (erro) return void toast.error(erro);
    if (!window.confirm(
      "Criar o serviço \"" + nomeGrupo.trim() + "\" com " + faixas.length +
      " faixas? Os cadastros antigos ficarão arquivados, preservando o histórico. Confirme para prosseguir."
    )) return;
    setAgrupando(true);
    try {
      const { data, error } = await (supabaseBanco as any).rpc("oricse_agrupar_servicos_peso", {
        p_clinica:clinicaId, p_originais:escolhidos.map(x=>x.id),
        p_nome:nomeGrupo.trim(),p_faixas:faixas,
      });
      if (error || !data) throw new Error(error?.message || "Não foi possível agrupar os serviços.");
      await carregarDados(clinicaId);
      setAgruparAberto(false);
      setServicosParaAgrupar([]);
      setNomeGrupo("");
      toast.success("Serviço agrupado: preços antigos preservados e opções organizadas por peso.");
    } catch(e) {
      toast.error(e instanceof Error ? e.message : "Falha na conversão dos serviços.");
    } finally {
      setAgrupando(false);
    }
  }

  async function arquivarItem(item: ItemCatalogo): Promise<boolean> {
    if (!podeGerenciarCatalogo) { toast.error("Seu usuário não pode gerenciar o catálogo."); return false; }
    if (!clinicaId || !window.confirm(`Remover "${item.nome}" do catálogo?`)) return false;
    const { error } = await supabaseBanco.from("oricse_catalogo_itens").update({ ativo: false, updated_at: new Date().toISOString() }).eq("id", item.id).eq("clinica_id", clinicaId);
    if (error) { toast.error(`Não foi possível remover o item: ${error.message}`); return false; }
    await carregarDados(clinicaId);
    toast.success("Item removido do catálogo.");
    return true;
  }

  async function salvarRegra(event: FormEvent) {
    event.preventDefault();
    if (!podeGerenciarPagamentos) return void toast.error("Seu usuário não pode gerenciar comissões.");
    const percentual = Number(regraPercentual.replace(",", "."));
    if (!clinicaId) return;
    if (!Number.isFinite(percentual) || percentual < 0 || percentual > 100) return void toast.error("A comissão deve ficar entre 0% e 100%.");
    const itemId = regraItemId || null;
    const dias: (DiaSemana | null)[] = regraDia === "uteis" ? [1, 2, 3, 4, 5] : regraDia === "fim-de-semana" ? [6, 0] : regraDia === "" ? [null] : [Number(regraDia) as DiaSemana];
    const resultados = await Promise.all(dias.map((dia) => {
      const existente = regras.find((regra) => regra.item_id === itemId && regra.dia_semana === dia);
      const payload = {
        clinica_id: clinicaId,
        item_id: itemId,
        dia_semana: dia,
        percentual: Math.round(percentual * 100) / 100,
        updated_at: new Date().toISOString(),
        ...(existente ? {} : { criado_por: usuarioId }),
      };
      return existente
        ? supabase.from("oricse_regras_comissao").update(payload).eq("id", existente.id)
        : supabase.from("oricse_regras_comissao").insert(payload);
    }));
    const erroRegra = resultados.find((resultado) => resultado.error)?.error;
    if (erroRegra) {
      await carregarDados(clinicaId);
      return void toast.error(`Não foi possível salvar todas as regras: ${erroRegra.message}`);
    }
    setRegraPercentual("");
    await carregarDados(clinicaId);
    toast.success(dias.length > 1 ? "Regras de comissão salvas para os dias selecionados." : "Regra de comissão salva.");
  }

  async function excluirRegra(regra: RegraComissao) {
    if (!podeGerenciarPagamentos) return void toast.error("Seu usuário não pode gerenciar comissões.");
    if (!clinicaId) return;
    const { error } = await supabase.from("oricse_regras_comissao").delete().eq("id", regra.id).eq("clinica_id", clinicaId);
    if (error) return void toast.error(`Não foi possível remover a regra: ${error.message}`);
    await carregarDados(clinicaId);
  }

  async function salvarRemuneracao(event: FormEvent) {
    event.preventDefault();
    if (!podeGerenciarPagamentos) return void toast.error("Seu usuário não pode gerenciar remuneração.");
    const percentual = Number(percentualRemuneracao.replace(",", "."));
    if (!clinicaId || !funcionarioId || !servicoId) return void toast.error("Selecione o funcionário e o serviço.");
    if (!Number.isFinite(percentual) || percentual < 0 || percentual > 100) return void toast.error("O percentual deve ficar entre 0% e 100%.");
    const { error } = await supabase.from("oricse_remuneracao_funcionario").upsert({
      clinica_id: clinicaId,
      funcionario_id: funcionarioId,
      servico_id: servicoId,
      percentual: Math.round(percentual * 100) / 100,
      criado_por: usuarioId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "clinica_id,funcionario_id,servico_id" });
    if (error) return void toast.error(`Não foi possível salvar o percentual: ${error.message}`);
    setPercentualRemuneracao("");
    await carregarDados(clinicaId);
    toast.success("Percentual individual salvo.");
  }

  async function excluirRemuneracao(remuneracao: RemuneracaoFuncionario) {
    if (!podeGerenciarPagamentos) return void toast.error("Seu usuário não pode gerenciar remuneração.");
    if (!clinicaId) return;
    const { error } = await supabase.from("oricse_remuneracao_funcionario").delete().eq("id", remuneracao.id).eq("clinica_id", clinicaId);
    if (error) return void toast.error(`Não foi possível remover o percentual: ${error.message}`);
    await carregarDados(clinicaId);
  }

  const itemSelecionadoRegra = itens.find((item) => item.id === regraItemId);

  if (carregando) {
    return <p role="status" className="py-2 text-sm text-muted-foreground">Carregando os dados da clínica ativa…</p>;
  }

  if (erroDados) {
    return <p role="alert" className="py-2 text-sm text-destructive">
      {erroDados}{" "}
      <button type="button" className="underline" onClick={() => setTentativa((valor) => valor + 1)}>Tentar novamente</button>
    </p>;
  }

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">{clinicaNome || "Clínica ativa"}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{area === "rh" ? "Recursos humanos" : abasPermitidas.find(([id]) => id === aba)?.[1] || "Serviços, produtos e estoque"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{area === "rh"
            ? "Jornada, comissões e pagamentos da equipe, separados por atividade."
            : aba === "estoque" ? "Controle de entradas, saídas e quantidades de produtos."
              : aba === "historico" ? "Consulte o histórico de movimentações e vendas."
              : "Serviços e produtos com as ações permitidas para este usuário."}</p>
        </div>
      </header>

      {abasPermitidas.length === 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Seu usuário não possui permissões para esta área.</div>}

      {aba === "estoque" && (podeVerCatalogo || podeMovimentarEstoque) && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight">Estoque de produtos</h2>
              <p className="mt-1 text-sm text-muted-foreground">Controle entradas e saídas usando o mesmo cadastro da precificação.</p>
            </div>
            <span className="rounded-full border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground">{produtos.length} produtos</span>
          </div>
          {clinicaId && (
            <InventarioEstoque
              key={clinicaId}
              clinicaId={clinicaId}
              podeContar={podeMovimentarEstoque}
              aoContar={(aindaAtivo) => carregarDados(clinicaId, aindaAtivo)}
            />
          )}
          <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
            <label className="flex min-w-[190px] flex-1 flex-col gap-1 text-xs font-semibold">Ordenar por
              <select value={ordenacaoEstoque} onChange={e => setOrdenacaoEstoque(e.target.value as typeof ordenacaoEstoque)} className="h-10 rounded-lg border bg-background px-3 text-sm font-normal">
                <option value="categoria">Categoria (A–Z)</option>
                <option value="alfabetica">Ordem alfabética geral (A–Z)</option>
                <option value="maior">Quantidade: maior para menor</option>
                <option value="menor">Quantidade: menor para maior</option>
              </select>
            </label>
            <label className="flex min-w-[190px] flex-1 flex-col gap-1 text-xs font-semibold">Filtrar categoria
              <select value={categoriaEstoque} onChange={e => setCategoriaEstoque(e.target.value)} className="h-10 rounded-lg border bg-background px-3 text-sm font-normal">
                <option value="todas">Todas as categorias</option>
                {categoriasEstoque.map(categoria => <option key={categoria} value={categoria}>{categoria}</option>)}
              </select>
            </label>
            <span className="pb-2 text-xs text-muted-foreground">{produtosEstoque.length} produtos exibidos</span>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <div className="min-w-[690px] divide-y">
              {produtosEstoque.map(produto => (
                <div key={produto.id} className="grid grid-cols-[minmax(0,1fr)_80px_90px_90px_90px] items-center gap-2 px-3 py-2 hover:bg-muted/40">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold" title={produto.nome}>{produto.nome}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{produto.categoria || "Produto"}</p>
                  </div>
                  <div className="text-center">
                    <span className="text-base font-bold tabular-nums">{Number(produto.estoque_atual ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</span>
                    {produto.estoque_minimo != null && Number(produto.estoque_atual ?? 0) <= Number(produto.estoque_minimo) && <p className="text-[10px] text-amber-700">Baixo</p>}
                  </div>
                  {podeMovimentarEstoque ? (
                    <>
                      <input aria-label={`Quantidade de ${produto.nome}`} type="text" inputMode="decimal" placeholder="Qtd." value={quantidadesEstoque[produto.id] || ""} onChange={e => setQuantidadesEstoque(prev => ({ ...prev, [produto.id]: e.target.value.replace(/[^0-9,.]/g, "") }))} className="h-9 w-full rounded-lg border bg-background px-2 text-sm" />
                      <button type="button" disabled={salvandoEstoque !== null} onClick={() => ajustarEstoque(produto, "entrada")} className="h-9 rounded-lg bg-primary px-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">+ Entrada</button>
                      <button type="button" disabled={salvandoEstoque !== null} onClick={() => ajustarEstoque(produto, "saida")} className="h-9 rounded-lg border px-2 text-xs font-semibold disabled:opacity-50">− Saída</button>
                    </>
                  ) : <span className="col-span-3 text-right text-xs text-muted-foreground">Somente consulta</span>}
                </div>
              ))}
            </div>
          </div>
          {produtos.length === 0 && <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">Nenhum produto cadastrado.</p>}
        </section>
      )}

      {aba === "cadastro" && podeGerenciarCatalogo && (
        <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Catálogo da clínica</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">Adicionar produtos e serviços</h2>
            <p className="mt-2 text-sm text-muted-foreground">Cadastre os preços cobrados pela clínica.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <button type="button" onClick={() => iniciarCadastro("servico")} className="group flex flex-col items-start gap-3 rounded-2xl border bg-background p-6 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><Plus size={23} /></span>
              <span className="text-lg font-bold">Novo serviço</span>
              <span className="text-sm text-muted-foreground">Consultas, vacinas, procedimentos e outros serviços.</span>
              <span className="mt-auto text-sm font-semibold text-primary">Cadastrar serviço →</span>
            </button>
            <button type="button" onClick={() => iniciarCadastro("produto")} className="group flex flex-col items-start gap-3 rounded-2xl border bg-background p-6 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><Plus size={23} /></span>
              <span className="text-lg font-bold">Novo produto</span>
              <span className="text-sm text-muted-foreground">Medicamentos, acessórios e produtos.</span>
              <span className="mt-auto text-sm font-semibold text-primary">Cadastrar produto →</span>
            </button>
          </div>
        </section>
      )}

      {aba === "catalogo" && podeVerCatalogo && (
        <div className="space-y-3">
          <div className="grid gap-4 md:grid-cols-2">
          <CatalogoGrupo titulo="Serviços" descricao="Sem controle de estoque." icone="servico" itens={servicos} consultaPadraoId={consultaCadastrada?.id} mostrarConsultaPadrao={!carregando && !consultaCadastrada} aoConfigurarConsulta={podeGerenciarCatalogo ? configurarConsultaPadrao : undefined} podeEditar={podeGerenciarCatalogo} aoAdicionar={podeGerenciarCatalogo ? () => iniciarCadastro("servico") : undefined} aoEditar={(item) => setModal({
            id: item.id, tipo: item.tipo, nome: item.nome, categoria: item.categoria,
            valor: formatarValorExistente(item.valor), estoque_atual: "", estoque_minimo: "",
            codigo_barras: "", venda_por_peso: false,
            preco_por_peso: faixasValidas(item.faixas_peso).length > 0,
            faixas_peso: faixasValidas(item.faixas_peso).map(f => ({
              ateKg: f.ateKg === null ? "" : String(f.ateKg),
              valor: formatarValorExistente(f.valor),
              especie: f.especie || "",
              sexo: f.sexo || "",
            })),
          })} aoRemover={arquivarItem} />
          <CatalogoGrupo titulo="Produtos" descricao="Com preço e estoque atual." icone="produto" itens={produtos} podeEditar={podeGerenciarCatalogo} aoAdicionar={podeGerenciarCatalogo ? () => iniciarCadastro("produto") : undefined} aoEditar={(item) => setModal({ id: item.id, tipo: item.tipo, nome: item.nome, categoria: item.categoria, valor: formatarValorExistente(item.valor), estoque_atual: item.estoque_atual == null ? "" : String(item.estoque_atual), estoque_minimo: item.estoque_minimo == null ? "" : String(item.estoque_minimo), codigo_barras: item.codigo_barras || "", venda_por_peso: Boolean(item.venda_por_peso),
            preco_por_peso: false, faixas_peso: [] })} aoRemover={arquivarItem} />
          </div>
        </div>
      )}

      {aba === "historico" && podeVerCatalogo && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-bold">Histórico de operações</h2><p className="text-sm text-muted-foreground">Vendas, recebimentos, entradas e saídas de mercadorias. O registro detalhado dos saldos de estoque começa na ativação da auditoria.</p></div>
            <button type="button" onClick={() => void carregarHistorico(clinicaId)} disabled={carregandoHistorico} className="rounded-xl border bg-card px-4 py-2 text-sm font-semibold disabled:opacity-50">Atualizar histórico</button>
          </div>
          {!podeVerCaixa && <p className="rounded-xl border bg-muted/30 p-3 text-sm text-muted-foreground">As vendas e formas de pagamento são exibidas somente para usuários autorizados a consultar o Caixa. As movimentações de estoque permanecem disponíveis.</p>}
          {erroHistorico && <p role="alert" className="rounded-xl border border-destructive/40 p-3 text-sm text-destructive">{erroHistorico}</p>}
          {carregandoHistorico && <p className="text-sm text-muted-foreground">Carregando histórico…</p>}
          {!carregandoHistorico && <div className="space-y-2">
            {(() => {
              const vendasComCaixa = new Set(historicoCaixa.filter(m=>m.origem_tipo==="venda_expressa").map(m=>m.origem_id));
              const itensDaVenda = (id: string) => historicoItensVenda.filter(i=>i.venda_id===id)
                .map(i=>i.nome_snapshot+" ("+Number(i.quantidade).toLocaleString("pt-BR",{maximumFractionDigits:3})+" un.)").join(", ");
              const registros = [
                ...historicoEstoque.map(m=>({id:"mov-"+m.id,data:m.registrado_em,titulo:(m.tipo==="entrada"?"Entrada":"Saída")+" de mercadoria",
                  descricao:m.item_nome+" · "+Number(m.quantidade).toLocaleString("pt-BR",{maximumFractionDigits:3})+" un. · Saldo: "+Number(m.estoque_anterior).toLocaleString("pt-BR",{maximumFractionDigits:3})+" → "+Number(m.estoque_posterior).toLocaleString("pt-BR",{maximumFractionDigits:3}),
                  pagamento:"",valor:null as number|null,status:"Estoque"})),
                ...historicoCaixa.map(m=>({id:"caixa-"+m.id,data:m.registrado_em,
                  titulo:(m.tipo==="saida"?"Saída financeira":m.tipo==="entrada"?"Venda / Recebimento":"Movimento financeiro")+" · "+(m.setor||"Caixa"),
                  descricao:([m.descricao,m.origem_tipo==="venda_expressa"?itensDaVenda(m.origem_id):""].filter(Boolean).join(" · ") || "Operação do caixa"),
                  pagamento:m.forma_pagamento||"Não informado",valor:Number(m.valor_centavos)/100 as number|null,status:m.status||"Registrado"})),
                ...historicoVendas.filter(v=>!vendasComCaixa.has(v.id))
                  .map(v=>({id:"venda-"+v.id,data:v.registrada_em,titulo:"Venda Expressa",
                    descricao:itensDaVenda(v.id)||"Venda registrada",pagamento:v.forma_pagamento,
                    valor:Number(v.valor_centavos)/100 as number|null,status:"Registrada"})),
              ].sort((a,b)=>new Date(b.data).getTime()-new Date(a.data).getTime());
              return <>
                {registros.map(m=><article key={m.id} className="flex flex-wrap justify-between gap-3 rounded-xl border bg-card p-4">
                  <div className="min-w-0 flex-1"><h3 className="font-semibold">{m.titulo}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{m.descricao}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{new Date(m.data).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})} · {m.status}</p></div>
                  {m.valor !== null && <div className="text-right"><strong>{dinheiro(m.valor)}</strong>
                    <p className="text-xs text-muted-foreground">Forma: {m.pagamento}</p></div>}
                </article>)}
                {registros.length===0 && <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">Nenhuma operação encontrada nos registros disponíveis.</p>}
              </>;
            })()}
          </div>}
        </section>
      )}

      {aba === "comissoes" && podeVerPagamentos && (
        <section className="space-y-4">
          <div className="rounded-xl border bg-card p-4">
            <h2 className="font-bold">Comissões da equipe</h2>
            <p className="mt-1 text-xs text-muted-foreground">Defina as comissões gerais por serviço, produto e dia da semana.</p>
            {podeGerenciarPagamentos ? (
              <form onSubmit={salvarRegra} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_120px_auto]">
                <select value={regraItemId} onChange={(event) => setRegraItemId(event.target.value)} className="h-10 min-w-0 rounded-lg border bg-background px-2 text-sm">
                  <option value="">Todos os serviços e produtos</option>
                  {itens.filter((item) => item.ativo).map((item) => <option key={item.id} value={item.id}>{item.nome} · {item.tipo === "servico" ? "Serviço" : "Produto"}</option>)}
                </select>
                <select value={regraDia} onChange={(event) => setRegraDia(event.target.value)} className="h-10 rounded-lg border bg-background px-2 text-sm">
                  <option value="">Todos os dias</option>
                  <option value="uteis">Segunda a sexta</option>
                  <option value="fim-de-semana">Sábado e domingo</option>
                  {DIAS_SEMANA.map((dia) => <option key={dia.value} value={dia.value}>{dia.label}</option>)}
                </select>
                <label className="relative">
                  <input value={regraPercentual} onChange={(event) => setRegraPercentual(event.target.value)} type="number" min="0" max="100" step="0.01" placeholder="0" className="h-10 w-full rounded-lg border bg-background px-3 pr-8 text-sm" />
                  <span className="absolute right-3 top-2.5 text-sm text-muted-foreground">%</span>
                </label>
                <button type="submit" className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"><Plus size={15} /> Salvar</button>
              </form>
            ) : <p className="mt-2 text-sm text-muted-foreground">Você possui acesso somente para visualizar.</p>}
            {itemSelecionadoRegra && <p className="mt-2 text-xs text-muted-foreground">A regra será aplicada a “{itemSelecionadoRegra.nome}”.</p>}
          </div>
          <section className="overflow-hidden rounded-xl border bg-card">
            <div className="border-b px-4 py-3 text-sm font-bold">Regras cadastradas</div>
            {regras.length ? regras.map((regra) => {
              const item = itens.find((cadastro) => cadastro.id === regra.item_id);
              const dia = DIAS_SEMANA.find((opcao) => opcao.value === regra.dia_semana);
              return <div key={regra.id} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{item?.nome || "Todos os serviços e produtos"}{item && !item.ativo ? " · inativo" : ""}</p>
                  <p className="text-xs text-muted-foreground">{dia?.label || "Todos os dias"} · Comissão</p>
                </div>
                <strong className="text-sm text-primary">{regra.percentual}%</strong>
                {podeGerenciarPagamentos && <button type="button" onClick={() => excluirRegra(regra)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label="Remover regra"><Trash2 size={15} /></button>}
              </div>;
            }) : <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma regra. Sem regra configurada, a comissão é 0%.</p>}
          </section>
        </section>
      )}

      {aba === "pagamentos" && podeVerPagamentos && <PagamentoEquipe clinicaId={clinicaId} profissionais={profissionais} itens={itens} podeGerenciar={podeGerenciarPagamentos} />}

      {aba === "equipe" && podeVerPagamentos && (
        <section className="space-y-4">
          <div className="rounded-xl border bg-card p-4">
            <h2 className="font-bold">Comissões por colaborador</h2>
            <p className="mt-1 text-xs text-muted-foreground">Remuneração percentual por atendimento e funcionário.</p>
            {podeGerenciarPagamentos ? (
              <form onSubmit={salvarRemuneracao} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_110px_auto]">
                <select value={funcionarioId} onChange={(event) => setFuncionarioId(event.target.value)} className="h-10 min-w-0 rounded-lg border bg-background px-2 text-sm">
                  <option value="">Selecione o funcionário</option>
                  {profissionais.map((profissional) => <option key={profissional.user_id} value={profissional.user_id}>{profissional.nome}</option>)}
                </select>
                <select value={servicoId} onChange={(event) => setServicoId(event.target.value)} className="h-10 min-w-0 rounded-lg border bg-background px-2 text-sm">
                  <option value="">Selecione o serviço</option>
                  {servicos.map((servico) => <option key={servico.id} value={servico.id}>{servico.nome}</option>)}
                </select>
                <label className="relative">
                  <input value={percentualRemuneracao} onChange={(event) => setPercentualRemuneracao(event.target.value)} type="number" min="0" max="100" step="0.01" placeholder="0" className="h-10 w-full rounded-lg border bg-background px-3 pr-8 text-sm" />
                  <span className="absolute right-3 top-2.5 text-sm text-muted-foreground">%</span>
                </label>
                <button type="submit" className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"><Plus size={15} /> Salvar</button>
              </form>
            ) : <p className="mt-2 text-sm text-muted-foreground">Você possui acesso somente para visualizar.</p>}
          </div>
          <section className="overflow-hidden rounded-xl border bg-card">
            <div className="border-b px-4 py-3 text-sm font-bold">Valores por funcionário</div>
            {remuneracoes.length ? remuneracoes.map((valor) => {
              const profissional = profissionais.find((pessoa) => pessoa.user_id === valor.funcionario_id);
              const servico = itens.find((item) => item.id === valor.servico_id);
              return <div key={valor.id} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{profissional?.nome || "Funcionário"}</p>
                  <p className="text-xs text-muted-foreground">{servico?.nome || "Serviço"}</p>
                </div>
                <div className="text-right">
                  <strong className="text-sm text-primary">{valor.percentual}%</strong>
                  {servico && <p className="text-[11px] text-muted-foreground">{dinheiro((servico.valor * valor.percentual) / 100)} por atendimento</p>}
                </div>
                {podeGerenciarPagamentos && <button type="button" onClick={() => excluirRemuneracao(valor)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label="Remover percentual"><Trash2 size={15} /></button>}
              </div>;
            }) : <p className="p-6 text-center text-sm text-muted-foreground">{profissionais.length ? "Nenhum percentual individual cadastrado." : "Nenhum funcionário disponível."}</p>}
          </section>
        </section>
      )}

      {agruparAberto && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
        onMouseDown={e=>{if(e.target===e.currentTarget && !agrupando)setAgruparAberto(false);}}>
        <section role="dialog" aria-modal="true" aria-label="Agrupar serviços existentes por peso"
          className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border bg-card p-5 shadow-xl">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black">Agrupar serviços existentes</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Escolha os serviços na ordem das faixas, informe os limites e confirme.
                O histórico de valores e comissões anteriores será preservado.
              </p>
            </div>
            <button type="button" disabled={agrupando} onClick={()=>setAgruparAberto(false)}
              aria-label="Fechar agrupamento" className="rounded-lg border p-2"><X size={18}/></button>
          </div>
          <label className="mt-4 block text-sm font-semibold">Nome do novo serviço
            <input value={nomeGrupo} onChange={e=>setNomeGrupo(e.target.value)} maxLength={120}
              placeholder="Ex.: Eutanásia" className="mt-1 min-h-11 w-full rounded-xl border bg-background px-3 font-normal"/>
          </label>
          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-primary">
            1. Selecione os serviços antigos
          </p>
          <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border p-2">
            {servicos.filter(item=>faixasValidas(item.faixas_peso).length===0).map(item=><label key={item.id}
              className="flex min-h-10 cursor-pointer items-center justify-between gap-2 border-b p-2 text-sm last:border-0">
              <span className="flex items-center gap-2">
                <input type="checkbox" checked={servicosParaAgrupar.some(v=>v.id===item.id)}
                  onChange={e=>{
                    setServicosParaAgrupar(atuais=>e.target.checked
                      ? [...atuais,{id:item.id,ateKg:""}]
                      : atuais.filter(v=>v.id!==item.id));
                    if(e.target.checked && !nomeGrupo.trim()){
                      setNomeGrupo(item.nome.replace(/\s*(?:[-–]|at[eé]|acima|de\s+[0-9])[\s\S]*$/i,"").trim() || item.nome);
                    }
                  }} />
                {item.nome}
              </span>
              <strong className="whitespace-nowrap">{dinheiro(item.valor)}</strong>
            </label>)}
          </div>
          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-primary">
            2. Confira a ordem e indique os pesos
          </p>
          <div className="mt-2 space-y-2">
            {servicosParaAgrupar.map((entrada,indice)=>{
              const original=servicos.find(x=>x.id===entrada.id);
              return <div key={entrada.id} className="grid grid-cols-[minmax(0,1fr)_105px_auto] items-center gap-2 rounded-xl border p-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">{original?.nome}</p>
                  <p className="text-xs text-primary">{dinheiro(Number(original?.valor||0))}</p>
                </div>
                {indice===servicosParaAgrupar.length-1
                  ? <span className="text-xs font-semibold">Sem limite superior</span>
                  : <label className="text-xs font-semibold">Até (kg)
                    <input inputMode="decimal" placeholder="Ex.: 10" value={entrada.ateKg}
                      onChange={e=>setServicosParaAgrupar(rows=>rows.map((v,i)=>i===indice?{...v,ateKg:e.target.value}:v))}
                      className="mt-1 min-h-9 w-full rounded-lg border bg-background px-2 font-normal"/>
                  </label>}
                <div className="flex flex-col gap-1">
                  <button type="button" disabled={indice===0} title="Mover para cima"
                    onClick={()=>setServicosParaAgrupar(rows=>{const nova=[...rows];[nova[indice-1],nova[indice]]=[nova[indice],nova[indice-1]];return nova;})}
                    className="rounded-md border p-1 disabled:opacity-30"><ArrowUp size={15}/></button>
                  <button type="button" disabled={indice===servicosParaAgrupar.length-1} title="Mover para baixo"
                    onClick={()=>setServicosParaAgrupar(rows=>{const nova=[...rows];[nova[indice],nova[indice+1]]=[nova[indice+1],nova[indice]];return nova;})}
                    className="rounded-md border p-1 disabled:opacity-30"><ArrowDown size={15}/></button>
                </div>
              </div>;
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            A última linha valerá para pesos acima do limite anterior. Confira se o preço faz sentido nessa faixa.
            Só os serviços selecionados serão arquivados, sem apagar as cobranças existentes.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" disabled={agrupando} onClick={()=>setAgruparAberto(false)}
              className="min-h-11 rounded-xl border px-4 font-semibold">Cancelar</button>
            <button type="button" disabled={agrupando || servicosParaAgrupar.length<2}
              onClick={()=>void agruparServicosExistentes()}
              className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40">
              {agrupando?"Agrupando...":"Revisar e criar agrupamento"}
            </button>
          </div>
        </section>
      </div>}

      {modal && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-black/60 p-2 sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <form role="dialog" aria-modal="true" aria-label={(modal.id ? "Editar" : "Novo") + (modal.tipo === "servico" ? " serviço" : " produto")}
            onSubmit={salvarItem} onKeyDown={(event) => {
              if (event.key === "Escape") { event.stopPropagation(); setModal(null); }
            }}
            className="flex h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl sm:h-[calc(100dvh-2rem)]">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-background px-4 py-4 sm:px-6">
              <div>
                <h2 className="text-lg font-black">{modal.id ? "Editar" : "Novo"} {modal.tipo === "servico" ? "serviço" : "produto"}</h2>
                <p className="text-xs text-muted-foreground">Altere os campos e salve as mudanças.</p>
              </div>
              <button type="button" onClick={() => setModal(null)} aria-label="Fechar" className="min-h-11 min-w-11 rounded-xl border p-2"><X size={18} /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
              <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold sm:col-span-2">Nome
                <input autoFocus={!modal.consultaPadrao} readOnly={modal.consultaPadrao} maxLength={120} required value={modal.nome} onChange={(event) => setModal({ ...modal, nome: event.target.value })} placeholder={modal.tipo === "servico" ? "Ex.: Consulta" : "Ex.: Vacina V10"} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal" />
              </label>
              <label className="text-xs font-semibold">Categoria
                <select value={modal.categoria} onChange={(event) => setModal({ ...modal, categoria: event.target.value })} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal">
                  <option value="">Selecione uma categoria</option>
                  {[...new Set([...(modal.tipo === "servico" ? CATEGORIAS_SERVICOS : CATEGORIAS_PRODUTOS), ...(modal.categoria ? [modal.categoria] : [])])].map(categoria => <option key={categoria} value={categoria}>{categoria}</option>)}
                </select>
              </label>
              {!modal.preco_por_peso && <label className="text-xs font-semibold">Preço
                <input autoFocus={modal.consultaPadrao} required type="text" inputMode="numeric" value={modal.valor} onChange={(event) => setModal({ ...modal, valor: modal.consultaPadrao && !/\d/.test(event.target.value) ? "" : formatarCentavos(event.target.value) })} onFocus={(event) => event.currentTarget.select()} placeholder="R$ 0,00" aria-label="Preço em reais, digitado em centavos" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal tabular-nums" />
              </label>}
              {modal.tipo === "servico" && <div className="sm:col-span-2 rounded-xl border bg-secondary/10 p-3">
                <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
                  <input type="checkbox" checked={modal.preco_por_peso}
                    onChange={e => setModal({
                      ...modal,
                      preco_por_peso: e.target.checked,
                      faixas_peso: e.target.checked
                        ? modal.faixas_peso.length ? modal.faixas_peso :
                          [{ ateKg:"", valor:"", especie:"", sexo:"" }]
                        : [],
                    })}
                    className="size-5 accent-primary"/>
                  Definir preços conforme o perfil do animal
                </label>
                {modal.preco_por_peso && <div className="mt-3 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Cadastre preços por espécie e sexo. O peso é opcional e só é usado quando você
                    preencher o limite em kg. A cobrança sempre exige aprovação na comanda.
                  </p>
                  {modal.faixas_peso.map((faixa, indice) => <div key={indice} className="grid min-w-0 grid-cols-1 items-end gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
                    <label className="text-xs font-semibold">Espécie
                      <select value={faixa.especie} onChange={e=>setModal({...modal,faixas_peso:modal.faixas_peso.map((v,i)=>i===indice?{...v,especie:e.target.value as typeof v.especie}:v)})}
                        className="mt-1 min-h-11 w-full min-w-0 rounded-lg border bg-background px-3 font-normal"><option value="">Todos</option><option>Cão</option><option>Gato</option></select>
                    </label>
                    <label className="text-xs font-semibold">Sexo
                      <select value={faixa.sexo} onChange={e=>setModal({...modal,faixas_peso:modal.faixas_peso.map((v,i)=>i===indice?{...v,sexo:e.target.value as typeof v.sexo}:v)})}
                        className="mt-1 min-h-11 w-full min-w-0 rounded-lg border bg-background px-3 font-normal"><option value="">Todos</option><option>Macho</option><option>Fêmea</option></select>
                    </label>
                    <label className="text-xs font-semibold">
                        Até (kg, opcional)
                        <input type="text" inputMode="decimal" value={faixa.ateKg}
                          onChange={e=>setModal({...modal,faixas_peso:modal.faixas_peso.map((v,i)=>i===indice?{...v,ateKg:e.target.value}:v)})}
                          placeholder="Sem limite" className="mt-1 min-h-11 w-full min-w-0 rounded-lg border bg-background px-3 font-normal"/>
                      </label>
                    <label className="text-xs font-semibold">
                      Preço (R$)
                      <input type="text" inputMode="decimal" value={faixa.valor}
                        onFocus={e=>e.currentTarget.select()}
                        onChange={e=>setModal({...modal,faixas_peso:modal.faixas_peso.map((v,i)=>i===indice?{...v,valor:e.target.value}:v)})}
                        onBlur={e=>{
                          const valor = interpretarPrecoEditavel(e.target.value);
                          if (Number.isFinite(valor) && valor >= 0) {
                            setModal(atual=>atual?{...atual,faixas_peso:atual.faixas_peso.map((v,i)=>i===indice?{...v,valor:formatarValorExistente(valor)}:v)}:atual);
                          }
                        }}
                        placeholder="Ex.: 280,00" className="mt-1 min-h-11 w-full min-w-0 rounded-lg border bg-background px-3 font-normal tabular-nums"/>
                    </label>
                    <button type="button" title="Retirar faixa" aria-label={"Retirar faixa " + (indice+1)}
                      disabled={modal.faixas_peso.length<=1}
                      onClick={()=>setModal({...modal,faixas_peso:modal.faixas_peso.filter((_,i)=>i!==indice)})}
                      className="min-h-10 rounded-lg border px-2 disabled:opacity-30"><Trash2 size={15}/></button>
                  </div>)}
                  <button type="button" disabled={modal.faixas_peso.length>=20}
                    onClick={()=>setModal({...modal,faixas_peso:[...modal.faixas_peso,{ateKg:"",valor:"",especie:"",sexo:""}]})}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-bold">
                    <Plus size={15}/> Adicionar preço
                  </button>
                  <p className="text-xs text-muted-foreground">
                    Os valores ficam em um único cadastro. Nenhuma cobrança é gerada nesta tela.
                  </p>
                </div>}
              </div>}
              {modal.tipo === "produto" && (
                <>
                  <label className="flex items-center gap-3 rounded-lg border bg-secondary/30 p-3 text-xs font-semibold sm:col-span-2">
                    <input type="checkbox" checked={modal.venda_por_peso} onChange={event=>setModal({...modal,venda_por_peso:event.target.checked})} className="h-5 w-5 accent-primary"/>
                    <span>Vender por peso (kg) — aceita quantidades como 0,250 e 1,500. Desmarcado: apenas unidades inteiras.</span>
                  </label>
                  <div className="sm:col-span-2">
                    <label htmlFor="codigo-barras-cadastro" className="text-xs font-semibold">Código de barras (EAN, UPC ou código interno)</label>
                    <div className="flex min-w-0 items-center gap-2">
                      <input id="codigo-barras-cadastro" value={modal.codigo_barras} maxLength={80}
                        onChange={event=>setModal({...modal,codigo_barras:event.target.value})}
                        placeholder="Digite, use leitor USB ou câmera"
                        className="mt-1 h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm font-normal"/>
                      <LeitorCodigoBarrasCamera onCodigoLido={codigo=>setModal(atual=>atual?{...atual,codigo_barras:codigo}:atual)}/>
                    </div>
                    <p className="mt-1 text-xs font-normal text-muted-foreground">A câmera preenche somente o código; confira os dados antes de salvar.</p>
                  </div>
                  <label className="text-xs font-semibold">Estoque atual
                    <input min="0" step="0.001" type="number" disabled={!podeMovimentarEstoque} value={modal.estoque_atual} onChange={(event) => setModal({ ...modal, estoque_atual: event.target.value })} placeholder={podeMovimentarEstoque ? "Opcional" : "Sem permissão"} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal disabled:opacity-60" />
                  </label>
                  <label className="text-xs font-semibold">Estoque mínimo
                    <input min="0" step="0.001" type="number" value={modal.estoque_minimo} onChange={(event) => setModal({ ...modal, estoque_minimo: event.target.value })} placeholder="Opcional" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal" />
                  </label>
                </>
              )}
              </div>
            </div>
            <div className="shrink-0 border-t bg-background px-4 py-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {modal.id && <button type="button" onClick={() => {
                  const item = itens.find((cadastrado) => cadastrado.id === modal.id);
                  if (item) void arquivarItem(item).then((removido) => { if (removido) setModal(null); });
                }} disabled={!podeGerenciarCatalogo}
                  className="min-h-11 rounded-xl border border-destructive/40 px-4 text-sm font-bold text-destructive disabled:opacity-50">
                  Excluir {modal.tipo === "servico" ? "serviço" : "produto"}
                </button>}
                <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setModal(null)}
                  className="min-h-11 rounded-xl border px-4 text-sm font-semibold">Cancelar</button>
                <button type="submit" disabled={!podeGerenciarCatalogo}
                  className="min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">
                  Salvar {modal.tipo === "servico" ? "serviço" : "produto"}
                </button>
                </div>
              </div>
            </div>
          </form>
        </div>,
        document.body
      )}
    </>
  );
}

function CatalogoGrupo({ titulo, descricao, icone, itens, consultaPadraoId, mostrarConsultaPadrao, aoConfigurarConsulta, podeEditar, aoAdicionar, aoEditar, aoRemover }: {
  titulo: string;
  descricao: string;
  icone: "servico" | "produto";
  itens: ItemCatalogo[];
  consultaPadraoId?: string;
  mostrarConsultaPadrao?: boolean;
  aoConfigurarConsulta?: () => void;
  podeEditar: boolean;
  aoAdicionar?: () => void;
  aoEditar: (item: ItemCatalogo) => void;
  aoRemover: (item: ItemCatalogo) => void;
}) {
  const Icon = icone === "servico" ? Wrench : PackagePlus;
  return (
    <section className="rounded-xl border bg-card p-3">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="rounded-lg bg-primary/10 p-2 text-primary"><Icon size={18} /></span>
        <div className="min-w-0"><h2 className="text-sm font-bold">{titulo}</h2><p className="text-[11px] text-muted-foreground">{descricao}</p></div>
      </div>
      {aoAdicionar && (
        <button
          type="button"
          onClick={aoAdicionar}
          className={`mb-3 inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${icone === "produto" ? "bg-primary text-primary-foreground" : "bg-[#692b40] text-white"}`}
        >
          <Plus size={17} /> Adicionar {icone === "produto" ? "produto" : "serviço"}
        </button>
      )}
      <div className="space-y-2">
        {mostrarConsultaPadrao && (
          <article className="flex min-h-[58px] flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{SERVICO_CONSULTA_PADRAO.nome}</p>
              <p className="text-[11px] text-muted-foreground">Serviço padrão da comanda · preço a definir</p>
            </div>
            {aoConfigurarConsulta && <button type="button" onClick={aoConfigurarConsulta}
              className="min-h-9 rounded-lg border px-3 text-xs font-semibold text-primary hover:bg-muted">
              Definir preço da consulta
            </button>}
          </article>
        )}
        {itens.length ? itens.map((item) => (
          <article key={item.id} className="flex min-h-[58px] items-center gap-2 rounded-lg border px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{item.nome}</p>
              {item.id === consultaPadraoId && <p className="text-[11px] font-semibold text-primary">Preço automático da comanda</p>}
              <p className="truncate text-[11px] text-muted-foreground">{item.categoria || (item.tipo === "produto" ? `Estoque: ${item.estoque_atual ?? "—"}` : "Serviço")}{item.tipo === "produto" && item.categoria ? ` · Estoque: ${item.estoque_atual ?? "—"}` : ""}
                {item.tipo === "servico" && faixasValidas(item.faixas_peso).length > 0 &&
                  <span className="ml-1 text-primary"> · Preço por paciente: {agruparFaixasPorCondicao(item.faixas_peso).length} {agruparFaixasPorCondicao(item.faixas_peso).length === 1 ? "grupo" : "grupos"}</span>}</p>
              {item.tipo === "servico" && faixasValidas(item.faixas_peso).length > 0 &&
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer font-bold text-primary">Ver tabela de preços</summary>
                  <div className="mt-2 space-y-2 rounded-xl bg-muted/30 p-2">
                    {agruparFaixasPorCondicao(item.faixas_peso).map((grupo) =>
                      <div key={grupo.rotulo} className="overflow-hidden rounded-lg border bg-background">
                        <p className="bg-primary/10 px-2 py-1.5 font-bold text-primary">{grupo.rotulo}</p>
                        {grupo.faixas.map((faixa, indice) =>
                          <div key={indice} className="flex justify-between gap-2 border-t px-2 py-1.5 first:border-t-0">
                            <span>{tituloFaixa(grupo.faixas, indice)}</span><strong>{dinheiro(faixa.valor)}</strong>
                          </div>)}
                      </div>)}
                  </div>
                </details>}
            </div>
            <strong className="whitespace-nowrap text-sm text-primary">
              {faixasValidas(item.faixas_peso).length ? "A partir de " : ""}{dinheiro(
                faixasValidas(item.faixas_peso).length
                  ? Math.min(...faixasValidas(item.faixas_peso).map(f=>f.valor)) : item.valor)}
            </strong>
            {podeEditar && <div className="flex">
              <button type="button" onClick={() => aoEditar(item)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label={`Editar ${item.nome}`}><Pencil size={14} /></button>
              <button type="button" onClick={() => aoRemover(item)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label={`Remover ${item.nome}`}><Trash2 size={14} /></button>
            </div>}
          </article>
        )) : !mostrarConsultaPadrao && <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">Nenhum {icone === "servico" ? "serviço" : "produto"} cadastrado.</div>}
      </div>
    </section>
  );
}

type PagamentoLancamento = {
  id: string; clinica_id: string; funcionario_id: string;
  tipo: "plantao" | "comissao" | "debito"; data: string;
  descricao: string; valor: number; quantidade: number;
  catalogo_item_id: string | null; hora_inicio: string | null; hora_fim: string | null;
};
function mesAtualPagamento() {
  const partes = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts();
  return `${partes.find(p => p.type === "year")?.value}-${partes.find(p => p.type === "month")?.value}`;
}
function PagamentoEquipe({ clinicaId, profissionais, itens, podeGerenciar }: {clinicaId: string; profissionais: ProfissionalClinica[]; itens: ItemCatalogo[]; podeGerenciar: boolean}) {
  const [mes, setMes] = useState(mesAtualPagamento);
  const [funcionario, setFuncionario] = useState("");
  const [lancamentos, setLancamentos] = useState<PagamentoLancamento[]>([]);
  const [jornadas, setJornadas] = useState<any[]>([]);
  const [configuracoes, setConfiguracoes] = useState<any[]>([]);
  const [modalidade, setModalidade] = useState<"hora"|"diaria">("hora");
  const [valorJornada, setValorJornada] = useState("");
  const [tipo, setTipo] = useState<PagamentoLancamento["tipo"]>("plantao");
  const [data, setData] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [itemId, setItemId] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [salvando, setSalvando] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const veterinarios = profissionais.filter(p => ["rt","veterinario","vet","medico_veterinario","admin_clinica"].includes(p.papel.toLowerCase()));
  const funcionarioAtual = veterinarios.find(p => p.user_id === funcionario);
  const item = itens.find(i => i.id === itemId);
  const moeda = (v: number) => dinheiro(v);

  useEffect(() => {
    if (!veterinarios.some(p => p.user_id === funcionario)) setFuncionario(veterinarios[0]?.user_id || "");
  }, [profissionais, funcionario, veterinarios]);

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      if (!clinicaId) return;
      setCarregando(true);
      const [ano, mesNumero] = mes.split("-").map(Number);
      const proximo = new Date(Date.UTC(ano,mesNumero,1)).toISOString().slice(0,10);
      const { data: registros, error } = await (supabase as any).from("oricse_pagamento_lancamentos").select("*").eq("clinica_id",clinicaId).gte("data",mes+"-01").lt("data",proximo).order("data",{ascending:true}).order("created_at",{ascending:true});
      const [jornadasResult, configsResult] = await Promise.all([
        (supabase as any).from("oricse_jornada_registros").select("*").eq("clinica_id",clinicaId).gte("data",mes+"-01").lt("data",proximo).order("data"),
        (supabase as any).from("oricse_jornada_config").select("*").eq("clinica_id",clinicaId),
      ]);
      if (ativo) {
        if (!jornadasResult.error) setJornadas(jornadasResult.data || []);
        if (!configsResult.error) setConfiguracoes(configsResult.data || []);
        if (error) toast.error("Não foi possível carregar pagamentos: "+error.message);
        else setLancamentos((registros || []) as PagamentoLancamento[]);
        setCarregando(false);
      }
    }
    void carregar();
    return () => { ativo=false; };
  },[clinicaId,mes]);

  const selecionados = lancamentos.filter(l=>l.clinica_id===clinicaId && l.funcionario_id===funcionario && l.data.startsWith(mes+"-"));
  const soma = (t: PagamentoLancamento["tipo"]) => selecionados.filter(l=>l.tipo===t).reduce((a,l)=>a+Number(l.valor),0);
  const registrosJornada = jornadas.filter(j=>j.funcionario_id===funcionario);
  const horasTrabalhadas = registrosJornada.filter(j=>j.modalidade==="hora").reduce((acc,j)=>acc+Number(j.segundos_trabalhados||0)+(j.estado==="ativa"&&j.ultimo_inicio_em?Math.max(0,(Date.now()-new Date(j.ultimo_inicio_em).getTime())/1000):0),0)/3600;
  const valorAutomatico = registrosJornada.reduce((acc,j)=>acc+(j.modalidade==="diaria" ? Number(j.valor_unitario) : (Number(j.segundos_trabalhados||0)+(j.estado==="ativa"&&j.ultimo_inicio_em?Math.max(0,(Date.now()-new Date(j.ultimo_inicio_em).getTime())/1000):0))/3600*Number(j.valor_unitario)),0);
  const plantao = soma("plantao")+valorAutomatico, comissao=soma("comissao"), debito=soma("debito");
  const configuracaoAtual = configuracoes.find(c=>c.funcionario_id===funcionario);

  useEffect(() => {
    if(configuracaoAtual){setModalidade(configuracaoAtual.modalidade);setValorJornada(String(configuracaoAtual.valor_unitario));}
    else{setModalidade("hora");setValorJornada("");}
  },[funcionario,configuracaoAtual]);

  async function salvarConfiguracao() {
    if (!podeGerenciar) return toast.error("Seu usuário não pode alterar regras de pagamento.");
    const valor=Number(valorJornada.replace(",","."));
    if(!funcionario||!Number.isFinite(valor)||valor<0)return toast.error("Informe um valor válido.");
    const {data,error}=await (supabase as any).from("oricse_jornada_config").upsert({clinica_id:clinicaId,funcionario_id:funcionario,modalidade,valor_unitario:valor},{onConflict:"clinica_id,funcionario_id"}).select("*").single();
    if(error)return toast.error(error.message);
    setConfiguracoes(prev=>[...prev.filter(c=>c.funcionario_id!==funcionario),data]);
    toast.success("Regra de pagamento salva.");
  }

  const fechado = mes < mesAtualPagamento();

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    if (!podeGerenciar) return toast.error("Seu usuário não pode adicionar lançamentos.");
    if (!funcionario || !clinicaId || fechado || !data.startsWith(mes)) return toast.error("Selecione um funcionário e uma data no mês atual.");
    const qtd = Number(quantidade.replace(",","."));
    const v = tipo === "debito" ? Number(item?.valor || 0)*qtd : Number(valor.replace(",","."));
    if (!(v>0) || (tipo==="debito" && (!item || !(qtd>0)))) return toast.error("Informe um valor e quantidade válidos.");
    setSalvando(true);
    const payload = {
      clinica_id:clinicaId, funcionario_id:funcionario, tipo, data,
      descricao: tipo==="debito" ? item!.nome : descricao.trim() || (tipo==="plantao"?"Plantão":"Comissão"),
      valor:Math.round(v*100)/100, quantidade:tipo==="debito"?qtd:1,
      catalogo_item_id:tipo==="debito"?itemId:null,
      hora_inicio:tipo==="plantao"&&inicio?inicio:null, hora_fim:tipo==="plantao"&&fim?fim:null,
    };
    const { data: registro,error }=await (supabase as any).from("oricse_pagamento_lancamentos").insert(payload).select("*").single();
    setSalvando(false);
    if(error) return toast.error(error.message);
    setLancamentos(prev=>[...prev,registro as PagamentoLancamento].sort((a,b)=>a.data.localeCompare(b.data)));
    setDescricao("");setValor("");setItemId("");setQuantidade("1");
    toast.success("Lançamento registrado.");
  }

  async function excluir(id:string) {
    if (!podeGerenciar) return toast.error("Seu usuário não pode excluir lançamentos.");
    if(fechado) return;
    const {error}=await (supabase as any).from("oricse_pagamento_lancamentos").delete().eq("id",id).eq("clinica_id",clinicaId);
    if(error) return toast.error(error.message);
    setLancamentos(prev=>prev.filter(l=>l.id!==id));
    toast.success("Lançamento excluído.");
  }

  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-xl font-bold">Jornada e pagamentos da equipe</h2><p className="text-sm text-muted-foreground">{podeGerenciar ? "Visualização e gestão liberadas para este usuário." : "Acesso somente para visualização."}</p></div>
      <label className="text-xs font-semibold">Competência<input type="month" value={mes} max={mesAtualPagamento()} onChange={e=>{ if (/^\d{4}-\d{2}$/.test(e.target.value)) setMes(e.target.value); }} className="mt-1 block h-10 rounded-lg border bg-background px-3 text-sm" /></label>
    </div>
    <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
      <label className="min-w-[220px] flex-1 text-xs font-semibold">Veterinário
        <select value={funcionario} onChange={e=>setFuncionario(e.target.value)} className="mt-1 h-11 w-full rounded-lg border bg-background px-3 text-sm">{veterinarios.map(p=><option key={p.user_id} value={p.user_id}>{p.nome}</option>)}</select>
      </label>
      <span className="rounded-full bg-muted px-3 py-2 text-xs font-semibold">{fechado?"Mês encerrado":"Mês em andamento"}</span>
    </div>
    {!veterinarios.length && <p className="rounded-xl border p-5 text-sm">Nenhum veterinário cadastrado nesta clínica.</p>}
    {funcionarioAtual && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {([["Plantões",plantao],["Comissões",comissao],["Débitos",-debito],["Total a pagar",plantao+comissao-debito]] as const).map(([titulo,v])=> <div key={titulo} className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{titulo}</p><p className="mt-2 text-xl font-bold tabular-nums">{moeda(v)}</p></div>)}
      </div>
      <ExtratoComissao key={`${clinicaId}:${funcionario}:${mes}`} clinicaId={clinicaId} funcionarioId={funcionario} mes={mes} podeFechar={podeGerenciar} mesEncerrado={fechado} carregando={carregando} linhas={selecionados.filter(l=>l.tipo==="comissao").map(l=>({id:l.id,data:l.data,descricao:l.descricao,centavos:Math.round(Number(l.valor)*100)}))}/>
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <h3 className="font-bold">Regra de jornada · {funcionarioAtual.nome}</h3>
        {podeGerenciar ? <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold">Forma de pagamento
            <select value={modalidade} onChange={e=>setModalidade(e.target.value as "hora"|"diaria")} className="mt-1 block h-10 rounded-lg border bg-background px-3 text-sm"><option value="hora">Por hora trabalhada</option><option value="diaria">Por diária (check-in)</option></select>
          </label>
          <label className="text-xs font-semibold">Valor por {modalidade==="hora"?"hora":"diária"} (R$)
            <input type="number" min="0" step="0.01" value={valorJornada} onChange={e=>setValorJornada(e.target.value)} className="mt-1 block h-10 w-36 rounded-lg border bg-background px-3 text-sm"/>
          </label>
          <button type="button" onClick={salvarConfiguracao} className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Salvar regra</button>
          <Link to="/minha-atividade" className="rounded-lg border px-4 py-2 text-sm font-semibold">Abrir painel de atividade</Link>
        </div> : <p className="text-sm text-muted-foreground">{configuracaoAtual ? `${configuracaoAtual.modalidade === "hora" ? "Por hora" : "Por diária"} · ${moeda(Number(configuracaoAtual.valor_unitario))}` : "Nenhuma regra configurada."}</p>}
      </div>
      <div className="rounded-xl border bg-card p-4 space-y-2">
        <h3 className="font-bold">Jornadas registradas · dia a dia</h3>
        <p className="text-sm text-muted-foreground">{registrosJornada.filter(j=>j.modalidade==="diaria").length} diárias · {horasTrabalhadas.toFixed(2).replace(".",",")} horas · {moeda(valorAutomatico)} calculados automaticamente</p>
        <div className="divide-y">{registrosJornada.map(j=><div key={j.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{String(j.data).split("-").reverse().join("/")} · {j.modalidade==="diaria"?"Diária":`${(Number(j.segundos_trabalhados||0)/3600).toFixed(2)} h`} · {j.estado}</span><strong>{moeda(j.modalidade==="diaria"?Number(j.valor_unitario):Number(j.segundos_trabalhados||0)/3600*Number(j.valor_unitario))}</strong></div>)}</div>
      </div>
      {podeGerenciar && !fechado && <form onSubmit={adicionar} className="space-y-3 rounded-2xl border bg-card p-4">
        <h3 className="font-bold">Adicionar lançamento</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold">Tipo<select value={tipo} onChange={e=>setTipo(e.target.value as PagamentoLancamento["tipo"])} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"><option value="plantao">Plantão</option><option value="comissao">Comissão</option><option value="debito">Débito do funcionário</option></select></label>
          <label className="text-xs font-semibold">Data<input required type="date" value={data} min={mes+"-01"} max={new Date(Number(mes.slice(0,4)),Number(mes.slice(5,7)),0).toLocaleDateString("sv-SE")} onChange={e=>setData(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" /></label>
          {tipo==="debito" ? <label className="text-xs font-semibold">Produto ou serviço<select required value={itemId} onChange={e=>setItemId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"><option value="">Selecione</option>{itens.filter(i=>i.ativo).map(i=><option key={i.id} value={i.id}>{i.nome} · {moeda(Number(i.valor))}</option>)}</select></label> : <label className="text-xs font-semibold">Descrição<input value={descricao} onChange={e=>setDescricao(e.target.value)} placeholder={tipo==="plantao"?"Plantão noturno":"Comissão por atendimento"} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" /></label>}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {tipo==="plantao" && <><label className="text-xs font-semibold">Início<input type="time" value={inicio} onChange={e=>setInicio(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" /></label><label className="text-xs font-semibold">Fim<input type="time" value={fim} onChange={e=>setFim(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" /></label></>}
          {tipo==="debito" ? <label className="text-xs font-semibold">Quantidade<input required type="number" min="0.001" step="0.001" value={quantidade} onChange={e=>setQuantidade(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" /></label> : <label className="text-xs font-semibold">Valor (R$)<input required type="number" min="0.01" step="0.01" value={valor} onChange={e=>setValor(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" /></label>}
          {tipo==="debito" && <div className="self-end rounded-lg bg-muted p-3 text-sm font-bold">Total: {moeda(Number(item?.valor||0)*Number(quantidade||0))}</div>}
        </div>
        <button type="submit" disabled={salvando} className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{salvando?"Salvando...":"Adicionar lançamento"}</button>
      </form>}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[650px] text-sm"><thead className="bg-muted/50 text-left text-xs"><tr><th className="p-3">Data</th><th className="p-3">Tipo</th><th className="p-3">Descrição</th><th className="p-3 text-right">Valor</th><th className="p-3"></th></tr></thead>
          <tbody className="divide-y">{selecionados.map(l=><tr key={l.id}><td className="p-3">{l.data.split("-").reverse().join("/")}{l.hora_inicio ? ` · ${l.hora_inicio.slice(0,5)}${l.hora_fim?"–"+l.hora_fim.slice(0,5):""}` : ""}</td><td className="p-3">{l.tipo==="plantao"?"Plantão":l.tipo==="comissao"?"Comissão":"Débito"}</td><td className="p-3">{l.descricao}{l.tipo==="debito"&&l.quantidade!==1?` × ${l.quantidade}`:""}</td><td className="p-3 text-right font-semibold">{l.tipo==="debito"?"− ":""}{moeda(Number(l.valor))}</td><td className="p-3 text-right">{podeGerenciar && !fechado && <button type="button" onClick={()=>excluir(l.id)} aria-label="Excluir lançamento" className="rounded-lg p-2 hover:bg-muted"><Trash2 size={16}/></button>}</td></tr>)}</tbody>
        </table>
        {!selecionados.length && <p className="p-6 text-center text-sm text-muted-foreground">{carregando?"Carregando...":"Nenhum lançamento nesta competência."}</p>}
      </div>
    </>}
  </section>;
}
