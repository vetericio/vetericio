/** Espelho opcional do horário, isolado do Gmail, da fila de envio e da agenda principal. */
export const ESCOPO_CALENDARIO_CAMPANHAS = "https://www.googleapis.com/auth/calendar.app.created";
export const NOME_CALENDARIO_CAMPANHAS = "Campanhas do Oricse";
const DESCRICAO_CALENDARIO =
  "Criado pelo Oricse para registrar horários de campanhas, sem dados dos contatos.";
const TITULO_EVENTO = "Campanha de e-mail agendada no Oricse";
const FUSO = "America/Sao_Paulo";
const DURACAO_MS = 15 * 60_000;
const API = "https://www.googleapis.com/calendar/v3";
const ID_CALENDARIO = /^[a-z0-9_+.-]{1,180}@group\.calendar\.google\.com$/;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const DATA_UTC = /^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const ETAG = /^"[!#-~]{1,128}"$/;
const CAMPOS_CALENDARIO = "kind,id,summary,description,timeZone";
const CAMPOS_EVENTO =
  "id,etag,status,summary,start(dateTime),end(dateTime),visibility,transparency,reminders(useDefault,overrides),attendees(responseStatus),attendeesOmitted,attachments(mimeType),conferenceData(conferenceSolution(key(type)),createRequest(status(statusCode))),recurrence,recurringEventId,eventType";

type Json = Record<string, unknown>;
type GoogleFetch = typeof fetch;

/** A sessão separada do Calendar deve verificar os escopos reais concedidos antes de injetar esta credencial. */
export type CredencialCalendarioCampanhas = { accessToken: string; scope: string };

export type EspelhoCampanhaCalendario = {
  /** ID persistido pelo servidor na criação explícita. Não aceitar seleção do cliente nem agenda primária. */
  calendarioId: string;
  campanhaId: string;
  /** Data e hora aprovadas no Oricse; ISO UTC. */
  agendadoPara: string;
};

export class ErroCalendarioCampanhas extends Error {
  readonly codigo:
    | "entrada_invalida"
    | "acesso_negado"
    | "calendario_divergente"
    | "evento_divergente"
    | "limite"
    | "resposta_inesperada"
    | "sem_confirmacao";

  constructor(codigo: ErroCalendarioCampanhas["codigo"], mensagem: string) {
    super(mensagem);
    this.name = "ErroCalendarioCampanhas";
    this.codigo = codigo;
  }
}

const json = (valor: unknown): Json =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Json) : {};
const corpoResposta = async (resp: Response): Promise<Json> =>
  json(await resp.json().catch(() => null));

function conferirCredencial(credencial: CredencialCalendarioCampanhas) {
  if (
    credencial.scope !== ESCOPO_CALENDARIO_CAMPANHAS ||
    typeof credencial.accessToken !== "string" ||
    !/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(credencial.accessToken)
  ) {
    throw new ErroCalendarioCampanhas(
      "acesso_negado",
      "Autorize somente o calendário criado pelo Oricse.",
    );
  }
}

