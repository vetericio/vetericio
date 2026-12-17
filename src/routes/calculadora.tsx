import { useId, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, ArrowRight, ArrowUpRight, ChevronDown, Droplet, Droplets, HeartPulse, ShieldCheck } from "lucide-react";
import { RodapeInstitucional } from "@/components/RodapeInstitucional";
import { calcularPublico, type CalculoPublico, type Ferramenta, type Registros } from "@/lib/calculadoras-publicas";

const canonical = "https://oricse.com.br/calculadora";
const titulo = "Calculadoras veterinárias gratuitas | ORICSE";
const descricao = "Ferramentas de cálculo veterinário para manutenção de fluidos, estimativa de volume de sangue total e conversão de norepinefrina. Acesso sem login.";
export const Route = createFileRoute("/calculadora")({
  head: () => ({
    meta: [{title:titulo},{name:"description",content:descricao},{property:"og:title",content:titulo},
      {property:"og:description",content:descricao},{property:"og:url",content:canonical},{property:"og:type",content:"website"}],
    links:[{rel:"canonical",href:canonical}],
  }),
  component: CalculadorasPublicas,
});

const ferramentas = [
  {id:"fluidos", titulo:"Taxa de infusão", subtitulo:"Manutenção de fluidos", Icon:Droplets,
    resumo:"Estime o volume diário de manutenção em cães e gatos adultos.",
    limite:"Não calcula bolus, déficit de desidratação ou perdas em curso. Ajuste a estimativa ao paciente e à ingestão de outras fontes de líquido.",
    ref:"AAHA · Fluidoterapia 2024, tabela 9", href:"https://www.aaha.org/resources/2024-aaha-fluid-therapy-guidelines-for-dogs-and-cats/section-3-fluids-for-replacement-and-maintenance/"},
  {id:"transfusao", titulo:"Transfusão sanguínea", subtitulo:"Sangue total", Icon:Droplet,
    resumo:"Estime o volume de sangue total a partir dos hematócritos do receptor e da bolsa.",
    limite:"Não se aplica a concentrado de hemácias. Não define indicação ou velocidade. Confira tipagem, compatibilidade e protocolo de monitorização.",
    ref:"ISFM · Diretriz de transfusão felina", href:"https://pmc.ncbi.nlm.nih.gov/articles/PMC10741281/"},
  {id:"norep", titulo:"Norepinefrina (NOREP)", subtitulo:"Conversão de dose e taxa", Icon:Activity,
    resumo:"Converta uma dose já prescrita em taxa de infusão ou faça a conta inversa.",
    limite:"Use apenas se a concentração final conferida for 40 mcg/mL de norepinefrina. Não use a concentração da ampola no lugar da solução final.",
    ref:"DailyMed · Rotulagem e apresentações", href:"https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=e375a0b9-4d26-4749-bbc3-43d63a7cf65a"},
] as const;

const base = "min-h-12 w-full rounded-xl border border-[#d9c7c9] bg-white px-3 py-2 text-base text-[#3a1722] outline-none focus-visible:border-[#7a324b] focus-visible:ring-2 focus-visible:ring-[#7a324b]/30";
const numero = new Intl.NumberFormat("pt-BR",{maximumFractionDigits:6,maximumSignificantDigits:7});
const estimativa = new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1});

function Campo({id,titulo,ajuda,erro,children}: {id:string;titulo:string;ajuda:string;erro?:string;children:ReactNode}) {
  return <div className="space-y-1.5">
    <label htmlFor={id} className="block text-sm font-bold">{titulo}</label>
    <p id={id+"-ajuda"} className="text-sm leading-5 text-[#705663]">{ajuda}</p>
    {children}
    {erro && <p id={id+"-erro"} role="alert" className="text-sm font-semibold text-[#872440]">{erro}</p>}
  </div>;
}

