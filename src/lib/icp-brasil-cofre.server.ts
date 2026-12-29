import { z } from "zod";
import { tokenCofreA1, driveCofreA1 } from "./icp-brasil-drive-oauth.server";
import { validadeA1Ok, detalhesA1Schema, type EnvelopeA1, type DetalhesA1 } from "./icp-brasil-envelope";

const base64 = /^[A-Za-z0-9+/]*={0,2}$/;
const b64exato = (n: number) => z.string().regex(base64).refine(s => {
  try { return Buffer.from(s,"base64").length===n && Buffer.from(s,"base64").toString("base64")===s; } catch { return false; }
});
const envelopeArmazenadoSchema = z.object({
  versao:z.literal(1),salt:b64exato(16),iv:b64exato(12),validade:z.string().refine(v=>{const t=Date.parse(v);return Number.isFinite(t)&&new Date(t).toISOString()===v;}),
  detalhes:detalhesA1Schema.optional(),
  cifrado:z.string().max(2_796_228).regex(base64).refine(s => {
    try { const b=Buffer.from(s,"base64"); return b.length>16 && b.length<=2*1024*1024+16 && b.toString("base64")===s; }catch{return false;}
  }),
}).strict().refine(p=>!p.detalhes||p.detalhes.fim===p.validade);
export const envelopeA1Schema=envelopeArmazenadoSchema.refine(p=>validadeA1Ok(p.validade));
const outer = z.object({versao:z.literal(1),iv:b64exato(12),cifrado:z.string().max(4_000_000).regex(base64)}).strict();
type Outer= z.infer<typeof outer>;
const encoder = new TextEncoder();
const aad=(userId:string)=>encoder.encode("oricse/a1/cofre/v1/"+userId);
async function serverKey() {
  const s=process.env["ORICSE_A1_VAULT_KEY"] || "";
  if (!/^[A-Za-z0-9+/]{43}=$/.test(s)) throw Error("Cofre indisponível.");
  const raw=Uint8Array.from(Buffer.from(s,"base64"));
  if(raw.length!==32) throw Error("Cofre indisponível.");
  try{return await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);}
  finally{raw.fill(0);}
}
export async function lacrarEnvelopeA1(userId:string, envelope:EnvelopeA1):Promise<Outer> {
  const validado=envelopeA1Schema.parse(envelope), key=await serverKey(), iv=crypto.getRandomValues(new Uint8Array(12));
  const claro=encoder.encode(JSON.stringify(validado));
  try {
    const ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(userId)},key,claro));
    return {versao:1,iv:Buffer.from(iv).toString("base64"),cifrado:Buffer.from(ct).toString("base64")};
  }finally{claro.fill(0);}
}
async function abrirEnvelopeArmazenado(userId:string, dado:unknown) {
  const p=outer.parse(dado),key=await serverKey();
  const bytes=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(Buffer.from(p.iv,"base64")),additionalData:aad(userId)},
    key,Uint8Array.from(Buffer.from(p.cifrado,"base64"))));
  try{return envelopeArmazenadoSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));}
  finally{bytes.fill(0);}
}
export async function abrirEnvelopeCofreA1(userId:string,dado:unknown) {
  return envelopeA1Schema.parse(await abrirEnvelopeArmazenado(userId,dado));
}
const api="https://www.googleapis.com/drive/v3/files";
async function localizar(userId:string) {
  if(process.env["ORICSE_A1_PILOT_USER_ID"]!==userId || process.env["ORICSE_A1_VAULT_ENABLED"]!=="true")throw Error("Cofre em homologação.");
  const token=await tokenCofreA1();
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",encoder.encode("oricse/a1/"+userId))).toString("hex");
  const name="a1-"+hash+".json";
  const q=encodeURIComponent("'appDataFolder' in parents and name='"+name+"' and trashed=false");
  const list=await driveCofreA1(token,api+"?spaces=appDataFolder&q="+q+"&fields=nextPageToken,files(id,size)&pageSize=2");
  const result=await list.json() as {files?:Array<{id:string;size?:string}>;nextPageToken?:string};
  const files=result.files??[];
  if(result.nextPageToken||files.length>1) throw Error("Registro do cofre inconsistente.");
  return {token,name,file:files[0]??null};
}
export async function statusCofre(userId:string):Promise<{cadastrado:boolean;validade:string|null;valido:boolean;detalhes:DetalhesA1|null}> {
  await serverKey(); const {token,file}=await localizar(userId);
  if(!file)return {cadastrado:false,validade:null,valido:false,detalhes:null};
  const envelope=await abrirEnvelopeArmazenado(userId,await baixarEnvelopeArmazenado(token,file));
  return {cadastrado:true,validade:envelope.validade,valido:validadeA1Ok(envelope.validade),detalhes:envelope.detalhes??null};
}
async function baixarEnvelopeArmazenado(token:string,file:{id:string;size?:string}) {
  const tamanho=Number(file.size);
  if(!Number.isSafeInteger(tamanho)||tamanho<=0||tamanho>4_100_000)throw Error("Certificado indisponivel.");
  const r=await driveCofreA1(token,api+"/"+encodeURIComponent(file.id)+"?alt=media");
  const leitor=r.body?.getReader();if(!leitor)throw Error("Certificado indisponivel.");
  const bytes=new Uint8Array(tamanho);let lidos=0;
  try{
    for(;;){const parte=await leitor.read();if(parte.done)break;
      if(lidos+parte.value.length>tamanho)throw Error("Certificado indisponivel.");
      bytes.set(parte.value,lidos);lidos+=parte.value.length;
    }
    if(lidos!==tamanho)throw Error("Certificado indisponivel.");
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  }finally{bytes.fill(0);await leitor.cancel().catch(()=>{});}
}
export async function lerCofre(userId:string) {
  const {token,file}=await localizar(userId);
  if(!file)throw Error("Certificado indisponivel.");
  return abrirEnvelopeCofreA1(userId,await baixarEnvelopeArmazenado(token,file));
}
// Somente o coordenador serial pode invocar esta tarefa de retencao.
// A validade e lida do envelope autenticado por AEAD, nao de metadados Drive.
export async function excluirCofreVencido(userId:string) {
  const {token,file}=await localizar(userId);
  if(!file)return {excluido:false};
  const envelope=await abrirEnvelopeArmazenado(userId,await baixarEnvelopeArmazenado(token,file));
  if(Date.parse(envelope.validade)>Date.now())return {excluido:false};
  await driveCofreA1(token,api+"/"+encodeURIComponent(file.id),{method:"DELETE"});
  return {excluido:true};
}
export async function gravarCofre(userId:string,envelope:EnvelopeA1,substituir:boolean) {
  const lacrado=await lacrarEnvelopeA1(userId,envelope);
  const {token,name,file}=await localizar(userId);
  if(file && !substituir)throw Error("Já existe um certificado. Confirme a substituição.");
  if(!file && substituir)throw Error("O certificado anterior não existe. Atualize a página.");
  const body=JSON.stringify(lacrado);
  if(file) {
    await driveCofreA1(token,"https://www.googleapis.com/upload/drive/v3/files/"+encodeURIComponent(file.id)+"?uploadType=media",
      {method:"PATCH",headers:{"content-type":"application/json"},body});
  }else{
    // Drive API v3 requires multipart/related (not browser multipart/form-data).
    // The metadata names only appDataFolder; the body is the double-encrypted envelope.
    const boundary="oricse-a1-"+crypto.randomUUID();
    const metadata=JSON.stringify({name,parents:["appDataFolder"]});
    const multipart=[
      "--"+boundary,"Content-Type: application/json; charset=UTF-8","",metadata,
      "--"+boundary,"Content-Type: application/json","",body,
      "--"+boundary+"--","",
    ].join("\r\n");
    const created=await driveCofreA1(token,"https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
      {method:"POST",headers:{"content-type":"multipart/related; boundary="+boundary},body:multipart});
    const result=await created.json() as {id?:unknown};
    if(typeof result.id!=="string"||!result.id)throw Error("Cadastro do cofre não confirmado.");
  }
  // Releia a cópia que o Drive confirmou, sem revelar seu conteúdo ao cliente.
  const confirmado=await lerCofre(userId);
  if(confirmado.salt!==envelope.salt||confirmado.iv!==envelope.iv||confirmado.cifrado!==envelope.cifrado||confirmado.validade!==envelope.validade||JSON.stringify(confirmado.detalhes)!==JSON.stringify(envelope.detalhes))
    throw Error("Cadastro do cofre não confirmado.");
  return {cadastrado:true};
}
export async function excluirCofre(userId:string) {
  const {token,file}=await localizar(userId);
  if(file)await driveCofreA1(token,api+"/"+encodeURIComponent(file.id),{method:"DELETE"});
  return {cadastrado:false};
}
