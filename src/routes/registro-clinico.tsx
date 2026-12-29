import { PainelExamesLaboratoriais } from "@/components/animal/PainelExamesLaboratoriais";
import { usePermissoes } from "@/hooks/usePermissoes";
// Revisão clínica: cadastro, prontuário e exame oftalmológico vinculados ao atendimento.
import { descarregarOricseStorage, oricseStorage } from "@/lib/oricse-storage";
import { createFileRoute, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BedDouble, Check, ChevronDown, ChevronUp, ClipboardPlus, FileText, FlaskConical, PawPrint, Plus, Save, Scissors, ShoppingCart, Stethoscope, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { abrirRascunhoNavegacao } from "@/lib/rascunhos-navegacao";
import { toast } from "sonner";
import { codigoPublicoTutor } from "@/lib/codigo-tutor";
import { obterAutorClinico } from "@/lib/perfil-clinico";
import {
  type ItemComanda as ItemComandaPersistida,
  dataLocalISO,
  parseValorMonetario,
  textoEstoqueProduto,
  validarQuantidadeProduto,
} from "@/lib/comandas";

import { supabase, supabaseBanco } from "@/integrations/supabase/client";
import {
  itemJaIncluidoAutomaticamente,
  nomesDuplicadosComAutomaticos,
  origemItemAtendimento,
  ORIGENS_ITEM_ATENDIMENTO,
} from "@/lib/conferencia-comanda";
import { Receituario } from "@/components/Receituario";
import { AprovarPrecoPorPeso } from "@/components/AprovarPrecoPorPeso";
import { faixasValidas, type AprovacaoPrecoPeso } from "@/lib/preco-por-peso";
import { encontrarServicoConsulta, sugerirValorDaConsulta, valorFixoDoCatalogo } from "@/lib/consulta-catalogo";
import { Medicacoes } from "@/components/Medicacoes";
import { ProtegidoPorSenha } from "@/components/ProtegidoPorSenha";
import type { Medicacao } from "@/lib/ficha";
import { categoriaExame, EXAMES_PADRAO, type CategoriaExame } from "@/lib/exames-catalogo";
import { registrarRetornoClinico } from "@/lib/crm-retornos.functions";
import { criarJornadaPosCirurgica } from "@/lib/crm-pos-cirurgico.functions";

export const Route = createFileRoute("/registro-clinico")({ component: RegistroClinico });

type Animal = { id: string; tutorId: string; nome: string; especie?: string; raca?: string; sexo?: string; peso?: string };
type Tutor = { id: string; nome: string; telefone?: string; outroTelefone?: string; codigoPublico?: string; codigo_publico?: string; codigo?: string };
type RegistroProntuario = { id: string; animalId: string; tutorId?: string; clinicaId?: string; autorId?: string; autorNome?: string; autorCrmv?: string; tipo: "Registros clínicos"; titulo: string; detalhe?: string; data: string; criadoEm: string; atualizadoEm?: string; status?: "rascunho" | "concluido" | "adendo"; versao?: number; subtipo?: "Consulta" | "Cirurgia / Procedimentos"; dados?: unknown };
type SimNao = "" | "Sim" | "Não";
type OlhoValores = { od: string; oe: string };
type OftalmoForm = { schirmer: OlhoValores; fluoresceina: OlhoValores; jones: OlhoValores; rosaBengala: OlhoValores; lissaminaVerde: OlhoValores; pio: OlhoValores; equipamentoTonometria: string; reflexoPupilarDireto: OlhoValores; reflexoPupilarConsensual: OlhoValores; deambulacao: OlhoValores; palpebras: OlhoValores; conjuntiva: OlhoValores; terceiraPalpebra: OlhoValores; cornea: OlhoValores; camaraAnterior: OlhoValores; irisPupila: OlhoValores; cristalino: OlhoValores; fundoOlho: OlhoValores; reflexoAmeaca: OlhoValores; ofuscamento: OlhoValores };
type ConsultaForm = {
  acessoRua: SimNao; contatoAnimais: SimNao; ambiente: string; moradia: string; ventilacao: string; apetite: string; exposicoes: string[]; vacinacao: string; vermifugacao: string; dieta: string; doencasPrevias: string; medicamentosRecentes: string; alergias: string; queixa: string;
  sistemas: Record<string, { sinais: string[]; observacoes: string }>;
  oftalmo: OftalmoForm;
  peso: string; temperatura: string; fc: string; fr: string; pas: string; glicemia: string; mucosas: string; hidratacao: string; dor: string; exameGeral: string; suspeitas: string; examesSolicitados: string; medicacoes: string; medicacoesDetalhadas: Medicacao[]; conduta: string; retorno: string; retornoEm: string;
};
type ProcedimentoForm = { tipo: string; indicacao: string; equipe: string; anestesia: string; achados: string; materiais: string; intercorrencias: string; posOperatorio: string; observacoes: string };
type ItemCatalogo = { id: string; tipo: "servico" | "produto"; nome: string; preco: number | string; categoria?: string | null; faixas_peso?: unknown; canonico?: boolean; estoqueAtual?: number | null; vendaPorPeso?: boolean };
type ItemComanda = { id: string; catalogoId?: string; nome: string; tipo: "servico" | "produto" | "exame"; quantidade: number; quantidadeDigitada?: string; vendaPorPeso?: boolean; valorUnitario: string; automatico?: boolean; veioDaAgenda?: boolean; precoConfigurado: boolean; precoPorPeso?: AprovacaoPrecoPeso; precoEditadoManualmente?: boolean };

const ANIMAIS_KEY = "oricse-animais-v1";
const TUTORES_KEY = "oricse-tutores-v1";
const PRONTUARIO_KEY = "oricse-prontuario-animal-v1";

const NORMAIS_ESPECIE = {
  cão: { temperatura: "37,5–39,2 °C", fc: "60–160 bpm", fr: "10–30 mpm", pas: "100–160 mmHg", glicemia: "70–120 mg/dL" },
  gato: { temperatura: "38,0–39,2 °C", fc: "140–220 bpm", fr: "20–40 mpm", pas: "100–160 mmHg", glicemia: "70–150 mg/dL" },
};
function idadeAnimal(nascimento?: string) {
  if (!nascimento) return "";
  const n = new Date(`${nascimento.slice(0,10)}T12:00:00`);
  if (Number.isNaN(n.getTime())) return "";
  const h = new Date();
  let anos = h.getFullYear() - n.getFullYear();
  let meses = h.getMonth() - n.getMonth();
  if (h.getDate() < n.getDate()) meses--;
  if (meses < 0) { anos--; meses += 12; }
  if (anos <= 0) return `${Math.max(0, meses)} meses`;
  return meses ? `${anos}a ${meses}m` : `${anos} anos`;
}
function normaisPara(especie?: string) { return /gato|fel/i.test(especie || "") ? NORMAIS_ESPECIE.gato : NORMAIS_ESPECIE.cão; }

const COMUM = ["Sem alterações aparentes", "Não avaliado"];
const SINAIS_FEMEA = new Set(["Edema vulvar", "Secreção vaginal", "Cio irregular", "Pseudociese"]);
const SINAIS_MACHO = new Set(["Aumento de volume testicular", "Secreção prepucial", "Criptorquidismo"]);

const SISTEMAS: Record<string, string[]> = {
  Digestivo: ["Anorexia", "Hiporexia", "Apetite caprichoso", "Polifagia", "Êmese", "Regurgitação", "Diarreia", "Melena", "Hematoquezia", "Muco nas fezes", "Tenesmo", "Constipação", "Obstipação", "Disfagia", "Odinofagia", "Halitose", "Sialorreia", "Distensão abdominal", "Dor abdominal", "Prolapso retal", "Borborigmos", "Perda de peso", ...COMUM],
  Geniturinário: ["Hematúria", "Disúria", "Estrangúria", "Polaciúria", "Poliúria", "Oligúria", "Anúria", "Noctúria", "Incontinência urinária", "Gotejamento urinário", "Retenção urinária", "Urina turva/odor forte", "Dor lombar", "Secreção genital", "Aumento de volume testicular", "Secreção prepucial", "Criptorquidismo", "Edema vulvar", "Secreção vaginal", "Cio irregular", "Pseudociese", ...COMUM],
  Locomotor: ["Claudicação", "Dor", "Rigidez", "Relutância à manipulação", "Crepitação", "Edema articular", "Atrofia muscular", "Deformidade", "Instabilidade articular", "Dor à palpação de coluna", "Dificuldade para levantar", "Dificuldade para saltar", "Dificuldade para vencer obstáculos", "Paresia", "Paralisia", "Alteração proprioceptiva", "Unha quebrada", ...COMUM],
  Tegumentar: ["Prurido", "Alopecia", "Lesões de pele", "Eritema", "Descamação", "Ferida", "Nódulo", "Secreção", "Crostas", "Pústulas", "Pápulas", "Comedões", "Hiperqueratose", "Hiperpigmentação", "Liquenificação", "Ectoparasitas", "Mau odor", "Massa cutânea", "Alteração de cicatriz", "Desidratação", ...COMUM],
  Oftalmológico: ["Secreção ocular", "Secreção mucopurulenta", "Blefaroespasmo", "Epífora", "Hiperemia", "Opacidade", "Dor ocular", "Alteração visual", "Anisocoria", "Miose", "Midríase", "Protrusão de terceira pálpebra", "Quemose", "Edema corneano", "Úlcera corneana", "Uveíte", "Exoftalmia", "Enoftalmia", "Fotofobia", ...COMUM],
  Respiratório: ["Tosse", "Espirros", "Secreção nasal", "Dispneia", "Taquipneia", "Ruído respiratório", "Ortopneia", "Respiração abdominal", "Respiração de boca aberta", "Estridor", "Sibilo", "Estertor", "Epistaxe", "Apneia", "Cianose", "Colapso de traqueia", "Intolerância ao exercício", ...COMUM],
  Neurológico: ["Convulsão", "Head tilt", "Andar em círculos", "Ataxia", "Tremor", "Nistagmo", "Alteração de consciência", "Alteração de comportamento", "Déficit proprioceptivo", "Déficit de nervos cranianos", "Alterações pupilares", "Dor cervical", "Dor toracolombar", "Queda", "Paresia", "Tetraparesia", "Paraplegia", "Incontinência neurológica", ...COMUM],
  Cardiovascular: ["Síncope", "Cansaço", "Intolerância ao exercício", "Cianose", "Edema", "Tosse associada ao esforço", "Sopro", "Arritmia", "Pulso fraco", "Pulso irregular", "Distensão jugular", "Ascite", "Efusão pleural", "Taquicardia", "Bradicardia", "Extremidades frias", "TPC aumentado", ...COMUM],
  "Endócrino / metabólico": ["Poliúria", "Polidipsia", "Polifagia", "Perda de peso", "Ganho de peso", "Fraqueza", "Letargia", "Intolerância ao calor", "Intolerância ao frio", "Hiperglicemia", "Hipoglicemia", "Aumento abdominal", "Obesidade", "Perda de massa muscular", "Alteração de pelagem", "Alteração de pigmentação", ...COMUM],
  Hematológico: ["Palidez", "Petéquias", "Equimoses", "Sangramento", "Sangramento gengival", "Epistaxe", "Hemoglobinúria", "Fraqueza", "Icterícia", "Linfonodomegalia", "Esplenomegalia", "Febre recorrente", ...COMUM],
  Otológico: ["Otalgia", "Prurido auricular", "Head shaking", "Cerúmen excessivo", "Secreção", "Mau odor", "Eritema", "Edema de conduto", "Inclinação de cabeça", "Surdez", ...COMUM],
  "Odontológico / oral": ["Cálculo dental", "Gengivite", "Periodontite", "Fratura dentária", "Mobilidade dentária", "Lesão oral", "Massa oral", "Halitose", "Sialorreia", "Dor oral", "Dificuldade de apreensão", ...COMUM],
  Outros: [],
};

const ETAPAS = [
  { n: 1, titulo: "Tutor / rotina", subtitulo: "Histórico e ambiente" },
  { n: 2, titulo: "Queixa principal", subtitulo: "Motivo da consulta" },
  { n: 3, titulo: "Por sistema", subtitulo: "Sinais e observações" },
  { n: 4, titulo: "Exame clínico", subtitulo: "Parâmetros e avaliação" },
  { n: 5, titulo: "Conduta", subtitulo: "Hipóteses e orientações" },
  { n: 6, titulo: "Exames", subtitulo: "Solicitações e pedidos" },
  { n: 7, titulo: "Receituário", subtitulo: "Prescrição e documentos" },
  { n: 8, titulo: "Lançamento da comanda", subtitulo: "Itens e valores a cobrar" },
] as const;

const vazioOlho = (): OlhoValores => ({ od: "", oe: "" });
function oftalmoVazio(): OftalmoForm { return { schirmer:vazioOlho(), fluoresceina:vazioOlho(), jones:vazioOlho(), rosaBengala:vazioOlho(), lissaminaVerde:vazioOlho(), pio:vazioOlho(), equipamentoTonometria:"", reflexoPupilarDireto:vazioOlho(), reflexoPupilarConsensual:vazioOlho(), deambulacao:vazioOlho(), palpebras:vazioOlho(), conjuntiva:vazioOlho(), terceiraPalpebra:vazioOlho(), cornea:vazioOlho(), camaraAnterior:vazioOlho(), irisPupila:vazioOlho(), cristalino:vazioOlho(), fundoOlho:vazioOlho(), reflexoAmeaca:vazioOlho(), ofuscamento:vazioOlho() }; }
function ler<T>(chave:string):T[]{ if(typeof window==="undefined")return[]; try{const v=JSON.parse(oricseStorage.getItem(chave)||"[]"); return Array.isArray(v)?v:[]}catch{return[]} }
function normalizar(v?:string){ return (v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(); }
function sinalPermitidoParaSexo(sinal: string, sexo?: string) {
  const sexoNormalizado = normalizar(sexo);
  if (/macho|masculino/.test(sexoNormalizado)) return !SINAIS_FEMEA.has(sinal);
  if (/femea|femin/.test(sexoNormalizado)) return !SINAIS_MACHO.has(sinal);
  return true;
}
function hoje(){ return dataLocalISO(); }
function pesoValido(valor: string) {
  const numero = Number(String(valor).trim().replace(",", "."));
  return Number.isFinite(numero) && numero > 0 ? numero.toFixed(3) : "";
}
function numeroMoeda(valor: string) { const numero=parseValorMonetario(valor); return valor.trim()!==""&&Number.isFinite(numero)&&numero>=0?numero:null; }
function moeda(valor: number) { return valor.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}); }
function centavosUnitarios(valor: string) {
  return Math.round(((numeroMoeda(valor) || 0) + Number.EPSILON) * 100);
}
function subtotalComandaCentavos(item: ItemComanda) {
  return Math.round(centavosUnitarios(item.valorUnitario) * Math.round(item.quantidade * 1000) / 1000);
}
const valorCampo = valorFixoDoCatalogo;

