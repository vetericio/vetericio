// A mesma senha do A1 fica exclusivamente no navegador. O envelope interno
// protege até o PKCS#12 que já é cifrado pelo emissor.
export type EnvelopeA1 = { versao: 1; salt: string; iv: string; cifrado: string; validade: string };
const ITERACOES = 600_000;
const encoder = new TextEncoder();
export const MAX_A1_BYTES = 2 * 1024 * 1024;
const buffer = (b: Uint8Array) => Uint8Array.from(b);
export function base64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i+8192));
  return btoa(s);
}
export function deBase64(s: string) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
function aad(userId: string, validade: string) { return encoder.encode("oricse/a1/interno/v1/" + userId + "/" + validade); }
export function validadeA1Ok(v: string, agora = Date.now()) { const t=Date.parse(v); return Number.isFinite(t) && new Date(t).toISOString()===v && t>agora && t-agora<=400*86400000; }
async function chave(senha: string, salt: Uint8Array) {
  const secret = encoder.encode(senha);
  try {
    const base = await crypto.subtle.importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey({name:"PBKDF2", hash:"SHA-256", salt:buffer(salt), iterations:ITERACOES},
      base, {name:"AES-GCM", length:256}, false, ["encrypt","decrypt"]);
  } finally { secret.fill(0); }
}
export async function cifrarA1(pfx: Uint8Array, senha: string, userId: string, validade: string): Promise<EnvelopeA1> {
  if (!pfx.length || pfx.length > MAX_A1_BYTES || !senha || senha.length > 512 || !userId || !validadeA1Ok(validade)) throw Error("Dados inválidos");
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await chave(senha,salt);
  const cifrado=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(userId,validade)},key,buffer(pfx)));
  return {versao:1,salt:base64(salt),iv:base64(iv),cifrado:base64(cifrado),validade};
}
export async function abrirA1(envelope: EnvelopeA1, senha: string, userId: string): Promise<Uint8Array> {
  if (envelope.versao!==1 || !senha || senha.length>512 || !userId || !validadeA1Ok(envelope.validade)) throw Error("Dados inválidos");
  const salt=deBase64(envelope.salt), iv=deBase64(envelope.iv), ct=deBase64(envelope.cifrado);
  if(salt.length!==16 || iv.length!==12 || ct.length<=16 || ct.length>MAX_A1_BYTES+16) throw Error("Envelope inválido");
  const key=await chave(senha,salt);
  return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad(userId,envelope.validade)},key,ct));
}
