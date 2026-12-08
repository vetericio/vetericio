export const RECEITA_CONSULTA_BASE = "https://oricse.com.br/receita/consulta";
export const formatoChaveReceita = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-f0-9]{64}$/;
export const formatoSegredoReceita = /^[a-f0-9]{64}$/;
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const gerarSegredoReceita = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export async function hashReceita(valor: string | ArrayBuffer) {
  const texto = typeof valor === "string" ? new TextEncoder().encode(valor) : valor;
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", texto)));
}
