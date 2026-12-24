import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Calculator, ExternalLink, Pill, ShieldAlert } from "lucide-react";
import type { ProdutoBulario, EspecieBulario } from "@/lib/bulario";
import { FICHAS_DOCUMENTAIS } from "@/lib/bulario-fichas-dados";
import { calcularSimulacao, configuracaoCalculo, formatarNumero } from "@/lib/bulario-calculadora";

const especies: Record<EspecieBulario, string> = {
  Canina: "Cão",
  Felina: "Gato",
  Bovina: "Bovino",
};
const campo =
  "mt-1 block min-h-11 w-full min-w-0 rounded-xl border bg-white px-3 text-sm text-slate-900 outline-none focus:border-primary";
const pendente = "Informação ainda não confirmada. Consulte a bula oficial.";

function Fonte({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className="inline-flex min-h-10 items-center gap-1 rounded-lg border bg-white px-3 text-sm font-semibold text-primary"
    >
      Fonte oficial <ExternalLink size={14} />
    </a>
  );
}

export function BularioCalculadora({
  produto,
  especie,
}: {
  produto: ProdutoBulario;
  especie: EspecieBulario;
}) {
  const config = configuracaoCalculo(produto.id, especie);
  const [peso, setPeso] = useState("");
  const [apresentacao, setApresentacao] = useState("");
  const [esquema, setEsquema] = useState("");
  const [doseEscolhida, setDoseEscolhida] = useState("");
  const [testeConfirmado, setTesteConfirmado] = useState(false);
  const selecionar = config?.esquemas.find((e) => e.id === esquema);
  const concentracao = config?.apresentacoes.find((a) => a.id === apresentacao);
  const resultado = calcularSimulacao({
    produto: produto.id,
    especie,
    apresentacao,
    esquema,
    peso,
    doseEscolhida,
    testeConfirmado,
  });
  if (!config) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        Calculadora indisponível para esta apresentação ou espécie: revisão incompleta ou
        unidade/esquema não compatível com mg/kg. Nenhuma conversão inferida.
      </div>
    );
  }
  return (
    <section
      aria-label="Simulação de dose"
      className="rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:p-5"
    >
      <h4 className="flex items-center gap-2 text-base font-bold text-primary">
        <Calculator size={20} /> Calculadora de dose
      </h4>
      <p className="mt-1 text-sm text-slate-700">
        Simulação administrativa com peso fictício. Selecione o esquema e a concentração da bula;
        não é autorização de administração.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Peso do animal (kg)
          <input
            className={campo}
            inputMode="decimal"
            value={peso}
            placeholder="Ex.: 5,5"
            onChange={(e) => {
              setPeso(e.target.value);
            }}
          />
        </label>
        <label className="text-sm font-semibold">
          Esquema da bula
          <select
            className={campo}
            value={esquema}
            onChange={(e) => {
              setEsquema(e.target.value);
              setDoseEscolhida("");
              setTesteConfirmado(false);
            }}
          >
            <option value="">Selecione o esquema</option>
            {config.esquemas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.rotulo} | {formatarNumero(e.minimo)}
                {e.minimo !== e.maximo ? ` a ${formatarNumero(e.maximo)}` : ""} mg/kg
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold">
          Apresentação/concentração
          <select
            className={campo}
            value={apresentacao}
            onChange={(e) => {
              setApresentacao(e.target.value);
              setTesteConfirmado(false);
            }}
          >
            <option value="">Selecione a apresentação</option>
            {config.apresentacoes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.rotulo}
              </option>
            ))}
          </select>
        </label>
        {selecionar && selecionar.minimo !== selecionar.maximo ? (
          <label className="text-sm font-semibold">
            Dose escolhida (mg/kg)
            <input
              className={campo}
              inputMode="decimal"
              value={doseEscolhida}
              placeholder={`${formatarNumero(selecionar.minimo)} a ${formatarNumero(selecionar.maximo)}`}
              onChange={(e) => {
                setDoseEscolhida(e.target.value);
                setTesteConfirmado(false);
              }}
            />
          </label>
        ) : (
          <div className="rounded-xl bg-white p-3 text-sm">
            <p className="font-semibold">Dose de referência</p>
            <p className="mt-1 font-bold text-primary">
              {selecionar ? `${formatarNumero(selecionar.minimo)} mg/kg` : "Selecione um esquema"}
            </p>
          </div>
        )}
      </div>
      {(selecionar || concentracao) && (
        <p className="mt-2 text-xs text-slate-700 sm:hidden">
          {selecionar?.rotulo}
          {selecionar && concentracao ? " · " : ""}
          {concentracao?.rotulo}
        </p>
      )}
      {config.base && <p className="mt-2 text-xs text-slate-700">{config.base}</p>}
      <label className="mt-4 flex items-start gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={testeConfirmado}
          onChange={(e) => setTesteConfirmado(e.target.checked)}
          className="mt-1 h-4 w-4 accent-primary"
        />
        Confirmo que é uma simulação com dados fictícios e que conferi espécie, via, esquema e
        concentração.
      </label>
      <div className="mt-4 grid gap-2 sm:grid-cols-2" aria-live="polite">
        {resultado ? (
          <>
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs font-semibold text-slate-600">Quantidade teórica por dose</p>
              <p className="mt-1 break-words text-2xl font-black text-primary">
                {formatarNumero(resultado.mg)} mg
              </p>
            </div>
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs font-semibold text-slate-600">Equivalência matemática</p>
              <p className="mt-1 break-words text-2xl font-black text-primary">
                {formatarNumero(resultado.quantidade)}{" "}
                {resultado.unidade === "mL" ? "mL" : "comprimido(s)"}
              </p>
            </div>
            <p className="text-xs text-slate-700 sm:col-span-2">
              {resultado.unidade === "comprimido"
                ? "A fração matemática não indica que o comprimido possa ser partido. "
                : "O volume matemático não define precisão da seringa nem técnica de preparo. "}
              Valor aproximado na exibição; não sugere arredondamento para aplicação ou prescrição.
            </p>
          </>
        ) : (
          <p className="rounded-xl border bg-white p-3 text-sm text-slate-600 sm:col-span-2">
            {testeConfirmado
              ? "Verifique peso, esquema, apresentação e a dose dentro da faixa. Nenhum resultado inválido será exibido."
              : "Preencha os campos e confirme a simulação para ver a equivalência."}
          </p>
        )}
      </div>
    </section>
  );
}

