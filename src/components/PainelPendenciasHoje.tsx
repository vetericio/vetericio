import { Link } from "@tanstack/react-router";
import { ArrowUpRight, CalendarClock, ClipboardList, ReceiptText } from "lucide-react";
import { usePendenciasHoje } from "@/hooks/usePendenciasHoje";
import { CRM_EM_PREPARACAO } from "@/lib/navegacao";

export function PainelPendenciasHoje({ clinicaId, usuarioId, pode }: {
  clinicaId: string;
  usuarioId: string;
  pode: (permissao: string) => boolean;
}) {
  const temFila = pode("recepcao.agenda") || pode("consultorio.atendimentos");
  const temComandas = pode("caixa.comandas");
  const temRetornos = !CRM_EM_PREPARACAO && ["crm.visualizar", "crm.enviar", "crm.gerenciar"].some(pode);
  const perfil = JSON.stringify([temFila, temComandas, temRetornos]);
  const { estado, dados } = usePendenciasHoje(
    clinicaId, usuarioId, temFila || temComandas || temRetornos, perfil,
  );
  const fila = temFila ? dados?.fila ?? null : null;
  const comandas = temComandas ? dados?.comandas ?? null : null;
  const retornos = temRetornos ? dados?.retornos ?? null : null;
  const temAcesso = [fila, comandas, retornos].some(c => c !== null);
  const temPendencia = [fila, comandas, retornos].some(c => c !== null && c > 0);
  if (estado === "sem-acesso" || (estado === "pronto" && !temAcesso)) return null;

  const card = "flex min-h-16 min-w-0 items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-semibold shadow-sm transition hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
  const detalhe = (total: number, singular: string, plural: string) => (
    <>
      <span className="min-w-0 flex-1 break-words"><strong className="tabular-nums">{total}</strong>{" "}{total === 1 ? singular : plural}</span>
      <ArrowUpRight aria-hidden="true" size={16} className="shrink-0" />
    </>
  );

  return (
    <section aria-labelledby="pendencias-hoje-titulo" className="mt-6 rounded-2xl border bg-muted/20 p-3 sm:p-4">
      <h2 id="pendencias-hoje-titulo" className="mb-2 font-display text-base font-semibold">Pendências de hoje</h2>
      {estado === "carregando" && <p role="status" className="text-sm text-muted-foreground">Verificando pendências…</p>}
      {estado === "erro" && <p role="status" className="text-sm text-muted-foreground">Não foi possível verificar as pendências agora.</p>}
      {estado === "pronto" && !temPendencia && (
        <p className="text-sm text-muted-foreground">Nenhuma pendência de hoje nas áreas que você pode acessar.</p>
      )}
      {temPendencia && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {fila !== null && fila > 0 && (
            <Link to="/fila-espera" search={{ pendencia: "sem-responsavel-hoje" }} className={card}>
              <ClipboardList aria-hidden="true" size={18} className="shrink-0 text-primary" />
              {detalhe(fila, "pet chamado sem responsável", "pets chamados sem responsável")}
            </Link>
          )}
          {comandas !== null && comandas > 0 && (
            <Link to="/comandas" search={{ pendencia: "conferir-hoje" }} className={card}>
              <ReceiptText aria-hidden="true" size={18} className="shrink-0 text-primary" />
              {detalhe(comandas, "comanda a conferir", "comandas a conferir")}
            </Link>
          )}
          {retornos !== null && retornos > 0 && (
            <Link to="/crm" search={{ secao: "retornos", pendencia: "confirmar-hoje" }} className={card}>
              <CalendarClock aria-hidden="true" size={18} className="shrink-0 text-primary" />
              {detalhe(retornos, "retorno a confirmar", "retornos a confirmar")}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
