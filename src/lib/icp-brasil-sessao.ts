import { oricseSession } from "@/lib/oricse-storage";
import { validadeA1Ok, type EnvelopeA1 } from "@/lib/icp-brasil-envelope";
type CertificadoSessao = { envelope: EnvelopeA1; validade: string };
const chave=(userId:string)=>"oricse-a1-sessao:"+userId;
export function lerA1Sessao(userId:string):CertificadoSessao|null{
  if(!userId || typeof window==="undefined")return null;
  try {
    const raw=oricseSession.getItem(chave(userId));
    const cert=raw?JSON.parse(raw) as CertificadoSessao:null;
    if(cert && cert.validade===cert.envelope?.validade && validadeA1Ok(cert.validade))return cert;
  }catch { /* entrada inválida não é reutilizada */ }
  oricseSession.removeItem(chave(userId));return null;
}
export function guardarA1Sessao(userId:string,envelope:EnvelopeA1){
  if(!userId || typeof window==="undefined" || !validadeA1Ok(envelope.validade))throw Error("Certificado indisponível.");
  // Somente envelope cifrado pelo Worker. Sem arquivo ou senha.
  oricseSession.setItem(chave(userId),JSON.stringify({envelope,validade:envelope.validade}));
}
export function removerA1Sessao(userId:string){if(userId)oricseSession.removeItem(chave(userId));}
