import { oricseStorage, oricseSession } from "@/lib/oricse-storage";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, PawPrint, Search, Send, UserPlus, Users } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { abrirRascunhoNavegacao } from "@/lib/rascunhos-navegacao";
import { supabase, supabaseBanco } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { codigoPublicoTutor, gerarCodigoTutor, lerNomeClinicaLocal, migrarCodigosPublicosTutores } from "@/lib/codigo-tutor";
import { inserirDadosDeTeste } from "@/lib/dados-teste";
import { cpfValido } from "@/lib/cpf";
import { usePermissoes } from "@/hooks/usePermissoes";
import { RevisarTutorPossivel } from "@/components/tutores/RevisarTutorPossivel";
import { buscarSugestoesTutor, normalizarTelefoneTutor, type LinhaTutorPossivel, type SugestoesTutor } from "@/lib/sugestoes-tutor";

export const Route = createFileRoute("/tutores")({ component: Tutores });

type Tutor = {
  id: string;
  nome: string;
  nomeSocial?: string;
  pronome?: string;
  telefone: string;
  outroTelefone?: string;
  email?: string;
  tipoPessoa: "Pessoa física" | "Pessoa jurídica";
  codigoPublico?: string;
  usuarioPortal?: string;
  cpfCnpj?: string;
  rg?: string;
  tipoDocumento?: string;
  nascimento?: string;
  sexo?: string;
  profissao?: string;
  origem?: string;
  contatoPreferencial?: string;
  contatoEmergenciaNome?: string;
  contatoEmergenciaTelefone?: string;
  autorizaLembretes?: boolean;
  autorizaWhatsapp?: boolean;
  autorizaEmail?: boolean;
  autorizaMarketing?: boolean;
  responsavelFinanceiroNome?: string;
  responsavelFinanceiroDocumento?: string;
  veterinarioPreferencial?: string;
  horarioPreferencial?: string;
  cep?: string;
  estado?: string;
  cidade?: string;
  bairro?: string;
  endereco?: string;
  numero?: string;
  complemento?: string;
  observacoes?: string;
  criadoEm: string;
};

type AnimalResumo = {
  id: string;
  tutorId: string;
  nome: string;
};

type Modo = "procurar" | "novo" | "editar";
const CHAVE = "oricse-tutores-v1";
const ANIMAIS_CHAVE = "oricse-animais-v1";
const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const vazio: Omit<Tutor, "id" | "criadoEm"> = {
  nome: "",
  nomeSocial: "",
  pronome: "",
  telefone: "",
  outroTelefone: "",
  email: "",
  tipoPessoa: "Pessoa física",
  cpfCnpj: "",
  rg: "",
  tipoDocumento: "",
  nascimento: "",
  sexo: "",
  profissao: "",
  origem: "",
  contatoPreferencial: "WhatsApp",
  contatoEmergenciaNome: "",
  contatoEmergenciaTelefone: "",
  autorizaLembretes: true,
  autorizaWhatsapp: true,
  autorizaEmail: false,
  autorizaMarketing: false,
  responsavelFinanceiroNome: "",
  responsavelFinanceiroDocumento: "",
  veterinarioPreferencial: "",
  horarioPreferencial: "",
  cep: "",
  estado: "",
  cidade: "",
  bairro: "",
  endereco: "",
  numero: "",
  complemento: "",
  observacoes: "",
};

type FormTutor = typeof vazio;
const CAMPOS_RASCUNHO_TUTOR = [
  "nome", "nomeSocial", "pronome", "telefone", "outroTelefone", "email",
  "tipoPessoa", "cpfCnpj", "rg", "tipoDocumento", "nascimento", "sexo", "profissao",
  "origem", "contatoPreferencial", "contatoEmergenciaNome", "contatoEmergenciaTelefone",
  "responsavelFinanceiroNome", "responsavelFinanceiroDocumento", "veterinarioPreferencial",
  "horarioPreferencial", "cep", "estado", "cidade", "bairro", "endereco", "numero", "complemento", "observacoes",
] as const satisfies readonly (keyof FormTutor)[];
type RascunhoTutor = Pick<FormTutor, typeof CAMPOS_RASCUNHO_TUTOR[number]>;
function camposRascunhoTutor(form: FormTutor): RascunhoTutor {
  return Object.fromEntries(CAMPOS_RASCUNHO_TUTOR.map(chave => [chave, form[chave]])) as RascunhoTutor;
}

