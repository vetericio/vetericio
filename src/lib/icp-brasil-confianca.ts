import { Certificate, CertificateRevocationList, CertificateChainValidationEngine } from "pkijs";
import { deBase64 } from "./icp-brasil-envelope";
export type MaterialConfiancaA1 = { raizes:string[]; intermediarias:string[]; lcrs:string[] };
const der=(s:string)=>deBase64(s);
const cert=(b:Uint8Array)=>Certificate.fromBER(Uint8Array.from(b));
const same=(a:Certificate,b:Certificate)=>a.issuer.isEqual(b.issuer)&&a.serialNumber.isEqual(b.serialNumber)&&a.subject.isEqual(b.subject)&&a.tbsView.every((v,i)=>v===b.tbsView[i])&&a.tbsView.length===b.tbsView.length;
export async function verificarConfiancaA1(leaf:Uint8Array, cadeia:readonly Uint8Array[], material:MaterialConfiancaA1, agora=new Date()) {
  if(!material.raizes.length||!material.lcrs.length)throw Error("Material de confiança indisponível");
  const raiz=material.raizes.map(s=>cert(der(s))), titular=cert(leaf);
  const extras=[...cadeia.map(cert),...material.intermediarias.map(s=>cert(der(s)))].filter(c=>!same(c,titular));
  const lcrs=material.lcrs.map(s=>CertificateRevocationList.fromBER(der(s)));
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
      if(l.isCertificateRevoked(item))throw Error("Certificado revogado");
      valida=true;
    }
    if(!valida)throw Error("Revogação não verificada");
  }
  return raiz.map((_,i)=>der(material.raizes[i]));
}
