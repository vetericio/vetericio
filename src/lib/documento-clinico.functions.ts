import { contaDemoAlvorada, exigirEmissaoDisponivel } from "@/lib/demo-alvorada";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { detalhesA1Schema } from "@/lib/icp-brasil-envelope";
import { driveAccessToken, driveFetch } from "@/lib/drive-kv.server";

import { MODELOS_BASE_CLINICOS } from "@/lib/modelos-documentos";
import { codigoTermoPorUuid, TERMOS_CLINICOS_HOMOLOGADOS } from "@/lib/termos-clinicos-status";
import { BIBLIOTECA_TERMOS, pendenciasTermo, type CodigoTermoClinico, type DadosTermo } from "@/lib/termos-clinicos-validacao";

const autenticacaoSchema = z.object({
  accessToken: z.string().min(20),
  clinicaId: z.string().uuid(),
});
const registrarSchema = autenticacaoSchema.extend({
  animalId: z.string().uuid(),
  tutorId: z.string().uuid(),
  registroId: z.string().uuid(),
  modeloId: z.string().uuid(),
  modeloVersao: z.number().int().nonnegative(),
  categoria: z.enum(["pedido","documento","termo"]),
  titulo: z.string().trim().min(3).max(140),
  assinaturaConferida: z.literal(true),
  arquivoSha256: z.string().regex(/^[a-f0-9]{64}$/),
  dadosTermo: z.object({
    tipo: z.string().max(60),
    campos: z.record(z.string().max(2000)),
    identificacao: z.object({
      paciente:z.string(), especie:z.string(), tutor:z.string(), cpf:z.string(),
      enderecoTutor:z.string(), enderecoTutorCompleto:z.boolean(),
      veterinario:z.string(), crmv:z.string(), clinica:z.string(), data:z.string(),
    }).strict(),
    recusaAssinatura:z.boolean().optional(),
  }).strict().optional(),
});
const publicarSchema = autenticacaoSchema.extend({
  documentoId: z.string().uuid(),
  visivel: z.boolean(),
});
type SupabaseAdmin = Awaited<ReturnType<typeof obterAdmin>>;
async function obterAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
async function autorizarProfissional(admin: SupabaseAdmin, token: string, clinicaId: string) {
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) throw new Error("Sessão expirada. Faça login novamente.");
  exigirEmissaoDisponivel(contaDemoAlvorada(auth.user));
  const userId = auth.user.id;
  const { data: clinica, error: clinicaError } = await admin.from("clinicas")
    .select("id,status,excluido_em").eq("id",clinicaId).maybeSingle();
  if (clinicaError || !clinica || clinica.status !== "ativa" || clinica.excluido_em) {
    throw new Error("Clínica indisponível.");
  }
  const { data: vinculo, error: vinculoError } = await admin.from("clinica_usuarios")
    .select("papel,ativo").eq("clinica_id",clinicaId).eq("user_id",userId).eq("ativo",true).maybeSingle();
  if (vinculoError || !vinculo || !["rt","veterinario"].includes(String(vinculo.papel))) {
    throw new Error("Somente veterinários ou RTs com vínculo ativo podem registrar ou liberar documentos assinados.");
  }
  // O RPC exige auth.uid() do titular; getUser(token) no cliente administrativo não cria sessão.
  // Usar um cliente por requisição preserva o JWT e as permissões reais do profissional.
  const { clienteSupabaseUsuario } = await import("@/lib/permissao-clinica.server");
  const usuario = clienteSupabaseUsuario(token);
  const { data: permissoes, error: permissoesError } = await usuario.rpc("oricse_permissoes_efetivas", {
    p_clinica_id:clinicaId, p_user_id:userId,
  });
  if (permissoesError || !Array.isArray(permissoes) ||
    !permissoes.some((p: any) => p.codigo === "consultorio.receituario" && p.permitido === true)) {
    throw new Error("Seu cargo ou plano não permite assinar e publicar documentos.");
  }
  return userId;
}
// Nenhuma chave ou configuracao sensivel e retornada. Todos os outros perfis
// mantem Em breve, inclusive profissionais autenticados de outras clinicas.
export const consultarModoA1 = createServerFn({method:"POST"})
  .validator((input:unknown)=>autenticacaoSchema.strict().parse(input))
  .handler(async({data})=>{
    const admin=await obterAdmin();
    const userId=await autorizarProfissional(admin,data.accessToken,data.clinicaId);
    const {modoA1Piloto}=await import("@/lib/icp-brasil-confianca.server");
    const modo=modoA1Piloto(userId);
    const {codigoCurtoDisponivelA1}=await import("@/lib/icp-brasil-verificacao-v2.server");
    return {modo,codigoCurto:modo!=="restrito"&&codigoCurtoDisponivelA1()};
  });
