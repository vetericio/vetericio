import { AlertCircle } from "lucide-react";
import type { SugestoesTutor, TutorPossivel } from "@/lib/sugestoes-tutor";

export function RevisarTutorPossivel({
  resultado,
  continuar,
  escolher,
  voltar,
  antesDoFormulario = false,
}: {
  resultado: SugestoesTutor;
  continuar: () => void;
  escolher: (tutor: TutorPossivel) => void;
  voltar: () => void;
  antesDoFormulario?: boolean;
}) {
  return (
    <section
      aria-label="Conferir cadastros parecidos"
      className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 sm:p-4"
    >
      <h3 className="flex items-start gap-2 text-sm font-bold">
        <AlertCircle className="mt-0.5 shrink-0" size={16} aria-hidden="true" />
        {resultado.candidatos.length
          ? "Encontramos cadastros parecidos"
          : "Não foi possível concluir a conferência"}
      </h3>
      <p className="mt-1 text-xs">
        {resultado.candidatos.length
          ? "Compare o nome e os pets antes de escolher. Pessoas diferentes podem ter o mesmo telefone."
          : "Você pode voltar para tentar novamente ou continuar sem a conferência."}
      </p>
      {resultado.buscaIncompleta && resultado.candidatos.length > 0 && (
        <p className="mt-1 text-xs">
          Parte da busca ficou indisponível. Pode haver outros cadastros.
        </p>
      )}
      {resultado.candidatos.length > 0 && (
        <ul className="mt-3 space-y-2">
          {resultado.candidatos.map((tutor) => (
            <li key={tutor.id}>
              <button
                onClick={() => escolher(tutor)}
                type="button"
                aria-label={`Usar cadastro de ${tutor.nome}${tutor.codigo ? ` (${tutor.codigo})` : ""}${tutor.pets.length ? `, pets: ${tutor.pets.map((p) => p.nome).join(", ")}` : ""}`}
                className="min-h-11 w-full break-words rounded-lg border border-amber-200 bg-white px-3 py-2 text-left text-xs hover:border-amber-700"
              >
                <strong className="text-sm">{tutor.nome}</strong>
                {tutor.codigo && <span className="ml-2">{tutor.codigo}</span>}
                <span className="block">
                  {tutor.pets.length
                    ? `Pets: ${tutor.pets.map((pet) => pet.nome).join(", ")}`
                    : "Nenhum pet nesta busca"}
                </span>
                {(tutor.telefoneEmComum || tutor.telefoneDaBusca || tutor.nomeParecido) && (
                  <span className="mt-1 block font-medium">
                    {[
                      tutor.telefoneEmComum
                        ? "Telefone em comum"
                        : tutor.telefoneDaBusca
                          ? "Encontrado na busca pelo telefone"
                          : "",
                      tutor.nomeParecido ? "Nome parecido" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={voltar}
          className="min-h-10 rounded-lg border border-amber-800 bg-white px-3 text-xs font-semibold"
        >
          Voltar e conferir
        </button>
        <button
          type="button"
          onClick={continuar}
          className="min-h-10 rounded-lg border border-amber-800 bg-white px-3 text-xs font-semibold"
        >
          {antesDoFormulario ? "Continuar para novo cadastro" : "Cadastrar outro responsável pelo animal mesmo assim"}
        </button>
      </div>
    </section>
  );
}
