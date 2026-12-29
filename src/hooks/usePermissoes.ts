import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase, supabaseBanco } from "@/integrations/supabase/client";
import { caminhoInternoDaFicha } from "@/lib/endereco-ficha-animal";
import { PERMISSOES_ROTA_RELATORIOS } from "@/lib/relatorios";

export type PermissaoEfetiva = {
  codigo: string;
  nome: string;
  grupo: string;
  descricao: string;
  permitido: boolean;
  origem: "cargo" | "usuario" | "plano" | string;
  ordem: number;
};

export const PERMISSOES_ROTA: Record<string, string[]> = {
  "/minha-atividade": ["atividade.ponto"],
  "/banco-horas": ["atividade.ponto"],
  "/recepcao": ["recepcao.agenda"],
  "/busca-inteligente": ["recepcao.cadastros.visualizar", "consultorio.atendimentos"],
  "/todas-agendas": ["recepcao.agenda"],
  "/hotelzinho": ["hotelzinho.visualizar"],
  "/agenda-hotel": ["hotelzinho.visualizar"],
  "/banho-tosa": ["hotelzinho.visualizar"],
  "/fila-espera": ["recepcao.agenda", "consultorio.atendimentos"],
  "/configurar-agenda-online": ["recepcao.agenda", "administracao.configuracoes"],
  "/horarios-medicacoes": ["internacao.medicacoes"],
  "/configurar-portal-tutor": ["administracao.site", "portal_tutor.gerenciar"],
  "/configurar-pagamentos": ["administracao.configuracoes"],
  "/mercado-pago-clinica": ["administracao.configuracoes"],
  "/tutores": ["recepcao.cadastros.visualizar"],
  "/portal-tutores": ["portal_tutor.gerenciar"],
  "/animais": ["recepcao.cadastros.visualizar", "consultorio.atendimentos"],
  "/novo-animal": ["recepcao.cadastros.criar"],
  "/animal": ["recepcao.cadastros.visualizar", "consultorio.atendimentos", "internacao.painel"],
  "/crm": ["crm.visualizar", "crm.enviar", "crm.gerenciar"],
  "/consultorio": ["consultorio.atendimentos"],
  "/consulta": ["consultorio.atendimentos"],
  "/registro-clinico": ["consultorio.atendimentos"],
  "/encaminhar": ["consultorio.atendimentos", "recepcao.agenda"],
  "/assinar": ["consultorio.receituario"],
  "/receituario": ["consultorio.receituario"],
  "/documentos-avulsos": ["consultorio.receituario"],
  "/termos": ["consultorio.receituario", "consultorio.atendimentos"],
  "/medicacoes": ["consultorio.medicacoes", "internacao.medicacoes"],
  "/internacao": ["internacao.painel"],
  "/registros": ["internacao.painel"],
  "/anamnese": ["internacao.registrar"],
  "/curva": ["internacao.registrar"],
  "/alarmes": ["internacao.registrar"],
  "/pendencias": ["internacao.registrar"],
  "/plantoes": ["internacao.plantoes"],
  "/relatorios": [...PERMISSOES_ROTA_RELATORIOS],
  "/financeiro": ["caixa.financeiro.visualizar"],
  "/comandas": ["caixa.comandas"],
  "/venda-expressa": ["caixa.comandas", "caixa.financeiro.gerenciar"],
  "/estoque": ["estoque.catalogo.visualizar", "estoque.movimentar"],
  "/rh": ["equipe.pagamentos.visualizar", "equipe.pagamentos.gerenciar"],
  "/catalogo": ["estoque.catalogo.visualizar"],
  "/migracao-assistida": ["administracao.configuracoes"],
  "/perfil-clinica": ["administracao.configuracoes"],
  "/plano-clinica": ["administracao.configuracoes"],
  "/permissoes-equipe": ["administracao.permissoes"],
  "/configuracao-site": ["administracao.site"],
  "/temas": ["administracao.temas"],
  "/sincronizacao": ["administracao.configuracoes"],
};