function Painel({f}:{f:(typeof ferramentas)[number]}) {
  const prefix = useId();
  const [dados,setDados] = useState<Registros>({});
  const [result,setResult] = useState<CalculoPublico|null>(null);
  function preencher(nome:string,valor:string) {
    setDados(d => nome==="modo" ? {...d,modo:valor,valor:""} : {...d,[nome]:valor});
    setResult(null);
  }
  const erroEm=(nome:string)=>result && !result.ok && result.campo===nome ? result.mensagem : undefined;
  const attrs = (nome:string) => ({
    id:prefix+"-"+nome, value:dados[nome]??"",
    "aria-describedby":prefix+"-"+nome+"-ajuda"+(erroEm(nome)?" "+prefix+"-"+nome+"-erro":""),
    "aria-invalid":Boolean(erroEm(nome)),
  });
  function campoNumero(nome:string,titulo:string,ajuda:string,exemplo?:string) {
    return <Campo id={prefix+"-"+nome} titulo={titulo} ajuda={ajuda} erro={erroEm(nome)}>
      <input {...attrs(nome)} className={base} inputMode="decimal" maxLength={14} placeholder={exemplo} autoComplete="off"
        onChange={e=>preencher(nome,e.target.value)}/>
    </Campo>;
  }
  function calcular(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const outcome=calcularPublico(f.id,dados);
    setResult(outcome);
    if(!outcome.ok) document.getElementById(prefix+"-"+outcome.campo)?.focus();
  }

  return <section id={f.id} aria-labelledby={f.id+"-titulo"} className="scroll-mt-6 overflow-hidden rounded-3xl border border-[#eadbdd] bg-white shadow-[0_12px_40px_#4a182608]">
    <div className="flex items-start gap-4 border-b border-[#f0e3df] p-5 sm:p-7">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#f6e8ec] text-[#723047]"><f.Icon size={23} aria-hidden="true"/></span>
      <div><h2 id={f.id+"-titulo"} className="text-xl font-bold text-[#491b2b] sm:text-2xl">{f.titulo}</h2><p className="mt-1 text-sm leading-6 text-[#705663]">{f.resumo}</p></div>
    </div>
    <form onSubmit={calcular} autoComplete="off" noValidate className="grid gap-6 p-5 sm:p-7 md:grid-cols-[1fr_0.8fr] md:gap-8">
      <div className="min-w-0 space-y-4">
        {f.id!=="norep" && <Campo id={prefix+"-especie"} titulo="Espécie" ajuda={f.id==="transfusao"?"Escolha a espécie do animal que vai receber a transfusão.":"Escolha a espécie do paciente adulto. A fórmula muda entre cães e gatos."} erro={erroEm("especie")}>
          <select {...attrs("especie")} onChange={e=>preencher("especie",e.target.value)} className={base}>
            <option value="">Selecione</option><option value="Cachorro">Cão</option><option value="Gato">Gato</option>
          </select>
        </Campo>}
        {campoNumero("peso",f.id==="transfusao"?"Peso do receptor (kg)":"Peso do paciente (kg)","Use o peso atual em quilogramas. Ex.: digite 12,5 para 12,5 kg.","Ex.: 12,5")}
        {f.id==="transfusao" && <>
          {campoNumero("vgAtual","Hematócrito do receptor (%)","Use o resultado atual do animal que vai receber o sangue. Se o laudo mostra 14%, digite 14.","Ex.: 14")}
          {campoNumero("vgUnidade","Hematócrito da bolsa (%)","Use o valor medido na unidade de sangue total a transfundir, não o hematócrito de um exame antigo do doador.","Em %, sem o sinal")}
          {campoNumero("vgAlvo","Hematócrito-alvo (%)","Digite a meta definida pelo médico-veterinário. Não há um alvo padrão sugerido aqui.","Em %, sem o sinal")}
        </>}
        {f.id==="norep" && <>
          <Campo id={prefix+"-modo"} titulo="O que você já tem?" ajuda="Escolha o dado conhecido: a dose da prescrição ou a taxa da bomba." erro={erroEm("modo")}>
            <select {...attrs("modo")} onChange={e=>preencher("modo",e.target.value)} className={base}>
              <option value="">Selecione</option><option value="dose">Dose prescrita → calcular taxa</option><option value="taxa">Taxa de infusão → converter para dose</option>
            </select>
          </Campo>
          {dados.modo && (dados.modo==="dose"
            ? campoNumero("valor","Dose prescrita (mcg/kg/min)","Informe o valor da prescrição em microgramas por kg por minuto. Confira se não está em mg.")
            : campoNumero("valor","Taxa de infusão (mL/h)","Digite a taxa em mililitros por hora. Não use gotas por minuto."))}
          <div className="rounded-xl border border-[#ead7dd] bg-[#fcf4f6] p-3">
            <label className="flex items-start gap-2.5 text-sm font-semibold leading-5" htmlFor={prefix+"-confirmacao"}>
              <input id={prefix+"-confirmacao"} className="mt-0.5 size-5 shrink-0 accent-[#6d2940]" type="checkbox"
                checked={dados.confirmacao==="sim"} aria-describedby={prefix+"-confirmacao-ajuda"+(erroEm("confirmacao")?" "+prefix+"-confirmacao-erro":"")}
                aria-invalid={Boolean(erroEm("confirmacao"))} onChange={e=>preencher("confirmacao",e.target.checked?"sim":"")}/>
              Confirmei que a solução final contém 40 mcg/mL de norepinefrina.
            </label>
            <p id={prefix+"-confirmacao-ajuda"} className="mt-2 text-sm text-[#705663]">Confira o rótulo da solução final, não o rótulo da ampola. Para outra concentração, não use esta conversão.</p>
            {erroEm("confirmacao") && <p id={prefix+"-confirmacao-erro"} role="alert" className="mt-2 text-sm font-semibold text-[#872440]">{erroEm("confirmacao")}</p>}
          </div>
        </>}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#552033] px-5 text-sm font-bold text-white hover:bg-[#68263c]">
            Calcular <ArrowRight size={16} aria-hidden="true"/>
          </button>
          <button type="button" onClick={()=>{setDados({});setResult(null);}} className="min-h-12 rounded-xl border border-[#e2d1d3] px-4 text-sm font-bold text-[#592237] hover:bg-[#fff5f7]">Limpar</button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div role="status" aria-live="polite" aria-atomic="true" className="min-h-32 rounded-2xl bg-[#f7eeed] p-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-[.13em] text-[#783c50]">Resultado</p>
          {result?.ok
            ? <><p className="text-sm font-semibold">{result.rotulo}</p><p className="my-2 break-words text-3xl font-bold tabular-nums text-[#4a192c]">
              {(f.id==="norep"?numero:estimativa).format(result.valor)} <span className="text-base">{result.unidade}</span></p>
              <p className="text-sm leading-5 text-[#6b5060]">{result.detalhe}</p></>
            : <p className="text-sm leading-6 text-[#6b5060]">Preencha os campos e clique em Calcular. O resultado aparece aqui.</p>}
        </div>
        <p className="text-sm leading-6 text-[#705663]">{f.limite}</p>
        <a className="inline-flex min-h-9 items-center gap-1 self-start text-sm font-semibold text-[#672940] underline underline-offset-4"
          href={f.href} target="_blank" rel="noreferrer">{f.ref} <ArrowUpRight size={14} aria-hidden="true"/></a>
      </div>
    </form>
  </section>;
}

