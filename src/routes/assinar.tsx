import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_DOCUMENTOS } from "@/lib/demo-alvorada";
import { createFileRoute, useLocation } from "@tanstack/react-router";

import { ShieldCheck } from "lucide-react";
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
        {icp ? <section aria-labelledby="icp-brasil-titulo" className="mx-auto mb-4 max-w-5xl rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <h1 id="icp-brasil-titulo" className="min-w-0 flex-1 text-base font-semibold">Assinatura ICP-Brasil</h1>
            <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">Em breve</span>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Em preparação: assinatura digital qualificada de documentos PDF com o certificado pessoal e-CPF A1 do profissional.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Certificado digital A1 (.pfx ou .p12)</p>
              <p className="text-xs text-muted-foreground">O recebimento ainda não está liberado. Não envie arquivo nem senha nesta etapa.</p>
            </div>
            <button type="button" disabled className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground disabled:cursor-not-allowed disabled:opacity-70">
              Cadastrar certificado
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Para aplicar imagens de assinatura ou carimbo, use a outra opção do menu Assinaturas.</p>
        </section> : <>
          <h1 className="sr-only">Assinatura e carimbo (imagem)</h1>
          <AssinarDocumento />
        </>}
      </main>
    </ProtegidoPorSenha>
  );
}
