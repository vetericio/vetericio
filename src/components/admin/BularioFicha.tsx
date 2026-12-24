import { useState } from "react";
import { Calculator, ExternalLink, Pill, ShieldAlert } from "lucide-react";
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
      className="inline-flex min-h-9 items-center gap-1 rounded-lg border bg-white px-3 text-xs font-semibold text-primary"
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
  const [esquemaEscolhido, setEsquema] = useState("");
  const [doseEscolhida, setDoseEscolhida] = useState("");
  const [testeConfirmado, setTesteConfirmado] = useState(false);
  const esquema = config?.esquemas.length === 1 ? config.esquemas[0].id : esquemaEscolhido;
  const selecionar = config?.esquemas.find((e) => e.id === esquema);
  if (!config || config.esquemas.length === 0 || config.apresentacoes.length === 0) {
    return (
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
        Calculadora indisponível para esta espécie ou apresentação: revisão incompleta ou
        unidade/esquema incompatível com mg/kg. Nenhuma conversão inferida.
      </p>
    );
  }
  // Cada linha utiliza somente a apresentação e o esquema autorizados para esta espécie.
  // Exibir todas as equivalências não adiciona nenhuma regra de dose ou concentração.
  const resultados = config.apresentacoes.map((a) => ({
    apresentacao: a,
    resultado: calcularSimulacao({
      produto: produto.id,
      especie,
      apresentacao: a.id,
      esquema,
      peso,
      doseEscolhida,
      testeConfirmado,
    }),
  }));
  const resultadoBase = resultados[0]?.resultado;
  return (
    <section
      aria-label={`Simulação de dose para ${especies[especie]}`}
      className="rounded-xl border border-primary/25 bg-primary/5 p-3 sm:p-4"
    >
      <h4 className="flex items-center gap-2 text-base font-bold text-primary">
        <Calculator size={18} /> Calculadora de dose
      </h4>
      <p className="mt-1 text-xs text-slate-700">
        Simulação fictícia para {especies[especie].toLowerCase()}. Informe o peso para conferir
        todas as concentrações documentadas.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Peso do animal (kg)
          <input
            className={campo}
            inputMode="decimal"
            value={peso}
            placeholder="Ex.: 5,5"
            onChange={(e) => setPeso(e.target.value)}
          />
        </label>
        {config.esquemas.length > 1 ? (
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
        ) : (
          <div className="rounded-xl bg-white p-3 text-xs">
            <p className="font-semibold">Esquema da bula</p>
            <p className="mt-1 text-sm font-bold text-primary">
              {selecionar?.rotulo} · {formatarNumero(selecionar!.minimo)}
              {selecionar!.minimo !== selecionar!.maximo
                ? ` a ${formatarNumero(selecionar!.maximo)}`
                : ""}{" "}
              mg/kg
            </p>
          </div>
        )}
        {selecionar && selecionar.minimo !== selecionar.maximo && (
          <label className="text-sm font-semibold sm:col-span-2">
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
        )}
      </div>
      {config.base && <p className="mt-2 text-xs text-slate-700">{config.base}</p>}
      <label className="mt-3 flex items-start gap-2 text-xs font-semibold">
        <input
          type="checkbox"
          checked={testeConfirmado}
          onChange={(e) => setTesteConfirmado(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
        />
        Confirmo simulação fictícia e conferência de espécie, via, esquema e concentrações.
      </label>
      <div aria-live="polite" className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3">
          <span className="text-xs font-semibold text-slate-600">Quantidade teórica por dose</span>
          <strong className="break-words text-xl text-primary">
            {resultadoBase ? `${formatarNumero(resultadoBase.mg)} mg` : "Informe o peso"}
          </strong>
        </div>
        <p className="text-xs font-bold text-slate-700">Todas as concentrações conferidas</p>
        <div className="divide-y overflow-hidden rounded-xl border bg-white">
          {resultados.map(({ apresentacao, resultado }) => (
            <div
              key={apresentacao.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"
            >
              <span className="min-w-0 break-words text-sm font-semibold">
                {apresentacao.rotulo}
              </span>
              <strong className="break-words text-base text-primary">
                {resultado
                  ? `${formatarNumero(resultado.quantidade)} ${resultado.unidade === "mL" ? "mL" : "comprimido(s)"}`
                  : "Aguardando cálculo"}
              </strong>
            </div>
          ))}
        </div>
        {!resultadoBase && testeConfirmado && (
          <p className="text-xs text-amber-900">
            Confira peso, esquema e dose dentro da faixa. Nenhum resultado inválido será exibido.
          </p>
        )}
        <p className="text-xs text-slate-700">
          Valores matemáticos aproximados na exibição, sem indicação de fracionamento físico,
          preparo, arredondamento para aplicação ou prescrição. Concentrações pendentes ficam sem
          cálculo.
        </p>
      </div>
    </section>
  );
}

function FichaEspecie({ produto, especie }: { produto: ProdutoBulario; especie: EspecieBulario }) {
  const doc = FICHAS_DOCUMENTAIS[produto.id]?.[especie];
  return (
    <section
      aria-label={`Dados para ${especies[especie]}`}
      className="min-w-0 space-y-3 rounded-xl border bg-white p-3 sm:p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-lg font-black text-primary">{especies[especie]}</h4>
        <Fonte href={doc?.fonte || produto.fonte} />
      </header>
      <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700">
        <strong>
          {doc?.status === "documentado"
            ? "Bula de fabricante identificada"
            : "Revisão documental pendente ou parcial"}
        </strong>
        {" · "}
        {doc?.registro
          ? `Registro impresso: ${doc.registro}. Vigência pendente.`
          : "Registro MAPA vigente não confirmado."}
      </p>
      <div>
        <h5 className="text-sm font-bold">Para que serve</h5>
        <p className="mt-1 text-sm text-slate-700">{doc?.indicacao || pendente}</p>
      </div>
      <div>
        <h5 className="text-sm font-bold text-slate-800">Administração e doses</h5>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <p className="rounded-lg bg-slate-50 p-2 text-xs">
            <strong>Via(s)</strong>
            <br />
            {doc?.via || pendente}
          </p>
          <p className="rounded-lg bg-slate-50 p-2 text-xs">
            <strong>Frequência de utilização</strong>
            <br />
            {doc?.frequencia || pendente}
          </p>
        </div>
        <p className="mt-2 rounded-lg border p-2 text-sm">
          <strong>Doses na bula:</strong>{" "}
          {doc?.posologia ||
            "Posologia não liberada para esta ficha. Não extrapolar entre espécies ou apresentações."}
        </p>
      </div>
      {doc?.apresentacoes && (
        <p className="text-xs text-slate-700">
          <strong>Apresentações documentadas:</strong> {doc.produto}: {doc.apresentacoes}
        </p>
      )}
      <BularioCalculadora key={`${produto.id}:${especie}`} produto={produto} especie={especie} />
      <div>
        <h5 className="flex items-center gap-1.5 text-sm font-bold text-amber-900">
          <ShieldAlert size={17} /> Medicamentos que não pode usar junto
        </h5>
        <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
          {doc?.interacoes ||
            "Não verificado. A ausência de informação não significa que a associação seja segura."}
        </p>
      </div>
      <div>
        <h5 className="text-sm font-bold">Contraindicações e precauções</h5>
        <p className="mt-1 rounded-lg border bg-slate-50 p-2.5 text-xs text-slate-800">
          {doc?.contraindicacoes ||
            "Não verificado. Consulte as restrições da bula integral antes de considerar o produto."}
        </p>
      </div>
    </section>
  );
}

export function BularioFicha({
  produto,
  especieFiltro,
}: {
  produto: ProdutoBulario;
  especieFiltro?: EspecieBulario;
}) {
  const visiveis = produto.especies.filter((e) => !especieFiltro || e === especieFiltro);
  return (
    <article
      className="min-w-0 space-y-3 rounded-2xl border bg-white p-3 shadow-sm sm:p-5"
      aria-label={`Ficha de ${produto.nome}`}
    >
      <header className="flex items-start gap-3 border-b pb-3">
        <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
          <Pill size={22} />
        </span>
        <div className="min-w-0">
          <h3 className="break-words text-xl font-black text-slate-900 sm:text-2xl">
            {produto.nome}
          </h3>
          <p className="mt-0.5 break-words text-sm text-slate-700">{produto.ativo}</p>
          <p className="mt-0.5 text-xs italic text-slate-700">
            {produto.especies.map((e) => especies[e]).join(" / ")}
          </p>
          <p className="mt-1 text-xs font-semibold text-muted-foreground">
            {produto.laboratorio} · {produto.classe}
          </p>
        </div>
      </header>
      <section className="rounded-xl bg-slate-50 p-3">
        <h4 className="text-sm font-bold">Apresentações e concentrações</h4>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {produto.apresentacoes.map((a) => (
            <li key={a} className="rounded-lg border bg-white p-2 text-sm font-medium">
              {a}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">
          Lista do catálogo inicial. Apresentações adicionais documentadas e todas as concentrações
          calculáveis aparecem por espécie, abaixo.
        </p>
      </section>
      <div className="grid gap-3">
        {visiveis.map((e) => (
          <FichaEspecie key={e} produto={produto} especie={e} />
        ))}
      </div>
      <footer className="text-xs text-muted-foreground">
        Fonte consultada em 23/12/2026. Piloto no Admin Geral; uso clínico e prescrição bloqueados.
      </footer>
    </article>
  );
}