/** Retorna exclusivamente os dados do titular autenticado, sem receber material A1. */
export const obterIdentidadeA1 = createServerFn({method:"POST"})
  .validator((input:unknown) => autenticacaoSchema.strict().parse(input))
  .handler(async ({data}) => {
    const admin = await obterAdmin();
    const userId = await autorizarProfissional(admin, data.accessToken, data.clinicaId);
    const {modoA1Piloto}=await import("@/lib/icp-brasil-confianca.server");
    if(modoA1Piloto(userId)==="restrito")throw Error("Assinatura em homologação.");
    const {data: perfil, error} = await admin.from("oricse_pessoas")
      .select("nome_completo,cpf,crmv,crmv_uf").eq("user_id",userId).maybeSingle();
    const cpf = String(perfil?.cpf || "").replace(/\D/g,"");
    if (error || !perfil?.nome_completo?.trim() || !perfil.crmv || !perfil.crmv_uf || !/^\d{11}$/.test(cpf))
      throw new Error("Cadastro profissional incompleto.");
    return {userId, nome:perfil.nome_completo, cpf, crmv:"CRMV-"+perfil.crmv_uf+" "+perfil.crmv};
  });
const cofreA1Schema = autenticacaoSchema.strict();
const envelopeTransporte = z.object({
  versao:z.literal(1),salt:z.string().max(24),iv:z.string().max(16),cifrado:z.string().min(24).max(2_796_228),validade:z.string().max(24),detalhes:detalhesA1Schema.optional()
}).strict();
const cofreA1Gravar = autenticacaoSchema.extend({envelope:envelopeTransporte,substituir:z.boolean()}).strict();
const cofreA1Acao = z.discriminatedUnion("acao",[
  cofreA1Gravar.extend({acao:z.literal("gravar")}).strict(),
  autenticacaoSchema.extend({acao:z.literal("excluir")}).strict(),
]);

export const consultarCofreA1 = createServerFn({method:"POST"})
  .validator((input:unknown)=>cofreA1Schema.parse(input))
  .handler(async({data})=>{
    const admin=await obterAdmin();
    const userId=await autorizarProfissional(admin,data.accessToken,data.clinicaId);
    try { const {statusCofre}=await import("@/lib/icp-brasil-cofre.server"); const {assinaturaA1Disponivel}=await import("@/lib/icp-brasil-confianca.server"); return {...await statusCofre(userId),assinaturaDisponivel:assinaturaA1Disponivel(userId)}; }
    catch { throw Error("O cofre do certificado está indisponível."); }
  });
export const carregarConfiancaA1 = createServerFn({method:"POST"})
  .validator((input:unknown)=>cofreA1Schema.parse(input))
  .handler(async({data})=>{
    const admin=await obterAdmin();
    const userId=await autorizarProfissional(admin,data.accessToken,data.clinicaId);
    try { const {obterMaterialConfiancaA1}=await import("@/lib/icp-brasil-confianca.server"); return await obterMaterialConfiancaA1(userId); }
    catch { throw Error("Validação de confiança ou revogação indisponível."); }
  });export const carregarCofreA1 = createServerFn({method:"POST"})
  .validator((input:unknown)=>cofreA1Schema.parse(input))
  .handler(async({data})=>{
    const admin=await obterAdmin();
    const userId=await autorizarProfissional(admin,data.accessToken,data.clinicaId);
    try { const {lerCofre}=await import("@/lib/icp-brasil-cofre.server"); return await lerCofre(userId); }
    catch { throw Error("Não foi possível acessar o certificado criptografado."); }
  });
