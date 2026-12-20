import { useEffect, useState } from "react";
import { supabaseBanco } from "@/integrations/supabase/client";
import { lerContagensPendencias, type ContagensPendencias } from "@/lib/pendencias-hoje";

type PendenciasConsultadas =
  | { estado: "carregando" | "erro" | "sem-acesso"; dados: null }
  | { estado: "pronto"; dados: ContagensPendencias };

export function usePendenciasHoje(
  clinicaId: string,
  usuarioId: string,
  permitido: boolean,
  // Um escopo novo também descarta dados quando as permissões mudam sem
  // trocar clínica/usuário (por exemplo, ao remover acesso ao Caixa).
  perfil = "",
): PendenciasConsultadas {
  const escopo = JSON.stringify([clinicaId, usuarioId, permitido, perfil]);
  const [revisao, setRevisao] = useState(0);
  const [resposta, setResposta] = useState<{ escopo: string; resultado: PendenciasConsultadas }>();
  useEffect(() => {
    if (!permitido || !clinicaId || !usuarioId) return;
    let controle: AbortController | null = null;
    let ativo = true;
    const atualizar = async () => {
      if (!ativo || document.hidden || controle) return;
      const atual = new AbortController();
      controle = atual;
      try {
        const { data, error } = await supabaseBanco
          .rpc("oricse_inicio_pendencias_hoje", { p_clinica: clinicaId })
          .abortSignal(atual.signal);
        if (!ativo) return;
        if (error?.code === "42501" || error?.code === "PGRST301") {
          setResposta({ escopo, resultado: { estado: "sem-acesso", dados: null } });
          return;
        }
        const dados = error ? null : lerContagensPendencias(data);
        setResposta({ escopo, resultado: dados ? { estado: "pronto", dados } : { estado: "erro", dados: null } });
      } catch {
        if (ativo) setResposta({ escopo, resultado: { estado: "erro", dados: null } });
      } finally {
        if (controle === atual) controle = null;
      }
    };
    const invalidarClinica = () => {
      ativo = false;
      controle?.abort();
      setResposta({ escopo, resultado: { estado: "carregando", dados: null } });
      setRevisao(v => v + 1);
    };
    void atualizar();
    const timer = window.setInterval(() => void atualizar(), 60_000);
    window.addEventListener("focus", atualizar);
    window.addEventListener("oricse:caixa-alterado", atualizar);
    window.addEventListener("oricse:clinica-alterada", invalidarClinica);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      ativo = false;
      controle?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", atualizar);
      window.removeEventListener("oricse:caixa-alterado", atualizar);
      window.removeEventListener("oricse:clinica-alterada", invalidarClinica);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [clinicaId, usuarioId, permitido, escopo, revisao]);
  if (!permitido || !clinicaId || !usuarioId) return { estado: "sem-acesso", dados: null };
  return resposta?.escopo === escopo ? resposta.resultado : { estado: "carregando", dados: null };
}
