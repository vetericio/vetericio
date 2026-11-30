import {imagemCorpoId,lerMensagem,referenciasMensagem} from "./oricse-crm-mensagem.ts";
import {decodificarArquivoCampanha,tamanhoBase64,LIMITE_IMAGENS_ASSINATURA,MAX_IMAGENS_CORPO, type ArquivoCampanhaPersistido} from "./oricse-crm-campanha-arquivos.ts";
import { LIMITE_ANEXOS_CAMPANHA_GMAIL, type AnexoCampanhaGmail, type EmailCampanhaGmail, type ResultadoEnvioCampanhaGmail, type marcarEmailCampanhaGmail } from "./oricse-crm-campanha-gmail.server.ts";

type CredencialCampanha = {
  token: string;
  conta: string;
  modo: "leitura" | "campanhas" | "campanhas_agenda";
};
type BaseGmailCampanha = {
  /** Lida da configuração do servidor, jamais dos dados do rascunho. */
  contaComercial: string;
  /** Obtém o token para a caixa verificada com autorização de campanhas. */
  obterCredencial(): Promise<CredencialCampanha | null>;
  agora?(): number;
};
export type ReservaEmailCampanhaGmail = {
  campanha_id: string;
  contato_id: string;
  reserva_id: string;
  reserva_expira_em: string;
  remetente: string;
  destinatario: string;
  assunto: string;
  mensagem: string;
  assinatura: string;
  anexos: readonly ArquivoCampanhaPersistido[];
};
export type ConcluirReservaEmailCampanhaGmail = {
  p_reserva: string;
  p_resultado: "enviado" | "temporario" | "recusado" | "incerto";
  p_mensagem_id: string | null;
  p_conversa_id: string | null;
  p_tentar_em_segundos: number | null;
};
export type DependenciasProcessarEmailCampanhaGmail = BaseGmailCampanha & {
  origemDescadastro: string;
  reservar(): Promise<ReservaEmailCampanhaGmail | null>;
  /**
   * Revalida endereço e permissão de marketing atuais, elegibilidade da campanha
   * e validade da reserva. Deve iniciar a tentativa com compare-and-set durável;
   * false ou erro nunca permitem o envio. Reserva consumida não é reutilizável.
   */
  confirmarReserva(reservaId: string): Promise<boolean>;
  /** Retorna somente URL já utilizável com token opaco; não faz visita HTTP ao link. */
  obterLinkDescadastro(dados: { contatoId: string; campanhaId: string }): Promise<string | null>;
  /** A integração deve usar uma única tentativa, sem repetir em caso de exceção. */
  enviar(token: string, dados: EmailCampanhaGmail): Promise<ResultadoEnvioCampanhaGmail>;
  /**
   * Persiste o recibo ou estado final com o identificador da tentativa original.
   * A persistência precisa tratar recusado/incerto como pausa; nunca devolver
   * tentativa sem conclusão ao envio automático, mesmo que o Worker caia.
   */
  concluir(dados: ConcluirReservaEmailCampanhaGmail): Promise<boolean>;
};
export type DependenciasProcessarMarcadorCampanhaGmail = BaseGmailCampanha & {
  /** Busca exclusivamente marcador pendente de uma mensagem com recibo durável. */
  reservarMarcacao(): Promise<{ reserva_id: string; mensagem_id: string; reserva_expira_em: string; remetente: string } | null>;
  marcar(token: string, mensagemId: string): ReturnType<typeof marcarEmailCampanhaGmail>;
  confirmarMarcacao(reservaId: string, marcado: boolean): Promise<boolean>;
};

type ResultadoBase = { tipo: "sem_trabalho" }
  | { tipo: "bloqueado"; motivo: "autorizacao" | "reserva_expirada" | "revalidacao" | "descadastro" | "conteudo" }
  | { tipo: "indisponivel"; etapa: "reserva" | "registro" };
export type ResultadoProcessarEmailCampanhaGmail = ResultadoBase
  | { tipo: "enviado" }
  | { tipo: "temporario"; tentarAposSegundos: number }
  | { tipo: "pausado"; motivo: "dados" | "autorizacao" | "politica" | "incerto" };
