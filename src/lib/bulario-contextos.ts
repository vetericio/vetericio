import dados from "../../docs/banco-medicamentos/contextos-bretas.json";
import visual from "../../docs/banco-medicamentos/contextos-bretas-revisao-visual.json";

export type RegimeContextualizado = {
  contexto: string;
  doseMinima: string;
  doseMaxima: string;
  viaFrequenciaTexto: string;
  nota: string;
  simulavel: boolean;
  limiteDiario?: string;
  viaRevisada?: "infusao_iv";
  tipo: "dose" | "limite" | "protocolo" | "pendente";
};
export type RevisaoContexto = {
  principio_ativo: string;
  especie: string;
  pagina_impressa: number;
  pagina_pdf: number;
  fonte: string;
  fontes_complementares?: string[];
  opcoes: RegimeContextualizado[];
  alerta: string;
  somenteRevisao?: boolean;
};

// Decisões de Fabrício em 25/12/2026, item por item. Estes registros
// prevalecem sobre o catálogo visual: alerta sem calculadora, protocolo
// local separado por produto, dose do Bretas como impressa e opções
// divergentes selecionáveis, sem simulação indevida.
const proto = (contexto: string, dose: string, via: string, nota: string): RegimeContextualizado => ({
  contexto, doseMinima: dose, doseMaxima: dose, viaFrequenciaTexto: via, nota, simulavel: false, tipo: "protocolo",
});
const dose = (contexto: string, min: string, max: string, via: string, nota: string, simulavel = true): RegimeContextualizado => ({
  contexto, doseMinima: min, doseMaxima: max, viaFrequenciaTexto: via, nota, simulavel, tipo: "dose",
});
const DECISOES: Record<string, { fonte: string; alerta: string; opcoes: RegimeContextualizado[] }> = {
  "Latanoprosta Colírio 0,005%|gato": { fonte: "Decisão de Fabrício em 25/12/2026", alerta: "ALERTA DE NÃO USO EM GATO: registro mantido só como alerta, sem dose e sem calculadora.", opcoes: [proto("Alerta de não uso em gato", "não usar em gato", "não aplicável em gato", "Latanoprosta é ineficaz ou inconsistente em gatos.")] },
  "Amitraz|gato": { fonte: "Decisão de Fabrício em 25/12/2026", alerta: "ALERTA DE NÃO USO EM GATO: registro mantido só como alerta, sem dose e sem calculadora.", opcoes: [proto("Alerta de não uso em gato", "não usar em gato", "não aplicável em gato", "Sem indicação felina.")] },
  "Vacina Leishmaniose|cão": { fonte: "MAPA, suspensão da Leish-Tec", alerta: "VENDA SUSPENSA PELO MAPA desde 2023: manter com selo, sem calculadora.", opcoes: [proto("Protocolo histórico bloqueado", "sem dose, venda suspensa", "SC, protocolo histórico", "3 doses com intervalo de 21 dias e reforço anual somente se o MAPA liberar.")] },
  "Furazolidona|cão": { fonte: "Bretas 5ª ed. p. 212", alerta: "USO PROIBIDO: dose histórica bloqueada, sem calculadora.", opcoes: [proto("Registro histórico bloqueado", "8 a 20 mg/kg", "VO SID ou BID, histórico", "Uso proibido na medicina veterinária no Brasil segundo Bretas p. 212.")] },
  "Furazolidona|gato": { fonte: "Bretas 5ª ed. p. 212", alerta: "USO PROIBIDO: dose histórica bloqueada, sem calculadora.", opcoes: [proto("Registro histórico bloqueado", "8 a 20 mg/kg", "VO SID ou BID, histórico", "Uso proibido segundo Bretas p. 212."), proto("Giardíase, histórico bloqueado", "4 mg/kg", "VO BID, histórico", "Uso proibido segundo Bretas p. 212.")] },
  "Tacrolimus Oftálmico 0,03%|gato": { fonte: "Decisão de Fabrício em 25/12/2026", alerta: "PROTOCOLO MANIPULADO BLOQUEADO: sem simulação.", opcoes: [proto("Protocolo manipulado nomeado", "protocolo manipulado", "Oftálmica, protocolo", "Extrapolação manipulada em gato, sem calculadora.")] },
  "Acetilcisteína Colírio|gato": { fonte: "Decisão de Fabrício em 25/12/2026", alerta: "PROTOCOLO MANIPULADO BLOQUEADO: sem simulação.", opcoes: [proto("Protocolo manipulado nomeado", "protocolo manipulado", "Oftálmica, protocolo", "Extrapolação manipulada em gato, sem calculadora.")] },
  "Cefazolina oftálmica fortificada|gato": { fonte: "Decisão de Fabrício em 25/12/2026", alerta: "PROTOCOLO MANIPULADO BLOQUEADO: sem simulação.", opcoes: [proto("Protocolo manipulado nomeado", "protocolo manipulado 50 mg/mL", "Oftálmica, protocolo", "Colírio fortificado manipulado, sem calculadora.")] },
  "Beclometasona inalada|gato": { fonte: "Literatura divergente, opções com fonte no card", alerta: "Literatura divergente mantida selecionável, sem protocolo único e sem simulação por peso.", opcoes: [proto("Asma felina, opção A", "200 mcg por jato, 2 ou 3 jatos", "Inalada BID com espaçador", "Fonte no card."), proto("Asma felina, opção B", "220 mcg por jato", "Inalada a cada 6 a 8h", "Apresentação de 220 mcg não consta nas apresentações Clenil listadas.")] },
  "Citrato de Cafeína|gato": { fonte: "Bretas 5ª ed. p. 82", alerta: "Faixa como impressa no Bretas, ordem invertida mantida, Bretas sempre certo.", opcoes: [dose("Dose como impressa no Bretas", "6,5 mg/animal", "5 mg/animal", "IM dose única", "Faixa impressa invertida no livro, sem simulação por peso.", false)] },
  "Caolim + Pectina|cão": { fonte: "Bretas 5ª ed. p. 86", alerta: "Verbete AVE/MAM sem CAN/FEL explícito, liberado como impresso, Bretas sempre certo.", opcoes: [dose("Dose como impressa no Bretas", "1 ml/kg", "2 ml/kg", "VO a cada 4 a 6h", "AVE/MAM como impresso.")] },
  "Caolim + Pectina|gato": { fonte: "Bretas 5ª ed. p. 86", alerta: "Verbete AVE/MAM sem CAN/FEL explícito, liberado como impresso, Bretas sempre certo.", opcoes: [dose("Dose como impressa no Bretas", "1 ml/kg", "2 ml/kg", "VO a cada 4 a 6h", "AVE/MAM como impresso.")] },
  "Clorpropamida|cão": { fonte: "Bretas 5ª ed. p. 135", alerta: "Via não informada no verbete, registrada como não informada, sem calculadora.", opcoes: [dose("Dose como impressa no Bretas", "10 mg/kg", "40 mg/kg", "Via não informada, SID após a alimentação", "Não inferir via.", false)] },
  "Clorpropamida|gato": { fonte: "Bretas 5ª ed. p. 135", alerta: "Via não informada no verbete, registrada como não informada, sem calculadora.", opcoes: [dose("Dose como impressa no Bretas", "10 mg/kg", "40 mg/kg", "Via não informada, SID após a alimentação", "Não inferir via.", false)] },
  "Pamidronato Dissódico|cão": { fonte: "Bretas 5ª ed. p. 316", alerta: "Indicação como impressa mantida com nota: descrição de antimicrotúbulos incompatível com bisfosfonato.", opcoes: [dose("Carcinomas e mastocitomas, como impresso", "1 mg/kg", "2 mg/kg", "IV a cada 28 dias", "Diluídos em 250 ml de solução fisiológica, aplicados em 15 a 30 min, EM SORO.")] },
  "Pamidronato Dissódico|gato": { fonte: "Bretas 5ª ed. p. 316", alerta: "Indicação como impressa mantida com nota: descrição de antimicrotúbulos incompatível com bisfosfonato.", opcoes: [dose("Carcinomas e mastocitomas, como impresso", "0,4 mg/kg", "0,8 mg/kg", "IV, podendo repetir após 9 dias", "Diluídos em 250 ml de solução fisiológica, aplicados em 15 a 30 min, EM SORO.")] },
};
DECISOES["Xilazina 2%|cão"] = { fonte: "VetSmart, fonte fornecida por Fabrício em 25/12/2026", alerta: "Bretas pp. 414 e 415 ausentes na digitalização: dose atual do VetSmart fornecido por Fabrício, Bretas entra como principal quando ele ler. Jejum de 6 a 24h ou via IV reduz vômito.", opcoes: [dose("Sedação, via IV", "0,5 mg/kg", "1 mg/kg", "IV dose única", "VetSmart fornecido por Fabrício em 25/12/2026."), dose("Sedação, via IM", "1 mg/kg", "2 mg/kg", "IM dose única", "VetSmart fornecido por Fabrício em 25/12/2026.")] };
DECISOES["Xilazina 2%|gato"] = { fonte: "VetSmart, fonte fornecida por Fabrício em 25/12/2026", alerta: "Bretas pp. 414 e 415 ausentes na digitalização: dose atual do VetSmart fornecido por Fabrício, Bretas entra como principal quando ele ler. Jejum de 6 a 24h ou via IV reduz vômito.", opcoes: [dose("Sedação, via IV", "0,5 mg/kg", "1 mg/kg", "IV dose única", "VetSmart fornecido por Fabrício em 25/12/2026."), dose("Sedação, via IM", "1 mg/kg", "2 mg/kg", "IM dose única", "VetSmart fornecido por Fabrício em 25/12/2026."), proto("Emético felino, via não visível no print", "0,4 a 0,5 mg/kg", "Via não informada no print, protocolo", "Via não visível no print do VetSmart, não inventar via, calculadora bloqueada até via confirmada.")] };
const SEM_DOSE: Record<string, number> = { Azaperona: 61, "Nitrato de Sódio": 300, Tilmicosina: 384 };
const SEPARADOS = ["(Easotic)", "(Otomax)", "(Aurivet)", "(Surolan)", "(Posatex)", "(Vetaglós)", "(Cerumene)", "(Otoderm Auriclean)"];

