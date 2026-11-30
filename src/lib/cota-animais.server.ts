import { supabaseAdmin } from "@/integrations/supabase/client.server";

import type { RegistroDrive } from "./cota-animais-drive";

type InicioDrive = { clinica_id: string; inicio_em: string };
type LoteDrive = InicioDrive & { novos: string[]; existentes: RegistroDrive[] };

/** Somente para IDs de clínicas já autorizados no fluxo de escrita Drive. */
export async function buscarInicioCotaAnimaisDrive(clinicas: string[]) {
  const { data, error } = await (supabaseAdmin as any).rpc("oricse_inicio_cota_animais_drive", { p_clinicas: clinicas });
  const inicios = new Map<string, string>();
  if (!error) for (const { clinica_id, inicio_em } of (data ?? []) as InicioDrive[]) {
    if (Number.isFinite(Date.parse(inicio_em))) inicios.set(clinica_id, inicio_em);
  }
  if (inicios.size !== clinicas.length) throw new Error("Não foi possível conferir o período mensal de animais.");
  return inicios;
}

/** Apenas o fluxo de escrita Drive já autenticado pode reservar fora do SQL. */
export async function reservarCotaAnimaisDrive(lotes: LoteDrive[]) {
  if (!lotes.length) return;
  const { error } = await (supabaseAdmin as any).rpc("oricse_reservar_cota_animais_drive", { p_lotes: lotes });
  if (error) throw new Error(error.code === "P0001" ? error.message : "Não foi possível conferir a cota mensal de animais.");
}
