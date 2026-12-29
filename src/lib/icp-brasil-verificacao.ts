import { base64, deBase64 } from "./icp-brasil-envelope";
export const A1_VERIFICACAO_BASE="https://oricse.com.br/verificar-a1";
export const A1_VERIFICACAO_PRAZO_DIAS=180;
export const A1_VERIFICACAO_PRAZO_LEGADO_DIAS=30;
export const A1_VERIFICACAO_PRAZO_MS=A1_VERIFICACAO_PRAZO_DIAS*86400000;
// Clientes anteriores consentiram em 30 dias. Não prolongar uma cópia
// existente nem aceitar prazo arbitrário recebido do cliente.
export function prazoVerificacaoA1(valor:unknown):30|180|null{
  if(valor===undefined||valor===A1_VERIFICACAO_PRAZO_LEGADO_DIAS)return A1_VERIFICACAO_PRAZO_LEGADO_DIAS;
  return valor===A1_VERIFICACAO_PRAZO_DIAS?A1_VERIFICACAO_PRAZO_DIAS:null;
}
export const A1_VERIFICACAO_MAX_PDF=12*1024*1024;
export const A1_VERIFICACAO_MAX_ENVELOPE=A1_VERIFICACAO_MAX_PDF+28;
export const A1_VERIFICACAO_CATEGORIA="icp_verificacao";
export const formatoIdA1=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const formatoCodigoLegadoA1=/^[A-F0-9]{32}$/;
export const formatoCodigoCurtoA1=/^(?=(?:[^1-9]*[1-9]){6}[^1-9]*$)[A-NP-Z1-9]{12}$/;
export const formatoCodigoA1=/^(?:[A-F0-9]{32}|(?=(?:[^1-9]*[1-9]){6}[^1-9]*$)[A-NP-Z1-9]{12})$/;
export const formatoHashA1=/^[a-f0-9]{64}$/;
export type VerificacaoA1={id:string;codigo:string;prazoDias?:typeof A1_VERIFICACAO_PRAZO_DIAS};
const enc=new TextEncoder();
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
function indiceAleatorio(n:number){
  const b=new Uint8Array(1),limite=256-256%n;
  do{crypto.getRandomValues(b);}while(b[0]>=limite);
  return b[0]%n;
}
export function gerarCodigoCurtoA1(){
  const letras="ABCDEFGHIJKLMNPQRSTUVWXYZ",numeros="123456789",codigo:string[]=[];
  for(let i=0;i<6;i++){codigo.push(letras[indiceAleatorio(letras.length)],numeros[indiceAleatorio(numeros.length)]);}
  for(let i=codigo.length-1;i>0;i--){const j=indiceAleatorio(i+1);[codigo[i],codigo[j]]=[codigo[j],codigo[i]];}
  return codigo.join("");
}
export function gerarVerificacaoA1(curto=false):VerificacaoA1{
  return {id:crypto.randomUUID(),codigo:curto?gerarCodigoCurtoA1():hex(crypto.getRandomValues(new Uint8Array(16))).toUpperCase(),prazoDias:A1_VERIFICACAO_PRAZO_DIAS};
}
export function urlVerificacaoA1(id:string){
  if(!formatoIdA1.test(id))throw Error("Identificador inválido.");
  return A1_VERIFICACAO_BASE+"/"+id;
}
export async function sha256A1(bytes:Uint8Array){
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",Uint8Array.from(bytes))));
}
export async function hashCodigoA1(id:string,codigo:string){
  if(!formatoIdA1.test(id)||!formatoCodigoA1.test(codigo))throw Error("Código inválido.");
  return sha256A1(enc.encode("oricse/validar-a1/"+(formatoCodigoCurtoA1.test(codigo)?"v2":"v1")+"/"+id+"/"+codigo));
}
export function iguaisHashA1(a:string,b:string){
  if(!formatoHashA1.test(a)||!formatoHashA1.test(b))return false;
  let d=0;for(let i=0;i<64;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);
  return d===0;
}
async function chave(id:string,codigo:string){
  if(!formatoIdA1.test(id)||!formatoCodigoLegadoA1.test(codigo))throw Error("Código inválido.");
  const material=enc.encode("oricse/pdf-a1/cifra/v1/"+id+"/"+codigo);
  try{return await crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",material),"AES-GCM",false,["encrypt","decrypt"]);}
  finally{material.fill(0);}
}
function adicional(id:string,sha:string,tamanho:number){return enc.encode("oricse/pdf-a1/v1/"+id+"/"+sha+"/"+tamanho);}
function validarPdf(pdf:Uint8Array){
  return pdf.length>=5&&pdf.length<=A1_VERIFICACAO_MAX_PDF&&String.fromCharCode(...pdf.subarray(0,5))==="%PDF-";
}
export async function cifrarPdfVerificacaoA1(pdf:Uint8Array,v:VerificacaoA1){
  if(!validarPdf(pdf))throw Error("PDF indisponível para verificação.");
  const sha256=await sha256A1(pdf),tamanho=pdf.length,iv=crypto.getRandomValues(new Uint8Array(12));
  const curto=formatoCodigoCurtoA1.test(v.codigo);
  const material=curto?crypto.getRandomValues(new Uint8Array(32)):null;
  try{
    const chavePdf=material?await crypto.subtle.importKey("raw",material,"AES-GCM",false,["encrypt"]):await chave(v.id,v.codigo);
    const cifrado=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:adicional(v.id,sha256,tamanho)},chavePdf,Uint8Array.from(pdf)));
    const envelope=new Uint8Array(12+cifrado.length);envelope.set(iv);envelope.set(cifrado,12);
    return {cifrado:base64(envelope),hashCodigo:await hashCodigoA1(v.id,v.codigo),pdfSha256:sha256,tamanho,...(material?{versao:2 as const,chavePdf:base64(material)}:{})};
  }finally{material?.fill(0);}
}
export function bytesEnvelopeVerificacaoA1(cifrado:string,tamanho:number){
  if(!Number.isInteger(tamanho)||tamanho<5||tamanho>A1_VERIFICACAO_MAX_PDF||
    cifrado.length!==4*Math.ceil((tamanho+28)/3))throw Error("Envelope inválido.");
  const bytes=deBase64(cifrado);
  if(bytes.length!==tamanho+28)throw Error("Envelope inválido.");
  return bytes;
}
export async function abrirPdfVerificacaoA1(envelope:Uint8Array,v:VerificacaoA1,sha:string,tamanho:number,material?:Uint8Array){
  if(!formatoHashA1.test(sha)||!Number.isInteger(tamanho)||tamanho<5||tamanho>A1_VERIFICACAO_MAX_PDF||envelope.length!==tamanho+28)throw Error("Envelope inválido.");
  const curto=formatoCodigoCurtoA1.test(v.codigo);
  if(curto!==Boolean(material)||material&&material.length!==32)throw Error("Material de verificação inválido.");
  const chavePdf=material?await crypto.subtle.importKey("raw",Uint8Array.from(material),"AES-GCM",false,["decrypt"]):await chave(v.id,v.codigo);
  const pdf=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(envelope.subarray(0,12)),additionalData:adicional(v.id,sha,tamanho)},chavePdf,Uint8Array.from(envelope.subarray(12))));
  if(!validarPdf(pdf)||pdf.length!==tamanho||!iguaisHashA1(await sha256A1(pdf),sha))throw Error("Integridade inválida.");
  return pdf;
}