export type ResultadoProcessarMarcadorCampanhaGmail = ResultadoBase
  | { tipo: "marcado" }
  | { tipo: "marcacao_pendente"; motivo: "sem_marcador" | "nao_marcado" };

const tokenSeguro = /^[A-Za-z0-9._~+/-]{1,4096}={0,2}(?![\s\S])/;
const idGmailSeguro = /^[A-Za-z0-9_-]{1,128}(?![\s\S])/;
const reservaMinimaEnvioMs = 15_000;
const reservaMinimaMarcacaoMs = 16_000;
const tokenDescadastro = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{119}(?![\s\S])/;
const caminhoDescadastro = "/api/comercial/descadastrar";

async function credencial(deps: BaseGmailCampanha) {
  try {
    const c = await deps.obterCredencial();
    if (!c || (c.modo !== "campanhas" && c.modo !== "campanhas_agenda") ||
        !tokenSeguro.test(c.token) || !deps.contaComercial.trim() ||
        c.conta.toLowerCase() !== deps.contaComercial.toLowerCase()) return null;
    return c;
  } catch {
    return null;
  }
}
function reservaDura(expira: string, agora: () => number, duracao: number) {
  return Date.parse(expira) - agora() > duracao;
}
function anexosDaReserva(arquivos: ReservaEmailCampanhaGmail["anexos"],mensagem:string) {
  if(!Array.isArray(arquivos)||arquivos.length>5+3+MAX_IMAGENS_CORPO)return null;
  let refs:Set<string>;
  try{const nos=lerMensagem(mensagem);refs=nos?referenciasMensagem(nos):new Set();}catch{return null;}
  let total=0, inline=0;
  const anexos:AnexoCampanhaGmail[]=[],assinaturaImagens:AnexoCampanhaGmail[]=[],imagensCorpo:(AnexoCampanhaGmail&{id:string})[]=[];
  for(const a of arquivos){
    if(!a||typeof a.nome!=="string"||typeof a.tipo!=="string"||typeof a.base64!=="string"||
       (a.inline!==undefined&&a.inline!==true))return null;
    const tamanho=tamanhoBase64(a.base64);
    total+=tamanho;
    if(total>LIMITE_ANEXOS_CAMPANHA_GMAIL)return null;
    try {
      if(a.imagemCorpo!==undefined){
        if(a.inline||typeof a.imagemCorpo!=="string"||!imagemCorpoId.test(a.imagemCorpo)||!refs.delete(a.imagemCorpo)||
           imagensCorpo.length>=MAX_IMAGENS_CORPO||!/^image\/(png|jpeg|gif|webp)$/.test(a.tipo))return null;
        imagensCorpo.push({id:a.imagemCorpo,nome:a.nome,tipo:a.tipo,dados:decodificarArquivoCampanha(a.base64,LIMITE_ANEXOS_CAMPANHA_GMAIL)});
      }else{
        const lista=a.inline?assinaturaImagens:anexos;
        if(a.inline)inline+=tamanho;
        if(lista.length>=(a.inline?3:5)||inline>LIMITE_IMAGENS_ASSINATURA)return null;
        const dados=decodificarArquivoCampanha(a.base64,a.inline?256*1024:LIMITE_ANEXOS_CAMPANHA_GMAIL);
        lista.push({nome:a.nome,tipo:a.tipo,dados});
      }
    } catch{return null;}
  }
  if(refs.size)return null;
  return imagensCorpo.length?{anexos,assinaturaImagens,imagensCorpo}:{anexos,assinaturaImagens};
}
function conferirLinkDescadastro(candidato: string | null, origem: string, reserva: ReservaEmailCampanhaGmail) {
  if (typeof candidato !== "string" || !candidato || candidato.length > 1_500 ||
      /[\s\p{Cc}\p{Cf}]/u.test(candidato)) return null;
  try {
    const anfitriao = new URL(origem);
    const link = new URL(candidato);
    if (anfitriao.protocol !== "https:" || link.protocol !== "https:" || link.origin !== anfitriao.origin ||
        anfitriao.username || anfitriao.password || link.username || link.password || link.hash ||
        link.pathname !== caminhoDescadastro) return null;
    const token = link.searchParams.get("token");
    if (!token || !tokenDescadastro.test(token) || link.search !== "?token=" + token) return null;
    const legivel = decodeURIComponent(link.href).toLowerCase();
    if (!reserva.destinatario || !reserva.contato_id ||
        legivel.includes(reserva.destinatario.toLowerCase()) || legivel.includes(reserva.contato_id.toLowerCase())) return null;
    return link.href;
  } catch {
    return null;
  }
}
function concluirComProvedor(
  reserva: ReservaEmailCampanhaGmail, resposta: ResultadoEnvioCampanhaGmail | null,
): { persistir: ConcluirReservaEmailCampanhaGmail; retorno: ResultadoProcessarEmailCampanhaGmail } {
  const base = { p_reserva: reserva.reserva_id, p_mensagem_id: null, p_conversa_id: null, p_tentar_em_segundos: null };
  if (resposta?.tipo === "enviado" && typeof resposta.mensagemId === "string" && idGmailSeguro.test(resposta.mensagemId) &&
      typeof resposta.conversaId === "string" && idGmailSeguro.test(resposta.conversaId)) {
    return {
      persistir: { ...base, p_resultado: "enviado", p_mensagem_id: resposta.mensagemId, p_conversa_id: resposta.conversaId },
      retorno: { tipo: "enviado" },
    };
  }
  if (resposta?.tipo === "temporario" && Number.isSafeInteger(resposta.tentarAposSegundos) && resposta.tentarAposSegundos > 0) {
    return {
      persistir: { ...base, p_resultado: "temporario", p_tentar_em_segundos: resposta.tentarAposSegundos },
      retorno: { tipo: "temporario", tentarAposSegundos: resposta.tentarAposSegundos },
    };
  }
  if (resposta?.tipo === "recusado") {
    return { persistir: { ...base, p_resultado: "recusado" }, retorno: { tipo: "pausado", motivo: resposta.motivo } };
  }
  return { persistir: { ...base, p_resultado: "incerto" }, retorno: { tipo: "pausado", motivo: "incerto" } };
}
async function gravarResultado(
  deps: DependenciasProcessarEmailCampanhaGmail, reserva: ReservaEmailCampanhaGmail, resposta: ResultadoEnvioCampanhaGmail | null,
): Promise<ResultadoProcessarEmailCampanhaGmail> {
  const conclusao = concluirComProvedor(reserva, resposta);
  try {
    if (await deps.concluir(conclusao.persistir) === true) return conclusao.retorno;
  } catch {
    // Pode ter sido salvo em uma conexão interrompida. Não repita envio nem altere o recibo.
  }
  return { tipo: "indisponivel", etapa: "registro" };
}