export function permissoesDaRota(pathname: string) {
  return PERMISSOES_ROTA[caminhoInternoDaFicha(pathname)] || null;
}

// Evita repetir as mesmas RPCs de permissões em cada card, cabeçalho, menu
// ou página. Apenas memória desta aba; não persiste dados sensíveis no navegador.
// A API e as policies do banco continuam responsáveis por autorizar operações.
type SnapshotPermissoes = {
  usuarioId: string;
  permissoes: PermissaoEfetiva[];
  clinicaId: string;
  clinicaNome: string;
  clinicaSlug: string;
  adminGlobal: boolean;
};
const CACHE_PERMISSOES_MS = 20_000;
let snapshotPermissoes: SnapshotPermissoes | null = null;
let snapshotObtidoEm = 0;
let consultaPermissoesPendente: { usuarioId: string; promise: Promise<SnapshotPermissoes> } | null = null;

async function obterPermissoesCompartilhadas(force = false): Promise<SnapshotPermissoes> {
  const { data: sessao, error: erroSessao } = await supabase.auth.getSession();
  if (erroSessao) throw erroSessao;
  const usuarioId = sessao.session?.user?.id || "";
  if (!usuarioId) {
    snapshotPermissoes = null;
    snapshotObtidoEm = 0;
    return { usuarioId: "", permissoes: [], clinicaId: "", clinicaNome: "", clinicaSlug: "", adminGlobal: false };
  }

  if (!force && snapshotPermissoes?.usuarioId === usuarioId &&
    Date.now() - snapshotObtidoEm < CACHE_PERMISSOES_MS) {
    return snapshotPermissoes;
  }
  if (consultaPermissoesPendente?.usuarioId === usuarioId) {
    return consultaPermissoesPendente.promise;
  }

  const promessa = (async (): Promise<SnapshotPermissoes> => {
    const { data: plataforma, error: erroPlataforma } = await (supabase as any)
      .from("app_users")
      .select("role")
      .eq("user_id", usuarioId)
      .maybeSingle();
    if (erroPlataforma) throw erroPlataforma;
    const adminGlobal = plataforma?.role === "admin";

    const { data: contexto, error: erroContexto } = await (supabaseBanco as any)
      .rpc("oricse_contexto_clinica_atual");
    if (erroContexto) throw erroContexto;
    const clinicaId = contexto?.[0]?.clinica_id || "";
    const clinicaNome = contexto?.[0]?.clinica_nome || "";
    const clinicaSlug = contexto?.[0]?.clinica_slug || "";
    if (adminGlobal || !clinicaId) {
      return { usuarioId, permissoes: [], clinicaId, clinicaNome, clinicaSlug, adminGlobal };
    }

    const { data, error } = await (supabaseBanco as any).rpc("oricse_permissoes_efetivas", {
      p_clinica_id: clinicaId,
      p_user_id: usuarioId,
    });
    if (error) throw error;
    return { usuarioId, clinicaId, clinicaNome, clinicaSlug, adminGlobal: false, permissoes: (data || []) as PermissaoEfetiva[] };
  })();

  consultaPermissoesPendente = { usuarioId, promise: promessa };
  try {
    const resposta = await promessa;
    snapshotPermissoes = resposta;
    snapshotObtidoEm = Date.now();
    return resposta;
  } finally {
    if (consultaPermissoesPendente?.promise === promessa) consultaPermissoesPendente = null;
  }
}

