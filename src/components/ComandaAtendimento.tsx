import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_COBRANCA } from "@/lib/demo-alvorada";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ReceiptText } from "lucide-react";
import { BotaoImprimirOperacional } from "@/components/ImpressaoOperacional";
import { toast } from "sonner";
import { supabaseBanco } from "@/integrations/supabase/client";
import { usePermissoes } from "@/hooks/usePermissoes";
import { parseValorMonetario, subtotalItemComandaCanonica } from "@/lib/comandas";
import { lerItensConferencia, ORIGENS_ITEM_ATENDIMENTO, type ItemConferencia } from "@/lib/conferencia-comanda";

const dinheiro = (valor: number) =>
  valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type PagamentoExibido = { id: string; valor: number; formaPagamento: string; estornado?: number; registradoPor?: string };

const formas = [
  "Pix",
  "Dinheiro",
  "Cartão de débito",
  "Cartão de crédito",
  "Transferência",
  "Boleto",
  "Outro",
];

export function ComandaAtendimento({
  id,
  clinicaId,
  orcamento = false,
  animalNome,
  tutorNome,
}: {
  id: string;
  clinicaId: string;
  orcamento?: boolean;
  animalNome?: string;
  tutorNome?: string;
}) {
  const demoAlvorada = useDemoAlvorada();
  const { adminGlobal, pode, clinicaId: clinicaAtivaId, usuarioId, carregando } = usePermissoes();
  const naClinicaAtiva = !carregando && Boolean(usuarioId && clinicaId) && clinicaAtivaId === clinicaId;
  const podeImprimir = naClinicaAtiva && (adminGlobal || pode("caixa.comandas"));
  const podeReceber = naClinicaAtiva && (pode("caixa.comandas") || pode("caixa.financeiro.gerenciar"));
  const podeConferir = podeImprimir || (!orcamento && podeReceber);
  const escopo = JSON.stringify([clinicaId, id, usuarioId, naClinicaAtiva, podeConferir]);
  const consulta = useRef<{ escopo: string; ordem: number } | null>(null);
  const [comandaConsultada, setComanda] = useState<{
    numero: number;
    escopo: string;
    itens: ItemConferencia[] | null;
    versaoConferencia: string;
    total: number;
    total_pago: number;
    saldo: number;
    pagamentos: PagamentoExibido[];
  } | null>(null);
  const comanda = comandaConsultada?.escopo === escopo ? comandaConsultada : null;
  const [valor, setValor] = useState("");
  const [forma, setForma] = useState(formas[0]);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [versaoConferida, setVersaoConferida] = useState<string | null>(null);
  const disponivelParaConferencia = Boolean(comanda?.itens?.length);
  const conferida = disponivelParaConferencia && comanda?.versaoConferencia === versaoConferida;
  const emEnvio = useRef(false);
  const tentativa = useRef<{ chave: string; id: string } | null>(null);
  const carregar = useCallback(async () => {
    const ativa = consulta.current;
    if (!naClinicaAtiva || !ativa || ativa.escopo !== escopo) return null;
    const ordem = ++ativa.ordem;
    const tabela = supabaseBanco.from("oricse_portal_comandas");
    // O parser de tipos do Supabase requer uma projeção literal por consulta.
    const { data, error } = podeConferir
      ? await tabela.select("numero,total,total_pago,saldo,pagamentos,itens,updated_at")
          .eq("clinica_id", clinicaId).eq("id", id).maybeSingle()
      : await tabela.select("numero,total,total_pago,saldo,pagamentos,updated_at")
          .eq("clinica_id", clinicaId).eq("id", id).maybeSingle();
    if (consulta.current !== ativa || ativa.ordem !== ordem) return null;
    if (error || !data) {
      setComanda(null);
      setErro("Não foi possível consultar esta comanda.");
      return null;
    }
    const itens = podeConferir && "itens" in data ? lerItensConferencia(data.itens) : null;
    const pagamentos = Array.isArray(data.pagamentos) ? (data.pagamentos as PagamentoExibido[]) : [];
    const versaoConferencia = JSON.stringify([escopo, data.updated_at, data.total, data.total_pago, data.saldo, itens, pagamentos]);
    const carregada = {
      numero: data.numero,
      total: data.total,
      total_pago: data.total_pago,
      saldo: data.saldo,
      escopo,
      itens,
      pagamentos,
      versaoConferencia,
    };
    setComanda(carregada);
    setErro("");
    return carregada;
  }, [clinicaId, id, escopo, naClinicaAtiva, podeConferir]);
  useEffect(() => {
    consulta.current = { escopo, ordem: 0 };
    void carregar();
    const timer = window.setInterval(carregar, 15000);
    window.addEventListener("focus", carregar);
    return () => {
      consulta.current = null;
      window.clearInterval(timer);
      window.removeEventListener("focus", carregar);
    };
  }, [carregar, escopo]);

  async function receber(e: FormEvent) {
    e.preventDefault();
    if (demoAlvorada) return void toast.info(AVISO_DEMO_COBRANCA);
    if (!comanda || !podeReceber || emEnvio.current || (!orcamento && !conferida)) return;
    const centavos = Math.round(parseValorMonetario(valor) * 100);
    if (
      !Number.isSafeInteger(centavos) ||
      centavos <= 0 ||
      centavos > Math.round(comanda.saldo * 100)
    ) {
      return void toast.error("Informe um valor dentro do saldo da comanda.");
    }
    emEnvio.current = true;
    setOcupado(true);
    try {
      if (!orcamento) {
        const atual = await carregar();
        if (!atual || atual.versaoConferencia !== comanda.versaoConferencia) {
          setVersaoConferida(null);
          toast.info("Confira a versão atual da comanda antes de registrar o pagamento.");
          return;
        }
        if (tentativa.current && atual.pagamentos.some(p => p.id === tentativa.current?.id)) {
          tentativa.current = null;
        }
      }
      const chave = JSON.stringify([escopo, centavos, forma]);
      if (tentativa.current?.chave !== chave) tentativa.current = { chave, id: crypto.randomUUID() };
      const { error } = await supabaseBanco.rpc("oricse_receber_comanda_atendimento", {
        p_comanda: id,
        p_pagamento: tentativa.current.id,
        p_centavos: centavos,
        p_forma: forma,
      });
      if (error) throw new Error(error.message);
      tentativa.current = null;
      setVersaoConferida(null);
      setValor("");
      toast.success("Pagamento registrado no Caixa.");
      window.dispatchEvent(new Event("oricse:caixa-alterado"));
    } catch (falha) {
      toast.error(falha instanceof Error ? falha.message : "Falha ao confirmar pagamento.");
    } finally {
      try {
        await carregar();
      } catch {
        // A consulta periódica pode recuperar o estado após falha de conexão.
      } finally {
        emEnvio.current = false;
        setOcupado(false);
      }
    }
  }

  return (
    <section className="my-4 space-y-3 rounded-xl border bg-card p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-bold">
        <ReceiptText size={17} />{" "}
        {orcamento ? "Comanda do orçamento aprovado" : "Comanda do atendimento"}
        {comanda ? ` #${String(comanda.numero).padStart(5, "0")}` : ""}
      </h2>
      {comanda?.itens && !erro && podeImprimir && (
        <BotaoImprimirOperacional rotulo="Imprimir comanda" montar={() => ({
          titulo: `Comanda #${String(comanda.numero).padStart(5, "0")}`,
          campos: [["Origem", orcamento ? "Orçamento aprovado" : "Atendimento"], ["Animal", animalNome], ["Responsável pelo animal", tutorNome]],
          colunas: ["Item", "Quantidade", "Valor unitário", "Subtotal"],
          itens: (comanda.itens ?? []).map(item => [item.descricao,
            `${item.quantidade.toLocaleString("pt-BR")}${item.vendaPorPeso ? " kg" : ""}`,
            `${dinheiro(item.valorUnitario)}${item.vendaPorPeso ? "/kg" : ""}`, dinheiro(subtotalItemComandaCanonica(item))]),
          totais: [["Total", dinheiro(comanda.total)], ["Recebido", dinheiro(comanda.total_pago)], ["Saldo", dinheiro(comanda.saldo)]],
        })} />
      )}
      </header>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      {comanda && (
        <>
          {!orcamento && podeConferir && (
            <section aria-label="Conferência da comanda" className="space-y-2 rounded-lg border p-3">
              <h3 className="font-semibold">
                {comanda.saldo > 0 ? "Confira os itens antes de receber" : "Itens da comanda"}
              </h3>
              {comanda.itens?.length ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Estes itens já vieram do atendimento. Não lance de novo no caixa.
                  </p>
                  <ul className="divide-y text-sm">
                    {comanda.itens.map((item, indice) => (
                      <li key={indice} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2">
                        <div className="min-w-0">
                          <div className="break-words font-medium">{item.descricao}</div>
                          <p className="text-xs text-muted-foreground">
                            {item.origemAtendimento
                              ? ORIGENS_ITEM_ATENDIMENTO[item.origemAtendimento]
                              : "Já na comanda · origem não registrada"}
                          </p>
                        </div>
                        <div className="text-right">
                          <strong>{dinheiro(subtotalItemComandaCanonica(item))}</strong>
                          <div className="text-xs text-muted-foreground">
                            {item.quantidade.toLocaleString("pt-BR")}{item.vendaPorPeso ? " kg" : " un."}
                            {" × "}{dinheiro(item.valorUnitario)}{item.vendaPorPeso ? "/kg" : ""}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <p role="alert" className="text-sm text-destructive">
                    Não foi possível conferir todos os itens desta comanda.
                  </p>
                  <button type="button" className="text-sm font-semibold text-primary underline" onClick={() => void carregar()}>
                    Atualizar comanda
                  </button>
                </>
              )}
            </section>
          )}
          <div className="flex flex-wrap gap-4 text-sm">
            <span>
              Total <strong>{dinheiro(comanda.total)}</strong>
            </span>
            <span>
              Recebido <strong>{dinheiro(comanda.total_pago)}</strong>
            </span>
            <span>
              Saldo <strong>{dinheiro(comanda.saldo)}</strong>
            </span>
          </div>
          {comanda.pagamentos.length > 0 && (
            <ul className="divide-y text-sm">
              {comanda.pagamentos.map((pagamento) => (
                <li key={pagamento.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span>
                    {pagamento.formaPagamento} · {dinheiro(pagamento.valor)}
                    {pagamento.registradoPor === "Portal do Tutor" && " · Já recebido pelo Portal do Responsável pelo Animal"}
                  </span>
                  {!!pagamento.estornado && (
                    <span>Estorno confirmado de {dinheiro(pagamento.estornado)}</span>
                  )}
                  {pagamento.valor > 0 && pode("caixa.financeiro.visualizar") && (
                    <a
                      className="font-semibold text-primary underline"
                      href={`/financeiro?estornoOrigem=${encodeURIComponent(pagamento.id)}`}
                    >
                      Resolver estorno no Caixa
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
          {comanda.saldo > 0 && podeReceber && (
            <form onSubmit={receber} className="flex flex-wrap items-end gap-2">
              {!orcamento && disponivelParaConferencia && (
                <label className="flex w-full items-center gap-2 py-1 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={conferida}
                    onChange={(e) => setVersaoConferida(e.target.checked ? comanda.versaoConferencia : null)}
                  />
                  Conferi os itens, o que já foi recebido e o saldo.
                </label>
              )}
              <label className="text-sm font-semibold">
                Valor recebido
                <input
                  inputMode="decimal"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder={dinheiro(comanda.saldo)}
                  className="mt-1 block min-h-10 rounded-lg border bg-background px-3"
                />
              </label>
              {!orcamento && (
                <button
                  type="button"
                  onClick={() => setValor(comanda.saldo.toFixed(2).replace(".", ","))}
                  className="min-h-10 rounded-lg border px-3 text-sm font-semibold text-primary"
                >
                  Preencher saldo
                </button>
              )}
              <label className="text-sm font-semibold">
                Forma de pagamento
                <select
                  value={forma}
                  onChange={(e) => setForma(e.target.value)}
                  className="mt-1 block min-h-10 rounded-lg border bg-background px-3"
                >
                  {formas.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                disabled={ocupado || (!orcamento && !conferida)}
                className="min-h-10 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {ocupado ? "Confirmando…" : "Registrar pagamento"}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
