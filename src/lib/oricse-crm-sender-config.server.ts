import { REMETENTE_CAMPANHAS_ORICSE } from "./oricse-crm-remetente";

type Fonte = { ORICSE_SENDER_API_TOKEN?: unknown; ORICSE_SENDER_CRM_ENABLED?: unknown };

export function avaliarConfiguracaoSenderCrm(worker?: Fonte, processo: Fonte = {}) {
  const token = worker?.ORICSE_SENDER_API_TOKEN ?? processo.ORICSE_SENDER_API_TOKEN;
  const enabled = worker?.ORICSE_SENDER_CRM_ENABLED ?? processo.ORICSE_SENDER_CRM_ENABLED;
  const pendencias: string[] = [];
  if (enabled !== "1") pendencias.push("Habilite ORICSE_SENDER_CRM_ENABLED=1 após verificar domínio e conta no Sender.");
  if (typeof token !== "string" || !/^[A-Za-z0-9._~+/-]{20,4096}$/.test(token))
    pendencias.push("Configure ORICSE_SENDER_API_TOKEN como segredo no Worker.");
  return {
    configurado: typeof token === "string" && !pendencias.some(p => p.includes("TOKEN")),
    pronto: pendencias.length === 0,
    pendencias,
    config: pendencias.length ? null : { token: token as string, conta: REMETENTE_CAMPANHAS_ORICSE },
  };
}

export function diagnosticarConfiguracaoSenderCrm() {
  const worker = (globalThis as typeof globalThis & { __env__?: Fonte }).__env__;
  return avaliarConfiguracaoSenderCrm(worker, process.env);
}
