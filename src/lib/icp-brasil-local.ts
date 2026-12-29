import { Effect, Redacted, Layer } from "effect";
import { parseCertificate } from "@signature-kit/certificates";
import { a1SignaturesLayer, createA1SignerAdapter } from "@signature-kit/a1/signer";
import { signPdf } from "@signature-kit/pdf/sign";
import { verifyPdfSignatures } from "@signature-kit/pdf/verify";
import { pdfCoreLayer } from "@signature-kit/pdf-core/pdf-core";
import { cifrarA1, abrirA1, type EnvelopeA1, type DetalhesA1 } from "./icp-brasil-envelope";
import { verificarConfiancaA1, type MaterialConfiancaA1 } from "./icp-brasil-confianca";
import { Certificate } from "pkijs";
import { prepararEAssinarPdfIti } from "./icp-brasil-pdf-visivel";
import type { VerificacaoA1 } from "./icp-brasil-verificacao";

export const LIMITE_A1 = 2 * 1024 * 1024;
export const LIMITE_PDF_A1 = 10 * 1024 * 1024;
export const MODO_ASSINATURA = { sem: "sem assinatura digital", com: "com assinatura digital A1" } as const;

export type IdentidadeA1 = { nome: string; cpf: string; crmv: string; userId: string };
export type ResumoA1 = { titular: string; cpfFinal: string; validade: string; identificacaoConferida: true };
export function validarArquivoA1(nome: string, tamanho: number) {
  return /\.(pfx|p12)$/i.test(nome) && tamanho > 0 && tamanho <= LIMITE_A1;
}
export function validarCpfTitular(cpf: string, subjectAltName: string | null) {
  // Apenas o campo CPF do SAN de pessoa física interpretado pelo parser X.509.
  // Não aceitar nome comum (CN) ou CPF do responsável de pessoa jurídica.
  const limpo = cpf.replace(/\D/g, "");
  if (!/^\d{11}$/.test(limpo) || !subjectAltName) return false;
  const campos = subjectAltName.split(", ").filter((v) => v.startsWith("CPF="));
  return campos.length === 1 && campos[0] === "CPF=" + limpo &&
    !subjectAltName.includes("CNPJ=") && !subjectAltName.includes("ICP-Brasil-Responsible=");
}
export function conferirCpfNoCertificado(der:Uint8Array,cpf:string) {
  // DOC-ICP-04 7.1.2.2/3: CPF no otherName de pessoa física, não em CN
  // nem na representação textual dos demais tipos de nome alternativo.
  const x=Certificate.fromBER(Uint8Array.from(der));
  const nomes=x.extensions?.find(e=>e.extnID==="2.5.29.17")?.parsedValue?.altNames;
  if(!Array.isArray(nomes))return false;
  const cpfs:string[]=[];
  for(const nome of nomes){
    if(nome.type!==0)continue;
    const parte=nome.value?.valueBlock?.value;
    const oid=parte?.[0]?.valueBlock?.toString();
    if(["2.16.76.1.3.3","2.16.76.1.3.4","2.16.76.1.3.8"].includes(oid))return false;
    if(oid!=="2.16.76.1.3.1")continue;
    const dado=parte?.[1]?.valueBlock?.value?.[0];
    if(dado?.idBlock?.tagClass!==1||![4,19].includes(dado.idBlock.tagNumber))return false;
    const valor=dado.idBlock.tagNumber===4?new TextDecoder().decode(dado.valueBlock.valueHexView):dado.valueBlock.value;
    if(typeof valor!=="string"||!(/^\d{19}/.test(valor)))return false;
    cpfs.push(valor.slice(8,19));
  }
  return cpfs.length===1&&cpfs[0]!=="00000000000"&&cpfs[0]===cpf.replace(/\D/g,"");
}
async function certificadoPessoal(bytes: Uint8Array, senha: string, identidade: IdentidadeA1) {
  if (!bytes.byteLength || bytes.byteLength > LIMITE_A1 || !senha || senha.length > 512)
    throw new Error("Arquivo ou senha inválidos.");
  const certificado = await Effect.runPromise(parseCertificate(bytes, Redacted.make(senha)));
  if (!certificado.isValid || !conferirCpfNoCertificado(certificado.certificateDer, identidade.cpf) ||
      certificado.brazilian.cnpj !== null)
    throw new Error("O certificado não corresponde ao CPF cadastrado ou está fora da validade.");
  const adapter = createA1SignerAdapter(certificado);
  const desafio = crypto.getRandomValues(new Uint8Array(32));
  const prova = await Effect.runPromise(adapter.sign({ content: desafio, algorithm: "rsa-sha256" }));
  if (!(await Effect.runPromise(adapter.verify({ content: desafio, algorithm: prova.algorithm, signature: prova.signature }))).valid)
    throw new Error("Chave privada e certificado não correspondem.");
  return certificado;
}
export async function conferirA1Local(bytes: Uint8Array, senha: string, identidade: IdentidadeA1): Promise<ResumoA1> {
  try {
    const certificado = await certificadoPessoal(bytes, senha, identidade);
    return { titular: identidade.nome, cpfFinal: identidade.cpf.replace(/\D/g, "").slice(-4),
      validade: certificado.validity.notAfter.toISOString(), identificacaoConferida: true };
  } finally { bytes.fill(0); }
}

