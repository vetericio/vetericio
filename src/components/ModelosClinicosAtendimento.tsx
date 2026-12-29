import { EscolherEmissaoIcp } from "@/components/EscolherEmissaoIcp";
import { AssinarDocumento } from "@/components/AssinarDocumento";
import { ProtegidoPorSenha } from "@/components/ProtegidoPorSenha";
import { Dialog as DialogAssinatura, DialogContent as ConteudoAssinatura, DialogTitle as TituloAssinatura, DialogDescription as DescricaoAssinatura } from "@/components/ui/dialog";
import { VacinasDocumento, type LinhaVacina } from "@/components/VacinasDocumento";
import { pendenciasVacinacao, textoVacinacao, type TipoDocumentoVacinacao } from "@/lib/documentos-vacinacao";
import { usePermissoes } from "@/hooks/usePermissoes";
import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_DOCUMENTOS } from "@/lib/demo-alvorada";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { abrirRascunhoNavegacao, lerRascunhoDaOrigem } from "@/lib/rascunhos-navegacao";
import { FileDown, FileText, Save, ShieldAlert, FileCheck2, Upload, Eye, EyeOff, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { obterAutorClinico } from "@/lib/perfil-clinico";
import { obterDadosReceituario } from "@/lib/receituario-contexto.functions";
import { listarModelosClinicos } from "@/lib/oricse-storage.functions";
import { enviarArquivoDrive } from "@/lib/drive.functions";
import { registrarDocumentoClinicoAssinado, alterarPublicacaoDocumentoClinico } from "@/lib/documento-clinico.functions";

import { obterModeloDocumentoEmissao, obterTermosClinicosParaEmissao } from "@/lib/configuracoes-clinica.functions";
import { CAMPOS_TERMOS, cpfValidoTermo, pendenciasTermo, prepararConteudoTermo, type CodigoTermoClinico, type DadosTermo } from "@/lib/termos-clinicos-validacao";
import { DOCUMENTOS, MODELOS_BASE_CLINICOS, extrairCorpoModeloClinico, formatarDataDocumento, formatarDataExtensoDocumento, preencherTextoDocumento, valoresModeloDocumento } from "@/lib/modelos-documentos";
import { criarPdfComModelo, prepararPapelDocumento } from "@/lib/modelos-documentos-pdf";

type TipoClinico = "pedido" | "documento" | "termo";
type PadraoClinico = Awaited<ReturnType<typeof obterModeloDocumentoEmissao>>;
export type ModeloClinico = { id: string; nome: string; categoria: string; texto: string; versao: number; tipoTermo?: CodigoTermoClinico; vacinacao?: TipoDocumentoVacinacao };
type Contexto = Awaited<ReturnType<typeof obterDadosReceituario>>;
export type IdentificacaoAvulsa = {
  animal: Omit<NonNullable<Contexto["animal"]>, "id">;
  tutor: Omit<NonNullable<Contexto["tutor"]>, "id">;
};

export async function carregarModelosClinicos(clinicaId: string, accessToken: string): Promise<ModeloClinico[]> {
  const [lista, termos] = await Promise.all([
    listarModelosClinicos({ data: {accessToken, clinicaId} }),
    obterTermosClinicosParaEmissao({ data: {accessToken, clinicaId} })
      .catch(() => ({situacao: "aguardando_homologacao" as const, modelos: []})),
  ]);
  // Receitas usam o fluxo próprio de assinatura e geração.
  return [
    ...MODELOS_BASE_CLINICOS.map(base => ({
      ...base, versao: 0,
      ...("vacinacao" in base ? { texto: base.vacinacao === "vacina"
        ? "Declaro que as vacinas indicadas abaixo foram aplicadas no animal identificado."
        : "Declaro que examinei o animal identificado e que ele está clinicamente apto para o trânsito nacional na data da avaliação." }
        : { nome: DOCUMENTOS[base.categoria].titulo, texto: DOCUMENTOS[base.categoria].exemplo }),
    })),
    ...lista.filter(item => item.categoria !== "receita" && !MODELOS_BASE_CLINICOS.some(base => base.id === item.id)),
    ...termos.modelos.map(item => ({ ...item, tipoTermo: item.tipoTermo as CodigoTermoClinico })),
  ];
}

function textoInicialModelo(m: ModeloClinico, dados: Contexto, configuracao: PadraoClinico) {
  const base = !m.vacinacao && MODELOS_BASE_CLINICOS.some(item => item.id === m.id);
  return preencher(extrairCorpoModeloClinico(base && configuracao.modelo.texto ? configuracao.modelo.texto : m.texto), dados, configuracao.identidade);
}

function preencher(texto: string, dados: Contexto, identidade?: PadraoClinico["identidade"]) {
  const valores: Record<string,string> = {
    ...(identidade ? valoresModeloDocumento(identidade, { paciente: "", tutor: "", data: "" }) : {}),
    clinica: dados.clinicaNome || "",
    endereco_clinica: dados.clinicaEndereco || "",
    paciente: dados.animal?.nome || "",
    especie: dados.animal?.especie || "",
    raca: dados.animal?.raca || "",
    tutor: dados.tutor?.nome || "",
    data: formatarDataExtensoDocumento(new Date().toLocaleDateString("pt-BR")),
    veterinario: "{{veterinario}}",
    crmv: "{{crmv}}",
  };
  return preencherTextoDocumento(texto, valores);
}
type RascunhoTextoAvulso = { origem: string; conteudo: string };
export function ModelosClinicosAtendimento({ animalId: animalEscolhido, clinicaId: clinicaEsperada, modeloAvulso, identificacaoAvulsa, rascunhoAvulsoUsuarioId }: {
  animalId?: string; clinicaId?: string; modeloAvulso?: ModeloClinico; identificacaoAvulsa?: IdentificacaoAvulsa; rascunhoAvulsoUsuarioId?: string;
} = {}) {
  const { adminGlobal, pode } = usePermissoes();
  const podeEmitirVacinas = adminGlobal || pode("consultorio.receituario");
  const demoAlvorada = useDemoAlvorada();
  const [profissional,setProfissional] = useState<Awaited<ReturnType<typeof obterAutorClinico>> | null>(null);
  const [modelos,setModelos] = useState<ModeloClinico[]>([]);
  const [dados,setDados] = useState<Contexto | null>(null);
  const [selecionado,setSelecionado] = useState("");
  const [conteudo,setConteudo] = useState("");
  const [textoInicial, setTextoInicial] = useState("");
  const [padrao, setPadrao] = useState<PadraoClinico | null>(null);
  const [abrindoModelo, setAbrindoModelo] = useState(false);
  const [carregando,setCarregando] = useState(true);
  const [emitindo,setEmitindo] = useState(false);
  const [documentoIcp,setDocumentoIcp]=useState<{bytes:Uint8Array;nome:string}|null>(null);
  const [documentoImagem,setDocumentoImagem]=useState<{bytes:Uint8Array;nome:string}|null>(null);
  const [erro,setErro] = useState("");
  const [referencia,setReferencia] = useState<{id:string;versao:number}|null>(null);
  const [arquivoAssinado,setArquivoAssinado] = useState<File|null>(null);
  const [assinaturaConferida,setAssinaturaConferida] = useState(false);
  const [registro,setRegistro] = useState<{id:string;visivel:boolean}|null>(null);
  const [publicando,setPublicando] = useState(false);
  const [uploadPendente,setUploadPendente] = useState<string|null>(null);
  const [vacinas, setVacinas] = useState<LinhaVacina[]>([]);
  const [exameConfirmado, setExameConfirmado] = useState(false);
  const [camposTermo,setCamposTermo] = useState<Record<string,string>>({});
  const [recusaAssinaturaTermo,setRecusaAssinaturaTermo] = useState(false);
  const memoriaRascunho = useRef<{ memoria: NonNullable<ReturnType<typeof abrirRascunhoNavegacao<RascunhoTextoAvulso>>>; origem: string } | null>(null);
  function descartarRascunho() {
    memoriaRascunho.current?.memoria.descartar();
    if (rascunhoAvulsoUsuarioId && dados?.clinicaId) abrirRascunhoNavegacao({
      usuarioId: rascunhoAvulsoUsuarioId, clinicaId: dados.clinicaId, rota: "documentos-avulsos", entidade: "identificacao",
    })?.descartar();
    memoriaRascunho.current = null;
  }
  useLayoutEffect(() => {
    const atual = memoriaRascunho.current;
    if (!atual || carregando || !modeloAvulso || modeloAvulso.tipoTermo || modeloAvulso.vacinacao) return;
    if (conteudo === textoInicial) atual.memoria.descartar();
    else atual.memoria.guardar({ origem: atual.origem, conteudo });
  }, [carregando, modeloAvulso, conteudo, textoInicial]);

  useEffect(() => {
    let ativo = true;
    memoriaRascunho.current = null;
    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const animalId = animalEscolhido || (!modeloAvulso ? params.get("animalId") : undefined) || undefined;
        const tutorId = !modeloAvulso && !animalEscolhido ? params.get("tutorId") || undefined : undefined;
        if (!animalId && !(identificacaoAvulsa && clinicaEsperada && modeloAvulso)) {
          throw new Error("Abra esta página pelo atendimento de um animal para preencher e arquivar documentos.");
        }
        const { data: sessao } = await supabase.auth.getSession();
        const accessToken = sessao.session?.access_token;
        if (!accessToken) throw new Error("Sessão expirada. Faça login novamente.");
        let contexto = animalId ? await obterDadosReceituario({ data: {
          accessToken, animalId, ...(tutorId ? { tutorId } : {}),
        } }) : null;
        if (animalId && (!contexto?.animal?.id || !contexto.clinicaId)) throw new Error("Animal e clínica não identificados.");
        if (contexto && clinicaEsperada && contexto.clinicaId !== clinicaEsperada) throw new Error("O animal não pertence à clínica selecionada.");
        const clinicaId = contexto?.clinicaId || clinicaEsperada;
        if (!clinicaId) throw new Error("Clínica não identificada.");
        const [lista, autor, configuracao] = await Promise.all([
          modeloAvulso ? Promise.resolve([modeloAvulso]) : carregarModelosClinicos(clinicaId, accessToken),
          obterAutorClinico(),
          modeloAvulso ? obterModeloDocumentoEmissao({ data: {
            accessToken, clinicaId, tipo: modeloAvulso.vacinacao === "vacina" ? "vacina" : modeloAvulso.categoria as TipoClinico,
          } }) : Promise.resolve(null),
        ]);
        if (!ativo) return;
        if (!contexto && identificacaoAvulsa && configuracao) {
          contexto = {
            clinicaId, clinicaNome: configuracao.identidade.nome, clinicaEndereco: configuracao.identidade.endereco,
            animal: { ...identificacaoAvulsa.animal, id: "" },
            tutor: { ...identificacaoAvulsa.tutor, id: "" }, tutorId: "",
          };
        }
        if (!contexto) throw new Error("Identificação do paciente não encontrada.");
        setDados(contexto);
        setProfissional(autor);
        setModelos(lista);
        if (modeloAvulso && configuracao) {
          const texto = textoInicialModelo(modeloAvulso, contexto, configuracao);
          setSelecionado(modeloAvulso.id); setPadrao(configuracao);
          setTextoInicial(texto); setConteudo(texto);
          setReferencia({ id: modeloAvulso.id, versao: modeloAvulso.versao });
          // Apenas texto livre; não recuperar declarações de vacinação, decisões de termos ou assinatura.
          if (rascunhoAvulsoUsuarioId && sessao.session?.user.id === rascunhoAvulsoUsuarioId && autor.id === rascunhoAvulsoUsuarioId
              && !modeloAvulso.tipoTermo && !modeloAvulso.vacinacao) {
            const memoria = abrirRascunhoNavegacao<RascunhoTextoAvulso>({
              usuarioId: rascunhoAvulsoUsuarioId, clinicaId, rota: "documentos-avulsos", entidade: "conteudo",
            });
            if (memoria) {
              const origem = JSON.stringify([modeloAvulso.id, modeloAvulso.versao, modeloAvulso.texto, texto,
                contexto.animal, contexto.tutor, contexto.tutorId, autor.id]);
              memoriaRascunho.current = { memoria, origem };
              const anterior = lerRascunhoDaOrigem(memoria, origem);
              if (anterior) setConteudo(anterior.conteudo);
            }
          }
        }
      } catch(e) {
        if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar os modelos.");
      } finally { if (ativo) setCarregando(false); }
    })();
    return () => { ativo = false; };
  }, [animalEscolhido, clinicaEsperada, modeloAvulso, identificacaoAvulsa, rascunhoAvulsoUsuarioId]);

  const modelosVisiveis = useMemo(() => modelos.filter(item => !item.vacinacao || podeEmitirVacinas), [modelos, podeEmitirVacinas]);
  const modelo = useMemo(() => modelosVisiveis.find((item) => item.id === selecionado), [modelosVisiveis,selecionado]);
  async function escolher(id: string) {
    if (!dados || abrindoModelo || emitindo) return;
    if (modelo && (conteudo !== textoInicial || vacinas.length > 0 || exameConfirmado) && !window.confirm("Descartar as alterações deste documento?")) return;
    const m = modelosVisiveis.find(item => item.id === id);
    setAbrindoModelo(true);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      if (!sessao.session?.access_token) throw new Error("Sessão expirada.");
      const configuracao = m ? await obterModeloDocumentoEmissao({ data: {
        accessToken: sessao.session.access_token, clinicaId: dados.clinicaId, tipo: m.vacinacao === "vacina" ? "vacina" : m.categoria as TipoClinico,
      } }) : null;
      const texto = m && configuracao ? textoInicialModelo(m, dados, configuracao) : "";
      setSelecionado(id);
      setPadrao(configuracao);
      setTextoInicial(texto);
      setConteudo(texto);
      setReferencia(m ? { id:m.id,versao:m.versao } : null);
      setRegistro(null);setArquivoAssinado(null);setAssinaturaConferida(false);setUploadPendente(null);
      setVacinas([]);setExameConfirmado(false);
      setCamposTermo({});setRecusaAssinaturaTermo(false);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível carregar o modelo.");
    } finally { setAbrindoModelo(false); }
  }
  const termoDados: DadosTermo | null = modelo?.tipoTermo && dados?.animal && dados.tutor && profissional ? {
    tipo: modelo.tipoTermo, campos: camposTermo, recusaAssinatura: recusaAssinaturaTermo,
    identificacao: {
      paciente: dados.animal.nome, especie: dados.animal.especie,
      tutor: dados.tutor.nome, cpf: dados.tutor.cpf,
      enderecoTutor: dados.tutor.endereco, enderecoTutorCompleto: dados.tutor.enderecoCompleto,
      veterinario: profissional.nome, crmv: profissional.crmv,
      clinica: dados.clinicaNome, data: new Date().toLocaleDateString("pt-BR"),
    },
  } : null;
  const pendenciasTexto = modelo?.tipoTermo
    ? (termoDados ? pendenciasTermo(termoDados) : ["Identificação do responsável e paciente"])
    : [...conteudo.matchAll(/\{\{[^{}]+\}\}/g)].map((m) => m[0])
      .filter(campo => campo !== "{{veterinario}}" && campo !== "{{crmv}}");
  const pendencias = [...pendenciasTexto, ...(modelo?.vacinacao ? pendenciasVacinacao({
    tipo: modelo.vacinacao, vacinas, especie: dados?.animal?.especie ?? "",
    nascimento: dados?.animal?.nascimento ?? "", hoje: new Intl.DateTimeFormat("sv-SE", {timeZone: "America/Sao_Paulo"}).format(new Date()),
    responsavel: {
      nomeCompleto: Boolean(dados?.tutor?.nome?.trim()),
      cpfValido: cpfValidoTermo(dados?.tutor?.cpf || ""),
      enderecoCompleto: Boolean(dados?.tutor?.enderecoCompleto && dados.tutor.endereco?.trim()),
    },
    exameConfirmado,
  }) : [])];
  const perfilCompleto = Boolean(profissional?.nome && profissional.crmv);
  function invalidarDocumentoAssinado() {
    setArquivoAssinado(null);setAssinaturaConferida(false);setUploadPendente(null);setRegistro(null);
  }
  async function exportar(arquivar: boolean, selecionarAssinatura?: "a1"|"imagem") {
    if (demoAlvorada) return void toast.info(AVISO_DEMO_DOCUMENTOS);
    if (!modelo || !padrao || !dados?.animal || !dados.clinicaId || (arquivar && !dados.animal.id)) return;
    if (!conteudo.trim()) return toast.error("Preencha o conteúdo antes de gerar o documento.");
    if (pendencias.length) return toast.error("Preencha os campos pendentes antes de gerar: " + [...new Set(pendencias)].join(", "));
    if (conteudo.length > 25000) return toast.error("Documento acima do limite de 25 mil caracteres.");
    if (arquivar && !window.confirm("Arquivar este PDF como rascunho interno, ainda sem assinatura?")) return;
    setEmitindo(true);
    try {
      const autor = await obterAutorClinico();
      if (!autor.nome || !autor.crmv) throw new Error("Complete nome, CRMV e UF no cadastro profissional do seu perfil.");
      const texto = modelo.tipoTermo
        ? prepararConteudoTermo({
          ...termoDados!, identificacao: {...termoDados!.identificacao, veterinario: autor.nome, crmv: autor.crmv},
        }, modelo.texto)
        : conteudo.replace(/\{\{(veterinario|crmv)\}\}/g,
          (_original, campo) => campo === "veterinario" ? autor.nome : autor.crmv);
      const papel = await prepararPapelDocumento(padrao.identidade, padrao.modelo);
      const pdf = await criarPdfComModelo({
        titulo: modelo.nome,
        conteudo: [
          texto,
          modelo.vacinacao === "transito" && exameConfirmado
            ? "Confirmo que foram atendidas as medidas sanitárias oficiais aplicáveis a este trânsito." : "",
          modelo.vacinacao ? textoVacinacao(vacinas) : "",
          modelo.vacinacao === "transito" ? "Validade deste atestado: 10 dias a partir da emissão. Apresente o comprovante de vacinação antirrábica quando exigido." : "",
        ].filter(Boolean).join("\n\n"),
        papel,
        vias: modelo.tipoTermo ? 2 : 1,
        assinaturaResponsavel: modelo.tipoTermo ? dados.tutor?.nome || "" : "",
        identificacao: {
          paciente: {
            ...dados.animal, idade: dados.animal.idade || formatarDataDocumento(dados.animal.nascimento),
            peso: dados.animal.peso ? dados.animal.peso + " kg" : "",
            nascimento: modelo.vacinacao === "transito" ? formatarDataDocumento(dados.animal.nascimento) : undefined,
          },
          tutor: { ...dados.tutor, nascimento: formatarDataDocumento(dados.tutor?.nascimento) },
        },
        assinatura: [
          [padrao.identidade.municipio, new Date().toLocaleDateString("pt-BR")].filter(Boolean).join(", "),
          autor.nome + " · " + autor.crmv,
          [autor.endereco, autor.telefone, padrao.identidade.email].filter(Boolean).join(" · "),
        ],
      });
      const filename = (modelo.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 65) || "documento") + ".pdf";
      if (!arquivar && selecionarAssinatura) {
        const documento={bytes:new Uint8Array(pdf.output("arraybuffer")),nome:filename};
        if(selecionarAssinatura==="a1")setDocumentoIcp(documento);else setDocumentoImagem(documento);
        return;
      }
      if (!arquivar) {
        pdf.save(filename);
        toast.success("PDF gerado para conferência. Não é um documento assinado.");
        return;
      }
      const { data: sessao } = await supabase.auth.getSession();
      if (!sessao.session?.access_token) throw new Error("Sessão expirada.");
      const base64 = pdf.output("datauristring").split(",")[1];
      if (!base64) throw new Error("PDF não pôde ser convertido para envio.");
      const resposta = await enviarArquivoDrive({data:{
        accessToken:sessao.session.access_token,
        clinicaId:dados.clinicaId,
        categoria:"documentos",
        nome:filename,
        mimeType:"application/pdf",
        base64,
        visibilidade:"interno",
        entidadeTipo:"animal",
        entidadeId:dados.animal.id,
        metadata:{
          origem:"modelo_clinico", modeloId:referencia?.id || modelo.id, tipoTermo:modelo.tipoTermo || null,
          versaoModelo:referencia?.versao ?? modelo.versao,
          status:"rascunho_sem_assinatura",
          animalId:dados.animal.id, tutorId:dados.tutorId,
        },
      }});
      if (!resposta?.ok || !resposta.registroId) throw new Error("O armazenamento não confirmou o arquivo.");
      descartarRascunho();
      toast.success("Rascunho arquivado na pasta de documentos da clínica.");
      pdf.save(filename);
    } catch(e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar ou arquivar documento.");
    } finally { setEmitindo(false); }
  }

  async function receberAssinado(arquivo?: File) {
    if (!arquivo) return;
    if (arquivo.size > 8_000_000 || arquivo.size < 100 || !/\.pdf$/i.test(arquivo.name)) {
      toast.error("Escolha um PDF assinado de até 8 MB.");
      return;
    }
    const inicio = new TextDecoder().decode(await arquivo.slice(0,5).arrayBuffer());
    if (inicio !== "%PDF-") { toast.error("O arquivo não possui o formato PDF esperado."); return; }
    setArquivoAssinado(arquivo);setRegistro(null);setUploadPendente(null);setAssinaturaConferida(false);
  }
  async function registrarAssinado() {
    if (demoAlvorada) return void toast.info(AVISO_DEMO_DOCUMENTOS);
    if (!modelo || !dados?.animal?.id || !dados?.tutorId || !dados.clinicaId || !arquivoAssinado || !assinaturaConferida || !perfilCompleto) return;
    if (!conteudo.trim() || pendencias.length) return toast.error("Revise e preencha todos os campos do documento.");
    if (!window.confirm("Confirmar o registro do PDF assinado? Ele ficará privado até sua liberação expressa.")) return;
    setEmitindo(true);
    try {
      const {data:sessao} = await supabase.auth.getSession();
      const accessToken=sessao.session?.access_token;
      if (!accessToken) throw new Error("Sessão expirada.");
      let registroId = uploadPendente;
      if (!registroId) {
        const base64 = await new Promise<string>((resolve,reject)=>{
          const leitor = new FileReader();
          leitor.onload = ()=>resolve(String(leitor.result||""));
          leitor.onerror = ()=>reject(new Error("Não foi possível ler o PDF assinado."));
          leitor.readAsDataURL(arquivoAssinado);
        });
        const uploaded = await enviarArquivoDrive({data:{
          accessToken,clinicaId:dados.clinicaId,categoria:"documentos",
          nome:arquivoAssinado.name.slice(0,150), mimeType:"application/pdf",
          base64, visibilidade:"interno",entidadeTipo:"animal",entidadeId:dados.animal.id,
          metadata:{origem:"modelo_clinico_assinado",modeloId:modelo.id,modeloVersao:modelo.versao,
            animalId:dados.animal.id,tutorId:dados.tutorId,tipoTermo:modelo.tipoTermo || null,status:"assinatura_declarada"},
        }});
        if (!uploaded?.ok || !uploaded.registroId) throw new Error("O Google Drive não confirmou o arquivo.");
        registroId=uploaded.registroId;
        setUploadPendente(registroId);
      }
      const resultado=await registrarDocumentoClinicoAssinado({data:{
        accessToken,clinicaId:dados.clinicaId,animalId:dados.animal.id,tutorId:dados.tutorId,
        registroId,modeloId:modelo.id,modeloVersao:modelo.versao,
        arquivoSha256:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await arquivoAssinado.arrayBuffer()))).map((b)=>b.toString(16).padStart(2,"0")).join(""),
        categoria:modelo.categoria as "pedido"|"documento"|"termo",
        titulo:modelo.nome,assinaturaConferida:true,
        ...(termoDados ? { dadosTermo: termoDados } : {}),
      }});
      if (!resultado.registrado) throw new Error("A emissão não foi confirmada.");
      descartarRascunho();
      setRegistro({id:resultado.documentoId,visivel:resultado.visivelTutor});
      setUploadPendente(null);
      toast.success("Documento registrado. Acesso do tutor continua bloqueado.");
    } catch(e) { toast.error(e instanceof Error?e.message:"Não foi possível registrar o documento."); }
    finally { setEmitindo(false); }
  }
  async function alterarVisibilidade() {
    if (demoAlvorada) return void toast.info(AVISO_DEMO_DOCUMENTOS);
    if (!registro || !dados?.clinicaId) return;
    const proximo = !registro.visivel;
    if (!window.confirm(proximo
      ? "Liberar este documento ao tutor? Confirme que ele é destinado ao responsável deste animal."
      : "Ocultar este documento do Portal do Tutor?")) return;
    setPublicando(true);
    try {
      const {data:sessao}=await supabase.auth.getSession();
      if(!sessao.session?.access_token) throw new Error("Sessão expirada.");
      const resposta=await alterarPublicacaoDocumentoClinico({data:{
        accessToken:sessao.session.access_token,clinicaId:dados.clinicaId,
        documentoId:registro.id,visivel:proximo,
      }});
      setRegistro({id:registro.id,visivel:resposta.visivelTutor});
      toast.success(proximo?"Documento liberado ao tutor.":"Documento ocultado do tutor.");
    } catch(e) { toast.error(e instanceof Error?e.message:"Não foi possível atualizar a visibilidade."); }
    finally{setPublicando(false);}
  }

  if (carregando) return <section className="mt-4 rounded-xl border bg-card p-5 text-sm text-muted-foreground">Carregando modelos da clínica...</section>;
  if (erro) return <section className="mt-4 rounded-xl border bg-card p-5 text-sm" role="status"><ShieldAlert size={18} className="mb-2 text-amber-600"/>{erro}</section>;
  return <section className="mt-5 rounded-xl border bg-card p-4 sm:p-5">
    {documentoIcp && dados?.clinicaId && <EscolherEmissaoIcp documento={documentoIcp} clinicaId={dados.clinicaId} fechar={()=>setDocumentoIcp(null)}/>}
    {documentoImagem&&<DialogAssinatura open onOpenChange={open=>{if(!open)setDocumentoImagem(null);}}><ConteudoAssinatura className="max-h-[90vh] max-w-4xl overflow-y-auto"><TituloAssinatura>Assinar virtualmente</TituloAssinatura><DescricaoAssinatura>Posicione a imagem da sua assinatura e carimbo no PDF já carregado.</DescricaoAssinatura><ProtegidoPorSenha area="assinar" titulo="Assinatura protegida"><AssinarDocumento documentoInicial={documentoImagem}/></ProtegidoPorSenha></ConteudoAssinatura></DialogAssinatura>}
    <div className="mb-4 flex items-start gap-2">
      <FileText size={20} className="mt-0.5 text-primary"/>
      <div><h2 className="text-lg font-semibold">{modeloAvulso?.nome ?? "Modelos da clínica"}</h2>
        <p className="text-sm text-muted-foreground">Paciente: <strong>{dados?.animal?.nome}</strong> · Tutor: <strong>{dados?.tutor?.nome || "Não informado"}</strong>. Confira os dados antes de gerar.</p>
      </div>
    </div>
    {!modeloAvulso && <label className="block text-sm font-medium">Escolher modelo
      <select value={selecionado} disabled={abrindoModelo || emitindo} onChange={(e) => void escolher(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3 font-normal">
        <option value="">Selecione um documento...</option>
        {modelosVisiveis.map((m)=><option value={m.id} key={m.id}>{m.nome}{m.versao ? ` · v${m.versao}` : " · Padrão da clínica"}</option>)}
      </select>
    </label>}
    {!modelosVisiveis.length && <p className="mt-3 text-sm text-muted-foreground">Nenhum modelo clínico disponível. O administrador ou RT pode criar modelos nas Configurações da Clínica.</p>}
    {abrindoModelo && <p role="status" className="mt-3 text-sm">Carregando modelo…</p>}
    {modelo && !abrindoModelo && <div className="mt-4 space-y-3">
      <p className="text-sm font-medium">
        {perfilCompleto ? `Médico-veterinário: ${profissional?.nome} · ${profissional?.crmv}`
          : "Complete nome, CRMV e UF no cadastro profissional do seu perfil."}
      </p>
      {modelo.tipoTermo ? <>
        <p className="rounded-lg border bg-muted/30 p-3 text-sm">
          Termo clínico padronizado. Preencha apenas os dados do atendimento.
          Cabeçalho, identificação, texto-base e assinaturas seguem o padrão do ORICSE.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {CAMPOS_TERMOS[modelo.tipoTermo].map(campo => (
            <label key={campo.id} className="block text-sm font-medium">
              {campo.rotulo.replace(/ \((obrigatório|preenchimento obrigatório)\)/, "")}{campo.obrigatorio ? " *" : ""}
              {modelo.tipoTermo === "rcp" && campo.id === "decisao" ?
                <select value={camposTermo.decisao || ""} className="mt-1 min-h-11 w-full rounded-lg border bg-background p-2"
                  onChange={(e)=>{setCamposTermo((v)=>({...v,decisao:e.target.value}));invalidarDocumentoAssinado();}}>
                  <option value="">Selecione a decisão</option>
                  <option value="reanimar">Reanimar em caso de parada</option>
                  <option value="nao_reanimar">Não reanimar, após discussão clínica</option>
                </select> :
                <textarea rows={campo.obrigatorio ? 3 : 2} maxLength={2000}
                  className="mt-1 w-full rounded-lg border bg-background p-3"
                  value={camposTermo[campo.id] || ""}
                  onChange={(e)=>{setCamposTermo((v)=>({...v,[campo.id]:e.target.value}));invalidarDocumentoAssinado();}} />}
            </label>
          ))}
        </div>
        {modelo.tipoTermo === "retirada-sem-alta" && <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={recusaAssinaturaTermo}
            onChange={(e)=>{setRecusaAssinaturaTermo(e.target.checked);invalidarDocumentoAssinado();}} />
          O responsável recusou assinar: registrar duas testemunhas que presenciaram a recusa.
        </label>}
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Conferir texto-base (somente leitura)</summary>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-7">{modelo.texto}</p>
        </details>
      </> :
      <label className="block text-sm font-medium">Revisar e completar documento
        <textarea rows={modelo.vacinacao ? 4 : 15} disabled={emitindo || publicando} maxLength={25000} value={conteudo} onChange={(e)=>{setConteudo(e.target.value);setExameConfirmado(false);invalidarDocumentoAssinado();}}
          className="mt-1 w-full rounded-lg border bg-background p-3 font-mono text-sm leading-relaxed"/>
      </label>}
      {modelo.vacinacao && <VacinasDocumento tipo={modelo.vacinacao} especie={dados?.animal?.especie || ""}
        vacinas={vacinas} disabled={emitindo || publicando}
        onChange={lista => {setVacinas(lista);invalidarDocumentoAssinado();}} />}
      {modelo.vacinacao === "transito" && <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={exameConfirmado} disabled={emitindo || publicando}
          onChange={e => {setExameConfirmado(e.target.checked);invalidarDocumentoAssinado();}} />
        <span>Examinei o animal, confirmo a declaração clínica acima e verifiquei o cumprimento das medidas sanitárias oficiais aplicáveis. A vacina antirrábica deve ser comprovada quando exigida. Consulte as{" "}
          <a href="https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/cgtqa/t_nacional/caes-e-gatos" target="_blank" rel="noreferrer" className="underline">orientações do MAPA</a>.</span>
      </label>}
      {pendencias.length > 0 && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Campos a preencher: {[...new Set(pendencias)].join(", ")}</p>}
      {!demoAlvorada && <>
      {identificacaoAvulsa ? <p className="text-xs text-muted-foreground">Os dados preenchidos são usados só neste PDF. Baixe para conferir e assinar; sem cadastro, o documento não é anexado a prontuário nem enviado ao Portal do Tutor.</p> : <p className="text-xs text-muted-foreground">O rascunho permanece privado. Para registrar uma emissão, assine o PDF pelo procedimento adequado, importe o arquivo assinado e confirme. Assinatura gráfica não equivale à certificação digital.</p>}
      {!identificacaoAvulsa && modelo.vacinacao === "vacina" && <p className="text-sm text-muted-foreground">
        Após assinar, registre uma cópia no prontuário e entregue outra ao responsável, em papel ou em formato digital. Se usar o Portal do Tutor, libere o arquivo assinado depois de registrar.
      </p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={emitindo || !perfilCompleto || Boolean(pendencias.length)} onClick={()=>void exportar(false)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold disabled:opacity-50"><FileDown size={17}/> Baixar sem assinar</button>
        <button type="button" disabled={emitindo || !perfilCompleto || Boolean(pendencias.length)} onClick={()=>void exportar(false,"a1")} className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold disabled:opacity-50"><FileCheck2 size={17}/> Assinar com A1</button>
        <button type="button" disabled={emitindo || !perfilCompleto || Boolean(pendencias.length)} onClick={()=>void exportar(false,"imagem")} className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold disabled:opacity-50"><FileCheck2 size={17}/> Assinar virtualmente</button>
        {!identificacaoAvulsa && <button type="button" disabled={emitindo || !perfilCompleto || Boolean(pendencias.length)} onClick={()=>void exportar(true)} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Save size={17}/>{emitindo?"Processando...":"Arquivar rascunho"}</button>}
      </div>
      {!identificacaoAvulsa && <div className="mt-4 space-y-3 border-t pt-4">
        <div className="flex items-start gap-2"><FileCheck2 className="mt-0.5 text-primary" size={19}/>
          <div><h3 className="font-semibold">Assinar e registrar a emissão</h3>
            <p className="text-xs text-muted-foreground">1. Baixe o PDF acima. 2. Assine na ferramenta ORICSE ou externamente. 3. Importe o PDF assinado. 4. Revise e registre.</p></div>
        </div>
        <a href="/assinar" target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold hover:bg-muted">
          <ExternalLink size={16}/> Abrir ferramenta de assinatura
        </a>
        <label className="flex min-h-12 cursor-pointer flex-wrap items-center gap-2 rounded-lg border bg-background px-3 text-sm font-medium">
          <Upload size={16}/> {arquivoAssinado ? arquivoAssinado.name : "Selecionar PDF assinado (até 8 MB)"}
          <input type="file" accept=".pdf,application/pdf" className="sr-only" onChange={(e)=>{
            void receberAssinado(e.target.files?.[0]);e.target.value="";
          }}/>
        </label>
        {arquivoAssinado && !registro && <>
          <label className="flex items-start gap-3 rounded-lg border bg-background p-3 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={assinaturaConferida}
              onChange={(e)=>setAssinaturaConferida(e.target.checked)}/>
            <span>Confirmo que conferi o conteúdo e a assinatura deste PDF. O ORICSE confere se o arquivo recebido é o mesmo que você selecionou. Não valida a assinatura digital nem compara o conteúdo com o PDF emitido.</span>
          </label>
          <button type="button" onClick={()=>void registrarAssinado()}
            disabled={emitindo || !perfilCompleto || !assinaturaConferida || Boolean(pendencias.length)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            <Save size={17}/>{emitindo?"Registrando...":"Registrar PDF assinado (privado)"}
          </button>
        </>}
        {registro && <div className="space-y-3 rounded-lg border p-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><FileCheck2 size={17} className="text-primary"/> Documento registrado</div>
          <p className="text-xs text-muted-foreground">Registro: {registro.id} · {registro.visivel?"Disponível no Portal do Tutor":"Privado — não aparece ao tutor"}.</p>
          <button type="button" disabled={publicando} onClick={()=>void alterarVisibilidade()}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold disabled:opacity-50">
            {registro.visivel?<EyeOff size={16}/>:<Eye size={16}/>}
            {publicando?"Atualizando...":registro.visivel?"Ocultar do Portal do Tutor":"Liberar no Portal do Tutor"}
          </button>
        </div>}
      </div>}
      </>}
    </div>}
  </section>;
}