export async function executarA1CofreInterno(input:unknown) {
  const data=cofreA1Acao.parse(input), admin=await obterAdmin();
  const userId=await autorizarProfissional(admin,data.accessToken,data.clinicaId);
  try {
    const cofre=await import("@/lib/icp-brasil-cofre.server");
    return data.acao==="gravar" ? await cofre.gravarCofre(userId,data.envelope,data.substituir) : await cofre.excluirCofre(userId);
  }catch{throw Error("Não foi possível alterar o cofre. Atualize a página e tente novamente.");}
}
async function alterarCofreCoordenado(data:z.infer<typeof cofreA1Acao>) {
  const {executarEscritaCoordenada}=await import("@/lib/drive-coordinator-binding.server");
  const resultado=await executarEscritaCoordenada("a1",data);
  if(!resultado || resultado.error || typeof resultado.cadastrado!=="boolean")
    throw Error("O cofre do certificado está indisponível. Nenhuma confirmação de alteração.");
  return {cadastrado:resultado.cadastrado as boolean};
}
export const salvarCofreA1 = createServerFn({method:"POST"})
  .validator((input:unknown)=>cofreA1Gravar.parse(input))
  .handler(async({data})=>alterarCofreCoordenado({...data,acao:"gravar"}));
export const excluirCofreA1 = createServerFn({method:"POST"})
  .validator((input:unknown)=>cofreA1Schema.parse(input))
  .handler(async({data})=>alterarCofreCoordenado({...data,acao:"excluir"}));
async function conferirAnimal(admin: SupabaseAdmin, clinicaId: string, animalId: string, tutorId: string) {
  const { data: animal, error } = await admin.from("oricse_animais")
    .select("id,tutor_id,clinica_id").eq("id",animalId).eq("clinica_id",clinicaId).eq("tutor_id",tutorId).maybeSingle();
  if (error || !animal) throw new Error("Animal e responsável pelo animal não estão vinculados a esta clínica.");
}
async function conferirModelo(admin: SupabaseAdmin, clinicaId: string, modeloId: string, versao: number, categoria: string) {
  const tipoTermo = codigoTermoPorUuid(modeloId);
  if (tipoTermo) {
    if (!TERMOS_CLINICOS_HOMOLOGADOS) throw new Error("Biblioteca de 14 termos ainda não homologada para emissão.");
    // A aprovação do pacote vale para os textos-base v0. Rascunhos clínicos
    // personalizados não podem ser usados sem aprovação independente própria.
    if (categoria !== "termo" || versao !== 0) throw new Error("Somente a versão-base homologada pode ser emitida.");
    return;
  }
  const base = MODELOS_BASE_CLINICOS.find(item => item.id === modeloId);
  if (base) {
    if (base.categoria !== categoria || versao !== 0) throw new Error("Modelo padrão inválido.");
    return;
  }
  const { data, error } = await admin.from("oricse_dados_modulos")
    .select("dados").eq("clinica_id",clinicaId).eq("chave","estado_sistema").maybeSingle();
  if (error) throw new Error("Não foi possível verificar a biblioteca de modelos.");
  const estado = data?.dados && typeof data.dados === "object" && !Array.isArray(data.dados)
    ? data.dados as Record<string, unknown> : {};
  let lista: unknown;
  try { lista = JSON.parse(String(estado["oricse-modelos-documentos-v1"] || "[]")); }
  catch { throw new Error("A biblioteca está inconsistente."); }
  const modelo = Array.isArray(lista) ? lista.find((m: any) => m?.id === modeloId) : null;
  if (!modelo || modelo.categoria !== categoria || Number(modelo.versao) !== versao) {
    throw new Error("O modelo foi alterado ou removido. Atualize o documento antes de emitir.");
  }
}
async function encontrarPdf(registroId: string) {
  const token = await driveAccessToken("https://www.googleapis.com/auth/drive.readonly");
  const q = encodeURIComponent("appProperties has { key='oricseRegistroId' and value='" + registroId + "' } and trashed=false");
  const r = await driveFetch(token,"https://www.googleapis.com/drive/v3/files?q="+q+
    "&fields=files(id,name,mimeType,size,parents,appProperties)&pageSize=5");
  const j = await r.json() as { files?: Array<{id:string;name:string;mimeType?:string;size?:string;parents?:string[];appProperties?:Record<string,string>}> };
  const arquivo = j.files?.find((f) => f.appProperties?.oricseRegistroId === registroId);
  if (!arquivo) throw new Error("O PDF não foi localizado no Google Drive.");
  if (arquivo.mimeType !== "application/pdf" || Number(arquivo.size||0) <= 0 ||
      Number(arquivo.size||0) > 10_000_000) {
    throw new Error("O arquivo enviado não é um PDF válido de até 10 MB.");
  }
  const response=await driveFetch(token,"https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(arquivo.id)+"?alt=media");
  const bytes=Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength !== Number(arquivo.size) || bytes.byteLength > 10_000_000 ||
      bytes.subarray(0,5).toString("ascii") !== "%PDF-") {
    throw new Error("O PDF do Drive não corresponde ao arquivo informado.");
  }
  const { createHash }=await import("node:crypto");
  const sha256=createHash("sha256").update(bytes).digest("hex");
  return {...arquivo,sha256};
}
function erroBanco(error: {message?:string}|null, contexto:string) {
  if (error) throw new Error(contexto+": "+error.message);
}