export function BularioFicha({ produto, voltar }: { produto: ProdutoBulario; voltar: () => void }) {
  const [especie, setEspecie] = useState<EspecieBulario>(produto.especies[0]);
  const doc = FICHAS_DOCUMENTAIS[produto.id]?.[especie];
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titulo.current?.focus();
  }, []);

  return (
    <article
      className="min-w-0 space-y-5 rounded-2xl border bg-white p-4 shadow-sm sm:p-6"
      aria-label={`Ficha de ${produto.nome}`}
    >
      <button
        type="button"
        onClick={voltar}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-bold text-primary"
      >
        <ArrowLeft size={16} /> Voltar à pesquisa
      </button>
      <header className="flex items-start gap-3 border-b pb-4">
        <span className="rounded-xl bg-primary/10 p-3 text-primary">
          <Pill size={25} />
        </span>
        <div className="min-w-0">
          <h3
            ref={titulo}
            tabIndex={-1}
            className="break-words text-2xl font-black text-slate-900 outline-none sm:text-3xl"
          >
            {produto.nome}
          </h3>
          <p className="mt-1 break-words text-base text-slate-700">{produto.ativo}</p>
          <p className="mt-1 text-sm italic text-slate-700">
            {produto.especies.map((e) => especies[e]).join(" / ")}
          </p>
          <p className="mt-2 text-xs font-semibold text-muted-foreground">
            {produto.laboratorio} · {produto.classe}
          </p>
        </div>
      </header>
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
        Piloto restrito ao Admin Geral. Avaliação com casos fictícios; não altera receitas nem
        prontuários.
      </p>
      <div className="flex flex-wrap gap-2" aria-label="Espécie consultada">
        {produto.especies.map((e) => (
          <button
            type="button"
            key={e}
            className={`min-h-11 rounded-xl border px-4 text-sm font-bold ${e === especie ? "border-primary bg-primary text-primary-foreground" : "bg-white text-slate-700"}`}
            aria-pressed={e === especie}
            onClick={() => setEspecie(e)}
          >
            {especies[e]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-slate-50 p-3">
        <div className="text-sm text-slate-700">
          <p className="font-bold">
            {doc?.status === "documentado"
              ? "Bula de fabricante identificada"
              : "Revisão documental pendente ou parcial"}
          </p>
          <p className="text-xs">
            {doc?.registro
              ? `Registro impresso: ${doc.registro}. Vigência pendente.`
              : "Registro MAPA vigente não confirmado."}
          </p>
        </div>
        <Fonte href={doc?.fonte || produto.fonte} />
      </div>
      <section className="space-y-1">
        <h4 className="text-lg font-bold">Para que serve</h4>
        <p className="text-sm text-slate-700">{doc?.indicacao || pendente}</p>
      </section>
      <section className="space-y-4 border-t pt-4">
        <h4 className="text-lg font-bold">Administração e doses</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-3">
            <h5 className="text-sm font-bold">Via(s)</h5>
            <p className="mt-1 text-sm">{doc?.via || pendente}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <h5 className="text-sm font-bold">Frequência de utilização</h5>
            <p className="mt-1 text-sm">{doc?.frequencia || pendente}</p>
          </div>
        </div>
        <div className="rounded-xl border p-3">
          <h5 className="text-sm font-bold">
            Doses de {especies[especie].toLowerCase()} na bula consultada
          </h5>
          <p className="mt-1 text-sm leading-relaxed">
            {doc?.posologia ||
              "Posologia não liberada para esta ficha. Não extrapolar doses entre espécies ou apresentações."}
          </p>
        </div>
        <BularioCalculadora key={`${produto.id}:${especie}`} produto={produto} especie={especie} />
      </section>
      <section className="border-t pt-4">
        <h4 className="text-lg font-bold">Apresentações e concentrações</h4>
        {doc?.apresentacoes ? (
          <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
            <strong>{doc.produto}:</strong> {doc.apresentacoes}
          </p>
        ) : (
          <p className="mt-2 text-sm">{pendente}</p>
        )}
        <p className="mt-3 text-xs font-semibold text-muted-foreground">
          Apresentações do catálogo (conferência clínica pendente)
        </p>
        <ul className="mt-1 list-inside list-disc space-y-1 text-sm">
          {produto.apresentacoes.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </section>
      <section className="space-y-4 border-t pt-4">
        <div>
          <h4 className="flex items-center gap-2 text-lg font-bold text-amber-900">
            <ShieldAlert size={20} /> Medicamentos que não pode usar junto
          </h4>
          <p className="mt-1 text-xs font-semibold text-muted-foreground">
            Interações, associações a evitar e cuidados específicos da bula.
          </p>
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            {doc?.interacoes ||
              "Não verificado. A ausência de informação não significa que a associação seja segura."}
          </p>
        </div>
        <div>
          <h4 className="text-lg font-bold">Contraindicações e precauções</h4>
          <p className="mt-2 rounded-xl border bg-slate-50 p-3 text-sm text-slate-800">
            {doc?.contraindicacoes ||
              "Não verificado. Consulte as restrições da bula integral antes de considerar o produto."}
          </p>
        </div>
      </section>
      <footer className="border-t pt-3 text-xs text-muted-foreground">
        Fonte consultada em 23/12/2026. Resumo documental em avaliação no Admin Geral; uso clínico e
        prescrição continuam bloqueados.
      </footer>
    </article>
  );
}
