import { supabaseBanco } from "@/integrations/supabase/client";
import type { Pesquisa } from "@/lib/oricse-pesquisas-ui";

export type PesquisaPendente = Pesquisa & { clinica_id: string };

export async function buscarPesquisaObrigatoria(): Promise<PesquisaPendente | null> {
  const banco = supabaseBanco as unknown as {
    rpc(nome: string): Promise<{ data: PesquisaPendente | null; error: unknown }>;
  };
  const { data, error } = await banco.rpc("oricse_pesquisa_obrigatoria_atual");
  if (error) throw new Error("Não foi possível confirmar o acesso.");
  return data;
}
