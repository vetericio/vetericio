import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, FileText, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { ModelosClinicosAtendimento } from "@/components/ModelosClinicosAtendimento";
import { usePermissoes } from "@/hooks/usePermissoes";
import { supabaseBanco } from "@/integrations/supabase/client";

export const Route = createFileRoute("/documentos-avulsos")({ component: DocumentosAvulsos });

type Paciente = { id: string; nome: string; especie: string | null; tutor_id: string; tutor: string };

function DocumentosAvulsos() {
  const { clinicaId, carregando, adminGlobal, pode } = usePermissoes();
  if (carregando) return <main className="p-6" role="status">Verificando acesso…</main>;
  if (!(adminGlobal || pode("consultorio.receituario")) || !clinicaId) {
    return <main className="p-6" role="alert">Você precisa estar em uma clínica com permissão para emitir documentos.</main>;
  }
  return <Emissao key={clinicaId} clinicaId={clinicaId} />;
}

function Emissao({ clinicaId }: { clinicaId: string }) {
  const [busca, setBusca] = useState("");
  const [animal, setAnimal] = useState<Paciente | null>(null);
  const [lista, setLista] = useState<Paciente[]>([]);
  const [estado, setEstado] = useState<"aguardando" | "carregando" | "ok" | "erro">("aguardando");
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    const termo = busca.trim().replace(/[%_\\]/g, "");
    setLista([]);
    if (animal || termo.length < 2) {setEstado("aguardando");return;}
    const controle = new AbortController();
    setEstado("carregando");
    const timer = window.setTimeout(async () => {
      try {
        const a = await supabaseBanco.from("oricse_animais").select("id,nome,especie,tutor_id")
          .eq("clinica_id", clinicaId).ilike("nome", `%${termo}%`).order("nome").limit(30).abortSignal(controle.signal);
        if (a.error) throw a.error;
        const comTutor = (a.data ?? []).filter(p => Boolean(p.tutor_id));
        const ids = [...new Set(comTutor.map(p => p.tutor_id))];
        const tutores = ids.length ? await supabaseBanco.from("tutores").select("id,nome").eq("clinica_id", clinicaId)
          .in("id", ids).abortSignal(controle.signal) : {data: [], error: null};
        if (tutores.error) throw tutores.error;
        if (controle.signal.aborted) return;
        const nomes = new Map<string, string>();
        for (const t of tutores.data ?? []) nomes.set(t.id, t.nome);
        setLista(comTutor.flatMap(p => {
          const tutor = p.tutor_id ? nomes.get(p.tutor_id) : undefined;
          return tutor && p.tutor_id ? [{ ...p, tutor, tutor_id: p.tutor_id }] : [];
        }));
        setEstado("ok");
      } catch {
        if (!controle.signal.aborted) setEstado("erro");
      }
    }, 300);
    return () => {window.clearTimeout(timer);controle.abort();};
  }, [animal, busca, clinicaId, tentativa]);

  return <main className="mx-auto min-h-screen w-full max-w-4xl space-y-5 px-4 pb-28 pt-6 sm:px-6">
    <header className="flex items-start gap-3">
      <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><FileText size={22} aria-hidden="true" /></div>
      <div><h1 className="text-2xl font-bold sm:text-3xl">Documentos avulsos</h1>
        <p className="mt-1 text-sm text-muted-foreground">Emita documentos sem abrir uma consulta. Escolha o animal e depois o modelo.</p></div>
    </header>
    {animal ? <>
      <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium"
        onClick={() => {if (window.confirm("Trocar de animal? Os campos não salvos deste documento serão descartados.")) setAnimal(null);}}>
        <ArrowLeft size={16} /> Trocar animal
      </button>
      <ModelosClinicosAtendimento key={animal.id} animalId={animal.id} clinicaId={clinicaId}/>
    </> : <section className="space-y-3 rounded-xl border bg-card p-4">
      <label htmlFor="busca-animal-documento" className="block text-sm font-semibold">Buscar pelo nome do animal</label>
      <div className="flex items-center gap-2 rounded-lg border bg-background px-3">
        <Search size={17} aria-hidden="true" className="shrink-0 text-muted-foreground"/>
        <input id="busca-animal-documento" autoComplete="off" maxLength={80} value={busca} onChange={e => {
          setLista([]);setEstado("aguardando");setBusca(e.target.value);
        }} className="min-h-11 w-full bg-transparent text-sm" placeholder="Digite pelo menos 2 letras"/>
      </div>
      {estado === "carregando" && <p role="status" className="text-sm text-muted-foreground">Buscando na clínica…</p>}
      {estado === "erro" && <div role="alert" className="text-sm">Não foi possível buscar os animais. <button type="button" className="font-semibold underline" onClick={() => setTentativa(n => n + 1)}>Tentar novamente</button></div>}
      {estado === "ok" && !lista.length && <p role="status" className="text-sm text-muted-foreground">Nenhum animal com tutor cadastrado foi encontrado.</p>}
      {lista.length > 0 && <ul className="grid gap-2 sm:grid-cols-2">
        {lista.map(p => <li key={p.id}><button type="button" onClick={() => setAnimal(p)}
          className="block min-h-12 w-full break-words rounded-lg border bg-background p-3 text-left hover:border-primary">
          <span className="block text-sm font-semibold">{p.nome}</span>
          <span className="block text-xs text-muted-foreground">{p.especie ? p.especie + " · " : ""}Tutor: {p.tutor}</span>
        </button></li>)}
      </ul>}
    </section>}
  </main>;
}
