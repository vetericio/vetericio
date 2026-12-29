import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, FileText, Search } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { abrirRascunhoNavegacao } from "@/lib/rascunhos-navegacao";
import { carregarModelosClinicos, ModelosClinicosAtendimento, type IdentificacaoAvulsa, type ModeloClinico } from "@/components/ModelosClinicosAtendimento";
import { usePermissoes } from "@/hooks/usePermissoes";
import { supabase, supabaseBanco } from "@/integrations/supabase/client";

export const Route = createFileRoute("/documentos-avulsos")({ component: DocumentosAvulsos });

type Paciente = { id: string; nome: string; especie: string | null; tutor_id: string; tutor: string };

type RascunhoIdentificacao = {
  modeloId: string; versao: number; modo: "cadastro" | "manual";
  campos: Record<string,string>;
  paciente?: { id: string; tutorId: string };
};
function memoriaIdentificacao(usuarioId: string, clinicaId: string) {
  return abrirRascunhoNavegacao<RascunhoIdentificacao>({usuarioId, clinicaId, rota: "documentos-avulsos", entidade: "identificacao"});
}
function descartarConteudo(usuarioId: string, clinicaId: string) {
  abrirRascunhoNavegacao({usuarioId, clinicaId, rota: "documentos-avulsos", entidade: "conteudo"})?.descartar();
}

function DocumentosAvulsos() {
  const { usuarioId, clinicaId, carregando, adminGlobal, pode } = usePermissoes();
  if (carregando) return <main className="p-6" role="status">Verificando acesso…</main>;
  if (!(adminGlobal || pode("consultorio.receituario")) || !clinicaId || !usuarioId) {
    return <main className="p-6" role="alert">Você precisa estar em uma clínica com permissão para emitir documentos.</main>;
  }
  return <Emissao key={JSON.stringify([usuarioId,clinicaId])} usuarioId={usuarioId} clinicaId={clinicaId} />;
}

function Emissao({ usuarioId, clinicaId }: { usuarioId: string; clinicaId: string }) {
  const [modelos, setModelos] = useState<ModeloClinico[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [modeloId, setModeloId] = useState("");
  useEffect(() => {
    let ativo = true;
    async function carregar() {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session?.access_token || data.session.user.id !== usuarioId) throw new Error("Sessão expirada.");
        const lista = await carregarModelosClinicos(clinicaId, data.session.access_token);
        if (ativo) {
          setModelos(lista);
          const memoria = memoriaIdentificacao(usuarioId, clinicaId);
          const anterior = memoria?.ler();
          if (anterior && lista.some(m => m.id === anterior.modeloId && m.versao === anterior.versao)) setModeloId(anterior.modeloId);
          else if (anterior) { memoria?.descartar(); descartarConteudo(usuarioId, clinicaId); }
        }
      } catch {
        if (ativo) setErro(true);
      }
    }
    void carregar();
    return () => { ativo = false; };
  }, [usuarioId, clinicaId, tentativa]);
  const modelo = modelos?.find(m => m.id === modeloId);
  return <main className="mx-auto min-h-screen w-full max-w-4xl space-y-5 px-4 pb-28 pt-6 sm:px-6">
    <header className="flex items-start gap-3">
      <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><FileText size={22} aria-hidden="true" /></div>
      <div><h1 className="text-2xl font-bold sm:text-3xl">Documentos avulsos</h1>
        <p className="mt-1 text-sm text-muted-foreground">Escolha o documento. Depois, busque um paciente ou preencha os dados na hora.</p></div>
    </header>
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <label htmlFor="modelo-avulso" className="block text-sm font-semibold">1. Escolha o documento</label>
      <select id="modelo-avulso" disabled={!modelos} value={modeloId}
        onChange={e => {
          if (modeloId && !window.confirm("Trocar de documento? Os campos não salvos serão descartados.")) return;
          memoriaIdentificacao(usuarioId,clinicaId)?.descartar();
          descartarConteudo(usuarioId,clinicaId);
          setModeloId(e.target.value);
        }}
        className="min-h-11 w-full rounded-lg border bg-background px-3 text-sm">
        <option value="">{modelos ? "Selecione um documento" : "Seleção indisponível"}</option>
        {modelos?.map(m => <option key={m.id} value={m.id}>{m.nome}{m.versao ? ` · v${m.versao}` : ""}</option>)}
      </select>
      {erro ? <p role="alert" className="text-sm">Não foi possível carregar os documentos. <button type="button" className="font-semibold underline" onClick={() => { setErro(false); setTentativa(n => n + 1); }}>Tentar novamente</button></p>
        : !modelos && <p role="status" className="text-sm text-muted-foreground">Carregando documentos…</p>}
    </section>
    {modelo && <SelecionarPaciente key={JSON.stringify([modelo.id,modelo.versao])} usuarioId={usuarioId} clinicaId={clinicaId} modelo={modelo}/>}
  </main>;
}

