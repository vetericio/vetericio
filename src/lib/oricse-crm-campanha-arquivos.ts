export const LIMITE_ARQUIVOS_CAMPANHA = 25_000_000;
export const MAX_IMAGENS_CORPO = 8;
export const LIMITE_IMAGENS_ASSINATURA = 512 * 1024;
export const TIPOS_IMAGENS_ASSINATURA = ["image/png","image/jpeg","image/gif"] as const;
export type ArquivoCampanhaBase64 = {nome:string;tipo:string;base64:string};
export type ArquivoCampanhaPersistido = ArquivoCampanhaBase64 & {inline?:true; imagemCorpo?:string};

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
export const TIPOS_ANEXOS_CAMPANHA: Readonly<Record<string,string>> = Object.freeze({
 pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",gif:"image/gif",webp:"image/webp",
 txt:"text/plain",csv:"text/csv",mp3:"audio/mpeg",mp4:"video/mp4",
 docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
 xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
 pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",
});
export const nomeArquivoSeguro=(n:string)=>n.trim()===n && n.length>0 && n.length<=80 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}/\\]/u.test(n);
export function tipoAnexoCampanha(nome:string) {
 const ext=/\.([a-z0-9]{2,5})$/i.exec(nome)?.[1]?.toLowerCase();
 return ext&&Object.hasOwn(TIPOS_ANEXOS_CAMPANHA,ext)?TIPOS_ANEXOS_CAMPANHA[ext]:undefined;
}
const magic:Readonly<Record<string,readonly number[]>>={
 "application/pdf":[37,80,68,70,45],
 "image/jpeg":[255,216,255],
 "image/png":[137,80,78,71,13,10,26,10],
 "image/gif":[71,73,70,56],
};
export function tipoArquivoCampanhaConfere(tipo:string,dados:Uint8Array) {
  if(tipo==="image/webp")return dados.length>=12&&[82,73,70,70].every((b,i)=>dados[i]===b)&&[87,69,66,80].every((b,i)=>dados[i+8]===b);
  if(tipo==="audio/mpeg")return dados.length>3&&((dados[0]===73&&dados[1]===68&&dados[2]===51)||(dados[0]===255&&(dados[1]&224)===224));
  if(tipo==="video/mp4")return dados.length>=12&&[102,116,121,112].every((b,i)=>dados[i+4]===b);
  if(tipo==="text/plain"||tipo==="text/csv"){try{return dados.length>0&&!dados.includes(0)&&!!new TextDecoder("utf-8",{fatal:true}).decode(dados);}catch{return false;}}
  if(tipo.startsWith("application/vnd.openxmlformats-officedocument."))return dados.length>=4&&[80,75,3,4].every((b,i)=>dados[i]===b);
  const prefixo=Object.hasOwn(magic,tipo)?magic[tipo]:null;
  return (tipo!=="image/gif"||(dados.length>=6&&(dados[4]===55||dados[4]===57)&&dados[5]===97))&&!!prefixo&&prefixo.every((b,i)=>dados[i]===b);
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
