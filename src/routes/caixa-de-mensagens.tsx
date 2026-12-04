import { createFileRoute } from "@tanstack/react-router";
import { MensagensOricse } from "@/components/MensagensOricse";
import { PesquisasNaCaixa } from "@/components/PesquisasOricse";
import { usePermissoes } from "@/hooks/usePermissoes";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/caixa-de-mensagens")({
  validateSearch: (search:Record<string,unknown>):{pesquisa?:string} => ({
    pesquisa:typeof search.pesquisa==="string"&&uuid.test(search.pesquisa)?search.pesquisa:undefined,
  }),
  component: CaixaDeMensagens,
});

function CaixaDeMensagens() {
  const { clinicaId, carregando } = usePermissoes();
  const { pesquisa } = Route.useSearch();
  if (carregando) return <p className="p-6 text-sm" role="status">Carregando caixa de mensagens…</p>;
  return (
    <main className="mx-auto w-full max-w-6xl p-3 sm:p-5">
      <MensagensOricse clinicaId={clinicaId}>
        {clinicaId && <PesquisasNaCaixa key={clinicaId} clinicaId={clinicaId} abrirId={pesquisa}/>}
      </MensagensOricse>
    </main>
  );
}
