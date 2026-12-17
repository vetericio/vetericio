import { useId, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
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
  {id:"fluidos", titulo:"Taxa de infusão", aba:"Fluidos",
    resumo:"Manutenção diária de fluidos para cães e gatos adultos.",
    limite:"Só para manutenção. Não inclui desidratação, bolus nem perdas.",
    ref:"AAHA · Fluidoterapia 2024, tabela 9", href:"https://www.aaha.org/resources/2024-aaha-fluid-therapy-guidelines-for-dogs-and-cats/section-3-fluids-for-replacement-and-maintenance/"},
  {id:"transfusao", titulo:"Transfusão sanguínea", aba:"Transfusão",
    resumo:"Estimativa do volume de sangue total.",
    limite:"Só para sangue total. Não define velocidade. Confira a compatibilidade.",
    ref:"ISFM · Diretriz de transfusão felina", href:"https://pmc.ncbi.nlm.nih.gov/articles/PMC10741281/"},
  {id:"norep", titulo:"Norepinefrina (NOREP)", aba:"NOREP",
    resumo:"Converta entre dose prescrita e taxa de infusão.",
    limite:"Conversão de valores já prescritos. Não indica dose nem diluição.",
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
    <div className="border-b border-[#f0e3df] px-4 py-4 sm:px-6">
      <h2 id={f.id+"-titulo"} className="text-lg font-bold text-[#491b2b] sm:text-xl">{f.titulo}</h2><p className="mt-1 text-sm leading-5 text-[#705663]">{f.resumo}</p>
    </div>
    <form onSubmit={calcular} autoComplete="off" noValidate className="space-y-4 p-4 sm:p-6">
      <div className="min-w-0 space-y-4">
        {f.id!=="norep" && <Campo id={prefix+"-especie"} titulo="Espécie" ajuda={f.id==="transfusao"?"Espécie do animal que vai receber o sangue.":"Selecione a espécie do paciente adulto."} erro={erroEm("especie")}>
          <select {...attrs("especie")} onChange={e=>preencher("especie",e.target.value)} className={base}>
            <option value="">Selecione</option><option value="Cachorro">Cão</option><option value="Gato">Gato</option>
          </select>
        </Campo>}
        {campoNumero("peso",f.id==="transfusao"?"Peso do receptor (kg)":"Peso do paciente (kg)","Peso atual em kg. Ex.: 12,5.","Ex.: 12,5")}
        {f.id==="transfusao" && <>
          {campoNumero("vgAtual","Hematócrito do receptor (%)","Valor atual no exame do receptor. Se mostra 14%, digite 14.","Ex.: 14")}
          {campoNumero("vgUnidade","Hematócrito da bolsa (%)","Valor medido na bolsa de sangue total que será usada.","Em %, sem o sinal")}
          {campoNumero("vgAlvo","Hematócrito-alvo (%)","Meta definida pelo médico-veterinário. Não há valor padrão.","Em %, sem o sinal")}
        </>}
        {f.id==="norep" && <>
          <Campo id={prefix+"-modo"} titulo="O que você já tem?" ajuda="Dose da prescrição ou taxa da bomba." erro={erroEm("modo")}>
            <select {...attrs("modo")} onChange={e=>preencher("modo",e.target.value)} className={base}>
              <option value="">Selecione</option><option value="dose">Dose prescrita → calcular taxa</option><option value="taxa">Taxa de infusão → converter para dose</option>
            </select>
          </Campo>
          {dados.modo && (dados.modo==="dose"
            ? campoNumero("valor","Dose prescrita (mcg/kg/min)","Digite o valor prescrito em microgramas, não em mg.")
            : campoNumero("valor","Taxa de infusão (mL/h)","Digite o valor em mL por hora, não em gotas por minuto."))}
          <div className="rounded-xl border border-[#ead7dd] bg-[#fcf4f6] p-3">
            <label className="flex items-start gap-2.5 text-sm font-semibold leading-5" htmlFor={prefix+"-confirmacao"}>
              <input id={prefix+"-confirmacao"} className="mt-0.5 size-5 shrink-0 accent-[#6d2940]" type="checkbox"
                checked={dados.confirmacao==="sim"} aria-describedby={prefix+"-confirmacao-ajuda"+(erroEm("confirmacao")?" "+prefix+"-confirmacao-erro":"")}
                aria-invalid={Boolean(erroEm("confirmacao"))} onChange={e=>preencher("confirmacao",e.target.checked?"sim":"")}/>
              Confirmei que a solução final contém 40 mcg/mL de norepinefrina.
            </label>
            <p id={prefix+"-confirmacao-ajuda"} className="mt-2 text-sm text-[#705663]">Confira a solução final, não a ampola. Não use para outra concentração.</p>
            {erroEm("confirmacao") && <p id={prefix+"-confirmacao-erro"} role="alert" className="mt-2 text-sm font-semibold text-[#872440]">{erroEm("confirmacao")}</p>}
          </div>
        </>}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#552033] px-5 text-sm font-bold text-white hover:bg-[#68263c]">
            Calcular
          </button>
          <button type="button" onClick={()=>{setDados({});setResult(null);}} className="min-h-12 rounded-xl border border-[#e2d1d3] px-4 text-sm font-bold text-[#592237] hover:bg-[#fff5f7]">Limpar</button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div role="status" aria-live="polite" aria-atomic="true" className="rounded-xl bg-[#f7eeed] px-4 py-3">
          <p className="mb-1 text-xs font-bold uppercase tracking-[.09em] text-[#783c50]">Resultado</p>
          {result?.ok
            ? <><p className="text-sm font-semibold">{result.rotulo}</p><p className="my-1 break-words text-2xl font-bold tabular-nums text-[#4a192c]">
              {(f.id==="norep"?numero:estimativa).format(result.valor)} <span className="text-base">{result.unidade}</span></p>
              <p className="text-sm leading-5 text-[#6b5060]">{result.detalhe}</p></>
            : <p className="text-sm leading-6 text-[#6b5060]">Preencha os campos para calcular.</p>}
        </div>
        <p className="text-sm leading-5 text-[#705663]">{f.limite}</p>
        <a className="inline-flex min-h-8 items-center gap-1 self-start text-xs font-semibold text-[#672940] underline underline-offset-4"
          href={f.href} target="_blank" rel="noreferrer">{f.ref} <ArrowUpRight size={14} aria-hidden="true"/></a>
      </div>
    </form>
  </section>;
}

function CalculadorasPublicas() {
  const [ativa,setAtiva]=useState<Ferramenta>("fluidos");
  return <div className="min-h-screen bg-[#fbf7f3] text-[#3f1d28]">
    <header className="border-b border-[#ece0da]">
      <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-2 sm:px-6">
        <a href="https://oricse.com.br/" aria-label="Página inicial do ORICSE" className="flex min-h-11 items-center gap-2 text-sm font-bold tracking-wide">
          <img src="/oricse-logo-oryx.svg" width="32" height="32" alt=""/> ORICSE
        </a>
        <Link to="/demonstracao" className="inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-[#672940] underline-offset-4 hover:underline">Conheça o ORICSE <ArrowUpRight size={14} aria-hidden="true"/></Link>
      </div>
    </header>
    <main id="conteudo" className="mx-auto max-w-xl px-4 pb-12 pt-6 sm:px-6 sm:pt-9">
      <h1 className="text-2xl font-bold tracking-tight text-[#4a1826] sm:text-3xl">Calculadoras veterinárias</h1>
      <p className="mt-1 text-sm leading-5 text-[#705663]">Sem login. Os valores não são enviados.</p>
      <nav aria-label="Escolha uma calculadora" className="mb-4 mt-5 grid grid-cols-3 gap-1 rounded-xl border border-[#eadbdd] bg-[#f4e9e8] p-1">
        {ferramentas.map(f=><button key={f.id} type="button" aria-pressed={ativa===f.id} aria-controls={f.id}
          onClick={()=>setAtiva(f.id)}
          className={"min-h-11 rounded-lg px-1.5 py-2 text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#79364e] " +
            (ativa===f.id?"bg-white text-[#4a1826] shadow-sm":"text-[#654552] hover:bg-white/60")}>
          {f.aba}
        </button>)}
      </nav>
      <p className="mb-3 text-xs leading-5 text-[#705663]">Apoio ao médico-veterinário. O cálculo não substitui avaliação ou prescrição.</p>
      {ferramentas.map(f=><div key={f.id} hidden={ativa!==f.id}><Painel f={f}/></div>)}
    </main>
  </div>;
}