export function usePermissoes() {
  const [permissoes, setPermissoes] = useState<PermissaoEfetiva[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [clinicaId, setClinicaId] = useState("");
  const [clinicaNome, setClinicaNome] = useState("");
  const [clinicaSlug, setClinicaSlug] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [adminGlobal, setAdminGlobal] = useState(false);
  // Uma resposta atrasada de uma clínica anterior não deve sobrescrever a atual.
  const versaoConsulta = useRef(0);
  const usuarioConfirmado = useRef("");

  const carregar = useCallback(async (forcar = false, consultaSilenciosa = false) => {
    const versao = ++versaoConsulta.current;
    if (!consultaSilenciosa && (forcar || !snapshotPermissoes ||
      Date.now() - snapshotObtidoEm >= CACHE_PERMISSOES_MS)) {
      setCarregando(true);
    }
    try {
      const resultado = await obterPermissoesCompartilhadas(forcar);
      if (versao !== versaoConsulta.current) return;
      usuarioConfirmado.current = resultado.usuarioId;
      setPermissoes(resultado.permissoes);
      setClinicaId(resultado.clinicaId);
      setClinicaNome(resultado.clinicaNome);
      setClinicaSlug(resultado.clinicaSlug);
      setUsuarioId(resultado.usuarioId);
      setAdminGlobal(resultado.adminGlobal);
    } catch (error) {
      if (versao !== versaoConsulta.current) return;
      console.error("Não foi possível carregar as permissões do usuário:", error);
      usuarioConfirmado.current = "";
      setPermissoes([]);
      setClinicaId("");
      setClinicaNome("");
      setClinicaSlug("");
      setUsuarioId("");
      setAdminGlobal(false);
    } finally {
      if (versao === versaoConsulta.current) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
    // Uma mudança de usuário ou clínica força nova consulta, sem aproveitamento
    // indevido do snapshot anterior. TOKEN_REFRESHED não muda permissões.
    const { data } = supabase.auth.onAuthStateChange((evento, sessao) => {
      if (evento === "TOKEN_REFRESHED" || evento === "INITIAL_SESSION") return;
      // SIGNED_IN também pode ocorrer ao voltar à aba com a mesma conta.
      // Revalidar as permissões no servidor imediatamente, sem desmontar o
      // formulário enquanto a identidade confirmada continua igual.
      const mesmoUsuario = evento === "SIGNED_IN" && !!sessao?.user?.id &&
        sessao.user.id === usuarioConfirmado.current;
      if (!mesmoUsuario) {
        usuarioConfirmado.current = "";
        // Invalidar a consulta em voo antes de agendar a próxima.
        versaoConsulta.current += 1;
        setCarregando(true);
      }
      setTimeout(() => void carregar(true, mesmoUsuario), 0);
    });
    const quandoAlterarClinica = () => {
      usuarioConfirmado.current = "";
      void carregar(true);
    };
    if (typeof window !== "undefined") {
      window.addEventListener("oricse:clinica-alterada", quandoAlterarClinica);
    }
    return () => {
      versaoConsulta.current += 1;
      data.subscription.unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("oricse:clinica-alterada", quandoAlterarClinica);
      }
    };
  }, [carregar]);

  const recarregar = useCallback(() => carregar(true), [carregar]);

  const permitidas = useMemo(
    () => new Set(permissoes.filter((p) => p.permitido).map((p) => p.codigo)),
    [permissoes],
  );

  const bloqueadasPeloPlano = useMemo(
    () => new Set(permissoes.filter((p) => !p.permitido && p.origem === "plano").map((p) => p.codigo)),
    [permissoes],
  );

  const mapaPermissoes = useMemo(
    () => new Map(permissoes.map((p) => [p.codigo, p])),
    [permissoes],
  );

  const pode = useCallback((codigo: string) => adminGlobal || permitidas.has(codigo), [adminGlobal, permitidas]);
  const podeAlguma = useCallback((codigos: string[]) => adminGlobal || codigos.some((codigo) => permitidas.has(codigo)), [adminGlobal, permitidas]);
  const bloqueadaPeloPlano = useCallback((codigo: string) => !adminGlobal && bloqueadasPeloPlano.has(codigo), [adminGlobal, bloqueadasPeloPlano]);
  const origemDaPermissao = useCallback((codigo: string) => adminGlobal ? "admin" : mapaPermissoes.get(codigo)?.origem || "indisponivel", [adminGlobal, mapaPermissoes]);

  return {
    permissoes,
    permitidas,
    bloqueadasPeloPlano,
    carregando,
    clinicaId,
    clinicaNome,
    clinicaSlug,
    usuarioId,
    adminGlobal,
    pode,
    podeAlguma,
    bloqueadaPeloPlano,
    origemDaPermissao,
    recarregar,
  };
}
