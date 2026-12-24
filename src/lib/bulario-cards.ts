import { evidenciasApresentacoes } from "./bulario-apresentacoes-oficiais";
import { revisaoContexto } from "./bulario-contextos";

/**
 * Cards de medicamentos do Bulário ORICSE, padrão aprovado pelo Fabrício
 * em 23/12/2026. Leitura fácil para pessoa com TDAH e autismo: tudo no
 * card, sem precisar abrir nada. Uso clínico bloqueado até revisão do
 * médico-veterinário responsável.
 */
export type MedicamentoCard = {
  principio_ativo: string;
  nomes_comerciais: string;
  classe_terapeutica: string;
  especie: string;
  dose_mg_kg: string;
  dose_minima: string;
  dose_maxima: string;
  via: string;
  frequencia: string;
  apresentacoes: string;
  indicacoes: string;
  contraindicacoes: string;
  interacoes: string;
  controle_especial: string;
  fonte_url: string;
  status_revisao: string;
  uso_clinico: string;
  dose_legada_nao_validada: string;
  fonte_legada_url: string;
  registro_mapa_bula: string;
  posologia_bula: string;
  observacoes_revisao: string;
  data_revisao: string;
  fonte_complementar_url: string;
  dose_conferida: string;
  apresentacoes_status: string;
  fonte_apresentacoes: string;
  doses_alternativas: string;
  fonte_dose_principal: string;
};

export type EspecieCard = "canino" | "felino" | "todos";

export function especieDoCard(registro: MedicamentoCard): "canino" | "felino" {
  return registro.especie === "gato" ? "felino" : "canino";
}

function semAcento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function filtrarCards(
  registros: MedicamentoCard[],
  termo: string,
  especie: EspecieCard,
): MedicamentoCard[] {
  const busca = semAcento(termo.trim());
  // Ordem alfabética por princípio ativo, sem acento, pedido do Fabrício
  // em 24/12/2026. Vale nos filtros CANINO, FELINO, TODOS e na busca.
  const ordenados = [...registros].sort((a, b) =>
    semAcento(a.principio_ativo).localeCompare(semAcento(b.principio_ativo)),
  );
  return ordenados.filter((r) => {
    if (especie !== "todos" && especieDoCard(r) !== especie) return false;
    if (!busca) return true;
    const marcasOficiais = evidenciasApresentacoes(r.principio_ativo, r.especie).oficiais.map((item) => item.marca).join(" ");
    const alvo = semAcento(`${r.principio_ativo} ${r.nomes_comerciais} ${r.classe_terapeutica} ${marcasOficiais}`);
    return busca.split(/\s+/).every((parte) => alvo.includes(parte));
  });
}

/** Tópicos curtos a partir de texto separado por ponto e vírgula. */
export function topicos(texto: string): string[] {
  const limpo = texto
    .replace(/concomitantemente/gi, "junto")
    .replace(/concomitante/gi, "junto")
    .trim();
  if (!limpo) return ["Não documentado nesta ficha. Consulte a referência."];
  return limpo
    .split(";")
    .map((parte) => parte.trim())
    .filter(Boolean)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1));
}

export type ApresentacaoMarca = { marca: string; itens: string[]; naoConfirmada: boolean };

/** Marca e apresentação da marca juntas: "Maxicam: comprimido 0,5 mg, comprimido 2 mg". */
export function apresentacoesPorMarca(texto: string): ApresentacaoMarca[] {
  const limpo = texto.trim();
  if (!limpo) return [{ marca: "Apresentação", itens: ["não informado na fonte"], naoConfirmada: true }];
  return limpo
    .split(";")
    .map((parte) => parte.trim())
    .filter(Boolean)
    .map((parte) => {
      const corte = parte.indexOf(":");
      if (corte === -1) return { marca: parte, itens: [], naoConfirmada: false };
      const marca = parte.slice(0, corte).trim();
      const resto = parte.slice(corte + 1).trim();
      if (/não confirmada/i.test(resto)) {
        return { marca, itens: ["apresentação não confirmada"], naoConfirmada: true };
      }
      return {
        marca,
        itens: resto
          .split(/,\s+(?=[A-Za-zÀ-ÿ])/)
          .map((item) => item.trim())
          .filter(Boolean),
        naoConfirmada: false,
      };
    });
}

