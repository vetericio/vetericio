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
};

export function revisaoContexto(principio: string, especie: string): RevisaoContexto | undefined {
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
