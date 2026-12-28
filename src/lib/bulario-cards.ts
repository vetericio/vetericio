import { evidenciasApresentacoes } from "./bulario-apresentacoes-oficiais";
import { revisaoContexto, contextoHistorico } from "./bulario-contextos";
import { cardRotina, cardDocumental } from "./bulario-rotina";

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

// Normalizar apenas pontuação decimal e escrita de unidades, sem converter teores.
function normalizarBusca(texto: string): string {
  return semAcento(texto).replace(/(\d),(?=\d)/g, "$1.")
    .replace(/(\d)\s*(mg|mcg|ug|g|ml|ui|kg)\b/g, "$1$2")
    .replace(/(\d)\s*%/g, "$1%").replace(/\s*\/\s*/g, "/").trim();
}

function termosBusca(texto: string): string[] {
  return normalizarBusca(texto).split(/\s+/).filter(Boolean);
}

function termoNumerico(termo: string): boolean {
  return /^\d/.test(termo);
}

function contemTermo(alvo: string, termo: string): boolean {
  if (!termoNumerico(termo)) return alvo.includes(termo);
  const literal = termo.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
  // Não confundir 2 mg com 20 mg, 0,2% ou 2 mg/mL.
  return new RegExp("(?<![\\w.,])" + literal + "(?![\\w/%]|[.,]\\d)").test(alvo);
}

export type BuscaApresentacao = {
  encontrados: string[];
  marcaSemApresentacao: boolean;
};

function dadosBusca(registro: MedicamentoCard) {
  const { oficiais, marcasOcultas } = evidenciasApresentacoes(registro.principio_ativo, registro.especie);
  const marcasHistoricas = registro.nomes_comerciais.split(";")
    .filter((marca) => !marcasOcultas.has(marca.trim().toLowerCase()));
  const identidades = [registro.principio_ativo, ...marcasHistoricas, ...oficiais.map(o => o.marca)];
  return { oficiais, identidades };
}

/** A correspondência vem de uma única linha documental, não da junção de duas apresentações.
 * Não deduz equivalência, concentração, disponibilidade ou indicação. Linhas com vários
 * teores continuam sendo listas, nunca uma SKU confirmada.
 */
export function buscaApresentacao(registro: MedicamentoCard, termo: string): BuscaApresentacao {
  const partes = termosBusca(termo);
  const numericos = partes.filter(termoNumerico);
  if (!numericos.length) return { encontrados: [], marcaSemApresentacao: false };
  const { oficiais, identidades } = dadosBusca(registro);
  const especial = cardRotina(registro);
  const linhas = especial ? (cardDocumental(especial)
    ? especial.apresentacoes.map(item => ({ nome: especial.nome, item }))
    : [])
    : oficiais.map(item => ({ nome: item.marca, item: item.apresentacao }));
  const encontrados = numericos.length === 1 ? linhas.filter(({nome,item}) => {
    const alvo = normalizarBusca(nome + " " + item);
    // O princípio também pode identificar a ficha, mas nenhum teor vem de outra linha.
    const identidade = normalizarBusca(registro.principio_ativo);
    return partes.every(p => contemTermo(alvo,p) || (!termoNumerico(p) && identidade.includes(p)));
  }).map(({nome,item}) => nome + ": " + item) : [];
  const palavras = partes.filter(p => !termoNumerico(p));
  const marcaSemApresentacao = encontrados.length === 0 && palavras.length > 0 &&
    identidades.some(nome => palavras.every(p => normalizarBusca(nome).includes(p)));
  return { encontrados: [...new Set(encontrados)], marcaSemApresentacao };
}

