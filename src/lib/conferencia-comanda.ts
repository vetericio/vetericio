export const ORIGENS_ITEM_ATENDIMENTO = {
  agenda: "Veio do agendamento",
  consulta: "Consulta automática",
  exame: "Exame solicitado · automático",
  manual: "Adicionado no atendimento",
} as const;

export type OrigemItemAtendimento = keyof typeof ORIGENS_ITEM_ATENDIMENTO;

export type ItemConferencia = {
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  vendaPorPeso: boolean;
  origemAtendimento?: OrigemItemAtendimento;
};

export function origemItemAtendimento(automatico?: boolean, tipo?: string, veioDaAgenda?: boolean): OrigemItemAtendimento {
  return veioDaAgenda ? "agenda" : !automatico ? "manual" : tipo === "exame" ? "exame" : "consulta";
}

export function lerItensConferencia(itens: unknown): ItemConferencia[] | null {
  if (!Array.isArray(itens)) return null;
  const resultado: ItemConferencia[] = [];
  for (const item of itens) {
    if (
      !item || typeof item !== "object" || Array.isArray(item) ||
      typeof item.descricao !== "string" || !item.descricao.trim() ||
      !Number.isFinite(item.quantidade) || item.quantidade <= 0 ||
      !Number.isFinite(item.valorUnitario) || item.valorUnitario < 0
    ) return null;
    const origem = item.origemAtendimento;
    resultado.push({
      descricao: item.descricao,
      quantidade: item.quantidade,
      valorUnitario: item.valorUnitario,
      vendaPorPeso: item.vendaPorPeso === true,
      origemAtendimento: origem === "agenda" || origem === "consulta" || origem === "exame" || origem === "manual"
        ? origem : undefined,
    });
  }
  return resultado;
}

type ItemComparavel = { catalogoId?: string; nome: string; tipo: string; automatico?: boolean };
function normalizarItem(nome: string) {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function itemJaIncluidoAutomaticamente(
  itens: readonly ItemComparavel[], novo: ItemComparavel,
): boolean {
  return novo.tipo !== "produto" && itens.some(item =>
    item.automatico && (item.catalogoId && novo.catalogoId
      ? item.catalogoId === novo.catalogoId
      : normalizarItem(item.nome) === normalizarItem(novo.nome)),
  );
}

export function nomesDuplicadosComAutomaticos(itens: readonly ItemComparavel[]): string[] {
  return [...new Set(itens.filter(item => !item.automatico && itemJaIncluidoAutomaticamente(itens, item))
    .map(item => item.nome))];
}