export async function prepararCadastroA1Local(bytes:Uint8Array, senha:string, identidade:IdentidadeA1, material?:MaterialConfiancaA1) {
  try {
    const c=await certificadoPessoal(bytes,senha,identidade);
    if(material){const x=Certificate.fromBER(Uint8Array.from(c.certificateDer)); const policies=x.extensions?.find(e=>e.extnID==="2.5.29.32")?.parsedValue?.certificatePolicies; if(!Array.isArray(policies)||!policies.some(p=>/^2\.16\.76\.1\.2\.1\.[1-9]\d*$/.test(String(p.policyIdentifier))))throw Error("Politica A1 nao reconhecida"); await verificarConfiancaA1(c.certificateDer,c.intermediateCertificates,material);}
    const x=Certificate.fromBER(Uint8Array.from(c.certificateDer));
    const politicas=x.extensions?.find(e=>e.extnID==="2.5.29.32")?.parsedValue?.certificatePolicies;
    const oidChave=x.subjectPublicKeyInfo.algorithm.algorithmId,oidAssinatura=x.signatureAlgorithm.algorithmId;
    const nomeAlgoritmo=(id:string)=>(({"1.2.840.113549.1.1.1":"RSA","1.2.840.113549.1.1.11":"SHA-256 com RSA","1.2.840.113549.1.1.12":"SHA-384 com RSA","1.2.840.113549.1.1.13":"SHA-512 com RSA","1.2.840.10045.2.1":"ECC"} as Record<string,string>)[id]||id);
    const hex=(b:Uint8Array)=>Array.from(b,n=>n.toString(16).padStart(2,"0")).join("").toUpperCase();
    const detalhes:DetalhesA1={
      titular:identidade.nome.slice(0,300),cpfFinal:identidade.cpf.replace(/\D/g,"").slice(-4),crmv:identidade.crmv.slice(0,300),
      emissor:(c.issuer.commonName||"").slice(0,300),organizacao:(c.issuer.organization||"").slice(0,300),pais:(c.issuer.country||"").slice(0,300),
      serial:c.serialNumber.slice(0,128),inicio:c.validity.notBefore.toISOString(),fim:c.validity.notAfter.toISOString(),
      fingerprintSha256:hex(new Uint8Array(await crypto.subtle.digest("SHA-256",Uint8Array.from(c.certificateDer)))),
      algoritmoChave:nomeAlgoritmo(oidChave),algoritmoCertificado:nomeAlgoritmo(oidAssinatura),
      politicas:Array.isArray(politicas)?politicas.map(p=>String(p.policyIdentifier)).filter(s=>/^[0-9.]{1,100}$/.test(s)).slice(0,20):[],
    };
    const envelope=await cifrarA1(bytes,senha,identidade.userId,c.validity.notAfter.toISOString(),detalhes);
    const resumo:ResumoA1={titular:identidade.nome,cpfFinal:identidade.cpf.replace(/\D/g,"").slice(-4),validade:c.validity.notAfter.toISOString(),identificacaoConferida:true};
    return {envelope,resumo};
  }finally{bytes.fill(0);}
}
export async function conferirCofreA1Local(envelope:EnvelopeA1,senha:string,identidade:IdentidadeA1) {
  const bytes=await abrirA1(envelope,senha,identidade.userId);
  return conferirA1Local(bytes,senha,identidade);
}
// Motor de homologação local. Não conectado à emissão clínica. A confiança de
// cadeia, revogação e requisitos do documento devem ser validados antes de liberar.
export async function assinarPdfA1Homologacao(input: {
  pdf: Uint8Array; pfx: Uint8Array; senha: string; identidade: IdentidadeA1;
  moduloPdf: WebAssembly.Module; raizesTeste: readonly Uint8Array[];
}) {
  const { pdf, pfx, senha, identidade, moduloPdf, raizesTeste } = input;
  try {
    if (!pdf.byteLength || pdf.byteLength > LIMITE_PDF_A1 ||
        String.fromCharCode(...pdf.subarray(0, 5)) !== "%PDF-" || !raizesTeste.length)
      throw new Error("PDF ou cadeia de homologação inválidos.");
    const cert = await certificadoPessoal(pfx, senha, identidade);
    const layer = pdfCoreLayer(moduloPdf);
    const assinado = await Effect.runPromise(signPdf({
      pdf, policy: "pades-icp-brasil", hashAlgorithm: "sha256",
      reason: "Homologação sem validade clínica", name: identidade.nome,
      appearance: { placement: { kind: "invisible" } }
    }).pipe(Effect.provide(Layer.merge(layer, a1SignaturesLayer({ pfx, password: Redacted.make(senha) })))));
    const verificacoes = await Effect.runPromise(verifyPdfSignatures({ pdf: assinado, trustedRoots: raizesTeste })
      .pipe(Effect.provide(layer)));
    const ultima = verificacoes.at(-1);
    const serial = (s: string) => s.toLowerCase().replace(/^0+/, "");
    if (!ultima || !ultima.cryptographicValid || !ultima.coverageValid || !ultima.coversFileEnd ||
        !ultima.chainValid || !ultima.signerSerialNumber ||
        serial(ultima.signerSerialNumber) !== serial(cert.serialNumber) ||
        verificacoes.some(v => !v.valid))
      throw new Error("A assinatura não passou na verificação local.");
    return { pdf: assinado, verificacoes };
  } finally { pfx.fill(0); }
}

