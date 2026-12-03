import { CreditosOricse } from "@/components/CreditosOricse";
import { VERSAO } from "@/lib/versao";

/**
 * Créditos institucionais oficiais da plataforma.
 * Reutilizado por todas as rotas: site comercial, sites das clínicas,
 * Portal do Tutor, páginas administrativas e módulos internos.
 */
export function PortalFooter() {
  const anoAtual = new Date().getFullYear();
  return (
    <footer className="mx-auto w-full px-4 py-4 text-center text-xs leading-relaxed text-muted-foreground" aria-label="Créditos e informações institucionais da ORICSE">
      <CreditosOricse />
      <p className="mt-1 text-[10px]">© {anoAtual} · Versão {VERSAO}</p>
    </footer>
  );
}
