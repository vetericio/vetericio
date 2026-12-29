import { Certificate, CertificateRevocationList, CertificateChainValidationEngine } from "pkijs";
import { deBase64 } from "./icp-brasil-envelope";
import { fromBER } from "asn1js";
export type MaterialConfiancaA1 = { raizes:string[]; intermediarias:string[]; lcrs:string[] };
const der=(s:string)=>deBase64(s);
const cert=(b:Uint8Array)=>Certificate.fromBER(Uint8Array.from(b));
const same=(a:Certificate,b:Certificate)=>a.issuer.isEqual(b.issuer)&&a.serialNumber.isEqual(b.serialNumber)&&a.subject.isEqual(b.subject)&&a.tbsView.every((v,i)=>v===b.tbsView[i])&&a.tbsView.length===b.tbsView.length;
// Listas ICP publicas podem ter dezenas de milhares de entradas. O parser
// padrao limita a 10 mil nos, insuficiente para a LCR SyngularID Multipla.
// Mantem limites explicitos e verificacao de assinatura/validade apos o parse.
export function decodificarLcrA1(valor:string):CertificateRevocationList{
  if(valor.length>4_000_000)throw Error("LCR acima do limite");
  const bytes=der(valor);
  if(!bytes.length||bytes.length>3_000_000)throw Error("LCR acima do limite");
  const resultado=fromBER(bytes,{maxDepth:32,maxNodes:300_000,maxContentLength:3_000_000});
  if(resultado.offset!==bytes.length)throw Error("LCR invalida");
  return new CertificateRevocationList({schema:resultado.result});
}
function serialPositivo(v:Uint8Array):Uint8Array {
  if(!v.length||(v[0]&128)!==0)throw Error("Serial de certificado invalido");
  let i=0;while(i<v.length-1&&v[i]===0)i++;
  if(i===v.length-1&&v[i]===0)throw Error("Serial de certificado invalido");
  return v.subarray(i);
}
export async function verificarConfiancaA1(leaf:Uint8Array, cadeia:readonly Uint8Array[], material:MaterialConfiancaA1, agora=new Date()) {
  if(!material.raizes.length||!material.lcrs.length)throw Error("Material de confiança indisponível");
  const raiz=material.raizes.map(s=>cert(der(s))), titular=cert(leaf);
  const extras=[...cadeia.map(cert),...material.intermediarias.map(s=>cert(der(s)))].filter(c=>!same(c,titular));
  const lcrs=material.lcrs.map(decodificarLcrA1);
  const engine=new CertificateChainValidationEngine({
    trustedCerts:raiz,certs:[...extras,titular],crls:lcrs,checkDate:agora,
  });
  const r=await engine.verify({passedWhenNotRevValues:false});
  const path=r.certificatePath;
  if(!r.result||!path||path.length<2||!same(path[0],titular)||!raiz.some(c=>same(c,path[path.length-1])))throw Error("Cadeia do certificado não confiável");
  // Não aceitar CRL ausente, vencida, parcial (delta/indireta), não assinada
  // ou sem cobertura para cada certificado até a âncora.
  for(let i=0;i<path.length-1;i++){
    const item=path[i],issuer=path[i+1];
    const candidatas=lcrs.filter(l=>l.issuer.isEqual(issuer.subject)&&
      !!l.nextUpdate&&l.thisUpdate.value<=agora&&l.nextUpdate.value>=agora&&
      !(l.crlExtensions?.extensions||[]).some(v=>["2.5.29.27","2.5.29.28"].includes(v.extnID)));
    let valida=false;
    for(const l of candidatas){
      if(!await l.verify({issuerCertificate:issuer}))continue;
      // PKI.js e o parser de listas grandes usam versoes ASN.1 distintas.
      // Compare tambem o inteiro DER por bytes, sem depender de instanceof.
      const serial=serialPositivo(item.serialNumber.valueBlock.valueHexView);
      const revogado=(l.revokedCertificates??[]).some(v=>{
        const candidato=serialPositivo(v.userCertificate.valueBlock.valueHexView);
        return serial.length===candidato.length&&serial.every((byte,pos)=>byte===candidato[pos]);
      });
      if(revogado||l.isCertificateRevoked(item))throw Error("Certificado revogado");
      valida=true;
    }
    if(!valida)throw Error("Revogação não verificada");
  }
  return raiz.map((_,i)=>der(material.raizes[i]));
}