export function revisaoContexto(principio: string, especie: string): RevisaoContexto | undefined {
  const decisao = DECISOES[`${principio}|${especie}`];
  if (decisao) return { principio_ativo: principio, especie, pagina_impressa: 0, pagina_pdf: 0, ...decisao, somenteRevisao: true };
  if (principio in SEM_DOSE) {
    return { principio_ativo: principio, especie, pagina_impressa: SEM_DOSE[principio], pagina_pdf: 0,
      fonte: `Bretas 5ª ed. p. ${SEM_DOSE[principio]}`, somenteRevisao: true,
      alerta: `SEM DOSE PARA ${especie.toUpperCase()}: registro sem dose, sem extrapolar outra espécie, calculadora bloqueada.`,
      opcoes: [proto("Registro sem dose", `sem dose para ${especie}`, "não aplicável sem dose", "Verbete sem dose para esta espécie.")] };
  }
  if (SEPARADOS.some((s) => principio.endsWith(s))) {
    return { principio_ativo: principio, especie, pagina_impressa: 0, pagina_pdf: 0,
      fonte: "Bula ou fabricante, fonte no card", somenteRevisao: true, alerta: "Card separado por produto, uso local, protocolo na posologia, sem simulação por peso.",
      opcoes: [proto("Protocolo do produto", "protocolo na posologia", "Uso local, protocolo", "Ver posologia completa no card.")] };
  }
  const registro = (visual.registros as RevisaoContexto[]).find(
    (r) => r.principio_ativo === principio && r.especie === especie,
  );
  if (!registro) return undefined;
  // Correções de segurança conferidas na página do Bretas, aplicadas na
  // leitura para o catálogo visual nunca simular unidade interpretada.
  if (principio === "Metronidazol") {
    const nota =
      "Unidade como impressa no Bretas p. 284: 50 mg/q 24 h/VO, sem /kg. Cálculo por peso bloqueado. Não interpretar como 50 mg/kg.";
    const opcoes = registro.opcoes.map((o) =>
      o.doseMinima.startsWith("50")
        ? { ...o, doseMinima: "50 mg", doseMaxima: "50 mg", simulavel: false, tipo: "protocolo" as const, nota }
        : o,
    );
    if (!opcoes.some((o) => o.doseMinima.startsWith("50"))) {
      opcoes.push({
        contexto: "Giardíase",
        doseMinima: "50 mg",
        doseMaxima: "50 mg",
        viaFrequenciaTexto: "VO SID por cinco dias",
        nota,
        simulavel: false,
        tipo: "protocolo",
      });
    }
    return { ...registro, opcoes };
  }
  if (principio === "Alprazolam" && especie === "cão") {
    return {
      ...registro,
      opcoes: registro.opcoes.map((o) =>
        o.tipo === "dose"
          ? {
              ...o,
              limiteDiario: "4 mg/animal/dia",
              nota: "Não exceder 4 mg/animal/dia, somando todas as doses do dia. A calculadora mostra o teto por dose de cada intervalo. Bretas p. 39.",
            }
          : o,
      ),
    };
  }
  return registro;
}

/** Banco histórico ampliado preservado, sem autorização para simular. */
export function contextoHistorico(principio: string, especie: string): RevisaoContexto | undefined {
  return (dados.registros as RevisaoContexto[]).find(r => r.principio_ativo === principio && r.especie === especie);
}

export const totalContextosVisuais = visual.registros.length;
