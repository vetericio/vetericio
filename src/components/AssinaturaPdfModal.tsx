import { AssinarDocumento } from "@/components/AssinarDocumento";
import { EscolherEmissaoIcp } from "@/components/EscolherEmissaoIcp";
import { ProtegidoPorSenha } from "@/components/ProtegidoPorSenha";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { usePermissoes } from "@/hooks/usePermissoes";

export type EscolhaAssinaturaPdf = { modo: "imagem" | "a1"; documento: { nome: string; bytes: Uint8Array }; clinicaId: string; usuarioId: string };
export function AssinaturaPdfModal({ escolha, fechar }: { escolha: EscolhaAssinaturaPdf; fechar: () => void }) {
  const { clinicaId, usuarioId, adminGlobal, pode } = usePermissoes();
  if (clinicaId !== escolha.clinicaId || usuarioId !== escolha.usuarioId || !(adminGlobal || pode("consultorio.receituario"))) return null;
  if (escolha.modo === "a1") return <EscolherEmissaoIcp documento={escolha.documento} clinicaId={clinicaId} fechar={fechar}/>;
  return <Dialog open onOpenChange={open=>{if(!open)fechar();}}><DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
    <DialogTitle>Assinar com imagem</DialogTitle><DialogDescription>Posicione sua assinatura e carimbo. A imagem não é uma assinatura digital ICP-Brasil.</DialogDescription>
    <ProtegidoPorSenha area="assinar" titulo="Assinatura protegida"><AssinarDocumento documentoInicial={escolha.documento}/></ProtegidoPorSenha>
  </DialogContent></Dialog>;
}