function resumoMedicacoes(lista: Medicacao[]) {
  return lista.map(item => [item.nome, item.dose, item.quantidade, item.via,
    item.duracao ? `a cada ${item.duracao}` : "", item.observacao].filter(Boolean).join(" · ")).join("\n");
}

function formConsultaVazio():ConsultaForm { return { acessoRua:"", contatoAnimais:"", ambiente:"", moradia:"", ventilacao:"", apetite:"", exposicoes:[], vacinacao:"", vermifugacao:"", dieta:"", doencasPrevias:"", medicamentosRecentes:"", alergias:"", queixa:"", sistemas:Object.fromEntries(Object.keys(SISTEMAS).map(s=>[s,{sinais:[],observacoes:""}])), oftalmo:oftalmoVazio(), peso:"", temperatura:"", fc:"", fr:"", pas:"", glicemia:"", mucosas:"", hidratacao:"", dor:"", exameGeral:"", suspeitas:"", examesSolicitados:"", medicacoes:"", medicacoesDetalhadas:[], conduta:"", retorno:"", retornoEm:"" }; }

type RascunhoRegistro = {
  consulta: ConsultaForm;
  procedimento: ProcedimentoForm;
  modo: "" | "consulta" | "procedimento";
  etapa: number;
  data: string;
  aberto: string | null;
  acompanharPosCirurgico: boolean;
  altaPosCirurgico: string;
};

function RegistroClinico() {
  const { usuarioId, clinicaId, carregando, adminGlobal, pode } = usePermissoes();
  const busca = useLocation({ select: (location) => location.searchStr });
  const params = new URLSearchParams(busca);
  const animalId = params.get("animalId") || "";
  const agendamentoId = params.get("agendamentoId") || "";
  const tipo = params.get("tipo");
  if (carregando) return <main className="p-6" role="status">Verificando acesso…</main>;
  if (!usuarioId || !(adminGlobal || pode("consultorio.atendimentos"))) return <main className="p-6" role="alert">Acesso ao atendimento indisponível.</main>;
  return <RegistroClinicoPaciente key={JSON.stringify([usuarioId, clinicaId, animalId, agendamentoId, tipo])}
    usuarioId={usuarioId} animalId={animalId} agendamentoId={agendamentoId} tipo={tipo} />;
}