export type RegistroVerificacaoA1={id:string;categoria:string;entidade_tipo:string|null;visibilidade:string;mime_type:string|null;tamanho_bytes:number|null;drive_file_id:string;metadata:unknown};
export async function autorizarConsultaA1(registro:RegistroVerificacaoA1|null,id:string,codigo:string,agora=Date.now(),conferirCurto?:(id:string,codigo:string,hash:string)=>Promise<boolean>){
  if(!registro||registro.id!==id||registro.categoria!==A1_VERIFICACAO_CATEGORIA||registro.entidade_tipo!=="profissional"||
    registro.visibilidade!=="interno"||registro.mime_type!=="application/octet-stream"||!registro.drive_file_id)return {status:404 as const};
  const m=registro.metadata as Record<string,unknown>|null;
  const prazo=prazoVerificacaoA1(m?.prazoDias);
  const curto=m?.origem==="icp_verificacao_v2";
  if(!m||prazo===null||(curto&&prazo!==180)||(!curto&&m.origem!=="icp_verificacao_v1")||typeof m.hashCodigo!=="string"||!formatoHashA1.test(m.hashCodigo)||
    typeof m.pdfSha256!=="string"||!formatoHashA1.test(m.pdfSha256)||typeof m.expiraEm!=="string"||
    !Number.isFinite(Date.parse(m.expiraEm))||Date.parse(m.expiraEm)<=agora||Date.parse(m.expiraEm)>agora+prazo*86400000||
    typeof m.tamanhoOriginal!=="number"||!Number.isInteger(m.tamanhoOriginal)||m.tamanhoOriginal<5||m.tamanhoOriginal>A1_VERIFICACAO_MAX_PDF||
    Number(registro.tamanho_bytes)!==m.tamanhoOriginal+28)return {status:404 as const};
  if(curto){
    if(typeof m.chaveProtegida!=="string"||!/^[A-Za-z0-9+/]{80}$/.test(m.chaveProtegida)||!formatoCodigoCurtoA1.test(codigo)||!conferirCurto||!await conferirCurto(id,codigo,m.hashCodigo))return {status:401 as const};
    return {status:200 as const,driveFileId:registro.drive_file_id,sha:m.pdfSha256,tamanho:m.tamanhoOriginal,chaveProtegida:m.chaveProtegida};
  }
  if(!formatoCodigoLegadoA1.test(codigo)||!iguaisHashA1(await hashCodigoA1(id,codigo),m.hashCodigo))return {status:401 as const};
  return {status:200 as const,driveFileId:registro.drive_file_id,sha:m.pdfSha256,tamanho:m.tamanhoOriginal};
}