function SelecionarPaciente({ usuarioId, clinicaId, modelo }: { usuarioId: string; clinicaId: string; modelo: ModeloClinico }) {
  const memoria = useRef(memoriaIdentificacao(usuarioId,clinicaId));
  const anterior = useRef(memoria.current?.ler());
  const recuperado = anterior.current?.modeloId === modelo.id && anterior.current?.versao === modelo.versao ? anterior.current : null;
  const [busca, setBusca] = useState("");
  const [animal, setAnimal] = useState<Paciente | null>(null);
  const [restaurandoPaciente, setRestaurandoPaciente] = useState(Boolean(recuperado?.modo === "cadastro" && recuperado.paciente));
  const [falhaRecuperacao, setFalhaRecuperacao] = useState(false);
  const [modo, setModo] = useState<"cadastro" | "manual">(recuperado?.modo ?? "cadastro");
  const [manual, setManual] = useState<IdentificacaoAvulsa | null>(null);
  const [rascunho, setRascunho] = useState<Record<string, string>>(recuperado?.campos ?? {});
  const [lista, setLista] = useState<Paciente[]>([]);
  const [estado, setEstado] = useState<"aguardando" | "carregando" | "ok" | "erro">("aguardando");
  const [tentativa, setTentativa] = useState(0);
  useLayoutEffect(() => {
    if (restaurandoPaciente) return;
    memoria.current?.guardar({ modeloId: modelo.id, versao: modelo.versao, modo, campos: modo === "manual" ? rascunho : {},
      ...(modo === "cadastro" && animal ? { paciente: { id: animal.id, tutorId: animal.tutor_id } } : {}) });
  }, [modelo.id, modelo.versao, modo, rascunho, animal, restaurandoPaciente]);
  useEffect(() => {
    const escolhido = recuperado?.modo === "cadastro" ? recuperado.paciente : undefined;
    if (!escolhido) return;
    const controle = new AbortController();
    void (async () => {
      try {
        // Consultar os registros atuais e confirmar o vínculo. Nunca confie em nomes armazenados.
        const a = await supabaseBanco.from("oricse_animais").select("id,nome,especie,tutor_id")
          .eq("clinica_id",clinicaId).eq("id",escolhido.id).eq("tutor_id",escolhido.tutorId).abortSignal(controle.signal).maybeSingle();
        if (a.error || !a.data || a.data.id !== escolhido.id || a.data.tutor_id !== escolhido.tutorId) throw Error("Paciente indisponível.");
        const t = await supabaseBanco.from("tutores").select("id,nome").eq("clinica_id",clinicaId)
          .eq("id",escolhido.tutorId).abortSignal(controle.signal).maybeSingle();
        if (t.error || !t.data || t.data.id !== escolhido.tutorId) throw Error("Tutor indisponível.");
        if (controle.signal.aborted || !memoria.current?.valido()) return;
        setAnimal({...a.data, tutor_id: t.data.id, tutor: t.data.nome});
      } catch {
        if (!controle.signal.aborted) { descartarConteudo(usuarioId,clinicaId); setFalhaRecuperacao(true); }
      } finally { if (!controle.signal.aborted) setRestaurandoPaciente(false); }
    })();
    return () => controle.abort();
  }, [usuarioId, clinicaId, recuperado]);

  useEffect(() => {
    const termo = busca.trim().replace(/[%_\\]/g, "");
    setLista([]);
    if (modo !== "cadastro" || animal || termo.length < 2) {setEstado("aguardando");return;}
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
  }, [animal, busca, clinicaId, tentativa, modo]);

  if (restaurandoPaciente) return <p role="status" className="rounded-xl border bg-card p-4 text-sm">Conferindo o paciente do rascunho…</p>;
  return <>
    {falhaRecuperacao && <p role="alert" className="rounded-xl border bg-card p-4 text-sm">Não foi possível recuperar o paciente. Busque novamente antes de continuar.</p>}
    {animal || manual ? <>
      <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium"
        onClick={() => {
          if (window.confirm("Voltar aos dados do paciente? Os campos não salvos do documento serão descartados.")) {
            descartarConteudo(usuarioId,clinicaId);
            setAnimal(null); setManual(null);
          }
        }}>
        <ArrowLeft size={16} /> {animal ? "Trocar paciente" : "Voltar aos dados do paciente"}
      </button>
      <ModelosClinicosAtendimento animalId={animal?.id} clinicaId={clinicaId} modeloAvulso={modelo} identificacaoAvulsa={manual ?? undefined} rascunhoAvulsoUsuarioId={usuarioId}/>
    </> : <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-sm font-semibold">2. Identifique o paciente</h2>
      <div role="group" aria-label="Como preencher os dados do paciente" className="flex flex-wrap gap-2">
        {([["cadastro", "Buscar paciente cadastrado"], ["manual", "Preencher na hora"]] as const).map(([valor, rotulo]) =>
          <button type="button" key={valor} aria-pressed={modo === valor}
            onClick={() => { if (modo !== valor) { descartarConteudo(usuarioId,clinicaId); setModo(valor); } }}
            className="min-h-11 rounded-lg border px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary">{rotulo}</button>)}
      </div>
      {modo === "manual" ? <FormularioAvulso modelo={modelo} rascunho={rascunho} atualizarRascunho={setRascunho} onContinuar={setManual}/> : <>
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
        {lista.map(p => <li key={p.id}><button type="button" onClick={() => {setFalhaRecuperacao(false);setAnimal(p);}}
          className="block min-h-12 w-full break-words rounded-lg border bg-background p-3 text-left hover:border-primary">
          <span className="block text-sm font-semibold">{p.nome}</span>
          <span className="block text-xs text-muted-foreground">{p.especie ? p.especie + " · " : ""}Tutor: {p.tutor}</span>
        </button></li>)}
      </ul>}
      </>}
    </section>}
  </>;
}