async function validarDocumentoTermo(admin: SupabaseAdmin, usuarioId: string, data: z.infer<typeof registrarSchema>) {
  const tipo = codigoTermoPorUuid(data.modeloId);
  if (!tipo) {
    if (data.dadosTermo) throw new Error("Este modelo não permite dados de termo de homologação.");
    return null;
  }
  if (!TERMOS_CLINICOS_HOMOLOGADOS) throw new Error("Termo não homologado.");
  if (data.categoria !== "termo" || !data.dadosTermo || data.dadosTermo.tipo !== tipo ||
      !BIBLIOTECA_TERMOS.some((item) => item.id === tipo)) {
    throw new Error("Formulário clínico incompatível com o modelo do termo.");
  }
  const formulario = data.dadosTermo as DadosTermo;
  const pendentes = pendenciasTermo(formulario);
  if (pendentes.length) throw new Error("Dados obrigatórios ausentes: " + pendentes.join("; "));
  const [animal, tutor, profissional, clinica] = await Promise.all([
    admin.from("oricse_animais").select("nome,especie").eq("id",data.animalId)
      .eq("clinica_id",data.clinicaId).maybeSingle(),
    admin.from("tutores").select("nome,cpf,dados").eq("id",data.tutorId)
      .eq("clinica_id",data.clinicaId).maybeSingle(),
    admin.from("oricse_pessoas").select("nome_completo,crmv,crmv_uf")
      .eq("user_id",usuarioId).maybeSingle(),
    admin.from("clinicas").select("nome").eq("id",data.clinicaId).maybeSingle(),
  ]);
  if (animal.error || tutor.error || profissional.error || clinica.error ||
      !animal.data || !tutor.data || !profissional.data || !clinica.data) {
    throw new Error("Não foi possível conferir a identidade do termo.");
  }
  const i = formulario.identificacao;
  const igual = (a: unknown,b: unknown) => String(a||"").trim() === String(b||"").trim();
  const cpf = (v:unknown) => String(v||"").replace(/\D/g,"");
  const crmv = profissional.data.crmv && profissional.data.crmv_uf
    ? "CRMV-" + String(profissional.data.crmv_uf).trim().toUpperCase() + " " + String(profissional.data.crmv).trim() : "";
  const extras = (tutor.data.dados || {}) as Record<string,unknown>;
  const completo = ["endereco","numero","bairro","cidade","cep"].every((chave)=>String(extras[chave]||"").trim()) &&
    String(extras.uf||extras.estado||"").trim();
  const linhaEndereco = [extras.endereco,extras.numero].filter(Boolean).join(", ");
  const cidadeUf = [extras.cidade,extras.uf||extras.estado].filter(Boolean).join("/");
  const enderecoReal = [
    linhaEndereco,extras.complemento,extras.bairro,cidadeUf,
    extras.cep ? "CEP " + String(extras.cep) : "",
  ].map((parte)=>String(parte||"").trim()).filter(Boolean).join(" · ");
  if (!igual(i.paciente,animal.data.nome) || !igual(i.especie,animal.data.especie) ||
      !igual(i.tutor,tutor.data.nome) || cpf(i.cpf)!==cpf(tutor.data.cpf||extras.cpfCnpj) ||
      !igual(i.veterinario,profissional.data.nome_completo) || !igual(i.crmv,crmv) ||
      !igual(i.clinica,clinica.data.nome) || !completo || !i.enderecoTutorCompleto ||
      !igual(i.enderecoTutor,enderecoReal)) {
    throw new Error("Identificação diverge do cadastro clínico. Atualize o responsável pelo animal, animal e CRMV antes de emitir.");
  }
  if (tipo === "retirada-sem-alta" && formulario.recusaAssinatura) {
    // Não equiparar testemunhas digitadas a assinaturas autenticadas;
    // a conferência das duas assinaturas presenciais continua necessária no PDF assinado.
    if (!formulario.campos.testemunha1 || !formulario.campos.testemunha2) throw new Error("Duas testemunhas necessárias.");
  }
  return { tipo, versao: data.modeloVersao, identificacaoConferida: true };
}

