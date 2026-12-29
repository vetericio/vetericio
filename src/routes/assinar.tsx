import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_DOCUMENTOS } from "@/lib/demo-alvorada";
import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";

import { useEffect,useState } from "react";
import { usePermissoes } from "@/hooks/usePermissoes";
import { EscolherEmissaoIcp } from "@/components/EscolherEmissaoIcp";
import { CertificadoIcpBrasil } from "@/components/CertificadoIcpBrasil";
import { AssinarDocumento } from "@/components/AssinarDocumento";
import { ProtegidoPorSenha } from "@/components/ProtegidoPorSenha";

export const Route = createFileRoute("/assinar")({
  head: () => ({
    meta: [
      { title: "Assinaturas | Oricse" },
      {
        name: "description",
        content:
          "Gerencie seu certificado A1, assine documentos avulsos e aplique imagem e carimbo.",
      },
      { property: "og:title", content: "Assinaturas | Oricse" },
      {
        property: "og:description",
        content: "Aplique as imagens de assinatura e carimbo do seu perfil a um PDF ou foto.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PaginaAssinar,
});

function PaginaAssinar() {
  const demoAlvorada = useDemoAlvorada();
  const {clinicaId,usuarioId,adminGlobal,pode}=usePermissoes();
  const [pdfA1,setPdfA1]=useState<{nome:string;bytes:Uint8Array}|null>(null);
  useEffect(()=>{setPdfA1(null);},[clinicaId,usuarioId]);
  const podeAssinar=Boolean(clinicaId&&usuarioId&&(adminGlobal||pode("consultorio.receituario")));
  const hash=useLocation({select:location=>location.hash.replace(/^#/, "")});
  const navigate=useNavigate();
  const modo=hash==="icp-brasil-titulo"?"cadastro":hash==="assinar-avulso-a1"?"avulso":"imagem";
  const abrirCadastro=()=>void navigate({to:"/assinar",hash:"icp-brasil-titulo"});
  const abrirAvulso=()=>void navigate({to:"/assinar",hash:"assinar-avulso-a1"});
  const abrirImagem=()=>void navigate({to:"/assinar",hash:""});
  useEffect(()=>{setPdfA1(null);},[modo]);
  if (demoAlvorada) return <p className="mx-auto max-w-xl p-6 text-center">{AVISO_DEMO_DOCUMENTOS}</p>;
  return (
    <ProtegidoPorSenha area="assinar" titulo="Assinaturas">
      <main className="space-y-4">
        <div className="mx-auto max-w-5xl space-y-2">
          <h1 className="text-xl font-semibold">Assinaturas</h1>
          <div role="group" aria-label="Escolher função de assinatura" className="grid gap-2 sm:grid-cols-3">
            {([{id:"cadastro",titulo:"Inserir certificado A1",descricao:"Cadastrar ou trocar seu certificado.",abrir:abrirCadastro},{id:"avulso",titulo:"Assinar documento avulso com A1",descricao:"Selecione um PDF e assine digitalmente.",abrir:abrirAvulso},{id:"imagem",titulo:"Assinar com imagem e carimbo",descricao:"Posicione sua imagem no documento.",abrir:abrirImagem}] as const).map(item=><button key={item.id} type="button" aria-pressed={modo===item.id} onClick={item.abrir} className={"min-h-16 rounded-xl border p-3 text-left "+(modo===item.id?"border-primary bg-primary/10":"bg-card")}><span className="block text-sm font-semibold">{item.titulo}</span><span className="block text-xs text-muted-foreground">{item.descricao}</span></button>)}
          </div>
        </div>
        {modo==="cadastro"?<CertificadoIcpBrasil key="cadastro" somenteCadastro/>:modo==="avulso"?<CertificadoIcpBrasil key="avulso" somenteEmissao aoAbrirCadastro={abrirCadastro}/>:<>
          <h1 className="sr-only">Assinatura e carimbo (imagem)</h1>
          <AssinarDocumento key={clinicaId+":"+usuarioId} aoEscolherA1={podeAssinar?setPdfA1:undefined} />
          {pdfA1&&clinicaId&&podeAssinar&&<EscolherEmissaoIcp documento={pdfA1} clinicaId={clinicaId} fechar={()=>setPdfA1(null)}/>}
        </>}
      </main>
    </ProtegidoPorSenha>
  );
}
