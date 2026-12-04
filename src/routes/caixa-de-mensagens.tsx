import { createFileRoute, Link } from "@tanstack/react-router";
import { MensagensOricse } from "@/components/MensagensOricse";
import { PesquisasNaCaixa } from "@/components/PesquisasOricse";
import { usePermissoes } from "@/hooks/usePermissoes";
import { useTenantContext } from "@/lib/tenant-context";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/caixa-de-mensagens")({
  validateSearch: (search:Record<string,unknown>):{pesquisa?:string} => ({
    pesquisa:typeof search.pesquisa==="string"&&uuid.test(search.pesquisa)?search.pesquisa:undefined,
  }),
  component: CaixaDeMensagens,
});

function CaixaDeMensagens() {
  const { portal, loading } = useTenantContext();
  const { carregando, adminGlobal, clinicaId, clinicaNome, usuarioId, recarregar } = usePermissoes();
  const { pesquisa } = Route.useSearch();
  if (loading || carregando) return <p className="p-6 text-sm" role="status">Carregando caixa de mensagens…</p>;
  return (
    <main className="mx-auto w-full max-w-6xl p-3 sm:p-5">
      {adminGlobal ? (
        <Link className="inline-flex rounded-xl border px-4 py-3 font-semibold" to="/admin" search={{comunicacao:"mensagens"}}>
          Abrir Caixa de mensagens do Admin Geral
        </Link>
      ) : usuarioId && clinicaId && (!portal || portal.clinica_id === clinicaId) ? (
        <MensagensOricse key={usuarioId + ":" + clinicaId} clinicaId={clinicaId}>
          <p className="rounded-xl border bg-card px-4 py-3 text-sm">
            Clínica vinculada: <strong>{clinicaNome || "sua clínica"}</strong>
          </p>
          <PesquisasNaCaixa clinicaId={clinicaId} abrirId={pesquisa}/>
        </MensagensOricse>
      ) : (
        <div className="space-y-2 rounded-2xl border p-5 text-sm" role="alert">
          <p>{portal && clinicaId && portal.clinica_id !== clinicaId
            ? "Este endereço não corresponde à clínica da sua sessão."
            : "Não consegui identificar a clínica da sua sessão. Confirme se a sua conta tem um vínculo ativo."}</p>
          <button type="button" className="rounded-xl border px-3 py-2 font-semibold" onClick={()=>void recarregar()}>Tentar novamente</button>
        </div>
      )}
    </main>
  );
}