export function filtrarCards(
  registros: MedicamentoCard[],
  termo: string,
  especie: EspecieCard,
): MedicamentoCard[] {
  const busca = termosBusca(termo);
  // Ordem alfabética por princípio ativo, sem acento, pedido do Fabrício
  // em 24/12/2026. Vale nos filtros CANINO, FELINO, TODOS e na busca.
  const ordenados = [...registros].sort((a, b) =>
    semAcento(a.principio_ativo).localeCompare(semAcento(b.principio_ativo)),
  );
  return ordenados.filter((r) => {
    if (especie !== "todos" && especieDoCard(r) !== especie) return false;
    if (!busca.length) return true;
    if (busca.some(termoNumerico)) {
      const resultado = buscaApresentacao(r, termo);
      return resultado.encontrados.length > 0 || resultado.marcaSemApresentacao;
    }
    const { identidades } = dadosBusca(r);
    const infusaoRevisada = revisaoContexto(r.principio_ativo, r.especie)?.opcoes.some(o => !!rotuloEmSoro(o));
    const alvo = normalizarBusca(identidades.join(" ") + " " + r.classe_terapeutica + (infusaoRevisada ? " infusao IV cri" : ""));
    return busca.every((parte) => alvo.includes(parte));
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
    /a cada (\d+)\s*(?:h\s+ou\s+(\d+)\s*h|ou\s+(\d+)\s*h|h)/gi,
    (_todo, primeira: string, segunda?: string, semH?: string) => {
      const codigos = [converterIntervalo(Number(primeira))];
      if (segunda || semH) codigos.push(converterIntervalo(Number(segunda || semH)));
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
  const historico = contextoHistorico(registro.principio_ativo, registro.especie);
  if (historico) adicionar(historico.fonte, "Contexto anterior, revisão visual pendente");
  if (revisao) {
    adicionar(revisao.fonte, /Bretas/i.test(revisao.fonte) ? "Referência do guia" : "Revisão documental da fonte");
    for (const fonte of revisao.fontes_complementares ?? []) adicionar(fonte, "Revisão de segurança");
  }
  adicionar(registro.fonte_url, "Ficha");
  adicionar(registro.fonte_complementar_url, "Complementar");
  const { oficiais, conflitos } = evidenciasApresentacoes(registro.principio_ativo, registro.especie);
  adicionar(registro.fonte_apresentacoes, conflitos.length ? "Apresentações anteriores (revisão de identidade)" : "Apresentações");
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

// Unidades reconhecidas, da mais longa para a mais curta: taxa por tempo
// e dose diária vêm antes de "/kg" para "mg/kg/h" e "mg/kg/dia" nunca
// serem lidos como dose por aplicação. "UI/animal" e "UI por animal"
// entram para a ocitocina não cair no texto livre da fonte.
const UNIDADE_DOSE =
  "mg/kg/minuto|mcg/kg/minuto|µg/kg/minuto|UI/kg/minuto|ml/kg/minuto|mL/kg/minuto|mEq/kg/minuto|" +
  "mg/kg/min|mcg/kg/min|µg/kg/min|UI/kg/min|ml/kg/min|mL/kg/min|mEq/kg/min|" +
  "mg/kg/hora|mcg/kg/hora|µg/kg/hora|UI/kg/hora|ml/kg/hora|mL/kg/hora|mEq/kg/hora|" +
  "mg/kg/h|mcg/kg/h|µg/kg/h|UI/kg/h|ml/kg/h|mL/kg/h|mEq/kg/h|g/kg/h|" +
  "mg/kg/dia|mcg/kg/dia|µg/kg/dia|UI/kg/dia|ml/kg/dia|mL/kg/dia|mEq/kg/dia|g/kg/dia|ng/kg/dia|" +
  "mg/animal/dia|mcg/animal/dia|µg/animal/dia|UI/animal/dia|g/animal/dia|ml/animal/dia|mL/animal/dia|" +
  "mg/animal/kg|mg/kg|mcg/kg|µg/kg|UI/kg|ml/kg|mL/kg|mEq/kg|g/kg|ng/kg|" +
  "mg/m²|mcg/m²|µg/m²|UI/m²|g/m²|mg/m2|mcg/m2|µg/m2|UI/m2|g/m2|" +
  "mg/animal|mcg/animal|µg/animal|UI/animal|g/animal|ml/animal|mL/animal|mEq/animal|" +
  "mg por animal|mcg por animal|µg por animal|UI por animal|g por animal|ml por animal|mL por animal|mEq por animal|" +
  "gotas";

// Faixa em três formas, grupos 1, 2 e 3 sempre mínima, máxima e unidade:
// "0,25 a 0,5 UI/kg", "0,5 UI/kg a 2 UI/kg" com unidade repetida e dose
// única "0,5 UI/kg". O "a" só abre faixa quando vem número depois, para
// "0,5 mg/kg a cada 12h" continuar dose única com frequência.
const DOSE_RE = new RegExp(
  `(\\d+(?:[.,]\\d+)?)(?:\\s*(?:${UNIDADE_DOSE})\\s+a\\s+(?=\\d)|\\s+a\\s+(?=\\d))?(\\d+(?:[.,]\\d+)?)?\\s*(${UNIDADE_DOSE})`,
);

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
      // Com "Fonte anterior (...): dose", a dose é só o trecho depois do
      // fecha parêntese. Cortar no primeiro ": " vazaria a fonte citada
      // dentro do parêntese para dentro da dose exibida.
      const textoDose = anterior
        ? parte.trim()
        : corte >= 0
          ? parteOriginal.slice(corte + 2).trim()
          : parteOriginal;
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
  limiteDiario?: string;
  viaRevisada?: "infusao_iv";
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
    viaFrequenciaTexto: "Via em revisão",
    contexto: "Finalidade ainda não conferida",
    nota: "Registro anterior. Não usar como dose de tratamento.",
    tipo: "pendente",
    simulavel: false,
  });
  if (!revisao) {
    const historico = contextoHistorico(registro.principio_ativo, registro.especie);
    // Preserve explicit historical limits as limits, never infer a route from the context.
    if (historico) return {
      opcoes: historico.opcoes.map((o): OpcaoContextualizada => ({
        ...pendente({ fonte: historico.fonte, doseMinima: o.doseMinima, doseMaxima: o.doseMaxima,
          viaFrequenciaTexto: o.viaFrequenciaTexto, bretas: /Bretas/i.test(historico.fonte) }),
        ...(o.tipo === "limite" ? { contexto: "Limite histórico, não é dose", tipo: "limite" as const } : {}),
      })),
      alerta: "A finalidade e a via aguardam revisão visual da fonte. Cálculo bloqueado.",
    };
    const distintas = [...new Map(anterior.map((o) => [
      [o.doseMinima, o.doseMaxima, o.viaFrequenciaTexto].join("\u0000"), o,
    ])).values()];
    return { opcoes: distintas.map(pendente), alerta: "A indicação específica de cada dose aguarda revisão visual da fonte. Cálculo bloqueado." };
  }
  return {
    opcoes: [
      ...revisao.opcoes.map((o): OpcaoContextualizada => ({
        ...o, fonte: revisao.fonte, bretas: true,
      })),
      ...(revisao.somenteRevisao ? [] : anterior.filter((o) => !o.bretas).map(pendente)),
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

/**
 * Regra de seleção por objetivo, pedido do Fabrício em 24/12/2026:
 * objetivo único já fica selecionado, sem seletor. Só mais de um
 * objetivo mostra o seletor ESCOLHA A DOSE. A dose do Bretas é a
 * principal e a selecionada por padrão. Alternativas de outras
 * fontes continuam guardadas nas opções e no rodapé de fontes.
 * Alternativa histórica sem finalidade conferida não conta como
 * objetivo, porque a finalidade dela ainda não foi conferida.
 */
export function contextoDeDoseAtivo(opcao: OpcaoContextualizada): boolean {
  return opcao.tipo !== "pendente"
    && opcao.contexto !== "Finalidade ainda não conferida"
    && opcao.contexto !== "Limite histórico, não é dose";
}

export function selecaoPorObjetivo(
  registro: Pick<MedicamentoCard, "dose_minima" | "dose_maxima" | "fonte_dose_principal">,
  opcoes: OpcaoContextualizada[],
): { objetivos: string[]; mostrarSeletor: boolean; indicePadrao: number } {
  const ativos = opcoes.map((opcao, indice) => ({ opcao, indice }))
    .filter(({ opcao }) => contextoDeDoseAtivo(opcao));
  const objetivos = [...new Set(ativos.map(({ opcao }) => opcao.contexto))];
  if (!ativos.length) return { objetivos, mostrarSeletor: false, indicePadrao: -1 };
  const padrao = indiceDosePadrao(registro, ativos.map(({ opcao }) => opcao));
  const simulavel = (opcao: OpcaoContextualizada) => opcao.tipo === "dose" && opcao.simulavel;
  let escolhida = ativos[padrao] ?? ativos[0];
  if (!simulavel(escolhida.opcao)) {
    escolhida = ativos.find(({ opcao }) => opcao.bretas && simulavel(opcao))
      ?? ativos.find(({ opcao }) => simulavel(opcao))
      ?? escolhida;
  }
  return { objetivos, mostrarSeletor: objetivos.length > 1, indicePadrao: escolhida.indice };
}

/** Calculadora de dose ao lado da posologia, pedido do Fabrício em 24/12/2026. */
const UNIDADES_CALCULADORA: Record<string, string> = {
  "mg/kg": "mg",
  "UI/kg": "UI",
  "µg/kg": "µg",
  "mcg/kg": "mcg",
  "ng/kg": "ng",
  "g/kg": "g",
  "ml/kg": "ml",
  "mL/kg": "ml",
  "mEq/kg": "mEq",
};

function lerDose(texto: string): { valor: number; unidade: string } | null {
  // Unidade pode ter espaço, como "UI por animal" e "mg por animal".
  const achado = texto.trim().match(/^([\d]+(?:[.,][\d]+)?)\s+(.+)$/);
  if (!achado) return null;
  return { valor: Number(achado[1].replace(",", ".")), unidade: achado[2].trim() };
}

export function formatarNumero(valor: number): string {
  const arredondado = Math.round(valor * 10000) / 10000;
  return arredondado.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
}

type TipoUnidadeDose =
  | "porPeso"
  | "taxaHora"
  | "taxaMinuto"
  | "diaria"
  | "porAnimalDiaria"
  | "superficie"
  | "porAnimal"
  | "outra";

function tipoUnidadeDose(unidade: string): TipoUnidadeDose {
  if (/\/kg\/(h|hora)$/.test(unidade)) return "taxaHora";
  if (/\/kg\/(min|minuto)$/.test(unidade)) return "taxaMinuto";
  if (/\/animal\/dia$/.test(unidade)) return "porAnimalDiaria";
  if (/\/dia$/.test(unidade)) return "diaria";
  if (/\/m(²|2)$/.test(unidade)) return "superficie";
  if (/(\/animal| por animal)$/.test(unidade) || unidade === "gotas") return "porAnimal";
  if (UNIDADES_CALCULADORA[unidade]) return "porPeso";
  return "outra";
}

/** Unidade do resultado: "mg/kg/h" vira "mg/h", "UI por animal" vira "UI". */
function unidadeResultado(unidade: string): string {
  return unidade
    .replace("/animal/", "/")
    .replace("/kg/", "/")
    .replace(/\/kg$/, "")
    .replace(/\/animal$/, "")
    .replace(/ por animal$/, "")
    .replace("mL", "ml");
}

/**
 * Título da calculadora pela unidade da dose selecionada: nunca
 * "Quantas mg" para dose em UI, mcg, ml ou mEq, e taxa por tempo ou
 * dose diária aparecem no título para não parecer dose por aplicação.
 */
export function tituloCalculadora(
  registro: Pick<MedicamentoCard, "dose_minima" | "dose_maxima">,
): string {
  const dose = lerDose(registro.dose_minima) ?? lerDose(registro.dose_maxima);
  if (!dose) return "Calculadora de dose";
  const base = unidadeResultado(dose.unidade).split("/")[0];
  switch (tipoUnidadeDose(dose.unidade)) {
    case "taxaHora":
      return `Quantas ${base} por hora`;
    case "taxaMinuto":
      return `Quantas ${base} por minuto`;
    case "diaria":
    case "porAnimalDiaria":
      return `Quantas ${base} por dia`;
    case "superficie":
      return `Quantas ${base} por m²`;
    case "porAnimal":
      return dose.unidade === "gotas" ? "Quantas gotas por animal" : `Quantas ${base} por animal`;
    case "porPeso":
      return `Quantas ${base} por dose`;
    default:
      return "Calculadora de dose";
  }
}

export type ResultadoCalculadora =
  | { tipo: "instrucao"; texto: string }
  | { tipo: "aviso"; texto: string }
  | { tipo: "resultado"; linhas: string[] };

export function calculadoraDose(
  registro: Pick<MedicamentoCard, "dose_minima" | "dose_maxima"> & {
    viaFrequenciaTexto?: string;
    limiteDiario?: string;
  },
  pesoTexto: string,
): ResultadoCalculadora {
  const minima = lerDose(registro.dose_minima);
  const maxima = lerDose(registro.dose_maxima);
  const referencia = minima ?? maxima;
  if (!referencia) {
    if (/não informada/i.test(registro.dose_minima)) {
      return {
        tipo: "aviso",
        texto: "Dose não informada na fonte, calculadora por peso não se aplica.",
      };
    }
    return {
      tipo: "aviso",
      texto:
        "Dose na unidade original da fonte, calculadora por peso não se aplica. " +
        "Confira o texto da dose selecionada.",
    };
  }
  const tipo = tipoUnidadeDose(referencia.unidade);
  const mesmaDose =
    minima && maxima && minima.valor === maxima.valor && minima.unidade === maxima.unidade;

  if (tipo === "superficie") {
    return {
      tipo: "aviso",
      texto:
        "Dose por superfície corporal (m²): a calculadora por peso não se aplica. " +
        "Informe a superfície corporal do animal em m² e multiplique pela dose em " +
        `${referencia.unidade}. Não multiplique pelo peso em kg.`,
    };
  }
  if (tipo === "porAnimalDiaria") {
    const total = mesmaDose || !maxima
      ? registro.dose_minima
      : `${registro.dose_minima} a ${registro.dose_maxima}`;
    return {
      tipo: "aviso",
      texto:
        `Dose diária por animal já é o total do dia: ${total}. ` +
        "Não multiplique pelo peso e divida conforme a frequência da fonte.",
    };
  }
  if (tipo === "porAnimal") {
    const total = mesmaDose || !maxima
      ? registro.dose_minima
      : `${registro.dose_minima} a ${registro.dose_maxima}`;
    return {
      tipo: "aviso",
      texto: `Dose por animal já é o total por aplicação: ${total}. Não multiplique pelo peso.`,
    };
  }
  if (tipo === "outra") {
    return { tipo: "aviso", texto: "Calculadora não se aplica a essa unidade." };
  }
  // Infusão contínua sem taxa por tempo na unidade: multiplicar pelo
  // peso como bolus inventaria uma dose por aplicação que a fonte não deu.
  if (tipo === "porPeso" && /infus[aã]o cont[ií]nua|\bCRI\b/i.test(registro.viaFrequenciaTexto ?? "")) {
    return {
      tipo: "aviso",
      texto:
        "Infusão contínua (CRI) sem taxa por tempo na fonte: não é dose por aplicação. " +
        "Confira a taxa em unidade por hora ou por minuto na fonte antes de calcular. " +
        "Não multiplique pelo peso como bolus.",
    };
  }

  const avisoTempo =
    tipo === "taxaHora" || tipo === "taxaMinuto"
      ? "Taxa por tempo de infusão contínua (CRI), não é dose por aplicação nem bolus."
      : tipo === "diaria"
        ? "Dose diária total, não é dose por aplicação. Divida conforme a frequência da fonte."
        : "";
  const peso = Number(pesoTexto.trim().replace(",", "."));
  if (!pesoTexto.trim() || !Number.isFinite(peso) || peso <= 0) {
    const pedido =
      tipo === "taxaHora"
        ? "Digite o peso para ver a taxa por hora."
        : tipo === "taxaMinuto"
          ? "Digite o peso para ver a taxa por minuto."
          : tipo === "diaria"
            ? "Digite o peso para ver a dose diária total."
            : "Digite o peso para ver a dose por aplicação.";
    return { tipo: "instrucao", texto: avisoTempo ? `${avisoTempo} ${pedido}` : pedido };
  }
  const rotulo =
    tipo === "taxaHora" || tipo === "taxaMinuto"
      ? { unica: "Taxa", minima: "Taxa mínima", maxima: "Taxa máxima" }
      : tipo === "diaria"
        ? { unica: "Dose diária", minima: "Dose diária mínima", maxima: "Dose diária máxima" }
        : { unica: "Dose", minima: "Dose mínima", maxima: "Dose máxima" };
  const linhas: string[] = avisoTempo ? [avisoTempo] : [];
  // Dose unica nunca passa do teto diario da fonte, quando ele existe.
  const tetoDiario = registro.limiteDiario ? lerDose(registro.limiteDiario) : null;
  const comTeto = (valor: number) =>
    tetoDiario && /\/animal\/dia$/.test(tetoDiario.unidade)
      ? Math.min(valor, tetoDiario.valor)
      : valor;
  if (minima) {
    linhas.push(
      `${mesmaDose ? rotulo.unica : rotulo.minima}: ${formatarNumero(comTeto(minima.valor * peso))} ${unidadeResultado(minima.unidade)}`,
    );
  }
  if (maxima && !mesmaDose) {
    linhas.push(
      `${rotulo.maxima}: ${formatarNumero(comTeto(maxima.valor * peso))} ${unidadeResultado(maxima.unidade)}`,
    );
  }
  if (linhas.length === (avisoTempo ? 1 : 0)) {
    return { tipo: "aviso", texto: "Calculadora não se aplica a essa unidade." };
  }
  // Teto diario da fonte, por exemplo alprazolam cao no Bretas p. 39:
  // nao exceder 4 mg/animal/dia. O teto e da soma do dia, entao a
  // calculadora mostra o teto por dose de cada intervalo da fonte e
  // manda valer o menor valor entre dose calculada e teto.
  const limite = registro.limiteDiario ? lerDose(registro.limiteDiario) : null;
  if (limite && /\/animal\/dia$/.test(limite.unidade)) {
    const base = unidadeResultado(limite.unidade).split("/")[0];
    const faixa = (registro.viaFrequenciaTexto ?? "").match(
      /a cada\s+(\d+(?:[.,]\d+)?)\s*a\s+(\d+(?:[.,]\d+)?)\s*h|q\s*(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*h/i,
    );
    const intervalos = faixa
      ? [faixa[1] ?? faixa[3], faixa[2] ?? faixa[4]].map((v) => Number(v.replace(",", ".")))
      : [];
    for (const intervalo of intervalos) {
      if (intervalo > 0 && 24 % intervalo === 0) {
        linhas.push(
          `Teto por dose a cada ${formatarNumero(intervalo)}h: ${formatarNumero(limite.valor / (24 / intervalo))} ${base}`,
        );
      }
    }
    linhas.push(
      `Não exceder ${formatarNumero(limite.valor)} ${base} por animal por dia, somando todas as doses. Vale o menor valor entre a dose calculada e o teto do intervalo escolhido.`,
    );
  }
  return { tipo: "resultado", linhas };
}

/**
 * Marcador de infusão somente com metadado explícito de revisão visual.
 * A via IV não determina diluente, volume ou compatibilidade.
 */
export function rotuloEmSoro(
  opcao: Pick<OpcaoContextualizada, "tipo" | "viaRevisada" | "viaFrequenciaTexto">,
  _principioAtivo?: string,
): string | null {
  if (opcao.tipo !== "protocolo" || opcao.viaRevisada !== "infusao_iv") return null;
  if (!/\biv\b/i.test(opcao.viaFrequenciaTexto) || /bloqueio local|\bvo\b|\bim\b|\bsc\b/i.test(opcao.viaFrequenciaTexto)) return null;
  return "💧 Infusão IV, confira a fonte";
}
