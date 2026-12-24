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
    const alvo = semAcento(`${r.principio_ativo} ${r.nomes_comerciais} ${r.classe_terapeutica}`);
    return busca.split(/\s+/).every((parte) => alvo.includes(parte));
  });
}

/** Tópicos curtos a partir de texto separado por ponto e vírgula. */
export function topicos(texto: string): string[] {
  const limpo = texto
    .replace(/concomitantemente/gi, "junto")
    .replace(/concomitante/gi, "junto")
    .trim();
  if (!limpo) return ["não informado na fonte"];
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

export type SeloDose = { texto: string; tipo: "ok" | "divergencia" | "nao" };

export function seloDose(registro: MedicamentoCard): SeloDose {
  if (registro.dose_conferida.startsWith("OK:")) {
    return { texto: "✓ Dose conferida", tipo: "ok" };
  }
  if (registro.dose_conferida.startsWith("DIVERGENCIA:")) {
    return { texto: "⚠ Divergência entre fontes", tipo: "divergencia" };
  }
  return { texto: "Dose não conferida", tipo: "nao" };
}

/** Calculadora de dose ao lado da posologia, pedido do Fabrício em 24/12/2026. */
const UNIDADES_CALCULADORA: Record<string, string> = {
  "mg/kg": "mg",
  "UI/kg": "UI",
  "µg/kg": "µg",
  "ng/kg": "ng",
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
