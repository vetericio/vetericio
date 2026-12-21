import { useQuery } from "@tanstack/react-query";
import { supabaseBanco } from "@/integrations/supabase/client";
import { promocaoFim2026Ativa } from "./promocao-fim-2026";

export function usePromocaoFim2026() {
  const elegivelPelaData = promocaoFim2026Ativa();
  const consulta = useQuery({
    queryKey: ["oricse-promocao-contratacao-2026"],
    enabled: elegivelPelaData,
    staleTime: 20_000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await (supabaseBanco as any).rpc("oricse_promocao_contratacao_2026");
      if (error) throw error;
      return data?.ativa === true && data?.perfil_extra === 1 && data?.master_ilimitado === true &&
        data?.portal_tutor === true && data?.site === true;
    },
  });
  return {
    ativa: elegivelPelaData && consulta.data === true,
    verificando: elegivelPelaData && consulta.isPending && !consulta.isError,
  };
}