export async function processarProximoEmailCampanhaGmail(
  deps: DependenciasProcessarEmailCampanhaGmail,
): Promise<ResultadoProcessarEmailCampanhaGmail> {
  const conta = await credencial(deps);
  if (!conta) return { tipo: "bloqueado", motivo: "autorizacao" };
  const agora = deps.agora ?? Date.now;
  let reserva: ReservaEmailCampanhaGmail | null;
  try {
    reserva = await deps.reservar();
  } catch {
    return { tipo: "indisponivel", etapa: "reserva" };
  }
  if (!reserva) return { tipo: "sem_trabalho" };
  if (!reservaDura(reserva.reserva_expira_em, agora, reservaMinimaEnvioMs))
    return { tipo: "bloqueado", motivo: "reserva_expirada" };
  if (typeof reserva.remetente !== "string" || reserva.remetente.toLowerCase() !== conta.conta.toLowerCase())
    return { tipo: "bloqueado", motivo: "autorizacao" };
  if (typeof reserva.assunto !== "string" || !reserva.assunto.trim() ||
      typeof reserva.mensagem !== "string" || !reserva.mensagem.trim() ||
      typeof reserva.assinatura !== "string" || typeof reserva.destinatario !== "string" ||
      typeof reserva.contato_id !== "string" || typeof reserva.campanha_id !== "string")
    return { tipo: "bloqueado", motivo: "conteudo" };
  const arquivos = anexosDaReserva(reserva.anexos,reserva.mensagem.trim());
  if (!arquivos) return { tipo: "bloqueado", motivo: "conteudo" };

  let link: string | null = null;
  try {
    link = conferirLinkDescadastro(await deps.obterLinkDescadastro({
      contatoId: reserva.contato_id, campanhaId: reserva.campanha_id,
    }), deps.origemDescadastro, reserva);
  } catch {
    // A assinatura do link depende de um backend funcional. Não publique um link incompleto.
  }
  if (!link) return { tipo: "bloqueado", motivo: "descadastro" };

  const mensagem = {
    remetente: conta.conta, destinatario: reserva.destinatario, assunto: reserva.assunto,
    corpo:reserva.mensagem.trim(), assinatura:reserva.assinatura.trim(), linkDescadastro:link, ...arquivos,
  };
  if (!reservaDura(reserva.reserva_expira_em, agora, reservaMinimaEnvioMs))
    return { tipo: "bloqueado", motivo: "reserva_expirada" };
  let confirmado = false;
  try {
    confirmado = await deps.confirmarReserva(reserva.reserva_id);
  } catch {
    // Compare-and-set sem resposta não autoriza o envio. Recuperação é conservadora.
  }
  if (confirmado !== true) return { tipo: "bloqueado", motivo: "revalidacao" };
  if (!reservaDura(reserva.reserva_expira_em, agora, reservaMinimaEnvioMs)) {
    // A tentativa já foi registrada. A próxima execução nunca pode reenviar esta reserva.
    await gravarResultado(deps, reserva, null);
    return { tipo: "bloqueado", motivo: "reserva_expirada" };
  }

  let resposta: ResultadoEnvioCampanhaGmail | null = null;
  try {
    // Nada assíncrono pode ocorrer entre a última autorização e esta chamada.
    resposta = await deps.enviar(conta.token, mensagem);
  } catch {
    // Falha no transporte não prova que o provedor não aceitou; não reenviar.
  }
  return gravarResultado(deps, reserva, resposta);
}