function RegistroClinicoPaciente({ usuarioId, animalId, agendamentoId, tipo }: {
  usuarioId: string; animalId: string; agendamentoId: string; tipo: string | null;
}) {
  const {pode,adminGlobal}=usePermissoes();
  const navigate=useNavigate();
  const registroId=useRef("");
  const emEnvio=useRef(false);
  const concluido=useRef(false);
  const memoriaRascunho=useRef<ReturnType<typeof abrirRascunhoNavegacao<RascunhoRegistro>>>(null);
  const [salvandoConsulta,setSalvandoConsulta]=useState(false);
  const [animal,setAnimal]=useState<Animal|null>(null);
  const [tutor,setTutor]=useState<Tutor|null>(null);
  const [carregandoAnimal,setCarregandoAnimal]=useState(true);
  const [erroAnimal,setErroAnimal]=useState("");
  const [erroAutor,setErroAutor]=useState("");
  const [clinicaAnimalId,setClinicaAnimalId]=useState("");
  const [modo,setModo]=useState<""|"consulta"|"procedimento">(()=>tipo==="consulta"||tipo==="procedimento"?tipo:"");
  const [etapa,setEtapa]=useState(1);
  const [examesAtivados,setExamesAtivados]=useState(false);
  useEffect(()=>{if(etapa===6)setExamesAtivados(true);},[etapa]);
  const [receitaEmitida,setReceitaEmitida]=useState(false);
  const [receituarioAtivado,setReceituarioAtivado]=useState(false);
  const [consulta,setConsulta]=useState<ConsultaForm>(()=>formConsultaVazio());
  const [rascunhoCarregado, setRascunhoCarregado] = useState(false);
  const [procedimento,setProcedimento]=useState<ProcedimentoForm>({tipo:"",indicacao:"",equipe:"",anestesia:"",achados:"",materiais:"",intercorrencias:"",posOperatorio:"",observacoes:""});
  const [acompanharPosCirurgico, setAcompanharPosCirurgico] = useState(false);
  const [altaPosCirurgico, setAltaPosCirurgico] = useState("");
  const [aberto,setAberto]=useState<string|null>(null);
  const [data,setData]=useState(hoje());
  const [catalogo,setCatalogo]=useState<ItemCatalogo[]>([]);
  const [catalogoCarregando,setCatalogoCarregando]=useState(true);
  const [catalogoAviso,setCatalogoAviso]=useState("");
  const [itemCatalogoId,setItemCatalogoId]=useState("");
  const [precoPorPesoPendente,setPrecoPorPesoPendente]=useState<{item:ItemCatalogo;linhaId?:string}|null>(null);
  const [itensComanda,setItensComanda]=useState<ItemComanda[]>([]);
  const [servicoAgenda,setServicoAgenda]=useState<{ id:string; nome:string | null } | null>(null);
  const [situacaoServicoAgenda,setSituacaoServicoAgenda]=useState<"pendente" | "pronto" | "erro" | "manual">(
    agendamentoId ? "pendente" : "pronto",
  );
  const [versaoServicoAgenda,setVersaoServicoAgenda]=useState(0);
  const automaticosRemovidos = useRef(new Set<string>());
  const [responsavel,setResponsavel]=useState({id:"",nome:"Equipe clínica",crmv:""});
  const naComanda = modo === "consulta" && etapa === 8;
  const chaveRascunho=`oricse-rascunho-consulta-${animalId}${agendamentoId ? "-" + agendamentoId : ""}`;

  useEffect(()=>{let ativo=true;void(async()=>{try{
    if(!animalId)throw new Error("Identificação do animal ausente no link.");
    const {data:clinicaId,error:erroClinica}=await (supabaseBanco as any).rpc("oricse_resolver_clinica_cadastro_animal",{p_animal:animalId});
    if(erroClinica||!clinicaId)throw new Error(erroClinica?.message||"Clínica do animal não identificada.");
    if(!ativo)return;
    setClinicaAnimalId(clinicaId);
    const {error:erroContexto}=await (supabaseBanco as any).rpc("oricse_clinica_ativa_definir",{p_clinica:clinicaId});
    if(erroContexto)throw erroContexto;
    if(!ativo)return;
    const {data,error}=await (supabaseBanco as any).rpc("oricse_animal_cadastro_tela",{p_clinica:clinicaId,p_animal:animalId});
    if(error)throw error;
    if(!data?.animal)throw new Error("Animal não encontrado.");
    if(!ativo)return;
    setAnimal({...data.animal,peso:data.animal.peso==null?"":String(data.animal.peso)});
    setTutor(data.tutor||null);setErroAnimal("");
  }catch(error){if(ativo)setErroAnimal(error instanceof Error?error.message:"Não foi possível abrir o animal.");}
  finally{if(ativo)setCarregandoAnimal(false);}})();return()=>{ativo=false};},[animalId]);

  useEffect(() => {
    let ativo = true;
    void obterAutorClinico().then(perfil => {
      if (ativo) {
        if (perfil.id !== usuarioId) setErroAutor("A sessão mudou. Reabra a ficha.");
        else setResponsavel({ id: perfil.id, nome: perfil.identificacao, crmv: perfil.crmv });
      }
    }).catch(error => { if (ativo) setErroAutor("Não foi possível identificar o responsável pelo atendimento. Reabra a ficha."); console.error("Não foi possível identificar o responsável pelo atendimento:", error); });
    return () => { ativo = false; };
  }, []);
  useEffect(() => {
    if (!animal || animal.id !== animalId || !clinicaAnimalId || !responsavel.id || rascunhoCarregado) return;
    if (responsavel.id !== usuarioId) return;
    const memoria = abrirRascunhoNavegacao<RascunhoRegistro>({
      usuarioId, clinicaId: clinicaAnimalId, rota: "registro-clinico",
      entidade: JSON.stringify([animalId, agendamentoId, tipo]),
    });
    memoriaRascunho.current = memoria;
    const inicial = { ...formConsultaVazio(), peso: animal.peso || "" };
    try {
      const sessao = memoria?.ler();
      // A leitura do rascunho legado permanece como antes, restrita ao animal
      // autorizado pela API. Os campos novos nunca são sincronizados com a clínica.
      const salvo = oricseStorage.getItem(chaveRascunho);
      const bruto = sessao?.consulta ?? (salvo ? JSON.parse(salvo) : null);
      setConsulta(bruto ? { ...inicial, ...bruto, peso: bruto.peso ?? inicial.peso,
        oftalmo: { ...oftalmoVazio(), ...(bruto.oftalmo || {}) } } : inicial);
      if (sessao) {
        setProcedimento(sessao.procedimento);
        setModo(sessao.modo);
        // A comanda é recalculada a partir do catálogo atual, não restauramos
        // valores, aprovações ou itens financeiros. Voltar à revisão clínica.
        setEtapa(Math.max(1, Math.min(7, sessao.etapa)));
        setData(sessao.data);
        setAberto(sessao.aberto);
        setAcompanharPosCirurgico(sessao.acompanharPosCirurgico);
        setAltaPosCirurgico(sessao.altaPosCirurgico);
      }
    } catch {
      setConsulta(inicial);
    } finally {
      setRascunhoCarregado(true);
    }
  }, [animal, animalId, agendamentoId, tipo, clinicaAnimalId, usuarioId, responsavel.id, chaveRascunho, rascunhoCarregado]);
  // A edição mais recente é atualizada em memória no commit do React, sem
  // aguardar o timer legado de 250 ms que pode ser cancelado pela navegação.
  useLayoutEffect(() => {
    if (!rascunhoCarregado || concluido.current || !modo) return;
    memoriaRascunho.current?.guardar({ consulta, procedimento, modo, etapa, data,
      aberto, acompanharPosCirurgico, altaPosCirurgico });
  }, [rascunhoCarregado, consulta, procedimento, modo, etapa, data, aberto, acompanharPosCirurgico, altaPosCirurgico]);
  useEffect(() => {
    if (!animalId || !rascunhoCarregado || modo !== "consulta" || concluido.current) return;
    const t = window.setTimeout(() => {
      if (!concluido.current && memoriaRascunho.current?.valido())
        oricseStorage.setItem(chaveRascunho, JSON.stringify(consulta));
    }, 250);
    return () => window.clearTimeout(t);
  }, [consulta, modo, animalId, chaveRascunho, rascunhoCarregado]);
  useEffect(() => {
    let ativo = true;
    let ultimaConsulta = 0;
    async function carregarCatalogo() {
      if (!clinicaAnimalId) return;
      const consultaAtual = ++ultimaConsulta;
      if (naComanda) setCatalogoCarregando(true);
      try {
        const [legado,atual] = await Promise.all([
          (supabase as any).from("clinica_catalogo_itens")
            .select("id,tipo,nome,preco,categoria").eq("clinica_id",clinicaAnimalId).eq("ativo",true).order("nome"),
          (supabaseBanco as any).from("oricse_catalogo_itens")
            .select("id,tipo,nome,valor,categoria,faixas_peso,estoque_atual,venda_por_peso")
            .eq("clinica_id",clinicaAnimalId).eq("ativo",true).order("nome").order("id"),
        ]);
        if (legado.error && atual.error) throw legado.error;
        const principais: ItemCatalogo[] = (atual.data || []).map((x:any) => ({
          id: x.id, nome: x.nome, tipo: x.tipo, categoria: x.categoria,
          preco: x.valor, faixas_peso: x.faixas_peso, canonico: true,
          estoqueAtual: x.estoque_atual, vendaPorPeso: x.venda_por_peso,
        }));
        const chave = (x: ItemCatalogo) => `${x.tipo}:${normalizar(x.nome)}`;
        const nomes = new Set(principais.map(chave));
        const demais: ItemCatalogo[] = (legado.data||[])
          .filter((x:ItemCatalogo)=>x.tipo === "servico" && !nomes.has(chave(x)));
        if (ativo && consultaAtual === ultimaConsulta) {
          setCatalogo([...principais,...demais].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR")));
          setCatalogoAviso(atual.error ? "Não foi possível verificar o catálogo atual." : "");
        }
      } catch(error) {
        if (ativo && consultaAtual === ultimaConsulta) {
          setCatalogo([]);
          setCatalogoAviso((error as Error).message || "Não foi possível carregar serviços e produtos.");
        }
      } finally {
        if (ativo && consultaAtual === ultimaConsulta) setCatalogoCarregando(false);
      }
    }
    void carregarCatalogo();
    if (naComanda) window.addEventListener("focus", carregarCatalogo);
    return () => { ativo=false; window.removeEventListener("focus", carregarCatalogo); };
  },[clinicaAnimalId, naComanda]);
  useEffect(() => {
    if (!clinicaAnimalId || !animal?.id || !agendamentoId) return;
    let ativo = true;
    setSituacaoServicoAgenda("pendente");
    void (async () => {
      try {
        // A RLS de agendamentos é da Recepção. O Consultório lê apenas o serviço do
        // horário já vinculado, sem receber acesso aos demais dados da agenda.
        const { data, error } = await supabaseBanco.rpc("oricse_atendimento_servico_agendado", {
          p_clinica: clinicaAnimalId, p_agendamento: agendamentoId, p_animal: animal.id,
        });
        if (error) throw error;
        if (!ativo) return;
        if (data === null) {
          setServicoAgenda(null);
        } else if (typeof data === "object" && !Array.isArray(data) && typeof data.id === "string") {
          setServicoAgenda({ id: data.id, nome: typeof data.nome === "string" ? data.nome : null });
        } else {
          throw new Error("Referência do serviço inválida.");
        }
        setSituacaoServicoAgenda("pronto");
      } catch {
        if (ativo) setSituacaoServicoAgenda("erro");
      }
    })();
    return () => { ativo = false; };
  }, [clinicaAnimalId, animal?.id, agendamentoId, versaoServicoAgenda]);
  const servicoAgendadoNoCatalogo = servicoAgenda
    ? catalogo.find(item => item.canonico && item.tipo === "servico" && item.id === servicoAgenda.id)
    : undefined;
  useEffect(()=>{if(modo==="consulta"&&etapa===7)setReceituarioAtivado(true);},[modo,etapa]);
  useEffect(() => {
    if (!naComanda) return;
    const exames = consulta.examesSolicitados.split(" · ").map(nome => nome.trim()).filter(Boolean);
    const chavesAutomaticas = new Set<string>();
    // Com serviço explícito (ou enquanto o vínculo é desconhecido), não sugere
    // Consulta genérica adicional. O veterinário pode lançar se for realmente separada.
    const consultaGenerica = situacaoServicoAgenda === "pronto" && !servicoAgenda;
    const automaticos = (consultaGenerica ? ["Consulta", ...exames] : exames).filter(nome => {
      const chave = normalizar(nome);
      if (chavesAutomaticas.has(chave)) return false;
      chavesAutomaticas.add(chave);
      return true;
    });
    const candidatos = automaticos.map(nome => ({
      id: `automatico-${normalizar(nome)}`,
      nome,
      tipo: (nome === "Consulta" ? "servico" : "exame") as ItemComanda["tipo"],
      // Respeita o serviço configurado como consulta ou o exame exato do catálogo.
      itemCatalogo: nome === "Consulta" ? encontrarServicoConsulta(catalogo)
        : catalogo.find(item => item.tipo === "servico" && normalizar(item.nome) === normalizar(nome)),
    }));
    const idsCatalogo = new Set<string>();
    const candidatosUnicos = candidatos.filter(item => {
      if (!item.itemCatalogo?.id) return true;
      if (idsCatalogo.has(item.itemCatalogo.id)) return false;
      idsCatalogo.add(item.itemCatalogo.id);
      return true;
    }).map(item => servicoAgendadoNoCatalogo && item.itemCatalogo?.id === servicoAgendadoNoCatalogo.id
      ? { ...item, id: `agendado-${servicoAgendadoNoCatalogo.id}`, tipo: "servico" as const } : item);
    if (servicoAgendadoNoCatalogo && !idsCatalogo.has(servicoAgendadoNoCatalogo.id)) {
      candidatosUnicos.push({
        id: `agendado-${servicoAgendadoNoCatalogo.id}`, nome: servicoAgendadoNoCatalogo.nome,
        tipo: "servico", itemCatalogo: servicoAgendadoNoCatalogo,
      });
    }
    const ids = new Set(candidatosUnicos.map(item => item.id));
    for (const id of automaticosRemovidos.current) {
      if (!ids.has(id)) automaticosRemovidos.current.delete(id);
    }
    const ativos = candidatosUnicos.filter(item => !automaticosRemovidos.current.has(item.id));
    setItensComanda(atuais => {
      const atualizados = ativos.map(({ id, nome, tipo, itemCatalogo }): ItemComanda => {
        const existente = atuais.find(item => item.id === id);
        const veioDaAgenda = Boolean(servicoAgendadoNoCatalogo && servicoAgendadoNoCatalogo.id === itemCatalogo?.id);
        const usaFaixas = faixasValidas(itemCatalogo?.faixas_peso).length > 0;
        const precoPorPeso = usaFaixas && existente?.catalogoId === itemCatalogo?.id &&
          existente?.precoPorPeso?.valorAprovado === numeroMoeda(existente?.valorUnitario ?? "")
          ? existente.precoPorPeso : undefined;
        const precoEditadoManualmente = !usaFaixas && existente?.precoEditadoManualmente;
        const valorUnitario = sugerirValorDaConsulta({
          valorCatalogo: itemCatalogo?.preco,
          usaFaixas,
          valorComAprovacao: precoPorPeso ? existente?.valorUnitario : undefined,
          valorEditado: precoEditadoManualmente ? existente?.valorUnitario : undefined,
        });
        return {
          id, catalogoId: itemCatalogo?.id, nome: itemCatalogo?.nome || nome,
          tipo, quantidade: existente?.quantidade || 1,
          valorUnitario, automatico: true, veioDaAgenda, precoConfigurado: numeroMoeda(valorUnitario) !== null,
          precoPorPeso, precoEditadoManualmente,
        };
      });
      return [...atualizados, ...atuais.filter(item => !item.automatico && !ids.has(item.id))];
    });
  }, [naComanda, consulta.examesSolicitados, catalogo, servicoAgenda, servicoAgendadoNoCatalogo, situacaoServicoAgenda]);


  if(carregandoAnimal || (animal && !rascunhoCarregado && !erroAutor))return <main className="mx-auto max-w-4xl px-4 py-8"><div className="mt-5 rounded-2xl border p-6">Carregando animal…</div></main>;
  if(!animal || !rascunhoCarregado)return <main className="mx-auto max-w-4xl px-4 py-8"><Link to="/animais" className="text-sm text-muted-foreground">← Voltar</Link><div className="mt-5 rounded-2xl border p-6">{erroAutor||erroAnimal||"Animal não encontrado."}</div></main>;

  const toggleExposicao=(nome:string)=>setConsulta(f=>({...f,exposicoes:f.exposicoes.includes(nome)?f.exposicoes.filter(x=>x!==nome):[...f.exposicoes,nome]}));
  const toggleSinal=(sistema:string,sinal:string)=>setConsulta(f=>({...f,sistemas:{...f.sistemas,[sistema]:{...f.sistemas[sistema],sinais:f.sistemas[sistema].sinais.includes(sinal)?f.sistemas[sistema].sinais.filter(x=>x!==sinal):[...f.sistemas[sistema].sinais,sinal]}}}));
  const setOftalmoPar=(chave:keyof Omit<OftalmoForm,"equipamentoTonometria">,olho:keyof OlhoValores,valor:string)=>setConsulta(f=>({...f,oftalmo:{...f.oftalmo,[chave]:{...f.oftalmo[chave],[olho]:valor}}}));
  const examesSelecionados=consulta.examesSolicitados.split(" · ").map(x=>x.trim()).filter(Boolean);
  const toggleExame=(nome:string)=>setConsulta(f=>{const atuais=f.examesSolicitados.split(" · ").map(x=>x.trim()).filter(Boolean); const novos=atuais.includes(nome)?atuais.filter(x=>x!==nome):[...atuais,nome]; return {...f,examesSolicitados:novos.join(" · ")}});
  const examesConfigurados = catalogo
    .filter((item) => item.tipo === "servico")
    .map((item) => ({ ...item, categoriaExame: categoriaExame(item.categoria) }))
    .filter((item): item is ItemCatalogo & { categoriaExame: CategoriaExame } => Boolean(item.categoriaExame));
  const examesDisponiveis = examesConfigurados.length
    ? examesConfigurados.map((item) => ({ nome: item.nome, categoria: item.categoriaExame }))
    : EXAMES_PADRAO;
  const examesPorCategoria = (["Sangue", "Urina", "Fezes", "Imagem", "Outros"] as CategoriaExame[])
    .map((categoria) => ({ categoria, itens: examesDisponiveis.filter((item) => item.categoria === categoria) }))
    .filter((grupo) => grupo.itens.length);
  const totalComanda=itensComanda.reduce((total,item)=>total+subtotalComandaCentavos(item),0)/100;
  const itensSemPreco=itensComanda.filter(item=>
    numeroMoeda(item.valorUnitario)===null ||
    (item.catalogoId && faixasValidas(catalogo.find(c=>c.id===item.catalogoId)?.faixas_peso).length>0 &&
      (!item.precoPorPeso || item.precoPorPeso.valorAprovado !== numeroMoeda(item.valorUnitario))));
  const itensDuplicados = nomesDuplicadosComAutomaticos(itensComanda);
  function adicionarItemCatalogo() {
    const item=catalogo.find(cadastrado=>cadastrado.id===itemCatalogoId);
    if(!item)return;
    if (itemJaIncluidoAutomaticamente(itensComanda, { catalogoId: item.id, nome: item.nome, tipo: item.tipo })) {
      setItemCatalogoId("");
      return void toast.info("Este item já está na comanda. Se precisar cobrar mais de uma unidade, ajuste a quantidade na mesma linha.");
    }
    if(faixasValidas(item.faixas_peso).length) {
      setPrecoPorPesoPendente({item});
      return;
    }
    setItensComanda(atuais=>{
      const existente=atuais.find(linha=>linha.catalogoId===item.id);
      return existente?atuais.map(linha=>linha.id===existente.id?
        {...linha,quantidade:Number((linha.quantidade+1).toFixed(3)),quantidadeDigitada:undefined}:linha):
        [...atuais,{id:crypto.randomUUID(),catalogoId:item.id,nome:item.nome,tipo:item.tipo,
        quantidade:1,vendaPorPeso:item.vendaPorPeso,valorUnitario:valorCampo(item.preco),precoConfigurado:true}];
    });
    setItemCatalogoId("");
  }
  function confirmarPrecoPorPeso(aprovacao:AprovacaoPrecoPeso) {
    const atual=precoPorPesoPendente;
    if(!atual)return;
    const {item,linhaId}=atual;
    setItensComanda(anteriores=>{
      if(linhaId) return anteriores.map(linha=>linha.id===linhaId?
        {...linha,valorUnitario:valorCampo(aprovacao.valorAprovado),precoConfigurado:true,precoPorPeso:aprovacao}:linha);
      return [...anteriores,{id:crypto.randomUUID(),catalogoId:item.id,nome:item.nome,
        tipo:item.tipo,quantidade:1,valorUnitario:valorCampo(aprovacao.valorAprovado),
        precoConfigurado:true,precoPorPeso:aprovacao}];
    });
    setPrecoPorPesoPendente(null);
    setItemCatalogoId("");
    toast.success("Preço configurado aprovado e incluído na comanda.");
  }
  function atualizarItemComanda(id:string,campo:"quantidade"|"valorUnitario",valor:string){
    setItensComanda(atuais=>atuais.map(item=>{
      if (item.id !== id) return item;
      if (campo === "valorUnitario") return {
        ...item, valorUnitario: valor, precoEditadoManualmente: true, precoPorPeso: undefined,
        precoConfigurado: numeroMoeda(valor) !== null,
      };
      return item.tipo === "produto"
        ? { ...item, quantidade: Number(valor) || 0, quantidadeDigitada: valor }
        : { ...item, quantidade: Math.max(1, Math.floor(Number(valor) || 1)) };
    }));
  }
  function removerItemComanda(id:string) {
    if (itensComanda.some(item => item.id === id && item.automatico)) automaticosRemovidos.current.add(id);
    setItensComanda(atuais => atuais.filter(item => item.id !== id));
  }

  function etapaPreenchida(n:number){
    if(n===1)return Boolean(consulta.acessoRua||consulta.contatoAnimais||consulta.ambiente||consulta.moradia||consulta.ventilacao||consulta.apetite||consulta.exposicoes.length||consulta.vacinacao||consulta.vermifugacao||consulta.dieta||consulta.doencasPrevias||consulta.medicamentosRecentes||consulta.alergias);
    if(n===2)return Boolean(consulta.queixa.trim());
    if(n===3)return Object.values(consulta.sistemas).some(x=>x.sinais.length||x.observacoes.trim())||Object.values(consulta.oftalmo).some(v=>typeof v==="string"?v.trim():Object.values(v).some(x=>x.trim()));
    if(n===4)return Boolean(consulta.peso||consulta.temperatura||consulta.fc||consulta.fr||consulta.pas||consulta.glicemia||consulta.mucosas||consulta.hidratacao||consulta.dor||consulta.exameGeral);
    if(n===5)return Boolean(consulta.suspeitas||consulta.conduta||consulta.retorno);
    if(n===6)return Boolean(consulta.examesSolicitados);
    if(n===7)return receitaEmitida;
    return itensComanda.length>0&&itensSemPreco.length===0;
  }

  function encaminharParaInternacao(){
    if(!animal)return void toast.error("Animal não encontrado.");
    const especie = /gato|fel/i.test(animal.especie || "") ? "Gato" : /cao|cão|can/i.test(animal.especie || "") ? "Cachorro" : "";
    const relato = [
      "Encaminhado da consulta clínica.",
      consulta.exameGeral.trim() && `Exame físico: ${consulta.exameGeral.trim()}`,
      consulta.suspeitas.trim() && `Hipóteses / suspeitas: ${consulta.suspeitas.trim()}`,
    ].filter(Boolean).join("\n");
    navigate({ to:"/anamnese", search:{
      origem:"consulta",
      animal:animal.nome,
      especie,
      peso:consulta.peso || animal.peso || "",
      queixa:consulta.queixa,
      relato,
      conduta:consulta.conduta,
      atencao:consulta.retorno ? `Reavaliar: ${consulta.retorno}` : "",
    } as never });
  }

  async function salvarConsulta(){
    if (emEnvio.current) return;
    if (!animal) return void toast.error("Animal não encontrado.");
    if(!consulta.queixa.trim())return void toast.error("Informe a queixa principal.");
    if(!itensComanda.length)return void toast.error("Adicione pelo menos um item à comanda.");
    if(catalogoCarregando)return void toast.error("Aguarde a consulta dos preços do catálogo.");
    if(situacaoServicoAgenda==="pendente"||situacaoServicoAgenda==="erro")return void toast.error("Confirme o serviço do agendamento antes de finalizar.");
    if(itensSemPreco.length)return void toast.error("Preencha o valor de todos os itens da comanda.");
    if(itensDuplicados.length)return void toast.error("Resolva os itens repetidos antes de finalizar.");
    for (const item of itensComanda) {
      if (item.tipo !== "produto") continue;
      const erroQuantidade = validarQuantidadeProduto(item.quantidade, item.vendaPorPeso === true);
      if (erroQuantidade) return void toast.error(`${item.nome}. ${erroQuantidade}`);
    }
    const pesoConsulta = consulta.peso.trim() ? pesoValido(consulta.peso) : "";
    if (consulta.peso.trim() && !pesoConsulta) return void toast.error("Informe um peso válido em kg.");
    const consultaSalva = { ...consulta, peso: pesoConsulta || animal.peso || "" };
    const o=consulta.oftalmo;
    const linhaPar=(rotulo:string,p:OlhoValores,unidade="")=>(p.od||p.oe)?`${rotulo}: ${[p.od&&`OD ${p.od}${unidade}`,p.oe&&`OE ${p.oe}${unidade}`].filter(Boolean).join(" · ")}`:"";
    const oft=[linhaPar("Schirmer",o.schirmer," mm/min"),linhaPar("Fluoresceína",o.fluoresceina),linhaPar("Teste de Jones",o.jones),linhaPar("Rosa Bengala",o.rosaBengala),linhaPar("Lissamina Verde",o.lissaminaVerde),linhaPar("PIO",o.pio," mmHg"),o.equipamentoTonometria&&`Equipamento de tonometria: ${o.equipamentoTonometria}`,linhaPar("Reflexo pupilar direto",o.reflexoPupilarDireto),linhaPar("Reflexo pupilar consensual",o.reflexoPupilarConsensual),linhaPar("Deambulação",o.deambulacao),linhaPar("Pálpebras",o.palpebras),linhaPar("Conjuntiva",o.conjuntiva),linhaPar("Terceira pálpebra",o.terceiraPalpebra),linhaPar("Córnea",o.cornea),linhaPar("Câmara anterior",o.camaraAnterior),linhaPar("Íris e pupila",o.irisPupila),linhaPar("Cristalino",o.cristalino),linhaPar("Fundo de olho",o.fundoOlho),linhaPar("Reflexo de ameaça",o.reflexoAmeaca),linhaPar("Ofuscamento",o.ofuscamento)].filter(Boolean) as string[];
    const sistemas=Object.entries(consulta.sistemas).map(([s,v])=>{const p=[v.sinais.join(", "),v.observacoes].filter(Boolean); if(s==="Oftalmológico"&&oft.length)p.push(oft.join(" · ")); return [s,p.join(". ")] as const}).filter(([,t])=>t.trim());
    const detalhe=[
      `Queixa principal: ${consulta.queixa.trim()}`,
      `Tutor relata: ${[consulta.acessoRua&&`acesso à rua: ${consulta.acessoRua}`,consulta.contatoAnimais&&`contato com outros animais: ${consulta.contatoAnimais}`,consulta.ambiente&&`ambiente: ${consulta.ambiente}`,consulta.moradia&&`moradia: ${consulta.moradia}`,consulta.ventilacao&&`ventilação: ${consulta.ventilacao}`,consulta.apetite&&`apetite: ${consulta.apetite}`,consulta.exposicoes.length&&`exposição: ${consulta.exposicoes.join(", ")}`,consulta.vacinacao&&`vacinação: ${consulta.vacinacao}`,consulta.vermifugacao&&`vermifugação: ${consulta.vermifugacao}`,consulta.dieta&&`dieta: ${consulta.dieta}`,consulta.doencasPrevias&&`doenças prévias: ${consulta.doencasPrevias}`,consulta.medicamentosRecentes&&`medicamentos: ${consulta.medicamentosRecentes}`,consulta.alergias&&`alergias: ${consulta.alergias}`].filter(Boolean).join(" · ")||"sem informações adicionais"}`,
      ...(sistemas.length?["Observações por sistema:",...sistemas.map(([s,v])=>`- ${s}: ${v}`)]:[]),
      `Exame clínico: ${[consultaSalva.peso&&`peso ${consultaSalva.peso} kg`,consulta.temperatura&&`T ${consulta.temperatura} °C`,consulta.fc&&`FC ${consulta.fc}`,consulta.fr&&`FR ${consulta.fr}`,consulta.pas&&`PAS ${consulta.pas}`,consulta.glicemia&&`glicemia ${consulta.glicemia}`,consulta.mucosas&&`mucosas ${consulta.mucosas}`,consulta.hidratacao&&`hidratação ${consulta.hidratacao}`,consulta.dor&&`dor ${consulta.dor}`,consulta.exameGeral].filter(Boolean).join(" · ")||"não informado"}`,
      consulta.suspeitas&&`Hipóteses / suspeitas: ${consulta.suspeitas}`,
      consulta.conduta&&`Conduta / orientações: ${consulta.conduta}`,
      consulta.retorno&&`Retorno: ${consulta.retorno}`,
      consulta.retornoEm&&`Data indicada para retorno: ${consulta.retornoEm.split("-").reverse().join("/")}`,
      consulta.medicacoes&&`Medicações / receita: ${consulta.medicacoes}`,
      consulta.examesSolicitados&&`Exames solicitados: ${consulta.examesSolicitados}`,
    ].filter(Boolean).join("\n");
    if (!responsavel.id) {
      return void toast.error(
        "Não foi possível identificar o usuário responsável. Atualize a página ou entre novamente.",
      );
    }
    const criadaEm = new Date().toISOString();
    const itensPersistidos: ItemComandaPersistida[] = itensComanda.map((item) => ({
      id: item.id,
      descricao: item.nome,
      quantidade: item.quantidade,
      valorUnitario: centavosUnitarios(item.valorUnitario) / 100,
      criadoEm: criadaEm,
      criadoPor: responsavel.nome,
      tipo: item.tipo === "exame" ? "avulso" : item.tipo,
      origemAtendimento: origemItemAtendimento(item.automatico, item.tipo, item.veioDaAgenda),
      ...(item.catalogoId ? { catalogoItemId: item.catalogoId } : {}),
      ...(item.vendaPorPeso ? { vendaPorPeso: true } : {}),
      ...(item.precoPorPeso ? { precoPorPeso: item.precoPorPeso } : {}),
    }));
    emEnvio.current=true;
    setSalvandoConsulta(true);
    registroId.current ||= crypto.randomUUID();
    try {
      const {data: resultado,error}=await supabaseBanco.rpc("oricse_finalizar_atendimento",{
        p_clinica:clinicaAnimalId,p_animal:animal.id,p_agendamento:agendamentoId||null,
        p_registro:registroId.current,p_data:data,p_detalhe:detalhe,p_dados:consultaSalva as never,
        p_peso:pesoConsulta?Number(pesoConsulta):null,p_itens:itensPersistidos as never,
      });
      if(error||!resultado)throw new Error(error?.message||"Não foi possível confirmar o atendimento.");
      let retornoRegistrado = false;
      if (consulta.retornoEm) {
        try {
          const token = (await supabase.auth.getSession()).data.session?.access_token;
          if (!token) throw new Error("Sessão expirada.");
          await registrarRetornoClinico({ data: {
            accessToken: token, clinicaId: clinicaAnimalId, animalId: animal.id,
            origem: "consulta", origemId: registroId.current,
            titulo: "Reavaliação após consulta",
            orientacoes: consulta.retorno.trim(),
            dataPrevista: consulta.retornoEm,
          }});
          retornoRegistrado = true;
        } catch (erroRetorno) {
          console.error("Consulta salva, mas retorno não foi incluído na Gestão:", erroRetorno);
          toast.warning("Consulta salva, mas a Central de Relacionamento não confirmou o retorno. Registre-o manualmente na aba Retornos.");
        }
      }
      concluido.current = true;
      memoriaRascunho.current?.descartar();
      oricseStorage.removeItem(chaveRascunho);
      toast.success(retornoRegistrado
        ? "Consulta e comanda salvas. Retorno enviado à Central de Relacionamento."
        : "Consulta salva e comanda registrada.");
      navigate({to:"/animal",search:{animalId:animal.id,comandaId:resultado.comandaId} as never});
    } catch(error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o atendimento.");
    } finally {
      emEnvio.current=false;
      setSalvandoConsulta(false);
    }
  }

  async function salvarProcedimento(){ if (!animal) return void toast.error("Animal não encontrado."); if (!responsavel.id) return void toast.error("Não foi possível identificar o autor deste procedimento."); if(!procedimento.tipo.trim())return void toast.error("Informe a cirurgia ou procedimento.");
  if (acompanharPosCirurgico && !tutor?.id)
    return void toast.error("Vincule um tutor ao paciente para iniciar o acompanhamento pós-cirúrgico.");
  if (altaPosCirurgico && (altaPosCirurgico < data || altaPosCirurgico > hoje()))
    return void toast.error("A data de alta precisa ser válida e não pode ser anterior ao procedimento nem futura.");
  const detalhe=[procedimento.indicacao&&`Indicação: ${procedimento.indicacao}`,procedimento.equipe&&`Equipe: ${procedimento.equipe}`,procedimento.anestesia&&`Anestesia / sedação: ${procedimento.anestesia}`,procedimento.achados&&`Achados: ${procedimento.achados}`,procedimento.materiais&&`Materiais / técnica: ${procedimento.materiais}`,procedimento.intercorrencias&&`Intercorrências: ${procedimento.intercorrencias}`,procedimento.posOperatorio&&`Pós-operatório: ${procedimento.posOperatorio}`,procedimento.observacoes&&`Observações: ${procedimento.observacoes}`].filter(Boolean).join("\n"); const atual=ler<RegistroProntuario>(PRONTUARIO_KEY); const agora=new Date().toISOString(); const novo:RegistroProntuario={id:crypto.randomUUID(),animalId:animal.id,tutorId:tutor?.id,clinicaId:clinicaAnimalId,autorId:responsavel.id,autorNome:responsavel.nome,autorCrmv:responsavel.crmv||undefined,tipo:"Registros clínicos",titulo:procedimento.tipo.trim(),detalhe,data,criadoEm:agora,atualizadoEm:agora,status:"concluido",versao:1,subtipo:"Cirurgia / Procedimentos",dados:{
    ...procedimento,
    acompanhamentoCrm: acompanharPosCirurgico,
    dataAlta: altaPosCirurgico || null,
  }}; oricseStorage.setItem(PRONTUARIO_KEY,JSON.stringify([novo,...atual])); try { await descarregarOricseStorage(); } catch (error) { console.error("Procedimento não confirmado no banco:", error); toast.error("O procedimento ainda não foi confirmado no servidor. Tente novamente."); return; }
  concluido.current = true;
  memoriaRascunho.current?.descartar();
  if (acompanharPosCirurgico) {
    try {
      const { data: sessao, error: erroSessao } = await supabase.auth.getSession();
      if (erroSessao || !sessao.session?.access_token)
        throw new Error("Sessão expirada. Entre novamente.");
      const resultado = await criarJornadaPosCirurgica({
        data: {
          clinicaId: clinicaAnimalId, accessToken: sessao.session.access_token,
          registroId: novo.id,
        },
      });
      toast.success(`Procedimento salvo. ${resultado.planejadas} acompanhamento(s) pós-cirúrgico(s) preparado(s) na Central.`);
    } catch (erro) {
      console.error("Falha ao agendar acompanhamento pós-cirúrgico:", erro);
      toast.error("Procedimento salvo, mas os acompanhamentos não foram preparados. Confira a Central de Relacionamento.");
    }
  } else {
    toast.success("Procedimento salvo no prontuário.");
  }
  navigate({to:"/animal",search:{animalId:animal.id} as never}); }

  const abrirConsulta=()=>{if (!animal) return; setModo("consulta");setEtapa(1);setConsulta(f=>({...f,peso:animal.peso||f.peso}))};

  return <main className="mx-auto min-h-screen w-full max-w-[1500px] px-3 pb-28 pt-3 sm:px-5 sm:pt-4">
    <section className="rounded-xl border bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><PawPrint size={24}/></div>
          <div className="flex min-w-0 flex-1 flex-wrap items-stretch gap-y-3">
            <div className="min-w-0 pr-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Registro clínico</p>
              <div className="flex items-baseline gap-2">
                <h1 className="break-words text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{animal.nome}</h1>
                <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">#{String((animal as {codigo?:string}).codigo||animal.id).slice(0,8)}</span>
              </div>
            </div>
            <div className="min-w-0 self-center border-l px-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Espécie · Raça</p>
              <p className="mt-0.5 text-sm font-semibold">{animal.especie||"Não informada"}{animal.raca?` · ${animal.raca}`:""}</p>
            </div>
            <div className="min-w-0 self-center border-l px-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Sexo · Idade</p>
              <p className="mt-0.5 text-sm font-semibold">{[animal.sexo,idadeAnimal((animal as {nascimento?:string}).nascimento)].filter(Boolean).join(" · ")||"—"}</p>
            </div>
            <div className="min-w-0 self-center border-l px-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Tutor</p>
              <p className="mt-0.5 text-sm font-semibold">{tutor?.nome||"Não informado"}{tutor && codigoPublicoTutor(tutor) && <span className="ml-2 font-mono text-[11px] font-semibold text-primary">{codigoPublicoTutor(tutor)}</span>}</p>
            </div>
            <div className="min-w-0 self-center border-l px-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Contato</p>
              <p className="mt-0.5 break-all text-sm font-semibold">{[tutor?.telefone,(tutor as {email?:string}|undefined)?.email].filter(Boolean).join("  ·  ")||"—"}</p>
            </div>
          </div>
        </div>
        <Link to="/animal" search={{animalId:animal.id} as never} className="inline-flex min-h-9 items-center justify-center gap-1.5 self-start rounded-lg border bg-white px-3 text-xs font-semibold transition-colors hover:border-primary/40 hover:bg-primary/5 sm:self-center"><ArrowLeft size={15}/> Ficha do animal</Link>
      </div>
    </section>

    {!modo?<section aria-labelledby="tipo-atendimento-titulo" className="mx-auto mt-7 max-w-4xl sm:mt-10">
      <div className="mb-5 text-center sm:mb-6">
        <h2 id="tipo-atendimento-titulo" className="text-xl font-bold tracking-tight sm:text-2xl">Novo registro clínico</h2>
        <p className="mt-2 text-sm text-muted-foreground">Escolha o atendimento que deseja registrar no prontuário.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <AtendimentoCard icon={Stethoscope} titulo="Consulta" descricao="Anamnese, exame clínico, conduta, receita e solicitação de exames." acao="Iniciar consulta" onClick={abrirConsulta}/>
        <AtendimentoCard icon={Scissors} titulo="Cirurgia / Procedimento" descricao="Indicação, equipe, anestesia, achados e cuidados pós-operatórios." acao="Registrar procedimento" onClick={()=>setModo("procedimento")}/>
      </div>
    </section>:<div role="group" aria-label="Tipo de atendimento" className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border bg-white p-2 shadow-sm">
      <ModoButton ativo={modo==="consulta"} icon={Stethoscope} titulo="Consulta" onClick={abrirConsulta}/>
      <ModoButton ativo={modo==="procedimento"} icon={Scissors} titulo="Cirurgia / Procedimento" onClick={()=>setModo("procedimento")}/>
    </div>}

    {modo==="consulta"&&<section className="mt-4 overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="min-w-0 border-b bg-secondary/35 lg:border-b-0 lg:border-r">
          <label className="block p-3 text-sm font-semibold lg:hidden">
            Etapas da consulta
            <select value={etapa} onChange={(evento) => setEtapa(Number(evento.target.value))}
              className="mt-1 block min-h-11 w-full rounded-xl border bg-white px-3 text-base">
              {ETAPAS.map((item) => <option key={item.n} value={item.n}>{item.n}. {item.titulo}</option>)}
            </select>
          </label>
          <div className="hidden space-y-1 p-3 lg:block">{ETAPAS.map(item=><button key={item.n} type="button" aria-current={etapa===item.n?"step":undefined} onClick={()=>setEtapa(item.n)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${etapa===item.n?"bg-primary text-primary-foreground shadow-sm":"hover:bg-white"}`}><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${etapa===item.n?"bg-white/20":"bg-white text-primary"}`}>{etapaPreenchida(item.n)?<Check size={14}/>:item.n}</span><span className="min-w-0"><span className="block text-sm font-black">{item.titulo}</span><span className={`hidden text-[11px] lg:block ${etapa===item.n?"text-white/75":"text-muted-foreground"}`}>{item.subtitulo}</span></span></button>)}</div>
        </aside>
        <div className="min-w-0">
          <div className="border-b px-4 py-3"><p className="text-xs font-black uppercase tracking-wider text-primary">Etapa {etapa} de 8</p><h2 className="mt-0.5 text-xl font-black">{ETAPAS[etapa-1].titulo}</h2><p className="text-sm text-muted-foreground">{ETAPAS[etapa-1].subtitulo}</p></div>
          <div className="p-4 sm:p-5">
            {etapa===1&&<EtapaTutor consulta={consulta} setConsulta={setConsulta} toggleExposicao={toggleExposicao}/>}
            {etapa===2&&<Textarea grande label="Queixa principal *" value={consulta.queixa} onChange={v=>setConsulta({...consulta,queixa:v})} placeholder="Ex.: Tutor relata vômitos desde ontem, redução do apetite e apatia..."/>}
            {etapa===3&&<div className="space-y-2">{Object.entries(SISTEMAS).map(([sistema,sinais])=>{const item=consulta.sistemas[sistema]; const sinaisVisiveis=sinais.filter(sinal=>sinalPermitidoParaSexo(sinal,animal.sexo)); const oftTem=sistema==="Oftalmológico"&&Object.entries(consulta.oftalmo).some(([,v])=>typeof v==="string"?v.trim():Object.values(v).some(x=>x.trim())); const tem=Boolean(item.sinais.length||item.observacoes.trim()||oftTem); const abertoAgora=aberto===sistema; return <div key={sistema} className={`overflow-hidden rounded-xl border-l-4 border-primary ${tem?"border-primary/35 bg-primary/[0.02]":"border-border"}`}><button type="button" onClick={()=>setAberto(abertoAgora?null:sistema)} className="flex w-full items-center justify-between gap-3 bg-primary/[0.07] px-4 py-3.5 text-left transition-colors hover:bg-primary/[0.11]"><div className="flex items-center gap-2"><strong className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">{sistema}</strong>{tem&&<span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-black text-primary">preenchido</span>}</div>{abertoAgora?<ChevronUp size={17}/>:<ChevronDown size={17}/>}</button>{abertoAgora&&<div className="border-t p-3"><div className="flex flex-wrap gap-2">{sinaisVisiveis.length?sinaisVisiveis.map(sinal=><Chip key={sinal} ativo={item.sinais.includes(sinal)} onClick={()=>toggleSinal(sistema,sinal)}>{sinal}</Chip>):<span className="text-xs text-muted-foreground">Use o campo de observações.</span>}</div><textarea value={item.observacoes} onChange={e=>setConsulta(f=>({...f,sistemas:{...f.sistemas,[sistema]:{...item,observacoes:e.target.value}}}))} rows={3} placeholder="Observações deste sistema..." className="mt-3 w-full rounded-xl border p-3 text-sm outline-none focus:border-primary"/>{sistema==="Oftalmológico"&&<OftalmoCampos consulta={consulta} setConsulta={setConsulta} setOftalmoPar={setOftalmoPar}/>}</div>}</div>})}</div>}
            {etapa===4&&<>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Input label="Peso (kg)" value={consulta.peso} onChange={v=>setConsulta({...consulta,peso:v})}/>
                <Input label="Temperatura (°C)" value={consulta.temperatura} onChange={v=>setConsulta({...consulta,temperatura:v})}/>
                <Input label="FC (bpm)" value={consulta.fc} onChange={v=>setConsulta({...consulta,fc:v})}/>
                <Input label="FR (mpm)" value={consulta.fr} onChange={v=>setConsulta({...consulta,fr:v})}/>
                <Input label="PAS (mmHg)" value={consulta.pas} onChange={v=>setConsulta({...consulta,pas:v})}/>
                <Input label="Glicemia (mg/dL)" value={consulta.glicemia} onChange={v=>setConsulta({...consulta,glicemia:v})}/>
              </div>
              <section className="mt-4 rounded-2xl border border-primary/25 bg-primary/[0.035] p-4">
                <h3 className="text-sm font-black text-foreground">Avaliação clínica</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Select label="Mucosas" value={consulta.mucosas} onChange={v=>setConsulta({...consulta,mucosas:v})} opcoes={["Normocoradas","Hipocoradas","Hiperêmicas","Ictéricas","Cianóticas","Congestas","Hemorrágicas","Pigmentadas","Ressecadas","Úmidas","Não avaliadas","Outras alterações"]}/>
                  <Input label="Hidratação" value={consulta.hidratacao} onChange={v=>setConsulta({...consulta,hidratacao:v})}/>
                  <Select label="Dor" value={consulta.dor} onChange={v=>setConsulta({...consulta,dor:v})} opcoes={["Ausente","Leve","Moderada","Intensa","Não avaliável"]}/>
                </div>
              </section>
              <p className="mt-3 text-xs font-medium text-muted-foreground">Referência normal para {animal?.especie || "cão"}: temperatura {normaisPara(animal?.especie).temperatura} · FC {normaisPara(animal?.especie).fc} · FR {normaisPara(animal?.especie).fr} · PAS {normaisPara(animal?.especie).pas} · glicemia {normaisPara(animal?.especie).glicemia}</p>
              <div className="mt-3"><Textarea label="Exame físico / avaliação geral" value={consulta.exameGeral} onChange={v=>setConsulta({...consulta,exameGeral:v})}/></div>
            </>}
            {etapa===5&&<><div className="grid gap-4 md:grid-cols-2"><Textarea grande label="Hipóteses / suspeitas" value={consulta.suspeitas} onChange={v=>setConsulta({...consulta,suspeitas:v})}/><Textarea grande label="Conduta / orientações" value={consulta.conduta} onChange={v=>setConsulta({...consulta,conduta:v})}/></div><div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">Data do retorno (Central de Relacionamento)
                <input type="date" value={consulta.retornoEm} onChange={e=>setConsulta({...consulta,retornoEm:e.target.value})}
                  className="mt-1 min-h-12 w-full rounded-xl border bg-background px-3 font-normal"/>
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  Ao salvar a consulta, a equipe receberá um retorno para confirmar com o tutor. Deixe vazio se não for necessário.
                </span>
              </label>
              <Input label="Orientações para o retorno" value={consulta.retorno}
                onChange={v=>setConsulta({...consulta,retorno:v})} placeholder="Ex.: reavaliar em 7 dias ou antes se piorar"/>
            </div><section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/[0.04] p-4"><div><h3 className="font-black">Precisa de internação?</h3><p className="mt-1 text-sm text-muted-foreground">Abra a anamnese de internação com os dados desta consulta já preenchidos.</p></div><button type="button" onClick={encaminharParaInternacao} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground"><BedDouble size={18}/> Encaminhar para internação</button></section></>}
            {etapa===6&&<section className="rounded-2xl border bg-sky-50/40 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700"><FlaskConical size={22}/></div>
                <div><h3 className="text-lg font-black">Pedido de exames</h3><p className="text-sm text-muted-foreground">Selecione os exames necessários. Os itens serão levados automaticamente para a comanda.</p></div>
              </div>
              <div className="mt-4 space-y-4">{examesPorCategoria.map(grupo=><div key={grupo.categoria}>
                <p className="mb-2 text-xs font-black uppercase tracking-wide text-sky-800">{grupo.categoria}</p>
                <div className="flex flex-wrap gap-2">{grupo.itens.map(item=><Chip key={item.nome} ativo={examesSelecionados.includes(item.nome)} onClick={()=>toggleExame(item.nome)}>{item.nome}</Chip>)}</div>
              </div>)}</div>
              <div className="mt-4"><Textarea label="Outros exames / observações" value={consulta.examesSolicitados} onChange={v=>setConsulta({...consulta,examesSolicitados:v})} placeholder="Você também pode complementar manualmente o pedido..."/></div>
            </section>}
            {(etapa === 6 || examesAtivados) && clinicaAnimalId && (adminGlobal || pode("consultorio.atendimentos")) &&
              <div className={etapa === 6 ? "mt-4" : "hidden"}>
                <PainelExamesLaboratoriais key={clinicaAnimalId + ":" + animal.id} clinicaId={clinicaAnimalId} animalId={animal.id}
                  modoConsulta podeConfigurar={adminGlobal || pode("administracao.configuracoes")} />
              </div>}
            {(etapa===7||receituarioAtivado)&&<section className={etapa===7?"min-w-0 space-y-4":"hidden"}>
              <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-4">
                <h3 className="font-black">Receituário do paciente</h3>
                <p className="mt-1 text-sm text-muted-foreground">Preencha, assine e salve a receita aqui, dentro da consulta. Os dados do animal, do tutor e da clínica serão carregados automaticamente.</p>
              </div>
              <details className="rounded-2xl border bg-white p-4">
                <summary className="cursor-pointer text-sm font-black text-primary">Medicações da consulta com cálculo pelo peso (opcional)</summary>
                <div className="mt-4"><Medicacoes lista={consulta.medicacoesDetalhadas} pacienteId={animal.id} especie={animal.especie} peso={consulta.peso||animal.peso||""} onChange={medicacoesDetalhadas=>setConsulta(f=>({...f,medicacoesDetalhadas,medicacoes:resumoMedicacoes(medicacoesDetalhadas)}))}/></div>
                <div className="mt-4"><Textarea label="Medicações / observações da consulta" value={consulta.medicacoes} onChange={v=>setConsulta({...consulta,medicacoes:v})} placeholder="Observações para o prontuário clínico..."/></div>
              </details>
              <ProtegidoPorSenha area="receituario" titulo="Receituário protegido">
                <Receituario embutido animalIdInicial={animal.id} tutorIdInicial={tutor?.id} onSalva={()=>setReceitaEmitida(true)}/>
              </ProtegidoPorSenha>
            </section>}
            {etapa===8&&<div className="space-y-5">
              <section className="rounded-2xl border border-primary/20 bg-primary/[0.035] p-4 sm:p-5"><div className="flex items-start gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShoppingCart size={22}/></div><div><h3 className="text-lg font-black">Comanda desta consulta</h3><p className="text-sm text-muted-foreground">Revise o serviço agendado, a consulta e os exames sugeridos. Retire o que não será cobrado, acrescente o que faltou e confira os valores. A recepção recebe esta mesma comanda.</p></div></div><div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><select value={itemCatalogoId} onChange={e=>setItemCatalogoId(e.target.value)} disabled={catalogoCarregando} className="min-h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-primary"><option value="">{catalogoCarregando?"Carregando serviços e produtos...":"Adicionar serviço ou produto"}</option>{catalogo.map(item=><option key={item.id} value={item.id}>
        {item.nome} · {faixasValidas(item.faixas_peso).length ? "Preço configurado: aprovar" : moeda(Number(item.preco)||0)}
        {item.tipo === "produto" && ` · ${textoEstoqueProduto(item.estoqueAtual ?? null, item.vendaPorPeso === true)}`}
      </option>)}</select><button type="button" onClick={adicionarItemCatalogo} disabled={!itemCatalogoId} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground disabled:opacity-50"><Plus size={17}/> Adicionar</button></div>{precoPorPesoPendente && <div className="mt-3">
        <AprovarPrecoPorPeso
          item={precoPorPesoPendente.item}
          pesoInicial={Number(String(consulta.peso || animal.peso || 0).replace(",", ".")) || null}
          especie={animal.especie}
          sexo={animal.sexo}
          aprovadoPor={responsavel.nome}
          onAprovar={confirmarPrecoPorPeso}
          onCancelar={()=>setPrecoPorPesoPendente(null)}
        />
      </div>}
      {catalogoAviso&&<p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">{catalogoAviso} Você ainda pode preencher os valores manualmente.</p>}</section>
              {situacaoServicoAgenda === "pendente" && <p role="status" className="text-sm">Verificando o serviço do agendamento…</p>}
              {situacaoServicoAgenda === "erro" && (
                <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                  Não foi possível confirmar o serviço do agendamento.{" "}
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button type="button" className="underline" onClick={() => setVersaoServicoAgenda(v => v + 1)}>Tentar novamente</button>
                    <button type="button" className="underline" onClick={() => {setServicoAgenda(null);setSituacaoServicoAgenda("manual");}}>
                      Conferir sem o serviço da agenda
                    </button>
                  </div>
                </div>
              )}
              {situacaoServicoAgenda === "manual" && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                  O serviço da agenda e a consulta padrão não foram adicionados. Inclua só o que deve ser cobrado.
                </p>
              )}
              {situacaoServicoAgenda === "pronto" && servicoAgenda && !catalogoCarregando && !servicoAgendadoNoCatalogo && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                  O serviço agendado{servicoAgenda.nome ? ` (${servicoAgenda.nome})` : ""} não está disponível no catálogo.
                  Ele não foi incluído. Confira o que deve ser cobrado.
                </p>
              )}
              {itensDuplicados.length > 0 && (
                <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                  Item repetido: {itensDuplicados.join(", ")}. Mantenha uma única linha e ajuste a quantidade nela.
                </p>
              )}
              <section className="overflow-hidden rounded-2xl border"><div className="hidden grid-cols-[minmax(0,1fr)_90px_150px_130px_44px] gap-3 border-b bg-muted/40 px-4 py-3 text-xs font-black uppercase tracking-wide text-muted-foreground sm:grid"><span>Item</span><span>Qtd.</span><span>Valor unitário</span><span>Subtotal</span><span/></div>{itensComanda.length?itensComanda.map(item=>{return <div key={item.id} className="grid gap-3 border-b p-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_90px_150px_130px_44px] sm:items-center"><div className="min-w-0"><div className="font-bold">{item.nome}</div><div className="mt-1 flex flex-wrap gap-1"><span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">{item.tipo}</span><span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">{ORIGENS_ITEM_ATENDIMENTO[origemItemAtendimento(item.automatico, item.tipo, item.veioDaAgenda)]}</span>{!item.precoConfigurado&&<span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">preço não aprovado</span>}
      {item.precoPorPeso && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
        {item.precoPorPeso.faixaEscolhida} · Aprovado por {item.precoPorPeso.aprovadoPor}
      </span>}
      {item.catalogoId && faixasValidas(catalogo.find(c=>c.id===item.catalogoId)?.faixas_peso).length>0 &&
        <button type="button" onClick={()=>{const encontrado=catalogo.find(c=>c.id===item.catalogoId);if(encontrado)setPrecoPorPesoPendente({item:encontrado,linhaId:item.id});}}
          className="rounded-full border px-2 py-0.5 text-[10px] font-bold text-primary">
          Reaprovar valor
        </button>}</div></div><label className="text-xs font-bold text-muted-foreground sm:text-transparent">{item.vendaPorPeso ? "Peso em kg" : "Quantidade"}<input aria-label={`${item.vendaPorPeso ? "Peso em kg" : "Quantidade"} de ${item.nome}`} type="number" min={item.tipo === "produto" ? 0.001 : 1} step={item.tipo === "produto" ? 0.001 : 1} value={item.quantidadeDigitada ?? item.quantidade} onChange={e=>atualizarItemComanda(item.id,"quantidade",e.target.value)} className="mt-1 min-h-10 w-full rounded-xl border bg-white px-3 text-sm font-normal text-foreground outline-none focus:border-primary sm:mt-0"/></label><label className="text-xs font-bold text-muted-foreground sm:text-transparent">{item.vendaPorPeso ? "Valor por kg" : "Valor unitário"}<input aria-label={`Valor de ${item.nome}`} inputMode="decimal" value={item.valorUnitario} disabled={Boolean(item.catalogoId && faixasValidas(catalogo.find(c=>c.id===item.catalogoId)?.faixas_peso).length)}
      onChange={e=>atualizarItemComanda(item.id,"valorUnitario",e.target.value)} placeholder="0,00" className={`mt-1 min-h-10 w-full rounded-xl border bg-white px-3 text-sm font-normal text-foreground outline-none focus:border-primary sm:mt-0 ${numeroMoeda(item.valorUnitario)===null?"border-amber-400":""}`}/></label><div><span className="text-xs font-bold text-muted-foreground sm:hidden">Subtotal</span><strong className="mt-1 block sm:mt-0">{moeda(subtotalComandaCentavos(item)/100)}</strong></div><button type="button" onClick={()=>removerItemComanda(item.id)} aria-label={`Remover ${item.nome}`} className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-rose-50 hover:text-rose-600"><Trash2 size={17}/></button></div>}):<div className="p-8 text-center text-sm text-muted-foreground">Nenhum item na comanda.</div>}</section>
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-950 p-5 text-white"><div><p className="text-xs font-bold uppercase tracking-wide text-white/60">Total da comanda</p><p className="mt-1 text-3xl font-black">{moeda(totalComanda)}</p></div><div className="text-right text-sm text-white/70"><p>{tutor?.nome||"Tutor não informado"}</p><p>{animal.nome}</p></div></section>
            </div>}
          </div>
          <div className="sticky bottom-0 flex flex-wrap items-end justify-between gap-3 border-t bg-white/95 px-4 py-3 backdrop-blur sm:px-5"><label className="text-xs font-bold">Data da consulta<input type="date" value={data} onChange={e=>setData(e.target.value)} className="mt-1 block min-h-10 rounded-xl border bg-white px-3 text-sm font-normal"/></label><div className="ml-auto flex gap-2">{etapa>1&&<button onClick={()=>setEtapa(etapa-1)} className="rounded-xl border px-4 py-2.5 text-sm font-bold">Anterior</button>}{etapa<8?<button onClick={()=>setEtapa(etapa+1)} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-black text-primary-foreground">{etapa===7?"Ir para a comanda":"Próximo"}</button>:<button disabled={salvandoConsulta||catalogoCarregando||(situacaoServicoAgenda==="pendente"||situacaoServicoAgenda==="erro")} onClick={()=>void salvarConsulta()} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-black text-primary-foreground"><Save size={16}/> {salvandoConsulta ? "Salvando…" : "Finalizar consulta e lançar"}</button>}</div></div>
        </div>
      </div>
    </section>}

    {modo==="procedimento"&&<section className="mt-4 rounded-2xl border bg-white shadow-sm"><Cabecalho titulo="Cirurgia / Procedimento" subtitulo="Registro objetivo do procedimento e do pós-operatório."/><div className="p-4 sm:p-5"><div className="grid gap-3 md:grid-cols-2"><Input label="Cirurgia / procedimento *" value={procedimento.tipo} onChange={v=>setProcedimento({...procedimento,tipo:v})}/><Input label="Equipe" value={procedimento.equipe} onChange={v=>setProcedimento({...procedimento,equipe:v})}/><Textarea label="Indicação" value={procedimento.indicacao} onChange={v=>setProcedimento({...procedimento,indicacao:v})}/><Textarea label="Anestesia / sedação" value={procedimento.anestesia} onChange={v=>setProcedimento({...procedimento,anestesia:v})}/><Textarea label="Achados" value={procedimento.achados} onChange={v=>setProcedimento({...procedimento,achados:v})}/><Textarea label="Materiais / técnica" value={procedimento.materiais} onChange={v=>setProcedimento({...procedimento,materiais:v})}/><Textarea label="Intercorrências" value={procedimento.intercorrencias} onChange={v=>setProcedimento({...procedimento,intercorrencias:v})}/><Textarea label="Pós-operatório" value={procedimento.posOperatorio} onChange={v=>setProcedimento({...procedimento,posOperatorio:v})}/></div><div className="mt-3"><Textarea label="Observações" value={procedimento.observacoes} onChange={v=>setProcedimento({...procedimento,observacoes:v})}/></div>
      <div className="mt-4 space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" checked={acompanharPosCirurgico}
            onChange={e => setAcompanharPosCirurgico(e.target.checked)}
            className="mt-1 h-4 w-4 accent-primary" />
          <span>
            <span className="block font-bold">Criar acompanhamento pós-cirúrgico na Central de Relacionamento</span>
            <span className="block text-xs text-muted-foreground">Após salvar o procedimento concluído, preparar tarefas D+1, D+3, D+7 e D+10. A equipe revisa e envia cada mensagem manualmente.</span>
          </span>
        </label>
        {acompanharPosCirurgico && <label className="block text-sm font-medium">
          Data da alta (opcional)
          <input type="date" min={data} max={hoje()} value={altaPosCirurgico}
            onChange={e => setAltaPosCirurgico(e.target.value)}
            className="mt-1 block min-h-10 rounded-lg border bg-white px-3" />
          <span className="mt-1 block text-xs text-muted-foreground">Se informada, os prazos serão calculados a partir da alta. Caso contrário, da data do procedimento.</span>
        </label>}
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t pt-4"><label className="text-sm font-bold">Data<input type="date" value={data} onChange={e=>setData(e.target.value)} className="mt-1 block min-h-10 rounded-xl border bg-white px-3 font-normal"/></label><button onClick={salvarProcedimento} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 font-black text-primary-foreground"><Save size={17}/> Salvar registro</button></div></div></section>}

  </main>;
}

function EtapaTutor({consulta,setConsulta,toggleExposicao}:{consulta:ConsultaForm;setConsulta:React.Dispatch<React.SetStateAction<ConsultaForm>>;toggleExposicao:(x:string)=>void}){return <><div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4"><SimNaoCampo label="Tem acesso à rua?" value={consulta.acessoRua} onChange={v=>setConsulta({...consulta,acessoRua:v})}/><SimNaoCampo label="Contato com outros animais?" value={consulta.contatoAnimais} onChange={v=>setConsulta({...consulta,contatoAnimais:v})}/><Select label="Ambiente" value={consulta.ambiente} onChange={v=>setConsulta({...consulta,ambiente:v})} opcoes={["Casa","Apartamento","Sítio / chácara","Canil / gatil","Outro"]}/><Select label="Moradia" value={consulta.moradia} onChange={v=>setConsulta({...consulta,moradia:v})} opcoes={["Interno","Externo","Misto","Não informado"]}/><Select label="Ventilação" value={consulta.ventilacao} onChange={v=>setConsulta({...consulta,ventilacao:v})} opcoes={["Boa","Regular","Ruim","Não informado"]}/><Select label="Apetite" value={consulta.apetite} onChange={v=>setConsulta({...consulta,apetite:v})} opcoes={["Normal","Reduzido","Ausente","Aumentado","Seletivo"]}/><Input label="Vacinação" value={consulta.vacinacao} onChange={v=>setConsulta({...consulta,vacinacao:v})}/><Input label="Vermifugação" value={consulta.vermifugacao} onChange={v=>setConsulta({...consulta,vermifugacao:v})}/></div><div className="mt-4"><div className="mb-2 text-sm font-bold">Exposição</div><div className="flex flex-wrap gap-2">{["Fumaça","Poeira","Produtos químicos","Queimadas","Plantas","Lixo","Animais silvestres"].map(x=><Chip key={x} ativo={consulta.exposicoes.includes(x)} onClick={()=>toggleExposicao(x)}>{x}</Chip>)}</div></div><div className="mt-4 grid gap-3 md:grid-cols-2"><Textarea label="Dieta / alimentação" value={consulta.dieta} onChange={v=>setConsulta({...consulta,dieta:v})}/><Textarea label="Doenças prévias" value={consulta.doencasPrevias} onChange={v=>setConsulta({...consulta,doencasPrevias:v})}/><Textarea label="Medicamentos recentes" value={consulta.medicamentosRecentes} onChange={v=>setConsulta({...consulta,medicamentosRecentes:v})}/><Textarea label="Alergias conhecidas" value={consulta.alergias} onChange={v=>setConsulta({...consulta,alergias:v})}/></div></>}
function AtendimentoCard({icon:Icon,titulo,descricao,acao,onClick}:{icon:typeof Stethoscope;titulo:string;descricao:string;acao:string;onClick:()=>void}){
  return <button type="button" onClick={onClick} aria-label={acao} className="group flex h-full w-full flex-col rounded-2xl border bg-white p-5 text-left shadow-sm transition hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:rounded-3xl sm:p-7">
    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground"><Icon size={28}/></div>
    <h3 className="mt-5 text-xl font-bold tracking-tight">{titulo}</h3>
    <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{descricao}</p>
    <div className="mt-6 flex w-full items-center justify-between gap-3 border-t pt-4 text-sm font-semibold text-primary"><span>{acao}</span><ArrowRight size={19} className="shrink-0 transition-transform group-hover:translate-x-1"/></div>
  </button>;
}
function ModoButton({ativo,icon:Icon,titulo,onClick}:{ativo:boolean;icon:typeof Stethoscope;titulo:string;onClick:()=>void}){
  return <button type="button" aria-pressed={ativo} onClick={onClick} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${ativo?"bg-primary text-primary-foreground":"bg-white text-muted-foreground hover:bg-primary/5 hover:text-primary"}`}><Icon size={18} className="shrink-0"/><span>{titulo}</span></button>;
}
function Cabecalho({titulo,subtitulo}:{titulo:string;subtitulo:string}){return <div className="border-b bg-muted/20 px-4 py-3"><h2 className="flex items-center gap-2 text-lg font-black"><ClipboardPlus size={18} className="text-primary"/>{titulo}</h2><p className="mt-0.5 text-xs text-muted-foreground">{subtitulo}</p></div>}
function Input({label,value,onChange,placeholder}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string}){return <label className="block text-sm font-bold">{label}<input value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} className="mt-1 min-h-10 w-full rounded-xl border bg-white px-3 font-normal outline-none focus:border-primary"/></label>}
function Textarea({label,value,onChange,placeholder,grande}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string;grande?:boolean}){return <label className="block text-sm font-bold">{label}<textarea value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} rows={grande?7:3} className="mt-1 w-full rounded-xl border bg-white p-3 font-normal outline-none focus:border-primary"/></label>}
function Select({label,value,onChange,opcoes}:{label:string;value:string;onChange:(v:string)=>void;opcoes:string[]}){return <label className="block text-sm font-bold">{label}<select value={value} onChange={e=>onChange(e.target.value)} className="mt-1 min-h-10 w-full rounded-xl border bg-white px-3 font-normal"><option value="">Selecione</option>{opcoes.map(x=><option key={x}>{x}</option>)}</select></label>}
function SimNaoCampo({label,value,onChange}:{label:string;value:SimNao;onChange:(v:SimNao)=>void}){return <div><div className="text-sm font-bold">{label}</div><div className="mt-1 flex gap-2">{(["Sim","Não"] as SimNao[]).map(x=><button key={x} type="button" onClick={()=>onChange(x)} className={`min-h-10 flex-1 rounded-xl border px-3 text-sm font-bold ${value===x?"border-primary bg-primary/10 text-primary":"bg-white"}`}>{x}</button>)}</div></div>}
function Chip({ativo,onClick,children}:{ativo:boolean;onClick:()=>void;children:React.ReactNode}){return <button type="button" onClick={onClick} className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${ativo?"border-primary bg-primary text-primary-foreground":"bg-white hover:border-primary/50"}`}>{children}</button>}

function OftalmoCampos({consulta,setConsulta,setOftalmoPar}:{consulta:ConsultaForm;setConsulta:React.Dispatch<React.SetStateAction<ConsultaForm>>;setOftalmoPar:(chave:keyof Omit<OftalmoForm,"equipamentoTonometria">,olho:keyof OlhoValores,valor:string)=>void}){return <div className="mt-4 rounded-xl border bg-slate-50/50 p-3"><div className="mb-3"><h4 className="font-black">Exames oftalmológicos</h4><p className="text-xs text-muted-foreground">OD e OE. Preencha somente o que foi realizado.</p></div><div className="overflow-x-auto"><div className="min-w-[650px]"><div className="grid grid-cols-[170px_1fr_1fr] gap-2 border-b pb-2 text-xs font-black uppercase text-muted-foreground"><div>Teste</div><div>OD</div><div>OE</div></div><OftEntrada label="Schirmer" od={consulta.oftalmo.schirmer.od} oe={consulta.oftalmo.schirmer.oe} unidade="mm/min" onOd={v=>setOftalmoPar("schirmer","od",v)} onOe={v=>setOftalmoPar("schirmer","oe",v)}/><OftSelect label="Fluoresceína" od={consulta.oftalmo.fluoresceina.od} oe={consulta.oftalmo.fluoresceina.oe} opcoes={["Positivo","Negativo"]} onOd={v=>setOftalmoPar("fluoresceina","od",v)} onOe={v=>setOftalmoPar("fluoresceina","oe",v)}/><OftSelect label="Teste de Jones" od={consulta.oftalmo.jones.od} oe={consulta.oftalmo.jones.oe} opcoes={["Positivo","Negativo"]} onOd={v=>setOftalmoPar("jones","od",v)} onOe={v=>setOftalmoPar("jones","oe",v)}/><OftSelect label="Rosa Bengala" od={consulta.oftalmo.rosaBengala.od} oe={consulta.oftalmo.rosaBengala.oe} opcoes={["Positivo","Negativo"]} onOd={v=>setOftalmoPar("rosaBengala","od",v)} onOe={v=>setOftalmoPar("rosaBengala","oe",v)}/><OftSelect label="Lissamina Verde" od={consulta.oftalmo.lissaminaVerde.od} oe={consulta.oftalmo.lissaminaVerde.oe} opcoes={["Positivo","Negativo"]} onOd={v=>setOftalmoPar("lissaminaVerde","od",v)} onOe={v=>setOftalmoPar("lissaminaVerde","oe",v)}/><OftEntrada label="PIO" od={consulta.oftalmo.pio.od} oe={consulta.oftalmo.pio.oe} unidade="mmHg" onOd={v=>setOftalmoPar("pio","od",v)} onOe={v=>setOftalmoPar("pio","oe",v)}/></div></div><div className="mt-4 border-t pt-3"><h4 className="font-black">Avaliação das estruturas oculares</h4><p className="mt-1 text-xs text-muted-foreground">Registre os achados separadamente para OD e OE.</p><div className="mt-2 grid gap-2 sm:grid-cols-2"><OftEntrada label="Pálpebras" unidade="" od={consulta.oftalmo.palpebras.od} oe={consulta.oftalmo.palpebras.oe} onOd={v=>setOftalmoPar("palpebras","od",v)} onOe={v=>setOftalmoPar("palpebras","oe",v)}/><OftEntrada label="Conjuntiva" unidade="" od={consulta.oftalmo.conjuntiva.od} oe={consulta.oftalmo.conjuntiva.oe} onOd={v=>setOftalmoPar("conjuntiva","od",v)} onOe={v=>setOftalmoPar("conjuntiva","oe",v)}/><OftEntrada label="Terceira pálpebra" unidade="" od={consulta.oftalmo.terceiraPalpebra.od} oe={consulta.oftalmo.terceiraPalpebra.oe} onOd={v=>setOftalmoPar("terceiraPalpebra","od",v)} onOe={v=>setOftalmoPar("terceiraPalpebra","oe",v)}/><OftEntrada label="Córnea" unidade="" od={consulta.oftalmo.cornea.od} oe={consulta.oftalmo.cornea.oe} onOd={v=>setOftalmoPar("cornea","od",v)} onOe={v=>setOftalmoPar("cornea","oe",v)}/><OftEntrada label="Câmara anterior" unidade="" od={consulta.oftalmo.camaraAnterior.od} oe={consulta.oftalmo.camaraAnterior.oe} onOd={v=>setOftalmoPar("camaraAnterior","od",v)} onOe={v=>setOftalmoPar("camaraAnterior","oe",v)}/><OftEntrada label="Íris e pupila" unidade="" od={consulta.oftalmo.irisPupila.od} oe={consulta.oftalmo.irisPupila.oe} onOd={v=>setOftalmoPar("irisPupila","od",v)} onOe={v=>setOftalmoPar("irisPupila","oe",v)}/><OftEntrada label="Cristalino" unidade="" od={consulta.oftalmo.cristalino.od} oe={consulta.oftalmo.cristalino.oe} onOd={v=>setOftalmoPar("cristalino","od",v)} onOe={v=>setOftalmoPar("cristalino","oe",v)}/><OftEntrada label="Fundo de olho" unidade="" od={consulta.oftalmo.fundoOlho.od} oe={consulta.oftalmo.fundoOlho.oe} onOd={v=>setOftalmoPar("fundoOlho","od",v)} onOe={v=>setOftalmoPar("fundoOlho","oe",v)}/></div></div><div className="mt-3 max-w-xl"><Input label="Equipamento de tonometria" value={consulta.oftalmo.equipamentoTonometria} onChange={v=>setConsulta(f=>({...f,oftalmo:{...f.oftalmo,equipamentoTonometria:v}}))}/></div><div className="mt-4 border-t pt-3"><h4 className="font-black">Reflexos e respostas</h4><div className="mt-2 overflow-x-auto"><div className="min-w-[650px]"><OftSelect label="Reflexo pupilar direto" od={consulta.oftalmo.reflexoPupilarDireto.od} oe={consulta.oftalmo.reflexoPupilarDireto.oe} opcoes={["Presente","Reduzido","Ausente"]} onOd={v=>setOftalmoPar("reflexoPupilarDireto","od",v)} onOe={v=>setOftalmoPar("reflexoPupilarDireto","oe",v)}/><OftSelect label="Reflexo pupilar consensual" od={consulta.oftalmo.reflexoPupilarConsensual.od} oe={consulta.oftalmo.reflexoPupilarConsensual.oe} opcoes={["Presente","Reduzido","Ausente"]} onOd={v=>setOftalmoPar("reflexoPupilarConsensual","od",v)} onOe={v=>setOftalmoPar("reflexoPupilarConsensual","oe",v)}/><OftSelect label="Deambulação" od={consulta.oftalmo.deambulacao.od} oe={consulta.oftalmo.deambulacao.oe} opcoes={["Normal","Alterada","Ausente"]} onOd={v=>setOftalmoPar("deambulacao","od",v)} onOe={v=>setOftalmoPar("deambulacao","oe",v)}/><OftSelect label="Reflexo de ameaça" od={consulta.oftalmo.reflexoAmeaca.od} oe={consulta.oftalmo.reflexoAmeaca.oe} opcoes={["Presente","Reduzido","Ausente"]} onOd={v=>setOftalmoPar("reflexoAmeaca","od",v)} onOe={v=>setOftalmoPar("reflexoAmeaca","oe",v)}/><OftSelect label="Ofuscamento" od={consulta.oftalmo.ofuscamento.od} oe={consulta.oftalmo.ofuscamento.oe} opcoes={["Presente","Reduzido","Ausente"]} onOd={v=>setOftalmoPar("ofuscamento","od",v)} onOe={v=>setOftalmoPar("ofuscamento","oe",v)}/></div></div></div></div>}
function OftEntrada({label,od,oe,unidade,onOd,onOe}:{label:string;od:string;oe:string;unidade:string;onOd:(v:string)=>void;onOe:(v:string)=>void}){const campo=(valor:string,onChange:(v:string)=>void)=><div className="relative"><input value={valor} onChange={e=>onChange(e.target.value)} className="min-h-10 w-full rounded-xl border bg-white px-3 pr-16 text-sm"/><span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">{unidade}</span></div>; return <div className="grid grid-cols-[170px_1fr_1fr] items-center gap-2 border-b py-2"><div className="text-sm font-semibold">{label}</div>{campo(od,onOd)}{campo(oe,onOe)}</div>}
function OftSelect({label,od,oe,opcoes,onOd,onOe}:{label:string;od:string;oe:string;opcoes:string[];onOd:(v:string)=>void;onOe:(v:string)=>void}){const campo=(valor:string,onChange:(v:string)=>void)=><select value={valor} onChange={e=>onChange(e.target.value)} className="min-h-10 w-full rounded-xl border bg-white px-2 text-sm"><option value="">Selecione</option>{opcoes.map(x=><option key={x}>{x}</option>)}</select>; return <div className="grid grid-cols-[170px_1fr_1fr] items-center gap-2 border-b py-2"><div className="text-sm font-semibold">{label}</div>{campo(od,onOd)}{campo(oe,onOe)}</div>}
