export const LIMITE_ARQUIVOS_CAMPANHA = 25_000_000;
export const LIMITE_IMAGENS_ASSINATURA = 512 * 1024;
export const TIPOS_IMAGENS_ASSINATURA = ["image/png","image/jpeg","image/gif"] as const;
export type ArquivoCampanhaBase64 = {nome:string;tipo:string;base64:string};
export type ArquivoCampanhaPersistido = ArquivoCampanhaBase64 & {inline?:true};

export function tamanhoBase64(base64:string) {
  return base64.length && base64.length%4===0
    ? base64.length/4*3-(base64.endsWith("==")?2:base64.endsWith("=")?1:0) : 0;
}
export function decodificarArquivoCampanha(base64:string,maximo:number) {
  const tamanho=tamanhoBase64(base64);
  if(tamanho<=0 || tamanho>maximo)throw new Error("Arquivo inválido.");
  const saida=new Uint8Array(tamanho);
  let pos=0;
  for(let i=0;i<base64.length;i+=32768){
    const pedaco=base64.slice(i,i+32768);
    if(!/^[A-Za-z0-9+/]+={0,2}(?![\s\S])/.test(pedaco)||(/=/.test(pedaco)&&i+32768<base64.length))
      throw new Error("Arquivo inválido.");
    const bytes=atob(pedaco);
    for(let j=0;j<bytes.length;j++)saida[pos++]=bytes.charCodeAt(j);
  }
  if(pos!==tamanho)throw new Error("Arquivo inválido.");
  return saida;
}
const magic:Readonly<Record<string,readonly number[]>>={
 "application/pdf":[37,80,68,70,45],
 "image/jpeg":[255,216,255],
 "image/png":[137,80,78,71,13,10,26,10],
 "image/gif":[71,73,70,56],
};
export function tipoArquivoCampanhaConfere(tipo:string,dados:Uint8Array) {
  const prefixo=Object.hasOwn(magic,tipo)?magic[tipo]:null;
  return !!prefixo&&prefixo.every((b,i)=>dados[i]===b);
}
export async function lerArquivoCampanha(file:File) {
  const dados=new Uint8Array(await file.arrayBuffer());
  if(!tipoArquivoCampanhaConfere(file.type,dados))throw new Error("O arquivo não corresponde ao tipo informado.");
  const secoes:string[]=[];
  for(let i=0;i<dados.length;i+=12288)secoes.push(btoa(String.fromCharCode(...dados.subarray(i,i+12288))));
  return {nome:file.name.slice(0,80),tipo:file.type,base64:secoes.join("")};
}
export function imagemAssinaturaVisivel(a:ArquivoCampanhaBase64) {
  return TIPOS_IMAGENS_ASSINATURA.some(t=>t===a.tipo)&&tamanhoBase64(a.base64)>0&&tamanhoBase64(a.base64)<=256*1024
    ? "data:"+a.tipo+";base64,"+a.base64:undefined;
}