export const registrarDocumentoClinicoAssinado = createServerFn({method:"POST"})
  .validator((input:unknown) => registrarSchema.parse(input))
  .handler(async ({data}) => {
    const admin = await obterAdmin();
    const userId = await autorizarProfissional(admin,data.accessToken,data.clinicaId);
    await conferirAnimal(admin,data.clinicaId,data.animalId,data.tutorId);
    await conferirModelo(admin,data.clinicaId,data.modeloId,data.modeloVersao,data.categoria);
    const auditoriaTermo = await validarDocumentoTermo(admin,userId,data);
    const arquivo = await encontrarPdf(data.registroId);
    if (arquivo.sha256 !== data.arquivoSha256) throw new Error("O PDF recebido não corresponde ao arquivo conferido. Faça o envio novamente.");
    const props = arquivo.appProperties || {};
    if (props.clinicaId !== data.clinicaId || props.entidadeTipo !== "animal" ||
        props.entidadeId !== data.animalId || props.enviadoPor !== userId ||
        props.categoria !== "documentos" || props.visibilidade !== "interno") {
      throw new Error("O PDF não pertence a este atendimento ou ao profissional autenticado.");
    }
    const {data:antigo,error:erroAntigo} = await admin.from("drive_arquivos")
      .select("id,clinica_id,entidade_id").eq("id",data.registroId).maybeSingle();
    erroBanco(erroAntigo,"Não foi possível validar o arquivo");
    if (antigo && (antigo.clinica_id !== data.clinicaId || antigo.entidade_id !== data.animalId)) {
      throw new Error("Identificador do arquivo pertence a outro atendimento.");
    }
    if (!antigo) {
      const {error:erroArquivo} = await admin.from("drive_arquivos").insert({
        id:data.registroId, clinica_id:data.clinicaId, categoria:"documentos",
        nome:arquivo.name, mime_type:"application/pdf", tamanho_bytes:Number(arquivo.size||0),
        drive_file_id:arquivo.id, drive_folder_id:arquivo.parents?.[0]||null,
        visibilidade:"interno",entidade_tipo:"animal",entidade_id:data.animalId,
        enviado_por:userId,
        metadata:{
          origem:"modelo_clinico_assinado", modeloId:data.modeloId, modeloVersao:data.modeloVersao,
          termo: auditoriaTermo,
          categoria:data.categoria, tutorId:data.tutorId, assinatura:"conferida_manualmente_sem_validacao_criptografica",
          emitido_por:userId, emitido_em:new Date().toISOString(),
          integridade_sha256:arquivo.sha256,
          integridade_verificada_em:new Date().toISOString(),
          eventos:[{tipo:"registro",por:userId,em:new Date().toISOString()}],
        },
      });
      erroBanco(erroArquivo,"Não foi possível registrar o arquivo");
    }
    const {data:existente,error:erroExistente} = await admin.from("oricse_portal_documentos")
      .select("id,visivel_tutor").eq("clinica_id",data.clinicaId)
      .eq("drive_arquivo_id",data.registroId).maybeSingle();
    erroBanco(erroExistente,"Não foi possível consultar a emissão");
    if (existente) return {documentoId:existente.id, visivelTutor:existente.visivel_tutor, registrado:true};
    const {data:emitido,error:erroEmissao} = await admin.from("oricse_portal_documentos").insert({
      clinica_id:data.clinicaId, animal_id:data.animalId, drive_arquivo_id:data.registroId,
      titulo:data.titulo, tipo:data.categoria==="pedido"?"Pedido de exame":data.categoria==="termo"?"Termo":"Documento clínico",
      data_documento:new Date().toISOString().slice(0,10),
      observacoes:"Assinatura declarada e conferida pelo profissional. Autenticidade criptográfica não verificada.",
      visivel_tutor:false,
    }).select("id,visivel_tutor").single();
    if (erroEmissao || !emitido?.id) throw new Error("O PDF foi arquivado, mas o registro de emissão falhou: "+(erroEmissao?.message||"sem confirmação")+". Tente registrar o mesmo arquivo novamente.");
    return {documentoId:emitido.id,visivelTutor:false,registrado:true};
  });