const VIAS: Record<string, string> = {
  oral: "VO",
  vo: "VO",
  intravenosa: "IV",
  iv: "IV",
  intramuscular: "IM",
  im: "IM",
  subcutanea: "SC",
  subcutaneo: "SC",
  sc: "SC",
  oftalmica: "OFTÁLMICA",
  otologica: "OTOLÓGICA",
  topica: "TÓPICA",
  topico: "TÓPICA",
  retal: "RETAL",
  transdermica: "TRANSDÉRMICA",
  transmucosa: "TRANSMUCOSA",
  nebulizacao: "NEBULIZAÇÃO",
  inalatoria: "INALATÓRIA",
  cri: "CRI",
};

function normalizarVia(via: string): { codigo: string; nota: string } {
  let texto = via.trim();
  let nota = "";
  if (/com alimento/i.test(texto)) nota = "com alimento";
  if (/lento/i.test(texto)) nota = nota ? `${nota}, lento` : "lento";
  if (/spot-on/i.test(texto)) nota = nota ? `${nota}, spot-on` : "spot-on";
  texto = texto
    .replace(/\(([^)]*)\)/g, " $1 ")
    .replace(/com alimento/gi, "")
    .replace(/lento/gi, "")
    .replace(/continua/gi, "")
    .replace(/outra via,?/gi, "")
    .replace(/instilação/gi, "")
    .trim();
  const partes = texto
    .split(/[/,]/)
    .map((parte) => parte.trim())
    .filter(Boolean)
    .map((parte) => VIAS[semAcento(parte)] ?? parte.toUpperCase());
  return { codigo: [...new Set(partes)].join(" / "), nota };
}

const ORDEM_FREQ = ["SID", "BID", "TID", "QID"];

function converterIntervalo(horas: number): string {
  if (horas === 24) return "SID";
  if (horas === 12) return "BID";
  if (horas === 8) return "TID";
  if (horas === 6) return "QID";
  return `${horas}h`;
}

