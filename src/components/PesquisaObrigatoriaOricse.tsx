import { useState } from "react";
import { CircleAlert, ClipboardList, LockKeyhole } from "lucide-react";
import { PesquisasNaCaixa } from "@/components/PesquisasOricse";
import type { Pesquisa, RespostasPesquisa } from "@/lib/oricse-pesquisas-ui";

export function PesquisaObrigatoriaOricse({ pesquisa, enviar, aoLiberar, sair }: {
  pesquisa: Pesquisa & { clinica_id: string };
  enviar?: (respostas: RespostasPesquisa) => Promise<string>;
  aoLiberar: () => void | Promise<void>;
  sair: () => void;
}) {
  const [aberta, setAberta] = useState(false);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-8 text-foreground">
      <div className="w-full max-w-lg">
        <img src="/oricse-logo-full.svg" alt="ORICSE" width="135" className="mx-auto mb-7" />
        {aberta ? (
          <>
            <p className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-950">
              <LockKeyhole size={17} aria-hidden="true" /> Envie suas respostas para liberar o acesso.
            </p>
            <PesquisasNaCaixa clinicaId={pesquisa.clinica_id} abrirId={pesquisa.id} obrigatoria={pesquisa}
              enviarObrigatoria={enviar} aoResponderObrigatoria={aoLiberar} />
          </>
        ) : (
          <section aria-labelledby="pesquisa-obrigatoria-titulo" className="rounded-3xl border bg-card p-6 text-center text-card-foreground shadow-sm sm:p-9">
            <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-amber-100 text-amber-800">
              <CircleAlert size={29} aria-hidden="true" />
            </div>
            <h1 id="pesquisa-obrigatoria-titulo" className="text-2xl font-bold">Atenção</h1>
            <p className="mt-3 text-base text-muted-foreground">Você precisa responder a pesquisa para ter acesso ao sistema.</p>
            <button type="button" onClick={() => setAberta(true)}
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4">
              <ClipboardList size={18} aria-hidden="true" /> Responder pesquisa
            </button>
          </section>
        )}
        <div className="mt-4 text-center">
          <button type="button" onClick={sair} className="min-h-11 px-4 text-sm text-muted-foreground underline underline-offset-4">Sair da conta</button>
        </div>
      </div>
    </main>
  );
}
