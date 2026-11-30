import { supabaseAdmin } from "@/integrations/supabase/client.server";

type RegistroDrive = { id: string; criadoEm: string };
type LoteDrive = { clinica_id: string; novos: string[]; existentes: RegistroDrive[] };

/** Apenas o fluxo de escrita Drive já autenticado pode reservar fora do SQL. */
export async function reservarCotaAnimaisDrive(lotes: LoteDrive[]) {
  if (!lotes.length) return;
  const { error } = await (supabaseAdmin as any).rpc("oricse_reservar_cota_animais_drive", { p_lotes: lotes });
  if (error) throw new Error(error.code === "P0001" ? error.message : "Não foi possível conferir a cota mensal de animais.");
}
