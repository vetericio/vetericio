const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const decodificar = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(b64.length/4)*4,"=")), n=>n.charCodeAt(0));
const cod = (s: string) => new TextEncoder().encode(s);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\s\S])/;
const tokenValido = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{119}(?![\s\S])/;
const origem = "https://oricse.com.br";
const contexto=cod("crm-e-mail:descadastro:v1");

async function chaveDescadastro(segredo: string) {
  if (!/^[A-Za-z0-9_-]{43}(?![\s\S])/.test(segredo)) throw new Error("Descadastro não configurado.");
  const material=await crypto.subtle.importKey("raw",decodificar(segredo),"HKDF",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:cod(origem),info:contexto},
    material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}

export async function gerarUrlDescadastroCrm(campanha: string, contato: string, segredo: string) {
  if(!uuid.test(campanha)||!uuid.test(contato)) throw new Error("Descadastro inválido.");
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cifrado=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:contexto},await chaveDescadastro(segredo),cod(campanha+"."+contato));
  return origem+"/api/comercial/descadastrar?token=v1."+base64url(iv)+"."+base64url(new Uint8Array(cifrado));
}

export async function verificarDescadastroCrm(token: string, segredo: string) {
  if(!tokenValido.test(token)) return null;
  const [,iv,cifrado]=token.split(".");
  const bytes=decodificar(cifrado);
  if(base64url(bytes)!==cifrado) return null;
  const chave=await chaveDescadastro(segredo);
  const decifrado=await crypto.subtle.decrypt({name:"AES-GCM",iv:decodificar(iv),additionalData:contexto},chave,bytes).catch(()=>null);
  if(!decifrado) return null;
  const [campanha,contato]=new TextDecoder().decode(decifrado).split(".");
  return uuid.test(campanha??"")&&uuid.test(contato??"") ? {campanha,contato} : null;
}