/** Assinatura local de PDF, somente após autenticação, aceite por documento,
 *  cadeia ICP-Brasil e LCR de todos os certificados não raiz. Não publica
 *  em prontuário nem substitui a assinatura exigida do tutor.
 */
export type EtapaFalhaA1="pdf"|"senha"|"certificado"|"confianca"|"assinatura"|"verificacao";
export class FalhaEmissaoA1 extends Error {
  constructor(readonly etapa:EtapaFalhaA1){super("Falha na etapa "+etapa);this.name="FalhaEmissaoA1";}
}
export async function assinarPdfComCofreA1(input:{
  pdf:Uint8Array;envelope:EnvelopeA1;senha:string;identidade:IdentidadeA1;
  moduloPdf:WebAssembly.Module;material:MaterialConfiancaA1;verificacao?:VerificacaoA1;
}) {
  const {pdf,senha,identidade,moduloPdf,material}=input;
  let etapa:EtapaFalhaA1="pdf";let pfx:Uint8Array|undefined;
  try{
  if(pdf.length<=0||pdf.length>LIMITE_PDF_A1||String.fromCharCode(...pdf.subarray(0,5))!=="%PDF-")throw Error("PDF inválido");
  const {carregarPdfSemAssinatura}=await import("./pdf-assinatura-existente");
  const documentoOriginal=await carregarPdfSemAssinatura(Uint8Array.from(pdf).buffer,true);
  etapa="senha";pfx=await abrirA1(input.envelope,senha,identidade.userId);
    etapa="certificado";
    const certificado=await certificadoPessoal(pfx,senha,identidade);
    // Política de certificado A1 de assinatura ICP-Brasil, não e-CNPJ.
    const x=Certificate.fromBER(Uint8Array.from(certificado.certificateDer));
    const policies=x.extensions?.find(e=>e.extnID==="2.5.29.32")?.parsedValue?.certificatePolicies;
    if(!Array.isArray(policies)||!policies.some(p=>/^2\.16\.76\.1\.2\.1\.[1-9]\d*$/.test(String(p.policyIdentifier))))throw Error("Certificado A1 não reconhecido");
    etapa="confianca";
    const roots=await verificarConfiancaA1(certificado.certificateDer,certificado.intermediateCertificates,material);
    const layer=pdfCoreLayer(moduloPdf);
    etapa="assinatura";
    const assinado=await prepararEAssinarPdfIti(pdf,documentoOriginal,{identidade,emissor:certificado.issuer.commonName||certificado.issuer.organization||"Autoridade certificadora",serial:certificado.serialNumber,inicio:certificado.validity.notBefore,fim:certificado.validity.notAfter,hora:new Date(),verificacao:input.verificacao},moduloPdf,a1SignaturesLayer({pfx,password:Redacted.make(senha)}));
    if(assinado.length<=pdf.length||!pdf.every((b,i)=>b===assinado[i]))throw Error("PDF original alterado");
    etapa="verificacao";
    const v=await Effect.runPromise(verifyPdfSignatures({pdf:assinado,trustedRoots:roots}).pipe(Effect.provide(layer)));
    const ultima=v.at(-1);
    const serial=(s:string)=>s.toLowerCase().replace(/^0+/,"");
    if(v.length!==1||!ultima?.valid||!ultima.cryptographicValid||!ultima.coverageValid||!ultima.coversFileEnd||!ultima.chainValid||
      !ultima.signerSerialNumber||serial(ultima.signerSerialNumber)!==serial(certificado.serialNumber))
      throw Error("Assinatura não conferida");
    etapa="confianca";
    await verificarConfiancaA1(certificado.certificateDer,certificado.intermediateCertificates,material);
    return assinado;
  }catch{throw new FalhaEmissaoA1(etapa);}finally{pfx?.fill(0);}
}