function carregar(): Tutor[] {
  if (typeof window === "undefined") return [];
  try {
    const valor: unknown = JSON.parse(oricseStorage.getItem(CHAVE) || "[]");
    if (!Array.isArray(valor)) return [];
    const tutores = migrarCodigosPublicosTutores(
      valor.filter((item): item is Tutor => Boolean(item) && typeof item === "object" && typeof item.id === "string" && typeof item.nome === "string"),
      lerNomeClinicaLocal(),
    );
    return tutores;
  } catch { return []; }
}

function carregarAnimais(): AnimalResumo[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(oricseStorage.getItem(ANIMAIS_CHAVE) || "[]"); } catch { return []; }
}

function salvarLista(lista: Tutor[]) {
  let registrosInvalidos: unknown[] = [];
  try {
    const valor: unknown = JSON.parse(oricseStorage.getItem(CHAVE) || "[]");
    if (Array.isArray(valor)) {
      registrosInvalidos = valor.filter((item) => !item || typeof item !== "object" || !("id" in item) || typeof item.id !== "string" || !("nome" in item) || typeof item.nome !== "string");
    }
  } catch (error) {
    console.error("Não foi possível preservar registros locais inválidos de tutores:", error);
  }
  oricseStorage.setItem(CHAVE, JSON.stringify([...lista, ...registrosInvalidos]));
}

function soDigitos(v: string) { return v.replace(/\D/g, ""); }
function inicialNome(nome: string) { return nome.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").charAt(0).toUpperCase(); }
function mascaraTelefone(v: string) {
  const d = normalizarTelefoneTutor(v).slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3").replace(/-$/, "");
  return d.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3").replace(/-$/, "");
}
function mascaraCep(v: string) { return soDigitos(v).slice(0, 8).replace(/(\d{5})(\d{0,3})/, "$1-$2").replace(/-$/, ""); }
function mascaraDocumento(v: string, tipo: Tutor["tipoPessoa"]) {
  const d = soDigitos(v);
  if (tipo === "Pessoa jurídica") return d.slice(0, 14).replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, "$1.$2.$3/$4-$5").replace(/[-\/.]+$/, "");
  return d.slice(0, 11).replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, "$1.$2.$3-$4").replace(/[-\.]+$/, "");
}

function Tutores() {
  const { usuarioId, clinicaId, carregando, adminGlobal, pode } = usePermissoes();
  if (carregando) return <main className="p-6" role="status">Verificando acesso…</main>;
  if (!usuarioId || !(adminGlobal || pode("recepcao.cadastros.visualizar"))) return <main className="p-6" role="alert">Acesso aos tutores indisponível.</main>;
  return <CadastroTutor key={JSON.stringify([usuarioId,clinicaId])} />;
}

