export type TipoPendencia = "fila" | "comandas" | "retornos";
export type JanelaPendencias = { dia: string; inicio: string; fim: string };
export type ContagensPendencias = JanelaPendencias & Record<TipoPendencia, number | null>;

export function lerContagensPendencias(valor: unknown): ContagensPendencias | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const { dia, inicio, fim, fila, comandas, retornos } = valor as Record<string, unknown>;
  if (
    typeof dia !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dia) ||
    typeof inicio !== "string" || typeof fim !== "string" ||
    !Number.isFinite(Date.parse(inicio)) || !Number.isFinite(Date.parse(fim)) ||
    Date.parse(inicio) >= Date.parse(fim)
  ) return null;
  const contagemValida = (v: unknown): v is number | null =>
    v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0);
  if (!contagemValida(fila) || !contagemValida(comandas) || !contagemValida(retornos)) return null;
  return { dia, inicio, fim, fila, comandas, retornos };
}

export function faltaResponsavelNaChamada(
  paciente: { chamadoEm: string; evento: string | null; responsavelId?: string | null },
  janela: JanelaPendencias,
) {
  const instante = Date.parse(paciente.chamadoEm);
  return paciente.evento === null && !paciente.responsavelId &&
    instante >= Date.parse(janela.inicio) && instante < Date.parse(janela.fim);
}