async function requisitar(
  credencial: CredencialCalendarioCampanhas,
  requisicao: GoogleFetch,
  caminho: string,
  metodo: "POST" | "GET" | "DELETE",
  opcoes: { campos?: string; payload?: Json; semNotificar?: boolean; etag?: string } = {},
) {
  conferirCredencial(credencial);
  const url = new URL(API + caminho);
  if (opcoes.campos) url.searchParams.set("fields", opcoes.campos);
  if (opcoes.semNotificar) url.searchParams.set("sendUpdates", "none");
  const headers = new Headers({
    Authorization: `Bearer ${credencial.accessToken}`,
    Accept: "application/json",
  });
  if (opcoes.payload) headers.set("Content-Type", "application/json");
  if (opcoes.etag) headers.set("If-Match", opcoes.etag);
  try {
    // A data de compatibilidade dos Workers do Oricse requer manual. Nunca seguir um redirecionamento.
    return await requisicao(url, {
      method: metodo,
      headers,
      body: opcoes.payload ? JSON.stringify(opcoes.payload) : undefined,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new ErroCalendarioCampanhas(
      "sem_confirmacao",
      "Não foi possível confirmar a operação na agenda do Google.",
    );
  }
}

function verificarStatus(resp: Response): never {
  if (resp.status === 401 || resp.status === 403) {
    throw new ErroCalendarioCampanhas(
      "acesso_negado",
      "O Google não autorizou o acesso ao calendário do Oricse.",
    );
  }
  if (resp.status === 429) {
    throw new ErroCalendarioCampanhas(
      "limite",
      "O Google limitou temporariamente a agenda do Oricse.",
    );
  }
  if (resp.status >= 500 || resp.status === 408) {
    throw new ErroCalendarioCampanhas(
      "sem_confirmacao",
      "Não foi possível confirmar a operação na agenda do Google.",
    );
  }
  throw new ErroCalendarioCampanhas(
    "resposta_inesperada",
    "A agenda do Google retornou uma resposta inesperada.",
  );
}

const camposCalendario = {
  summary: NOME_CALENDARIO_CAMPANHAS,
  description: DESCRICAO_CALENDARIO,
  timeZone: FUSO,
};

function idConfirmado(dado: Json, esperado?: string) {
  if (
    dado.kind !== "calendar#calendar" ||
    typeof dado.id !== "string" ||
    !ID_CALENDARIO.test(dado.id) ||
    (esperado !== undefined && dado.id !== esperado) ||
    dado.summary !== camposCalendario.summary ||
    dado.description !== camposCalendario.description ||
    dado.timeZone !== FUSO
  )
    return null;
  return dado.id;
}

/** Somente para uma confirmação explícita de criação. Nunca repetir automaticamente após resposta incerta. */
export async function criarCalendarioCampanhasGoogle(
  credencial: CredencialCalendarioCampanhas,
  requisicao: GoogleFetch = fetch,
): Promise<{ calendarioId: string }> {
  const resp = await requisitar(credencial, requisicao, "/calendars", "POST", {
    campos: CAMPOS_CALENDARIO,
    payload: camposCalendario,
  });
  if (!resp.ok) verificarStatus(resp);
  const calendarioId = idConfirmado(await corpoResposta(resp));
  if (!calendarioId) {
    throw new ErroCalendarioCampanhas(
      "sem_confirmacao",
      "O Google não confirmou qual calendário foi criado. Confira a agenda antes de tentar de novo.",
    );
  }
  return { calendarioId };
}

async function confirmarCalendario(
  credencial: CredencialCalendarioCampanhas,
  requisicao: GoogleFetch,
  calendarioId: string,
) {
  if (typeof calendarioId !== "string" || !ID_CALENDARIO.test(calendarioId)) {
    throw new ErroCalendarioCampanhas(
      "entrada_invalida",
      "Use somente o calendário de campanhas do Oricse.",
    );
  }
  const caminho = "/calendars/" + encodeURIComponent(calendarioId);
  const resp = await requisitar(credencial, requisicao, caminho, "GET", {
    campos: CAMPOS_CALENDARIO,
  });
  if (!resp.ok) verificarStatus(resp);
  if (!idConfirmado(await corpoResposta(resp), calendarioId)) {
    throw new ErroCalendarioCampanhas(
      "calendario_divergente",
      "O calendário encontrado não é o calendário de campanhas do Oricse.",
    );
  }
  return caminho + "/events";
}

async function eventoEsperado(dados: EspelhoCampanhaCalendario) {
  const instante = typeof dados.agendadoPara === "string" ? Date.parse(dados.agendadoPara) : NaN;
  if (
    typeof dados.campanhaId !== "string" ||
    !UUID.test(dados.campanhaId) ||
    !Number.isFinite(instante) ||
    !DATA_UTC.test(dados.agendadoPara) ||
    new Date(instante).toISOString().replace(".000Z", "Z") !==
      dados.agendadoPara.replace(".000Z", "Z")
  ) {
    throw new ErroCalendarioCampanhas(
      "entrada_invalida",
      "Confira a campanha e o horário aprovado no Oricse.",
    );
  }
  // Hex minúsculo é um subconjunto válido do base32hex do Google; não divulga o UUID interno.
  const uuid = dados.campanhaId.toLowerCase();
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`oricse/calendar/v1/${uuid}`),
  );
  const id = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  return {
    id,
    summary: TITULO_EVENTO,
    start: { dateTime: new Date(instante).toISOString(), timeZone: FUSO },
    end: { dateTime: new Date(instante + DURACAO_MS).toISOString(), timeZone: FUSO },
    visibility: "private",
    transparency: "transparent",
    reminders: { useDefault: false, overrides: [] },
  };
}

type EventoEsperado = Awaited<ReturnType<typeof eventoEsperado>>;

function semItens(valor: unknown) {
  return valor === undefined || (Array.isArray(valor) && valor.length === 0);
}

