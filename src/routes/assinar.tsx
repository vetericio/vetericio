import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_DOCUMENTOS } from "@/lib/demo-alvorada";
import { createFileRoute } from "@tanstack/react-router";

import { ShieldCheck } from "lucide-react";
import { AssinarDocumento } from "@/components/AssinarDocumento";
import { ProtegidoPorSenha } from "@/components/ProtegidoPorSenha";

export const Route = createFileRoute("/assinar")({
  head: () => ({
    meta: [
      { title: "Aplicar imagem de assinatura ou carimbo — Oricse" },
      {
        name: "description",
        content:
          "Insira uma imagem de assinatura ou carimbo em um PDF ou foto. Este editor não realiza assinatura digital.",
      },
      { property: "og:title", content: "Aplicar imagem de assinatura ou carimbo — Oricse" },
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
  if (demoAlvorada) return <p className="mx-auto max-w-xl p-6 text-center">{AVISO_DEMO_DOCUMENTOS}</p>;
  return (
    <ProtegidoPorSenha area="assinar" titulo="Editor de imagem de assinatura protegido">
      <main>
        <h1 className="sr-only">Aplicar imagem de assinatura ou carimbo</h1>
        <section aria-labelledby="icp-brasil-titulo" className="mx-auto mb-4 max-w-5xl rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <h2 id="icp-brasil-titulo" className="min-w-0 flex-1 text-base font-semibold">Assinatura ICP-Brasil</h2>
            <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">Em breve</span>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Em preparação: assinatura digital qualificada de receita, atestado e laudo em PDF com o certificado pessoal e-CPF A1 do profissional, com aval do titular em cada assinatura.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Certificado digital A1 (.pfx ou .p12)</p>
              <p className="text-xs text-muted-foreground">O cadastro ainda não está ativado e o recebimento não está liberado. Quando ativar, o arquivo do certificado ficará cifrado e a senha será só do titular, sem compartilhamento com a clínica. Não envie arquivo nem senha nesta etapa.</p>
            </div>
            <button type="button" disabled className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground disabled:cursor-not-allowed disabled:opacity-70">
              Cadastrar certificado
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">O editor abaixo aplica imagens e carimbos e não realiza assinaturas digitais.</p>
        </section>
        <AssinarDocumento />
      </main>
    </ProtegidoPorSenha>
  );
}