export function CadastroTutor({ dentroDaBusca }: {
  dentroDaBusca?: { clinicaId: string; onSalvar: (id: string) => void; onCancelar: () => void };
} = {}) {
  const permissoes = usePermissoes();
  const [cadastrosCarregados, setCadastrosCarregados] = useState("");
  const [checandoDuplicidade, setChecandoDuplicidade] = useState(false);
  const [revisaoTutor, setRevisaoTutor] = useState<SugestoesTutor | null>(null);
  const consultaParecidos = useRef(0);
  const verificandoDuplicidade = useRef(false);
  const [modo, setModo] = useState<Modo>(dentroDaBusca ? "novo" : "procurar");
  const [form, setForm] = useState(vazio);
  const [erroCpf, setErroCpf] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [tutores, setTutores] = useState<Tutor[]>([]);
  const [clinicaId,setClinicaId]=useState(dentroDaBusca?.clinicaId || "");
  const [carregando,setCarregando]=useState(!dentroDaBusca);
  const salvamentoEmCurso = useRef(false);
  const [salvando, setSalvando] = useState(false);
  const [animais,setAnimais] = useState<AnimalResumo[]>([]);
  const [busca, setBusca] = useState("");
  const [letra, setLetra] = useState("TODOS");
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [erroCep, setErroCep] = useState("");
  const consultaCep = useRef<AbortController | null>(null);
  const memoriaRascunho = useRef<ReturnType<typeof abrirRascunhoNavegacao<RascunhoTutor>>>(null);
  const [restaurado, setRestaurado] = useState(false);
  function descartarRascunho() {
    memoriaRascunho.current?.descartar();
    setRestaurado(false);
  }
  useLayoutEffect(() => {
    if (dentroDaBusca || carregando || cadastrosCarregados !== clinicaId || modo !== "novo" || editandoId) return;
    const memoria = memoriaRascunho.current;
    if (!memoria?.valido()) return;
    const dados = camposRascunhoTutor(form);
    if (JSON.stringify(dados) === JSON.stringify(camposRascunhoTutor(vazio))) memoria.descartar();
    else memoria.guardar(dados);
  }, [dentroDaBusca, carregando, cadastrosCarregados, clinicaId, modo, editandoId, form]);

  useEffect(() => () => consultaCep.current?.abort(), []);
  useEffect(() => () => { ++consultaParecidos.current; }, [clinicaId]);

  async function atualizarBanco(id: string) {
    const [{ data, error }, portais] = await Promise.all([
      (supabaseBanco as any).rpc("oricse_tutores_tela", { p_clinica: id }),
      supabaseBanco.from("oricse_portal_tutores").select("tutor_id,usuario").eq("clinica_id", id),
    ]);
    if (error) throw error;
    if (portais.error) toast.error("Não foi possível consultar os usuários do Portal do Tutor.");
    const usuarios = new Map(portais.data?.map(({ tutor_id, usuario }) => [tutor_id, usuario]));
    setTutores((data?.tutores || []).map((tutor: Tutor) => ({ ...tutor, usuarioPortal: usuarios.get(tutor.id) })));
    setAnimais(data?.animais || []);
    setCadastrosCarregados(id);
  }
  useEffect(()=>{if(dentroDaBusca)return;let ativo=true;(async()=>{try{
    const {data:{user}}=await supabaseBanco.auth.getUser();
    if(!user)throw Error("Faça login para acessar os tutores.");
    const {data:cidAtiva,error}=await (supabaseBanco as any).rpc("oricse_clinica_ativa_obter");
    const id=cidAtiva;
    if(error||!id)throw Error("Clínica ativa não identificada. Entre novamente pela clínica correta.");
    if(!ativo)return;
    setClinicaId(id);
    await atualizarBanco(id);
    if (!ativo) return;
    const memoria = abrirRascunhoNavegacao<RascunhoTutor>({ usuarioId: user.id, clinicaId: id, rota: "tutores", entidade: "novo" });
    memoriaRascunho.current = memoria;
    const anterior = memoria?.ler();
    if (anterior) {
      // Não reutilizar escolhas de consentimento. O profissional deve reconfirmá-las.
      setForm({ ...vazio, ...camposRascunhoTutor({ ...vazio, ...anterior }), autorizaMarketing: false });
      setRestaurado(true);
      setModo("novo");
    }
   }catch(e){if(ativo)toast.error(e instanceof Error?e.message:"Erro ao carregar tutores do banco");}
   finally{if(ativo)setCarregando(false);}})();return()=>{ativo=false};},[]);

  const tutoresOrdenados = useMemo(() => [...tutores].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })), [tutores]);
  const letrasDisponiveis = useMemo(() => new Set(tutoresOrdenados.map((t) => inicialNome(t.nome)).filter(Boolean)), [tutoresOrdenados]);
  const tutoresPorLetra = useMemo(() => letra === "TODOS" ? tutoresOrdenados : tutoresOrdenados.filter((t) => inicialNome(t.nome) === letra), [letra, tutoresOrdenados]);
  const gruposAlfabeticos = useMemo(() => {
    const m = new Map<string, Tutor[]>();
    tutoresPorLetra.forEach((t) => {
      const i = inicialNome(t.nome) || "#";
      m.set(i, [...(m.get(i) || []), t]);
    });
    return Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [tutoresPorLetra]);
  const resultados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return tutoresOrdenados;
    return tutoresOrdenados.filter((t) => [t.nome, t.nomeSocial, t.telefone, t.outroTelefone, t.email, t.cpfCnpj, codigoPublicoTutor(t), t.usuarioPortal].some((v) => (v || "").toLowerCase().includes(q)));
  }, [busca, tutoresOrdenados]);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    if (k === "cpfCnpj" || k === "tipoPessoa") setErroCpf("");
    if (k === "cep") limparConsultaCep();
    if (k === "nome" || k === "telefone" || k === "outroTelefone") {
      ++consultaParecidos.current;
      setRevisaoTutor(null);
      verificandoDuplicidade.current = false;
      setChecandoDuplicidade(false);
    }
    setForm((f) => ({ ...f, [k]: v }));
  }

  function limparConsultaCep() {
    consultaCep.current?.abort();
    consultaCep.current = null;
    setBuscandoCep(false);
    setErroCep("");
  }

  function abrirNovo() {
    if (modo === "novo") return;
    descartarRascunho();
    limparRevisaoTutor();
    limparConsultaCep();
    setErroCpf("");
    setEditandoId(null);
    setForm(vazio);
    setModo("novo");
  }

  function abrirEdicao(tutor: Tutor) {
    descartarRascunho();
    limparRevisaoTutor();
    limparConsultaCep();
    setErroCpf("");
    const { id, criadoEm, ...dados } = tutor;
    setEditandoId(id);
    // O padrão de cadastro novo não altera a preferência já registrada.
    setForm({ ...vazio, ...dados, autorizaMarketing: dados.autorizaMarketing });
    setModo("editar");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelarEdicao() {
    if (salvamentoEmCurso.current) return;
    descartarRascunho();
    limparRevisaoTutor();
    limparConsultaCep();
    if (dentroDaBusca) { dentroDaBusca.onCancelar(); return; }
    setEditandoId(null);
    setForm(vazio);
    setModo("procurar");
  }

  async function buscarCep() {
    const cep = soDigitos(form.cep || "");
    if (cep.length !== 8 || consultaCep.current) return;
    const controle = new AbortController();
    consultaCep.current = controle;
    setErroCep("");
    setBuscandoCep(true);
    try {
      const resposta = await fetch(`/api/cep/${cep}`, { signal: controle.signal });
      if (!resposta.ok) throw new Error("Falha na consulta do CEP");
      const endereco: { uf: string; localidade: string; bairro?: string; logradouro?: string } =
        await resposta.json();
      if (!endereco?.uf || !endereco.localidade) throw new Error("Resposta sem cidade ou estado");
      if (controle.signal.aborted) return;
      setForm((atual) => ({
        ...atual,
        estado: atual.estado === form.estado ? endereco.uf : atual.estado,
        cidade: atual.cidade === form.cidade ? endereco.localidade : atual.cidade,
        bairro: atual.bairro === form.bairro ? endereco.bairro || atual.bairro : atual.bairro,
        endereco:
          atual.endereco === form.endereco ? endereco.logradouro || atual.endereco : atual.endereco,
      }));
    } catch {
      if (!controle.signal.aborted) {
        setErroCep(
          "Não conseguimos consultar esse CEP. Confira os dígitos ou preencha o endereço manualmente.",
        );
      }
    } finally {
      if (consultaCep.current === controle && !controle.signal.aborted) {
        consultaCep.current = null;
        setBuscandoCep(false);
      }
    }
  }

  function limparRevisaoTutor() {
    ++consultaParecidos.current;
    setRevisaoTutor(null);
    verificandoDuplicidade.current = false;
    setChecandoDuplicidade(false);
  }

  async function procurarTutorParecido(): Promise<SugestoesTutor | null> {
    const versao = ++consultaParecidos.current;
    const locais: LinhaTutorPossivel[] = [];
    const baseCarregada = !dentroDaBusca && cadastrosCarregados === clinicaId;
    if (baseCarregada) {
      const pets = new Map<string, AnimalResumo[]>();
      for (const animal of animais) {
        const vinculados = pets.get(animal.tutorId) || [];
        if (vinculados.length < 3) vinculados.push(animal);
        pets.set(animal.tutorId, vinculados);
      }
      for (const t of tutores) {
        const tutor = { id: t.id, nome: t.nome, telefone: t.telefone, outroTelefone: t.outroTelefone, codigo: codigoPublicoTutor(t) };
        locais.push({ tutor });
        for (const pet of pets.get(t.id) || []) locais.push({ tutor, pet });
      }
    }
    const podeBuscarAgenda = Boolean(dentroDaBusca && !permissoes.carregando
      && (permissoes.adminGlobal || permissoes.clinicaId === clinicaId)
      && (permissoes.adminGlobal || permissoes.pode("recepcao.agenda")));
    const buscarAgenda = podeBuscarAgenda ? async (termo: string): Promise<LinhaTutorPossivel[]> => {
      // Reutiliza busca limitada da agenda. A RPC usa RLS e exige acesso à clínica solicitada.
      const { data, error } = await (supabaseBanco as any).rpc("oricse_agenda_buscar_pacientes", {
        p_clinica: clinicaId, p_termo: termo, p_tutor: null,
      });
      if (error) throw error;
      return (data || []).map((r: { tutor_id: string; tutor_nome: string; tutor_codigo: string | null; pet_id: string | null; pet_nome: string }) => ({
        tutor: { id: r.tutor_id, nome: r.tutor_nome, codigo: r.tutor_codigo },
        pet: r.pet_id ? { id: r.pet_id, nome: r.pet_nome } : null,
      }));
    } : undefined;
    const resultado = await buscarSugestoesTutor(form.nome, form.telefone, locais, buscarAgenda, form.outroTelefone || "");
    if (versao !== consultaParecidos.current) return null;
    return { ...resultado, buscaIncompleta: resultado.buscaIncompleta || (!baseCarregada && !podeBuscarAgenda) };
  }

  async function salvarTutor(confirmouOutro = false) {
    if(!clinicaId)return toast.error("Clínica não identificada.");
    if(!form.nome.trim()||!soDigitos(form.telefone).length)return toast.error("Informe nome e telefone.");
    const cpf = form.cpfCnpj?.trim() || "";
    const documentoAnterior = tutores.find(tutor => tutor.id === editandoId);
    if (form.tipoPessoa === "Pessoa física" && cpf && !cpfValido(cpf)
      && !(documentoAnterior?.tipoPessoa === form.tipoPessoa
        && soDigitos(documentoAnterior.cpfCnpj || "") === soDigitos(cpf))) {
      setErroCpf("CPF inválido. Confira os 11 dígitos informados.");
      document.getElementById("tutor-documento")?.focus();
      return;
    }
    if (salvamentoEmCurso.current || verificandoDuplicidade.current) return;
    if (modo === "novo" && !confirmouOutro) {
      verificandoDuplicidade.current = true;
      setChecandoDuplicidade(true);
      let resultado: SugestoesTutor | null;
      try { resultado = await procurarTutorParecido(); }
      catch { resultado = { candidatos: [], buscaIncompleta: true }; }
      if (!resultado) return;
      verificandoDuplicidade.current = false;
      setChecandoDuplicidade(false);
      if (resultado.candidatos.length || resultado.buscaIncompleta) {
        setRevisaoTutor(resultado);
        return;
      }
    }
    salvamentoEmCurso.current = true;
    setSalvando(true);
    try {
      const { usuarioPortal: _usuarioPortal, ...dados } = form;
      const {data, error}=await (supabaseBanco as any).rpc("oricse_tutor_salvar_tela",{p_clinica:clinicaId,p_dados:dados,p_id:editandoId});
      if(error)return toast.error(error.message);
      descartarRascunho();
      if (dentroDaBusca) {
        if (typeof data !== "string" || !data) {
          toast.error("Tutor salvo, mas não foi possível identificar o cadastro. Atualize a busca.");
          dentroDaBusca.onCancelar();
          return;
        }
        toast.success("Tutor cadastrado no ORICSE.");
        dentroDaBusca.onSalvar(data);
        return;
      }
      await atualizarBanco(clinicaId);
      toast.success(editandoId?"Tutor atualizado no Supabase.":"Tutor cadastrado no Supabase.");
      salvamentoEmCurso.current = false;
      cancelarEdicao();
      setLetra("TODOS");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir o cadastro do tutor.");
    } finally {
      salvamentoEmCurso.current = false;
      setSalvando(false);
    }
  }

  const campo = "mt-1 min-h-11 w-full rounded-xl border bg-white px-3 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10";

  return <div className={dentroDaBusca ? "w-full" : "mx-auto min-h-screen w-full max-w-[1200px] px-4 pb-28 pt-6 sm:px-6"}>
    {!dentroDaBusca && <><div className="mb-6">
      <Link to="/recepcao" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={18}/> Voltar para Recepção</Link>
      <div className="mt-4 flex items-center gap-2"><Users size={23} className="text-primary"/><h1 className="text-3xl font-black">Tutores</h1><span className="ml-auto text-xs text-muted-foreground">{carregando?"Carregando banco…":"Clínica ativa · Supabase"}</span></div>
    </div>

    <div className="inline-flex w-full rounded-2xl border bg-white p-1 shadow-sm sm:w-auto">
      <button type="button" onClick={cancelarEdicao} className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold sm:flex-none ${modo === "procurar" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}><Search size={17}/> Buscar tutor</button>
      <button type="button" onClick={abrirNovo} disabled={carregando || cadastrosCarregados !== clinicaId} className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold sm:flex-none ${modo === "novo" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}><UserPlus size={17}/> Novo tutor</button>
    </div></>}

    {modo === "procurar" ? (
      <section className="mt-5 rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
        <div className="relative"><Search size={19} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, ID, telefone, CPF/CNPJ ou e-mail" className="min-h-12 w-full rounded-xl border bg-white pl-11 pr-4 outline-none focus:border-primary"/></div>
        {busca.trim() && <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{resultados.length ? resultados.map((t) => <TutorCard key={t.id} tutor={t} animais={animais} onEdit={abrirEdicao} clinicaId={clinicaId}/>) : <div className="rounded-xl border border-dashed bg-slate-50 p-5 text-sm text-muted-foreground md:col-span-2 xl:col-span-3">Nenhum tutor encontrado.</div>}</div>}
      </section>
    ) : (
      <section className="mt-5 overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="space-y-5 p-4 sm:p-5">
          <div><p className="text-xs font-bold uppercase tracking-wide text-primary">{modo === "editar" ? "Editar cadastro" : "Novo cadastro"}</p><h2 className="text-xl font-black">{modo === "editar" ? form.nome || "Tutor" : "Cadastrar tutor"}</h2></div>
          {restaurado && modo === "novo" && <p role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">Rascunho recuperado. Confira novamente a autorização de campanhas antes de salvar.</p>}
          <Bloco titulo="Dados principais">
            <label className="sm:col-span-2 text-sm font-semibold">Nome completo *<input value={form.nome} onChange={(e) => set("nome", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Nome social<input value={form.nomeSocial} onChange={(e) => set("nomeSocial", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Pronome<select value={form.pronome} onChange={(e) => set("pronome", e.target.value)} className={campo}><option value="">Não informado</option><option>Ele/dele</option><option>Ela/dela</option><option>Elu/delu</option><option>Outro</option></select></label>
            <label className="text-sm font-semibold">Telefone / WhatsApp *<input value={form.telefone} onChange={(e) => set("telefone", mascaraTelefone(e.target.value))} className={campo}/></label>
            <label className="text-sm font-semibold">Outro telefone<input value={form.outroTelefone} onChange={(e) => set("outroTelefone", mascaraTelefone(e.target.value))} className={campo}/></label>
            <label className="sm:col-span-2 text-sm font-semibold">E-mail<input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={campo}/></label>
          </Bloco>

          {modo === "editar" && form.usuarioPortal && (
            <Bloco titulo="Portal do Tutor">
              <label className="min-w-0 text-sm font-semibold">
                Usuário do portal
                <input readOnly value={form.usuarioPortal} className={campo} />
              </label>
              <a href={`/portal-tutores?tutorId=${encodeURIComponent(editandoId || "")}`} className="self-end rounded-xl border px-4 py-3 text-center text-sm font-semibold text-primary">
                Gerenciar acesso ao portal
              </a>
            </Bloco>
          )}

          <Bloco titulo="Documentos e perfil">
            <label className="text-sm font-semibold">Tipo de pessoa *<select value={form.tipoPessoa} onChange={(e) => set("tipoPessoa", e.target.value as Tutor["tipoPessoa"])} className={campo}><option>Pessoa física</option><option>Pessoa jurídica</option></select></label>
            <label className="text-sm font-semibold">
              {form.tipoPessoa === "Pessoa jurídica" ? "CNPJ" : "CPF"}
              <input id="tutor-documento" inputMode="numeric" value={form.cpfCnpj} aria-invalid={Boolean(erroCpf)} aria-describedby={erroCpf ? "tutor-erro-cpf" : undefined} onChange={(e) => set("cpfCnpj", mascaraDocumento(e.target.value, form.tipoPessoa))} className={campo}/>
              {erroCpf && <span id="tutor-erro-cpf" role="alert" className="mt-1 block text-sm text-destructive">{erroCpf}</span>}
            </label>
            <label className="text-sm font-semibold">RG<input value={form.rg} onChange={(e) => set("rg", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Nascimento<input type="date" value={form.nascimento} onChange={(e) => set("nascimento", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Sexo<select value={form.sexo} onChange={(e) => set("sexo", e.target.value)} className={campo}><option value="">Não informado</option><option>Masculino</option><option>Feminino</option><option>Outro</option></select></label>
            <label className="text-sm font-semibold">Profissão<input value={form.profissao} onChange={(e) => set("profissao", e.target.value)} className={campo}/></label>
          </Bloco>

          <Bloco titulo="Contato e preferências">
            <label className="sm:col-span-2 flex cursor-pointer items-center gap-3 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-sm">
              <input type="checkbox" checked={form.autorizaMarketing === true}
                onChange={(e) => set("autorizaMarketing", e.target.checked)}
                className="h-4 w-4 shrink-0 accent-primary" />
              <span>
                <span className="block font-semibold">Receber novidades e campanhas pelo WhatsApp</span>
                <span className="block text-xs text-muted-foreground">Marque somente se o tutor autorizou receber campanhas pelo WhatsApp. Desmarcar não altera avisos clínicos autorizados.</span>
              </span>
            </label>
            <label className="text-sm font-semibold">Contato preferencial<select value={form.contatoPreferencial} onChange={(e) => set("contatoPreferencial", e.target.value)} className={campo}><option>WhatsApp</option><option>Ligação</option><option>E-mail</option></select></label>
            <label className="text-sm font-semibold">Horário preferencial<input value={form.horarioPreferencial} onChange={(e) => set("horarioPreferencial", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Contato de emergência<input value={form.contatoEmergenciaNome} onChange={(e) => set("contatoEmergenciaNome", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Telefone de emergência<input value={form.contatoEmergenciaTelefone} onChange={(e) => set("contatoEmergenciaTelefone", mascaraTelefone(e.target.value))} className={campo}/></label>
          </Bloco>

          <Bloco titulo="Endereço">
            <label className="text-sm font-semibold">
              CEP
              <input
                inputMode="numeric"
                autoComplete="postal-code"
                value={form.cep}
                onChange={(e) => set("cep", mascaraCep(e.target.value))}
                onBlur={buscarCep}
                aria-describedby="tutor-cep-status"
                className={campo}
              />
              <span
                id="tutor-cep-status"
                role="status"
                className={`text-[11px] ${erroCep ? "text-destructive" : "text-muted-foreground"}`}
              >
                {erroCep ||
                  (buscandoCep
                    ? "Consultando CEP..."
                    : "Preenchimento automático ao sair do campo.")}
              </span>
            </label>
            <label className="text-sm font-semibold">Estado<input value={form.estado} onChange={(e) => set("estado", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Cidade<input value={form.cidade} onChange={(e) => set("cidade", e.target.value)} className={campo}/></label>
            <label className="text-sm font-semibold">Bairro<input value={form.bairro} onChange={(e) => set("bairro", e.target.value)} className={campo}/></label>
            <label className="sm:col-span-2 text-sm font-semibold">Endereço<input value={form.endereco} onChange={(e) => set("endereco", e.target.value)} className={campo}/></label>
          </Bloco>

          <label className="text-sm font-semibold">Observações<textarea rows={4} value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} className={`${campo} py-3`}/></label>
          {revisaoTutor && modo === "novo" && !salvando &&
            <RevisarTutorPossivel resultado={revisaoTutor}
              voltar={limparRevisaoTutor}
              continuar={() => void salvarTutor(true)}
              escolher={candidato => {
                if (dentroDaBusca) { limparRevisaoTutor(); dentroDaBusca.onSalvar(candidato.id); return; }
                const existente = tutores.find(t => t.id === candidato.id);
                if (existente) abrirEdicao(existente);
              }} />
          }
          <div className="flex justify-end gap-2"><button type="button" onClick={cancelarEdicao} disabled={salvando} className="rounded-xl border px-4 py-3 font-semibold disabled:opacity-60">Cancelar</button><button type="button" onClick={() => void salvarTutor()} disabled={salvando || carregando || checandoDuplicidade || !!revisaoTutor} className="rounded-xl bg-primary px-5 py-3 font-bold text-primary-foreground disabled:opacity-60">{salvando ? "Salvando..." : checandoDuplicidade ? "Conferindo cadastros…" : modo === "editar" ? "Salvar alterações" : dentroDaBusca ? "Salvar tutor e continuar" : "Salvar tutor"}</button></div>
        </div>
      </section>
    )}

    {!dentroDaBusca && <section className="mt-6 rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-black"><Users size={20} className="text-primary"/> Tutores cadastrados <span className="text-sm text-muted-foreground">({tutores.length})</span></h2>
      <div className="mt-4 flex flex-wrap gap-1.5"><button type="button" onClick={() => setLetra("TODOS")} className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${letra === "TODOS" ? "bg-primary text-primary-foreground" : "bg-white"}`}>Todos</button>{ALFABETO.map((l) => <button key={l} type="button" disabled={!letrasDisponiveis.has(l)} onClick={() => setLetra(l)} className={`h-8 min-w-8 rounded-lg border text-sm font-bold ${letra === l ? "bg-primary text-primary-foreground" : "bg-white"} disabled:opacity-25`}>{l}</button>)}</div>
      {tutores.length === 0 ? <div className="mt-4 rounded-xl border border-dashed bg-slate-50 p-7 text-center"><p className="text-sm text-muted-foreground">Nenhum tutor cadastrado ainda.</p><button type="button" onClick={abrirNovo} disabled={carregando || cadastrosCarregados !== clinicaId} className="mt-3 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Cadastrar tutor</button></div> : <div className="mt-5 space-y-5">{gruposAlfabeticos.map(([i, lista]) => <div key={i}><div className="mb-2 text-xl font-black text-primary">{i}</div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{lista.map((t) => <TutorCard key={t.id} tutor={t} animais={animais} onEdit={abrirEdicao} clinicaId={clinicaId}/>)}</div></div>)}</div>}
    </section>}
  </div>;
}

function TutorCard({ tutor, animais, onEdit, clinicaId }: { tutor: Tutor; animais: AnimalResumo[]; onEdit: (tutor: Tutor) => void; clinicaId:string }) {
  const pets = animais.filter((a) => a.tutorId === tutor.id);
  return <article className="flex h-full min-w-0 flex-col rounded-xl border bg-white p-3 text-sm shadow-sm">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
        <strong className="font-black">{tutor.nome}</strong>
        {codigoPublicoTutor(tutor) && <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-primary">{codigoPublicoTutor(tutor)}</span>}
        <span className="text-muted-foreground">·</span>
        <span className="whitespace-nowrap">{tutor.telefone}</span>
        {tutor.outroTelefone && <><span className="text-muted-foreground">·</span><span className="whitespace-nowrap">{tutor.outroTelefone}</span></>}
        {tutor.email && <><span className="text-muted-foreground">·</span><span className="min-w-0 truncate text-muted-foreground">{tutor.email}</span></>}
      </div>

      {tutor.usuarioPortal && <p className="mt-1 break-all text-xs text-muted-foreground">Portal do Tutor · <strong className="text-primary">{tutor.usuarioPortal}</strong></p>}
      <div className="mt-2 border-t pt-2">
        {pets.length ? <div className="space-y-1.5">{pets.map((pet) => <div key={pet.id} className="flex min-w-0 items-center gap-1.5">
          <PawPrint size={14} className="shrink-0 text-primary"/>
          <a href={`/novo-animal?tutorId=${encodeURIComponent(tutor.id)}&animalId=${encodeURIComponent(pet.id)}`} className="min-w-0 flex-1 truncate font-semibold text-primary hover:underline">{pet.nome}</a>
          <a href={`/encaminhar?tutorId=${encodeURIComponent(tutor.id)}&animalId=${encodeURIComponent(pet.id)}`} className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-bold text-primary hover:bg-primary/5"><Send size={11}/> Enviar para…</a>
        </div>)}</div> : <div className="flex min-w-0 items-center gap-1.5"><PawPrint size={14} className="shrink-0 text-muted-foreground"/><span className="text-muted-foreground">Sem pet cadastrado</span></div>}
      </div>
    </div>

    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
      <button type="button" onClick={() => onEdit(tutor)} className="flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold">Ver cadastro</button>
      <a href={`/novo-animal?tutorId=${encodeURIComponent(tutor.id)}`} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary"><PawPrint size={13}/> Cadastrar animal</a>
    </div>
  </article>;
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section><h2 className="mb-2 text-sm font-black uppercase tracking-wide text-primary">{titulo}</h2><div className="grid gap-3 sm:grid-cols-2">{children}</div></section>;
}