export async function processarProximoMarcadorCampanhaGmail(
  deps: DependenciasProcessarMarcadorCampanhaGmail,
): Promise<ResultadoProcessarMarcadorCampanhaGmail> {
  const conta = await credencial(deps);
  if (!conta) return { tipo: "bloqueado", motivo: "autorizacao" };
  const agora = deps.agora ?? Date.now;
  let reserva: Awaited<ReturnType<typeof deps.reservarMarcacao>>;
  try {
    reserva = await deps.reservarMarcacao();
  } catch {
    return { tipo: "indisponivel", etapa: "reserva" };
  }
  if (!reserva) return { tipo: "sem_trabalho" };
  if (!reservaDura(reserva.reserva_expira_em, agora, reservaMinimaMarcacaoMs))
    return { tipo: "bloqueado", motivo: "reserva_expirada" };
  if (typeof reserva.remetente !== "string" || reserva.remetente.toLowerCase() !== conta.conta.toLowerCase())
    return { tipo: "bloqueado", motivo: "autorizacao" };
  if (typeof reserva.mensagem_id !== "string" || !idGmailSeguro.test(reserva.mensagem_id)) return { tipo: "bloqueado", motivo: "conteudo" };

  let resultado: Awaited<ReturnType<typeof deps.marcar>> = { tipo: "nao_marcado" };
  try {
    resultado = await deps.marcar(conta.token, reserva.mensagem_id);
  } catch {
    // Adicionar a mesma etiqueta é idempotente e a repetição fica na fila só de rótulos.
  }
  try {
    if (await deps.confirmarMarcacao(reserva.reserva_id, resultado.tipo === "marcado") === true) {
      return resultado.tipo === "marcado" ? { tipo: "marcado" }
        : { tipo: "marcacao_pendente", motivo: resultado.tipo };
    }
  } catch {
    // A fila de envio não é consultada neste caminho.
  }
  return { tipo: "indisponivel", etapa: "registro" };
}