function CalculadorasPublicas() {
  return <div className="min-h-screen bg-[#fbf7f3] text-[#3f1d28]">
    <header className="border-b border-[#ece0da] bg-[#fbf7f3]">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <a href="https://oricse.com.br/" aria-label="Página inicial do ORICSE"
          className="flex min-h-11 shrink-0 items-center gap-2 font-bold tracking-wide sm:text-lg">
          <img src="/oricse-logo-oryx.svg" width="38" height="38" alt="" className="rounded-lg"/> ORICSE
        </a>
        <nav aria-label="ORICSE" className="flex items-center gap-4">
          <Link to="/planos" className="hidden min-h-11 items-center text-sm font-bold sm:inline-flex">Planos</Link>
          <Link to="/demonstracao" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#4a1826] px-4 text-sm font-bold text-white hover:bg-[#68263c]">
            Ver demonstração <ArrowUpRight size={15} aria-hidden="true" className="hidden sm:block"/>
          </Link>
        </nav>
      </div>
    </header>
    <main id="conteudo" className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
      <div className="relative isolate my-5 overflow-hidden rounded-[1.65rem] bg-[#4a1826] px-6 py-9 text-[#fff9f2] sm:my-7 sm:rounded-[2rem] sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_94%_18%,#874c5f_0%,transparent_52%)]"/>
        <HeartPulse className="pointer-events-none absolute -right-2 top-6 -z-10 hidden size-52 rotate-[-12deg] text-white/10 sm:block" strokeWidth={1} aria-hidden="true"/>
        <p className="mb-3 text-xs font-bold uppercase tracking-[.16em] text-[#f6d6dc]">Ferramentas ORICSE · Sem login</p>
        <h1 className="max-w-xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Calculadoras veterinárias</h1>
        <p className="mt-4 max-w-lg text-base leading-7 text-[#ffedf0]">Três ferramentas para o dia a dia da clínica. Os campos explicam o que preencher e os cálculos são feitos no seu navegador.</p>
      </div>
      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-[#e7d5d9] bg-[#f9eff0] p-4 text-sm leading-6 text-[#5c3444]">
        <ShieldCheck size={21} aria-hidden="true" className="mt-0.5 shrink-0 text-[#74324b]"/>
        <p><strong>Apoio para profissionais de medicina veterinária.</strong> Não substitui a avaliação do paciente, a prescrição nem a monitorização. Não use para tratar seu animal em casa.</p>
      </div>
      <nav aria-label="Escolha uma calculadora" className="mb-6 grid gap-2 sm:grid-cols-3 sm:gap-3">
        {ferramentas.map(f=><a href={"#"+f.id} key={f.id}
          className="flex min-h-[72px] items-center justify-between gap-3 rounded-2xl border border-[#e9dadd] bg-white p-3.5 hover:border-[#a97687] hover:bg-[#fff9f9] sm:p-4">
          <span className="flex min-w-0 items-center gap-3"><f.Icon size={20} className="shrink-0 text-[#78344d]" aria-hidden="true"/>
            <span><span className="block text-sm font-bold">{f.titulo}</span><span className="block text-xs leading-5 text-[#705663]">{f.subtitulo}</span></span>
          </span><ChevronDown size={17} className="shrink-0 text-[#78344d]" aria-hidden="true"/>
        </a>)}
      </nav>
      <div className="space-y-5 sm:space-y-6">{ferramentas.map(f=><Painel key={f.id} f={f}/>)}</div>
      <aside aria-label="Conheça o ORICSE" className="mt-8 flex flex-col items-start justify-between gap-5 rounded-3xl border border-[#e9d9d8] bg-[#f5e9e7] p-6 sm:flex-row sm:items-center sm:p-8">
        <div><p className="text-xs font-bold uppercase tracking-[.14em] text-[#783c50]">Da conta ao cuidado</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight">Conheça o sistema por trás das calculadoras.</h2>
          <p className="mt-2 text-sm leading-6 text-[#624552]">Prontuário, agenda, internação e Portal do Tutor no mesmo sistema.</p></div>
        <Link to="/demonstracao" className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-[#4a1826] px-5 text-sm font-bold text-white hover:bg-[#68263c]">Quero uma demonstração <ArrowRight size={17} aria-hidden="true"/></Link>
      </aside>
    </main>
    <RodapeInstitucional/>
  </div>;
}
