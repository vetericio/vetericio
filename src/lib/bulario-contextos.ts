import dados from "../../docs/banco-medicamentos/contextos-bretas.json";

export type RegimeContextualizado = {
  contexto: string;
  doseMinima: string;
  doseMaxima: string;
  viaFrequenciaTexto: string;
  nota: string;
  simulavel: boolean;
  tipo: "dose" | "limite" | "protocolo";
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
  return (dados.registros as RevisaoContexto[]).find(
    (r) => r.principio_ativo === principio && r.especie === especie,
  );
}
