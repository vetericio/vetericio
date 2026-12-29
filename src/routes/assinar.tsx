import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_DOCUMENTOS } from "@/lib/demo-alvorada";
import { createFileRoute, useLocation } from "@tanstack/react-router";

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
          "Assinatura ICP-Brasil em preparação e editor de imagens de assinatura e carimbo.",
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
  const icp = useLocation({ select: (location) => location.hash.replace(/^#/, "") === "icp-brasil-titulo" });
  if (demoAlvorada) return <p className="mx-auto max-w-xl p-6 text-center">{AVISO_DEMO_DOCUMENTOS}</p>;
  return (
    <ProtegidoPorSenha area="assinar" titulo={icp ? "Assinatura ICP-Brasil" : "Editor de imagem de assinatura protegido"}>
      <main>
        {icp ? <CertificadoIcpBrasil /> : <>
          <h1 className="sr-only">Assinatura e carimbo (imagem)</h1>
          <AssinarDocumento />
        </>}
      </main>
    </ProtegidoPorSenha>
  );
}
