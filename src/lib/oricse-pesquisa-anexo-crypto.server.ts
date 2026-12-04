const cod=(s:string)=>new TextEncoder().encode(s);
const prefixo=cod("OPQ1");
export const limiteAnexoPesquisa=10*1024*1024;
export const mimesAnexoPesquisa=["application/pdf","image/jpeg","image/png","image/webp"] as const;
type MimeAnexo=(typeof mimesAnexoPesquisa)[number];

export function assinaturaArquivoPesquisa(bytes:Uint8Array,mime:MimeAnexo) {
  const igual=(pos:number,seq:Uint8Array)=>seq.every((v,i)=>bytes[pos+i]===v);
  if(mime==="application/pdf")return igual(0,cod("%PDF-"));
  if(mime==="image/jpeg")return igual(0,Uint8Array.of(0xff,0xd8,0xff));
  if(mime==="image/png")return igual(0,Uint8Array.of(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a));
  return mime==="image/webp"&&igual(0,cod("RIFF"))&&igual(8,cod("WEBP"));
}

async function derivar(chave:string) {
  if(!/^[A-Za-z0-9_-]{43}$/.test(chave))throw new Error("Anexos privados indisponíveis.");
  const material=await crypto.subtle.importKey("raw",cod(chave),"HKDF",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:cod("https://oricse.com.br"),info:cod("oricse:pesquisas:anexo:v1")},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
const contexto=(nome:string,mime:string,tamanho:number)=>cod(JSON.stringify(["ORICSE pesquisa anexo v1",nome,mime,tamanho]));

export async function cifrarAnexoPesquisa(bytes:Uint8Array<ArrayBuffer>,chave:string,nome:string,mime:MimeAnexo) {
  if(bytes.length<1||bytes.length>limiteAnexoPesquisa||!assinaturaArquivoPesquisa(bytes,mime))throw new Error("Arquivo inválido.");
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cifrado=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:contexto(nome,mime,bytes.length)},await derivar(chave),bytes);
  const pacote=new Uint8Array(bytes.length+32);
  pacote.set(prefixo);pacote.set(iv,4);pacote.set(new Uint8Array(cifrado),16);
  return pacote;
}
export async function decifrarAnexoPesquisa(pacote:Uint8Array<ArrayBuffer>,chave:string,nome:string,mime:MimeAnexo,tamanho:number) {
  if(!Number.isInteger(tamanho)||tamanho<1||tamanho>limiteAnexoPesquisa||pacote.length!==tamanho+32||!prefixo.every((b,i)=>b===pacote[i])) throw new Error("Arquivo inválido.");
  const claro=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:pacote.subarray(4,16),additionalData:contexto(nome,mime,tamanho)},await derivar(chave),pacote.subarray(16)));
  if(claro.length!==tamanho||!assinaturaArquivoPesquisa(claro,mime))throw new Error("Arquivo inválido.");
  return claro;
}