function FormularioAvulso({ modelo, rascunho, atualizarRascunho, onContinuar }: {
  modelo: ModeloClinico;
  rascunho: Record<string, string>;
  atualizarRascunho: (dados: Record<string, string>) => void;
  onContinuar: (dados: IdentificacaoAvulsa) => void;
}) {
  const exigeEndereco = Boolean(modelo.vacinacao || modelo.tipoTermo);
  const transito = modelo.vacinacao === "transito";
  const [erro, setErro] = useState("");
  const camposEndereco = [
    ["logradouro", "Rua / Avenida"], ["numero", "Número"], ["bairro", "Bairro"],
    ["cidade", "Cidade"], ["uf", "UF"], ["cep", "CEP"],
  ] as const;
  return <form className="space-y-4" onChange={e => {
    const valores = Object.fromEntries(Array.from(new FormData(e.currentTarget), ([campo, valor]) => [campo, String(valor)]));
    atualizarRascunho(valores);
  }} onSubmit={e => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const campo = (nome: string) => String(fd.get(nome) ?? "").trim();
    const nome = campo("paciente"), especie = campo("especie"), tutor = campo("tutor");
    const enderecoCompleto = camposEndereco.every(([chave]) => Boolean(campo(chave)));
    if (!nome || !especie || !tutor || (exigeEndereco && (!campo("cpf") || !enderecoCompleto))) {
      setErro("Preencha os campos obrigatórios de identificação."); return;
    }
    setErro("");
    const endereco = [
      [campo("logradouro"), campo("numero")].filter(Boolean).join(", "),
      campo("bairro"), [campo("cidade"), campo("uf").toUpperCase()].filter(Boolean).join("/"), campo("cep"),
    ].filter(Boolean).join(" · ");
    onContinuar({
      animal: { nome, especie, raca: campo("raca"), sexo: campo("sexo"), peso: campo("peso"),
        idade: "", nascimento: campo("nascimento"), pelagem: campo("pelagem"), castrado: "", microchip: campo("microchip") },
      tutor: { nome: tutor, nascimento: "", telefone: campo("telefone"), cpf: campo("cpf"), endereco, enderecoCompleto },
    });
  }}>
    <p className="text-sm text-muted-foreground">Os dados entram apenas no PDF. Nenhum cadastro será criado.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <CampoAvulso id="paciente" value={rascunho.paciente} label="Nome do paciente" required />
      {transito ? <label className="block text-sm font-medium">Espécie *
        <select name="especie" required defaultValue={rascunho.especie ?? ""} className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3 font-normal">
          <option value="" disabled>Selecione</option><option>Cão</option><option>Gato</option>
        </select>
      </label> : <CampoAvulso id="especie" value={rascunho.especie} label="Espécie" required />}
      <CampoAvulso id="raca" value={rascunho.raca} label="Raça" />
      <CampoAvulso id="sexo" value={rascunho.sexo} label="Sexo" />
      <CampoAvulso id="nascimento" value={rascunho.nascimento} label="Data de nascimento do paciente" type="date" />
      <CampoAvulso id="pelagem" value={rascunho.pelagem} label="Pelagem" />
      <CampoAvulso id="peso" value={rascunho.peso} label="Peso (kg)" inputMode="decimal" />
      <CampoAvulso id="microchip" value={rascunho.microchip} label="Microchip" />
      <CampoAvulso id="tutor" value={rascunho.tutor} label="Nome completo do responsável" required />
      <CampoAvulso id="cpf" value={rascunho.cpf} label="CPF do responsável" inputMode="numeric" required={exigeEndereco} />
      <CampoAvulso id="telefone" value={rascunho.telefone} label="Telefone do responsável" type="tel" />
    </div>
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Endereço do responsável{!exigeEndereco && " (opcional)"}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {camposEndereco.map(([id, label]) => <CampoAvulso key={id} id={id} value={rascunho[id]} label={label} required={exigeEndereco} />)}
      </div>
    </fieldset>
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    <button type="submit" className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Continuar para o documento</button>
  </form>;
}

function CampoAvulso({ id, label, required, type = "text", inputMode, value }: {
  id: string; label: string; required?: boolean; type?: string; inputMode?: "numeric" | "decimal"; value?: string;
}) {
  return <label className="block text-sm font-medium">{label}{required ? " *" : ""}
    <input name={id} defaultValue={value ?? ""} type={type} required={required} inputMode={inputMode} maxLength={id === "uf" ? 2 : 120}
      className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3 font-normal" />
  </label>;
}
