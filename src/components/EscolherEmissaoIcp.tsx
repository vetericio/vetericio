import { useEffect,useState } from "react";
import { Dialog,DialogContent,DialogDescription,DialogTitle } from "@/components/ui/dialog";
import { EmitirPdfIcp } from "@/components/EmitirPdfIcp";
import { CertificadoIcpBrasil } from "@/components/CertificadoIcpBrasil";
import { ProtegidoPorSenha } from "@/components/ProtegidoPorSenha";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import { obterIdentidadeA1,consultarCofreA1,consultarModoA1 } from "@/lib/documento-clinico.functions";
import { lerA1Sessao } from "@/lib/icp-brasil-sessao";
import type { IdentidadeA1 } from "@/lib/icp-brasil-local";
type Documento={bytes:Uint8Array;nome:string};
export function EscolherEmissaoIcp({documento,clinicaId,fechar,aoAssinar}:{documento:Documento;clinicaId:string;fechar:()=>void;aoAssinar?:(pdf:Documento)=>void|Promise<void>}){
  const [identidade,setIdentidade]=useState<IdentidadeA1|null>(null),[pronto,setPronto]=useState(false);
  const [local,setLocal]=useState<ReturnType<typeof lerA1Sessao>>(null),[modo,setModo]=useState("consultando"),[tentativa,setTentativa]=useState(0);
  useEffect(()=>{
    let ativo=true;setIdentidade(null);setPronto(false);setLocal(null);setModo("consultando");
    void(async()=>{
      const accessToken=await tokenConfiguracoesClinica();
      const m=await consultarModoA1({data:{accessToken,clinicaId}});
      if(!ativo)return;
      setModo(m.modo);
      if(m.modo==="restrito")return;
      const i=await obterIdentidadeA1({data:{accessToken,clinicaId}});
      if(!ativo)return;
      setIdentidade(i);
      if(m.modo==="local"){const cert=lerA1Sessao(i.userId);setLocal(cert);setPronto(Boolean(cert));return;}
      const status=await consultarCofreA1({data:{accessToken,clinicaId}});
      if(ativo)setPronto(status.cadastrado&&status.valido&&status.assinaturaDisponivel);
    })().catch(()=>{if(ativo)setModo("indisponivel");});
    return()=>{ativo=false;};
  },[clinicaId,tentativa]);
  return <Dialog open onOpenChange={open=>{if(!open)fechar();}}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
    <DialogTitle>Assinar com certificado A1</DialogTitle>
    <DialogDescription>Confira o documento e autorize somente esta assinatura. A senha não é enviada ao servidor.</DialogDescription>
    <ProtegidoPorSenha area="assinar" titulo="Assinatura protegida">{pronto?<EmitirPdfIcp identidade={identidade} clinicaId={clinicaId} pronto documento={documento} envelopeLocal={local?.envelope} somenteA1 onAssinado={aoAssinar}/>:modo==="consultando"?<p role="status">Conferindo certificado…</p>:modo==="local"||modo==="cofre"?<CertificadoIcpBrasil somenteCadastro aoCadastrar={()=>setTentativa(t=>t+1)}/>:<p role="alert">Assinatura ICP-Brasil indisponível neste perfil.</p>}</ProtegidoPorSenha>
  </DialogContent></Dialog>;
}
