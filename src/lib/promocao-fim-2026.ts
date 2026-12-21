import { NIVEIS_PLANOS } from "./beneficios-oricse";

// 31/12 inclusive no horário de Brasília; o servidor refaz a regra na contratação.
export const PROMO_FIM_2026_EXPIRA_EM = Date.parse("2027-01-01T00:00:00-03:00");
export const PROMO_FIM_2026_DATA = "31/12/2026";

export function promocaoFim2026Ativa(agora = Date.now()) {
  return agora < PROMO_FIM_2026_EXPIRA_EM;
}

export function perfisContratacao2026(plano: string, base: number, agora = Date.now()) {
  const ativo = (NIVEIS_PLANOS as readonly string[]).includes(plano) && promocaoFim2026Ativa(agora);
  const ilimitados = ativo && plano === "master-2026";
  return { ativo, ilimitados, incluidos: base + (ativo && !ilimitados ? 1 : 0) };
}
