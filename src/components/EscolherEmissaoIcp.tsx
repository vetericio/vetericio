import { useEffect,useState } from "react";
import { Dialog,DialogContent,DialogDescription,DialogTitle } from "@/components/ui/dialog";
import { EmitirPdfIcp } from "@/components/EmitirPdfIcp";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import { obterIdentidadeA1,consultarCofreA1 } from "@/lib/documento-clinico.functions";
import type { IdentidadeA1 } from "@/lib/icp-brasil-local";
type Documento={bytes:Uint8Array;nome:string};
export function EscolherEmissaoIcp({documento,clinicaId,fechar}:{documento:Documento;clinicaId:string;fechar:()=>void}){
  const [identidade,setIdentidade]=useState<IdentidadeA1|null>(null),[pronto,setPronto]=useState(false);
  useEffect(()=>{
    let ativo=true;
    void(async()=>{
      const accessToken=await tokenConfiguracoesClinica();
      const [i,status]=await Promise.all([obterIdentidadeA1({data:{accessToken,clinicaId}}),consultarCofreA1({data:{accessToken,clinicaId}})]);
      if(ativo){setIdentidade(i);setPronto(status.cadastrado&&status.assinaturaDisponivel);}
    })().catch(()=>{});
    return()=>{ativo=false;};
  },[clinicaId]);
  return <Dialog open onOpenChange={open=>{if(!open)fechar();}}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
    <DialogTitle>Escolher modo de emissão</DialogTitle>
    <DialogDescription>Confira o PDF. Sem assinatura, o documento permanece um rascunho. A assinatura do profissional não substitui consentimento do responsável.</DialogDescription>
    <EmitirPdfIcp identidade={identidade} clinicaId={clinicaId} pronto={pronto} documento={documento}/>
    {!pronto&&<a href="/assinar#icp-brasil-titulo" className="text-sm font-semibold text-primary underline" target="_blank" rel="noreferrer">Gerenciar certificado A1</a>}
  </DialogContent></Dialog>;
}
