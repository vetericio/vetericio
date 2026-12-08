export const RECEITA_CONSULTA_BASE = "https://oricse.com.br/receita/consulta";
export const formatoChaveReceita = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-f0-9]{64}$/;
export const formatoSegredoReceita = /^[a-f0-9]{64}$/;
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const gerarSegredoReceita = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export async function hashReceita(valor: string | ArrayBuffer) {
  const texto = typeof valor === "string" ? new TextEncoder().encode(valor) : valor;
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", texto)));
}

export const RECEITA_QR_PRAZO_MS = 30 * 24 * 60 * 60 * 1000;

export function consultaReceitaAutorizada(
  metadata: Record<string, unknown>, receita: { tutor_id: string | null; tipo: string }, now = Date.now(),
) {
  const consentimento = metadata.consulta_receita_autorizacao as Record<string, unknown> | undefined;
  if (!consentimento || consentimento.versao !== 1 || metadata.consulta_receita_revogada_em != null
      || !receita.tutor_id || consentimento.tutor_id !== receita.tutor_id || consentimento.tipo !== receita.tipo
      || typeof consentimento.registrada_por !== "string" || !consentimento.registrada_por
      || typeof consentimento.registrada_em !== "string") return false;
  const idade = now - Date.parse(consentimento.registrada_em);
  return idade >= 0 && idade < RECEITA_QR_PRAZO_MS;
}