export const alterarPublicacaoDocumentoClinico = createServerFn({method:"POST"})
  .validator((input:unknown) => publicarSchema.parse(input))
  .handler(async ({data}) => {
    const admin = await obterAdmin();
    const userId = await autorizarProfissional(admin,data.accessToken,data.clinicaId);
    const {data:doc,error} = await admin.from("oricse_portal_documentos")
      .select("id,clinica_id,animal_id,drive_arquivo_id,visivel_tutor")
      .eq("id",data.documentoId).eq("clinica_id",data.clinicaId).maybeSingle();
    if (error || !doc?.drive_arquivo_id) throw new Error("Documento não encontrado.");
    const {data:arquivo,error:erroArquivo} = await admin.from("drive_arquivos")
      .select("id,clinica_id,entidade_id,metadata").eq("id",doc.drive_arquivo_id).maybeSingle();
    if (erroArquivo || !arquivo || arquivo.clinica_id !== data.clinicaId ||
        arquivo.entidade_id !== doc.animal_id) throw new Error("Arquivo inválido para este animal.");
    const metadata = arquivo.metadata && typeof arquivo.metadata === "object" && !Array.isArray(arquivo.metadata)
      ? arquivo.metadata as Record<string,unknown> : {};
    if (metadata.origem !== "modelo_clinico_assinado" ||
        metadata.assinatura !== "conferida_manualmente_sem_validacao_criptografica") {
      throw new Error("Somente documentos assinados e registrados podem ser liberados por este fluxo.");
    }
    const atualizadoEm = new Date().toISOString();
    const {data:salvo,error:erroSalvar} = await admin.from("oricse_portal_documentos")
      .update({visivel_tutor:data.visivel,updated_at:atualizadoEm})
      .eq("id",data.documentoId).eq("clinica_id",data.clinicaId)
      .select("id,visivel_tutor").single();
    if (erroSalvar || !salvo) throw new Error("Falha ao confirmar a visibilidade no Portal do Responsável pelo Animal.");
    const eventos = Array.isArray(metadata.eventos) ? metadata.eventos.slice(-29) : [];
    const {error:erroAuditoria} = await admin.from("drive_arquivos").update({
      metadata:{...metadata,eventos:[...eventos,{tipo:data.visivel?"liberacao_portal":"ocultacao_portal",por:userId,em:atualizadoEm}]},
    }).eq("id",arquivo.id).eq("clinica_id",data.clinicaId);
    if (erroAuditoria) {
      // Não manter o documento publicado se a trilha de auditoria falhar.
      const {error:erroReversao}=await admin.from("oricse_portal_documentos")
        .update({visivel_tutor:doc.visivel_tutor,updated_at:new Date().toISOString()})
        .eq("id",doc.id).eq("clinica_id",data.clinicaId);
      if (erroReversao) throw new Error("A auditoria falhou e não foi possível reverter a visibilidade. Faça uma revisão imediata.");
      throw new Error("A auditoria falhou. A alteração de visibilidade foi revertida.");
    }
    return {documentoId:salvo.id,visivelTutor:salvo.visivel_tutor};
  });