export function normalizarFrequencia(frequencia: string): string {
  let texto = frequencia.trim();
  if (!texto) return "frequência não informada na fonte";
  texto = texto
    .replace(/\((?:1|2|3|4)x\/dia\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  // "a cada 8h ou 12h" vira "BID ou TID". Não existe BID ou 24h, é SID ou BID.
  texto = texto.replace(
    /a cada (\d+)\s*h(?:\s+ou\s+(\d+)\s*h)?/gi,
    (_todo, primeira: string, segunda?: string) => {
      const codigos = [converterIntervalo(Number(primeira))];
      if (segunda) codigos.push(converterIntervalo(Number(segunda)));
      codigos.sort((a, b) => ORDEM_FREQ.indexOf(a) - ORDEM_FREQ.indexOf(b));
      return codigos.join(" ou ");
    },
  );
  texto = texto.replace(/\bq(\d+)-(\d+)h\b/gi, (_todo, a: string, b: string) => {
    const codigos = [converterIntervalo(Number(a)), converterIntervalo(Number(b))];
    codigos.sort((x, y) => ORDEM_FREQ.indexOf(x) - ORDEM_FREQ.indexOf(y));
    return codigos.join(" ou ");
  });
  texto = texto.replace(/\bq(\d+)h\b/gi, (_todo, horas: string) =>
    converterIntervalo(Number(horas)),
  );
  texto = texto
    .replace(/\bdepois 24h\b/gi, "depois SID")
    .replace(/\b1 vez ao dia\b/gi, "SID")
    .replace(/\bduas vezes ao dia\b/gi, "BID")
    .replace(/\b2 vezes ao dia\b/gi, "BID")
    .replace(/\btrês vezes ao dia\b/gi, "TID")
    .replace(/\b3 vezes ao dia\b/gi, "TID")
    .replace(/\bquatro vezes ao dia\b/gi, "QID")
    .replace(/\b4 vezes ao dia\b/gi, "QID")
    .replace(/\bdose única\b/gi, "dose única")
    .replace(/\b(sid|bid|tid|qid)\b/gi, (codigo) => codigo.toUpperCase());
  return texto;
}

/**
 * Via e frequência exatamente no formato aprovado: "VO - BID / SC - TID".
 * A via aparece uma vez só por par.
 */
export function viaFrequencia(via: string, frequencia: string): string {
  const freq = frequencia.trim();
  const segmentos = freq
    .split(";")
    .map((parte) => parte.trim())
    .filter(Boolean);
  const comViaPropria = segmentos.filter((parte) => /^(VO|IV|IM|SC|Oral)\b/i.test(parte));
  if (segmentos.length > 1 && comViaPropria.length === segmentos.length) {
    return segmentos
      .map((parte) => {
        const achado = parte.match(/^(VO|IV|IM|SC|Oral)\s+(.+)$/i);
        if (!achado) return normalizarFrequencia(parte);
        const codigo = VIAS[semAcento(achado[1])] ?? achado[1].toUpperCase();
        return `${codigo} - ${normalizarFrequencia(achado[2])}`;
      })
      .join(" / ");
  }
  const { codigo, nota } = normalizarVia(via);
  const freqTexto = normalizarFrequencia(freq);
  if (!codigo) return freqTexto;
  const vias = codigo.split(" / ");
  const pares = vias.map((v) => `${v} - ${freqTexto}`).join(" / ");
  return nota ? `${pares}, ${nota}` : pares;
}

export type ReferenciaCard = {
  texto: string;
  papeis: string[];
  href?: string;
};

/** Exibe as referências já registradas, sem transformar concordância histórica em validação clínica. */
export function referenciasCard(registro: MedicamentoCard): ReferenciaCard[] {
  const referencias = new Map<string, ReferenciaCard>();
  function adicionar(valor: string | undefined, papel: string) {
    const partes = (valor ?? "").split(/\s*[;|]\s*(?=https?:\/\/)/i);
    for (const parte of partes) {
      const texto = parte.trim();
      if (!texto) continue;
      const existe = referencias.get(texto);
      if (existe) {
        if (!existe.papeis.includes(papel)) existe.papeis.push(papel);
        continue;
      }
      let href: string | undefined;
      try {
        const url = new URL(texto);
        if (/^https?:\/\/[^\s]+$/i.test(texto) && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
          href = url.href;
        }
      } catch {
        // Referências bibliográficas e identificadores permanecem texto.
      }
      referencias.set(texto, { texto, papeis: [papel], ...(href ? { href } : {}) });
    }
  }
  const revisao = revisaoContexto(registro.principio_ativo, registro.especie);
  adicionar(registro.fonte_dose_principal, revisao ? "Referência anterior" : "Dose principal");
  if (revisao) adicionar(revisao.fonte, "Contextos conferidos na página impressa");
  adicionar(registro.fonte_url, "Ficha");
  adicionar(registro.fonte_complementar_url, "Complementar");
  adicionar(registro.fonte_apresentacoes, "Apresentações");
  adicionar(registro.fonte_legada_url, "Histórico não validado");
  adicionar(registro.registro_mapa_bula, "Registro informado na bula");
  for (const [indice, parte] of (registro.doses_alternativas ?? "").split("||").map((v) => v.trim()).filter(Boolean).entries()) {
    const anterior = parte.match(/^Fonte anterior \((.*)\):\s*/);
    if (anterior) {
      adicionar(anterior[1], `Opção ${indice + 1} (histórico)`);
    } else {
      const separador = parte.indexOf(": ");
      if (separador > 0) adicionar(parte.slice(0, separador), revisao ? "Extração anterior" : `Opção ${indice + 1}`);
      else for (const opcao of opcoesDose({ ...registro, doses_alternativas: parte })) {
        adicionar(opcao.fonte, revisao ? "Extração anterior" : `Opção ${indice + 1}`);
      }
    }
  }
  if (/^OK:|^DIVERGENCIA:|^Bretas/i.test(registro.dose_conferida ?? "")) {
    adicionar(registro.dose_conferida, "Conferência registrada (histórico)");
  }
  const { oficiais, conflitos } = evidenciasApresentacoes(registro.principio_ativo, registro.especie);
  for (const item of oficiais) {
    adicionar(item.fonte_url, `Apresentação ${item.marca}`);
    adicionar(item.fonte_complementar_url, `Complementar ${item.marca}`);
    adicionar(item.registro_declarado ?? undefined, `Licença declarada: ${item.marca} (vigência pendente)`);
  }
  for (const item of conflitos) {
    adicionar(item.fonte_url, `Revisão de identidade: ${item.marca}`);
    adicionar(item.registro_declarado ?? undefined, `Licença declarada: ${item.marca} (vigência pendente)`);
  }
  return [...referencias.values()];
}

export type SeloDose = { texto: string; tipo: "ok" | "divergencia" | "nao" };

export function seloDose(registro: MedicamentoCard): SeloDose {
  if (registro.dose_conferida.startsWith("OK:")) {
    return { texto: "✓ Dose conferida", tipo: "ok" };
  }
  if (/^Bretas/i.test(registro.dose_conferida)) {
    return { texto: "✓ Dose do Bretas registrada", tipo: "ok" };
  }
  if (registro.dose_conferida.startsWith("DIVERGENCIA:")) {
    return { texto: "⚠ Divergência entre fontes", tipo: "divergencia" };
  }
  return { texto: "Dose não conferida", tipo: "nao" };
}

/**
 * Seleção de dose no card, pedido do Fabrício em 24/12/2026.
 * Cada registro pode ter várias doses com fonte em doses_alternativas,
 * separadas por "||", no formato "Fonte: dose unidade, via frequência".
 * A dose do Bretas é a certa: fica em destaque e já vem selecionada.
 * A calculadora acompanha a dose selecionada.
 */
export type OpcaoDose = {
  fonte: string;
  doseMinima: string;
  doseMaxima: string;
  viaFrequenciaTexto: string;
  bretas: boolean;
};

/** Só agrupa esquemas com os mesmos textos de dose mínima, máxima, via e frequência.
 * Não infere equivalência de unidades, vias, indicações ou frequência ausente.
 */
export function haDivergenciaDose(opcoes: OpcaoDose[], comparacaoHistorica: string): boolean {
  if (/^DIVERGENCIA:/i.test(comparacaoHistorica ?? "")) return true;
  const chave = (opcao: OpcaoDose) => [opcao.doseMinima, opcao.doseMaxima, opcao.viaFrequenciaTexto]
    .map((valor) => valor.trim().replace(/\s+/g, " ").toLowerCase()).join("\u0000");
  return new Set(opcoes.map(chave)).size > 1;
}

const DOSE_RE =
  /(\d+(?:[.,]\d+)?)(?:\s*a\s*(\d+(?:[.,]\d+)?))?\s*(mg\/kg\/minuto|mcg\/kg\/minuto|µg\/kg\/minuto|mg\/animal\/kg|mg\/kg|mcg\/kg|µg\/kg|UI\/kg|ml\/kg|mL\/kg|mEq\/kg|g\/kg|mg\/m²|mcg\/m²|UI\/m²|ng\/kg|mg\/animal|mcg\/animal|mg por animal|gotas)/;

function numeroDose(texto: string): number {
  return Number(texto.replace(",", "."));
}

function unidadeNormalizada(unidade: string): string {
  return unidade.toLowerCase().replace("µg", "mcg");
}

function fonteCurta(fonte: string): string {
  const limpa = fonte.replace(/:\s*(iniciar com|começar com)?\s*$/i, "").trim();
  if (/^Bretas/i.test(limpa)) return limpa;
  const anterior = limpa.match(/^Fonte anterior \((.*)\)$/i);
  if (anterior) {
    const dentro = anterior[1].trim();
    if (/^OK:/i.test(dentro)) return `Outra fonte: ${dentro.replace(/^OK:\s*/i, "")}`;
    if (/^DIVERGENCIA:/i.test(dentro)) return "Outra fonte, divergência registrada";
    return "Outra fonte";
  }
  return limpa || "Fonte do card";
}

/** "VO SID" e "Oral a cada 24h" viram "VO - SID". Sem inventar frequência. */
export function viaFrequenciaDaOpcao(resto: string): string {
  const texto = resto.replace(/^,\s*/, "").trim();
  if (!texto) return "via e frequência não informadas na fonte";
  if (texto.includes(";")) {
    return normalizarFrequencia(texto.replace(/\bOral\b/gi, "VO"));
  }
  const freq = texto.match(
    /\b(SID|BID|TID|QID|dose única|infusão contínua|a cada\b.*|com alimento\b.*|q\d+(?:-\d+)?h\b.*|\d+\s*h\b.*)$/i,
  );
  if (!freq || freq.index === undefined) {
    const { codigo, nota } = normalizarVia(texto);
    const base = codigo || texto.toUpperCase();
    return nota ? `${base}, ${nota}` : base;
  }
  const viaParte = texto.slice(0, freq.index).replace(/,\s*$/, "").trim();
  const freqTexto = normalizarFrequencia(freq[1]);
  if (!viaParte) return freqTexto;
  const { codigo, nota } = normalizarVia(viaParte);
  const base = `${codigo || viaParte.toUpperCase()} - ${freqTexto}`;
  return nota ? `${base}, ${nota}` : base;
}

export function opcoesDose(
  registro: Pick<
    MedicamentoCard,
    "dose_minima" | "dose_maxima" | "via" | "frequencia" | "doses_alternativas" | "fonte_dose_principal"
  >,
): OpcaoDose[] {
  const alternativas = (registro.doses_alternativas ?? "")
    .split("||")
    .map((parte) => parte.trim())
    .filter(Boolean);
  if (alternativas.length === 0) {
    const fonte = registro.fonte_dose_principal?.trim() || "Fonte do card";
    return [
      {
        fonte: fonteCurta(fonte),
        doseMinima: registro.dose_minima,
        doseMaxima: registro.dose_maxima,
        viaFrequenciaTexto: viaFrequencia(registro.via, registro.frequencia),
        bretas: /Bretas/i.test(fonte),
      },
    ];
  }
  return alternativas.map((parteOriginal) => {
    // "Fonte anterior (DIVERGENCIA: base X; outra Y): dose, via freq":
    // a dose da opção é a que vem depois do fecha parêntese, não as
    // doses citadas dentro da divergência.
    const anterior = parteOriginal.match(/^(Fonte anterior \(.*\)):\s*(.*)$/);
    const parte = anterior ? anterior[2] : parteOriginal;
    const fonteParte = anterior ? anterior[1] : null;
    const achado = parte.match(DOSE_RE);
    if (!achado || achado.index === undefined) {
      // Dose na unidade original do livro, sem conversão inventada:
      // mostra o texto da opção como está e a calculadora não se aplica.
      const corte = parteOriginal.indexOf(": ");
      const textoDose = corte >= 0 ? parteOriginal.slice(corte + 2).trim() : parteOriginal;
      return {
        fonte: fonteCurta(fonteParte ?? parteOriginal.slice(0, corte >= 0 ? corte : undefined)),
        doseMinima: textoDose,
        doseMaxima: textoDose,
        viaFrequenciaTexto: "na unidade original da fonte",
        bretas: /^Bretas/i.test(parteOriginal),
      };
    }
    const unidade = achado[3];
    const minima = achado[1];
    const maxima = achado[2] ?? achado[1];
    return {
      fonte: fonteCurta(fonteParte ?? parte.slice(0, achado.index)),
      doseMinima: `${minima} ${unidade}`,
      doseMaxima: `${maxima} ${unidade}`,
      viaFrequenciaTexto: viaFrequenciaDaOpcao(parte.slice(achado.index + achado[0].length)),
      bretas: /^Bretas/i.test(parteOriginal),
    };
  });
}

export type OpcaoContextualizada = OpcaoDose & {
  contexto: string;
  nota: string;
  tipo: "dose" | "limite" | "protocolo" | "pendente";
  simulavel: boolean;
};

/** A leitura visual da página substitui somente as opções do Bretas daquela espécie.
 * Valores de outras fontes são mantidos como histórico, sem cálculo.
 * Sem revisão explícita, nenhuma indicação é inferida da classe ou da posologia geral.
 */
export function opcoesDoseContextualizadas(registro: MedicamentoCard): {
  opcoes: OpcaoContextualizada[];
  alerta: string;
} {
  const anterior = opcoesDose(registro);
  const revisao = revisaoContexto(registro.principio_ativo, registro.especie);
  const pendente = (o: OpcaoDose): OpcaoContextualizada => ({
    ...o,
    contexto: "Finalidade ainda não conferida",
    nota: "Registro anterior. Não usar como dose de tratamento.",
    tipo: "pendente",
    simulavel: false,
  });
  if (!revisao) {
    const distintas = [...new Map(anterior.map((o) => [
      [o.doseMinima, o.doseMaxima, o.viaFrequenciaTexto].join("\u0000"), o,
    ])).values()];
    return { opcoes: distintas.map(pendente), alerta: "A indicação específica de cada dose aguarda revisão da fonte." };
  }
  return {
    opcoes: [
      ...revisao.opcoes.map((o): OpcaoContextualizada => ({
        ...o, fonte: revisao.fonte, bretas: true,
      })),
      ...anterior.filter((o) => !o.bretas).map(pendente),
    ],
    alerta: revisao.alerta,
  };
}

/**
 * Dose que já vem selecionada: a do Bretas que bate com a dose principal
 * do registro, ou a do Bretas cuja faixa contém a dose principal.
 * Sem Bretas, a primeira opção. Nunca troca a dose em silêncio para
 * fora do que a base registra.
 */
export function indiceDosePadrao(
  registro: Pick<MedicamentoCard, "dose_minima" | "dose_maxima" | "fonte_dose_principal">,
  opcoes: OpcaoDose[],
): number {
  const minPrincipal = registro.dose_minima.match(DOSE_RE);
  const maxPrincipal = registro.dose_maxima.match(DOSE_RE);
  if (minPrincipal && maxPrincipal) {
    const plo = numeroDose(minPrincipal[1]);
    const phi = numeroDose(maxPrincipal[2] ?? maxPrincipal[1]);
    const unidade = unidadeNormalizada(minPrincipal[3]);
    const faixas = opcoes.map((opcao) => {
      const min = opcao.doseMinima.match(DOSE_RE);
      const max = opcao.doseMaxima.match(DOSE_RE);
      if (!min || !max) return null;
      return {
        lo: numeroDose(min[1]),
        hi: numeroDose(max[2] ?? max[1]),
        unidade: unidadeNormalizada(min[3]),
      };
    });
    const exataBretas = faixas.findIndex(
      (faixa, i) =>
        opcoes[i].bretas && faixa && faixa.lo === plo && faixa.hi === phi && faixa.unidade === unidade,
    );
    if (exataBretas >= 0) return exataBretas;
    const contemBretas = faixas.findIndex(
      (faixa, i) =>
        opcoes[i].bretas &&
        faixa &&
        faixa.unidade === unidade &&
        faixa.lo <= plo &&
        phi <= faixa.hi,
    );
    if (contemBretas >= 0) return contemBretas;
    // Bretas como dose principal do registro: a primeira opção do Bretas.
    // Sem isso, a dose principal anterior foi mantida de propósito, em
    // geral porque a dose do Bretas está em unidade original sem
    // conversão: seleciona a opção que bate com a principal e deixa a
    // do Bretas em destaque para a pessoa escolher.
    if (/Bretas/i.test(registro.fonte_dose_principal ?? "")) {
      const primeiraBretas = opcoes.findIndex((opcao) => opcao.bretas);
      if (primeiraBretas >= 0) return primeiraBretas;
    }
    const exata = faixas.findIndex(
      (faixa) => faixa && faixa.lo === plo && faixa.hi === phi && faixa.unidade === unidade,
    );
    if (exata >= 0) return exata;
  }
  return 0;
}

/** Calculadora de dose ao lado da posologia, pedido do Fabrício em 24/12/2026. */
const UNIDADES_CALCULADORA: Record<string, string> = {
  "mg/kg": "mg",
  "UI/kg": "UI",
  "µg/kg": "µg",
  "mcg/kg": "mcg",
  "ng/kg": "ng",
  "ml/kg": "ml",
  "mL/kg": "ml",
  "mEq/kg": "mEq",
};

function lerDose(texto: string): { valor: number; unidade: string } | null {
  const achado = texto.trim().match(/^([\d]+(?:[.,][\d]+)?)\s*(\S+)$/);
  if (!achado) return null;
  return { valor: Number(achado[1].replace(",", ".")), unidade: achado[2] };
}

export function formatarNumero(valor: number): string {
  const arredondado = Math.round(valor * 10000) / 10000;
  return arredondado.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
}

export type ResultadoCalculadora =
  | { tipo: "instrucao"; texto: string }
  | { tipo: "aviso"; texto: string }
  | { tipo: "resultado"; linhas: string[] };

export function calculadoraDose(
  registro: Pick<MedicamentoCard, "dose_minima" | "dose_maxima">,
  pesoTexto: string,
): ResultadoCalculadora {
  const minima = lerDose(registro.dose_minima);
  const maxima = lerDose(registro.dose_maxima);
  const aplicavel =
    (minima && UNIDADES_CALCULADORA[minima.unidade]) ||
    (maxima && UNIDADES_CALCULADORA[maxima.unidade]);
  if (!aplicavel) {
    return { tipo: "aviso", texto: "Calculadora não se aplica a essa unidade." };
  }
  const peso = Number(pesoTexto.trim().replace(",", "."));
  if (!pesoTexto.trim() || !Number.isFinite(peso) || peso <= 0) {
    return { tipo: "instrucao", texto: "Digite o peso para ver a dose por aplicação." };
  }
  const linhas: string[] = [];
  const mesmaDose =
    minima && maxima && minima.valor === maxima.valor && minima.unidade === maxima.unidade;
  if (minima && UNIDADES_CALCULADORA[minima.unidade]) {
    const unidade = UNIDADES_CALCULADORA[minima.unidade];
    linhas.push(
      mesmaDose
        ? `Dose: ${formatarNumero(minima.valor * peso)} ${unidade}`
        : `Dose mínima: ${formatarNumero(minima.valor * peso)} ${unidade}`,
    );
  }
  if (maxima && UNIDADES_CALCULADORA[maxima.unidade] && !mesmaDose) {
    const unidade = UNIDADES_CALCULADORA[maxima.unidade];
    linhas.push(`Dose máxima: ${formatarNumero(maxima.valor * peso)} ${unidade}`);
  }
  if (linhas.length === 0) {
    return { tipo: "aviso", texto: "Calculadora não se aplica a essa unidade." };
  }
  return { tipo: "resultado", linhas };
}