function correspondeEvento(dado: Json, evento: EventoEsperado) {
  const inicio = json(dado.start).dateTime;
  const fim = json(dado.end).dateTime;
  const avisos = json(dado.reminders);
  return (
    dado.id === evento.id &&
    dado.status === "confirmed" &&
    dado.summary === evento.summary &&
    dado.visibility === evento.visibility &&
    dado.transparency === evento.transparency &&
    (dado.eventType === undefined || dado.eventType === "default") &&
    typeof inicio === "string" &&
    Date.parse(inicio) === Date.parse(evento.start.dateTime) &&
    typeof fim === "string" &&
    Date.parse(fim) === Date.parse(evento.end.dateTime) &&
    avisos.useDefault === false &&
    semItens(avisos.overrides) &&
    dado.attendeesOmitted !== true &&
    semItens(dado.attendees) &&
    semItens(dado.attachments) &&
    semItens(dado.recurrence) &&
    dado.conferenceData === undefined &&
    dado.recurringEventId === undefined
  );
}

/** Verifica duplicidade ou resposta incerta sem passar conteúdo ou endereços para a agenda. */
export async function espelharCampanhaNoCalendarioGoogle(
  credencial: CredencialCalendarioCampanhas,
  dados: EspelhoCampanhaCalendario,
  requisicao: GoogleFetch = fetch,
): Promise<{ eventoId: string; jaExistia: boolean }> {
  const evento = await eventoEsperado(dados);
  const caminho = await confirmarCalendario(credencial, requisicao, dados.calendarioId);
  let resp: Response | undefined;
  try {
    resp = await requisitar(credencial, requisicao, caminho, "POST", {
      campos: CAMPOS_EVENTO,
      payload: evento,
      semNotificar: true,
    });
  } catch (erro) {
    if (!(erro instanceof ErroCalendarioCampanhas) || erro.codigo !== "sem_confirmacao") throw erro;
  }
  if (resp?.ok && correspondeEvento(await corpoResposta(resp), evento)) {
    return { eventoId: evento.id, jaExistia: false };
  }
  if (resp && !resp.ok && ![408, 409].includes(resp.status) && resp.status < 500)
    verificarStatus(resp);
  // Depois de um resultado incerto ou conflito, procurar apenas este ID; não repetir o POST.
  const busca = await requisitar(credencial, requisicao, caminho + "/" + evento.id, "GET", {
    campos: CAMPOS_EVENTO,
  });
  if (busca.status === 404 || busca.status === 410) {
    throw new ErroCalendarioCampanhas(
      "sem_confirmacao",
      "O evento ainda não foi confirmado na agenda do Google.",
    );
  }
  if (!busca.ok) verificarStatus(busca);
  if (!correspondeEvento(await corpoResposta(busca), evento)) {
    throw new ErroCalendarioCampanhas(
      "evento_divergente",
      "O evento encontrado não corresponde ao horário aprovado.",
    );
  }
  return { eventoId: evento.id, jaExistia: true };
}

/** Exclusão condicional de um único espelho correspondente; nunca toca em outra agenda/evento. */
export async function cancelarEspelhoCampanhaNoCalendarioGoogle(
  credencial: CredencialCalendarioCampanhas,
  dados: EspelhoCampanhaCalendario,
  requisicao: GoogleFetch = fetch,
): Promise<{ eventoId: string; jaAusente: boolean }> {
  const evento = await eventoEsperado(dados);
  const colecao = await confirmarCalendario(credencial, requisicao, dados.calendarioId);
  const caminho = colecao + "/" + evento.id;
  const busca = await requisitar(credencial, requisicao, caminho, "GET", { campos: CAMPOS_EVENTO });
  if (busca.status === 404 || busca.status === 410) return { eventoId: evento.id, jaAusente: true };
  if (!busca.ok) verificarStatus(busca);
  const encontrado = await corpoResposta(busca);
  if (encontrado.id === evento.id && encontrado.status === "cancelled") {
    return { eventoId: evento.id, jaAusente: true };
  }
  if (
    !correspondeEvento(encontrado, evento) ||
    typeof encontrado.etag !== "string" ||
    !ETAG.test(encontrado.etag)
  ) {
    throw new ErroCalendarioCampanhas(
      "evento_divergente",
      "O evento não corresponde ao espelho original. Ele não foi removido.",
    );
  }
  const removido = await requisitar(credencial, requisicao, caminho, "DELETE", {
    etag: encontrado.etag,
    semNotificar: true,
  });
  if (removido.status === 404 || removido.status === 410)
    return { eventoId: evento.id, jaAusente: true };
  if (removido.status === 412) {
    throw new ErroCalendarioCampanhas(
      "evento_divergente",
      "O evento mudou antes de ser removido. Ele não foi alterado.",
    );
  }
  if (removido.status !== 204) verificarStatus(removido);
  return { eventoId: evento.id, jaAusente: false };
}