// Cópia de verificação protegida por código: a senha A1, o certificado e o
// código de consulta nunca são enviados no cadastro. O PDF chega cifrado.
// No V2, o material aleatório da cópia chega via TLS e é protegido por uma
// chave de servidor exclusiva antes de persistir. Nunca registrar esse material.
export const registrarVerificacaoA1=createServerFn({method:"POST"})
  .validator((input:unknown)=>autenticacaoSchema.extend({
    id:z.string().uuid().regex(/^[a-f0-9-]+$/),
    prazoDias:z.literal(180).optional(),
    versao:z.literal(2).optional(),
    chavePdf:z.string().regex(/^[A-Za-z0-9+/]{43}=$/).optional(),
    hashCodigo:z.string().regex(/^[a-f0-9]{64}$/),
    pdfSha256:z.string().regex(/^[a-f0-9]{64}$/),
    tamanho:z.number().int().min(5).max(12*1024*1024),
    cifrado:z.string().max(17_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  }).strict().parse(input))
  .handler(async({data})=>{
    const admin=await obterAdmin();
    const userId=await autorizarProfissional(admin,data.accessToken,data.clinicaId);
    const {modoA1Piloto,assinaturaA1Disponivel}=await import("@/lib/icp-brasil-confianca.server");
    const modo=modoA1Piloto(userId);
    if(modo==="restrito"||(modo==="cofre"&&!assinaturaA1Disponivel(userId)))throw Error("Assinatura indisponível.");
    const {A1_VERIFICACAO_CATEGORIA,prazoVerificacaoA1,bytesEnvelopeVerificacaoA1}=await import("@/lib/icp-brasil-verificacao");
    const prazoDias=prazoVerificacaoA1(data.prazoDias);
    if(prazoDias===null)throw Error("Prazo de verificação inválido.");
    const bytes=bytesEnvelopeVerificacaoA1(data.cifrado,data.tamanho);
    const curto=data.versao===2;
    if(curto!==Boolean(data.chavePdf))throw Error("Formato de verificação inválido.");
    const origem=curto?"icp_verificacao_v2":"icp_verificacao_v1";
    let hashArmazenado=data.hashCodigo,chaveProtegida:string|undefined;
    if(curto&&data.chavePdf){
      if(prazoDias!==180)throw Error("Prazo de verificação inválido.");
      const v2=await import("@/lib/icp-brasil-verificacao-v2.server");
      if(!v2.codigoCurtoDisponivelA1())throw Error("Código compacto ainda indisponível.");
      hashArmazenado=await v2.protegerHashCodigoCurtoA1(data.id,data.hashCodigo);
      chaveProtegida=await v2.protegerChavePdfA1(data.id,data.hashCodigo,data.pdfSha256,data.tamanho,data.chavePdf);
    }
    const {data:anterior,error:erroAnterior}=await admin.from("drive_arquivos")
      .select("id,clinica_id,enviado_por,categoria,metadata").eq("id",data.id).maybeSingle();
    if(erroAnterior)throw Error("Não foi possível preparar a verificação.");
    if(anterior){
      const agora=Date.now();
      const m=anterior.metadata as Record<string,unknown>|null;
      if(anterior.clinica_id===data.clinicaId&&anterior.enviado_por===userId&&anterior.categoria===A1_VERIFICACAO_CATEGORIA&&
        m?.origem===origem&&prazoVerificacaoA1(m.prazoDias)===prazoDias&&m.hashCodigo===hashArmazenado&&(!curto||typeof m.chaveProtegida==="string")&&m.pdfSha256===data.pdfSha256&&m.tamanhoOriginal===data.tamanho&&Date.parse(String(m.expiraEm))>agora&&Date.parse(String(m.expiraEm))<=agora+prazoDias*86400000)
        return {registrado:true};
      throw Error("Identificador indisponível.");
    }
    const {writeDriveFile,deleteDriveFile}=await import("@/lib/drive-kv.server");
    const token=await driveAccessToken();
    const expiraEm=new Date(Date.now()+prazoDias*86400000).toISOString();
    const nome=data.id+"-"+crypto.randomUUID()+".bin";
    const arquivo=await writeDriveFile(token,["Verificacoes ICP-Brasil",data.clinicaId,userId],nome,Buffer.from(bytes),"application/octet-stream",{origem});
    const {error}=await admin.from("drive_arquivos").insert({
      id:data.id,clinica_id:data.clinicaId,enviado_por:userId,categoria:A1_VERIFICACAO_CATEGORIA,
      nome:data.id+".bin",mime_type:"application/octet-stream",tamanho_bytes:bytes.length,
      drive_file_id:arquivo.id,drive_folder_id:arquivo.folderId,visibilidade:"interno",entidade_tipo:"profissional",entidade_id:userId,
      metadata:{origem,hashCodigo:hashArmazenado,pdfSha256:data.pdfSha256,tamanhoOriginal:data.tamanho,prazoDias,expiraEm,...(chaveProtegida?{chaveProtegida}:{})},
    });
    if(error){await deleteDriveFile(token,arquivo.id).catch(()=>{});throw Error("Não foi possível registrar a cópia de verificação.");}
    return {registrado:true};
  });
