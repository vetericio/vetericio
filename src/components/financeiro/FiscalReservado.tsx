import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, ShieldCheck, RefreshCw } from "lucide-react";
import { supabaseBanco } from "@/integrations/supabase/client";

type FiscalRpc = (
  nome: "oricse_fiscal_piloto_disponivel" | "oricse_fiscal_piloto_resumo",
  args: { p_clinica: string; p_mes?: string },
) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
const rpcFiscal = (nome: Parameters<FiscalRpc>[0], args: Parameters<FiscalRpc>[1]) =>
  (supabaseBanco as unknown as { rpc: FiscalRpc }).rpc(nome, args);

type Estado = "preparada" | "enviando" | "conferencia" | "autorizada" | "rejeitada" | "cancelada";
export type ResumoFiscalReservado = {
  ambiente: 2;
  mes: string;
  cobertura: "somente_testes_registrados";
  quantidade: number;
  pendencias: number;
  totalOriginalCentavos: number | null;
  totalConfirmadoCentavos: number | null;
  notas: {
    competencia: string;
    valorCentavos: number;
    estado: Estado;
    numero: string | null;
    leiaute: string | null;
  }[];
};
const ESTADOS: Record<Estado, string> = {
  preparada: "Preparada",
  enviando: "Enviando",
  conferencia: "Conferência necessária",
  autorizada: "Autorizada",
  rejeitada: "Rejeitada",
  cancelada: "Cancelada",
};

function inteiroNaoNegativo(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}
function totalValido(v: unknown): v is number | null {
  return v === null || inteiroNaoNegativo(v);
}
export function validarResumoFiscalReservado(value: unknown, mes: string): ResumoFiscalReservado {
  const r = value as ResumoFiscalReservado;
  if (
    !r ||
    r.ambiente !== 2 ||
    r.mes !== mes ||
    r.cobertura !== "somente_testes_registrados" ||
    !inteiroNaoNegativo(r.quantidade) ||
    !inteiroNaoNegativo(r.pendencias) ||
    !totalValido(r.totalOriginalCentavos) ||
    !totalValido(r.totalConfirmadoCentavos) ||
    !Array.isArray(r.notas) ||
    r.quantidade !== r.notas.length ||
    !r.notas.every(
      (n) =>
        n &&
        typeof n.competencia === "string" &&
        n.competencia.startsWith(mes + "-") &&
        inteiroNaoNegativo(n.valorCentavos) &&
        n.valorCentavos > 0 &&
        n.valorCentavos <= 10000 &&
        Object.hasOwn(ESTADOS, n.estado) &&
        (n.numero === null || /^\d{1,20}$/.test(n.numero)) &&
        (n.leiaute === null || n.leiaute === "1.01" || n.leiaute === "1.02"),
    )
  ) {
    throw new Error("Resultado fiscal inconsistente.");
  }
  const pendencias = r.notas.filter((n) =>
    ["preparada", "enviando", "conferencia"].includes(n.estado),
  ).length;
  const original = r.notas.length ? r.notas.reduce((s, n) => s + n.valorCentavos, 0) : null;
  const confirmado =
    r.notas.length && !pendencias
      ? r.notas.filter((n) => n.estado === "autorizada").reduce((s, n) => s + n.valorCentavos, 0)
      : null;
  if (
    r.pendencias !== pendencias ||
    r.totalOriginalCentavos !== original ||
    r.totalConfirmadoCentavos !== confirmado
  )
    throw new Error("Totais fiscais inconsistentes.");
  return r;
}

export function mesFiscalAtual(now = new Date()) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  return (
    partes.find((p) => p.type === "year")?.value +
    "-" +
    partes.find((p) => p.type === "month")?.value
  );
}
type Gate = { chave: string; estado: "checando" | "permitido" | "negado" };
export function useFiscalReservado(clinicaId: string, usuarioId: string, candidato: boolean) {
  const chave = candidato && clinicaId && usuarioId ? clinicaId + "/" + usuarioId : "";
  const [gate, setGate] = useState<Gate>({ chave: "", estado: "negado" });
  const versao = useRef(0);
  const verificar = useCallback(async () => {
    const atual = ++versao.current;
    if (!chave) {
      setGate({ chave, estado: "negado" });
      return;
    }
    setGate({ chave, estado: "checando" });
    try {
      const { data, error } = await rpcFiscal("oricse_fiscal_piloto_disponivel", {
        p_clinica: clinicaId,
      });
      if (atual === versao.current)
        setGate({ chave, estado: !error && data === true ? "permitido" : "negado" });
    } catch {
      if (atual === versao.current) setGate({ chave, estado: "negado" });
    }
  }, [chave, clinicaId]);
  useEffect(() => {
    if (!chave) {
      versao.current++;
      setGate({ chave, estado: "negado" });
      return;
    }
    void verificar();
    const mudanca = () => {
      versao.current++;
      setGate({ chave: "", estado: "negado" });
    };
    const foco = () => {
      if (document.visibilityState === "visible") void verificar();
      else mudanca();
    };
    window.addEventListener("oricse:clinica-alterada", mudanca);
    window.addEventListener("focus", foco);
    document.addEventListener("visibilitychange", foco);
    let ativo = true;
    const auth = supabaseBanco.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "USER_UPDATED") {
        mudanca();
        if (session?.user.id === usuarioId)
          window.setTimeout(() => {
            if (ativo) void verificar();
          }, 0);
      }
    });
    return () => {
      ativo = false;
      versao.current++;
      auth.data.subscription.unsubscribe();
      window.removeEventListener("oricse:clinica-alterada", mudanca);
      window.removeEventListener("focus", foco);
      document.removeEventListener("visibilitychange", foco);
    };
  }, [chave, verificar, usuarioId]);
  const estado = gate.chave === chave && chave ? gate.estado : "negado";
  return { permitido: estado === "permitido", verificando: estado === "checando", verificar };
}
const moeda = (v: number | null) =>
  v === null
    ? "Não conferido"
    : (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function FiscalReservado({
  clinicaId,
  usuarioId,
  onAcessoRevogado,
}: {
  clinicaId: string;
  usuarioId: string;
  onAcessoRevogado: () => void;
}) {
  const [mes, setMes] = useState(mesFiscalAtual);
  const [resumo, setResumo] = useState<ResumoFiscalReservado | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const atual = useRef(0);
  const chave = clinicaId + "/" + usuarioId + "/" + mes;
  const [chaveResumo, setChaveResumo] = useState("");
  const carregar = useCallback(async () => {
    const seq = ++atual.current;
    setResumo(null);
    setChaveResumo("");
    setCarregando(true);
    setErro("");
    try {
      if (!/^\d{4}-\d{2}$/.test(mes) || mes > mesFiscalAtual()) throw new Error("Mês inválido.");
      const { data: permitido, error: gateError } = await rpcFiscal(
        "oricse_fiscal_piloto_disponivel",
        { p_clinica: clinicaId },
      );
      if (seq !== atual.current) return;
      if (gateError || permitido !== true) {
        onAcessoRevogado();
        return;
      }
      const { data, error } = await rpcFiscal("oricse_fiscal_piloto_resumo", {
        p_clinica: clinicaId,
        p_mes: mes + "-01",
      });
      if (seq !== atual.current) return;
      if (error?.code === "42501") {
        onAcessoRevogado();
        return;
      }
      if (error) throw new Error("Não foi possível conferir o mês.");
      setResumo(validarResumoFiscalReservado(data, mes));
      setChaveResumo(chave);
    } catch {
      if (seq === atual.current)
        setErro("Não foi possível conferir o mês. Nenhum total foi presumido.");
    } finally {
      if (seq === atual.current) setCarregando(false);
    }
  }, [clinicaId, mes, chave, onAcessoRevogado]);
  useEffect(() => {
    void carregar();
    const invalidar = () => {
      atual.current++;
      setResumo(null);
      setChaveResumo("");
      onAcessoRevogado();
    };
    const visibilidade = () => {
      if (document.visibilityState === "visible") void carregar();
      else {
        atual.current++;
        setResumo(null);
        setChaveResumo("");
      }
    };
    window.addEventListener("oricse:clinica-alterada", invalidar);
    document.addEventListener("visibilitychange", visibilidade);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void carregar();
    }, 30000);
    let ativo = true;
    const auth = supabaseBanco.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_OUT" && event !== "SIGNED_IN" && event !== "USER_UPDATED") return;
      if (session?.user.id !== usuarioId) {
        invalidar();
        return;
      }
      atual.current++;
      setResumo(null);
      setChaveResumo("");
      window.setTimeout(() => {
        if (ativo) void carregar();
      }, 0);
    });
    return () => {
      ativo = false;
      atual.current++;
      window.clearInterval(interval);
      auth.data.subscription.unsubscribe();
      window.removeEventListener("oricse:clinica-alterada", invalidar);
      document.removeEventListener("visibilitychange", visibilidade);
    };
  }, [carregar, onAcessoRevogado, usuarioId]);
  const dados = chaveResumo === chave ? resumo : null;
  return (
    <section className="space-y-4" aria-label="Fiscal reservado">
      <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
        <ShieldCheck className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
        <div>
          <h2 className="font-bold">Homologação reservada · sem valor fiscal</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Somente documentos fictícios registrados nesta bancada. Não alteram caixa, estoque ou
            Portal do Responsável pelo Animal. Emissão real indisponível.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Mês{" "}
          <input
            type="month"
            min="2020-01"
            max={mesFiscalAtual()}
            value={mes}
            onChange={(e) => {
              if (e.target.value) setMes(e.target.value);
            }}
            className="min-h-11 rounded-xl border bg-background px-3"
          />
        </label>
        <button
          type="button"
          onClick={() => void carregar()}
          disabled={carregando}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold disabled:opacity-60"
        >
          <RefreshCw size={16} />
          {carregando ? "Conferindo…" : "Atualizar"}
        </button>
      </div>
      {erro && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm"
        >
          {erro}
        </p>
      )}
      {carregando && (
        <p role="status" className="text-sm text-muted-foreground">
          Conferindo os documentos de teste…
        </p>
      )}
      {dados && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["Valor original dos testes", moeda(dados.totalOriginalCentavos)],
                ["Total válido em homologação", moeda(dados.totalConfirmadoCentavos)],
                ["Pendências de conferência", String(dados.pendencias)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-2 text-xl font-bold">{value}</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <h3 className="flex items-center gap-2 font-bold">
              <FileText size={18} /> Notas de serviço de teste
            </h3>
            {dados.notas.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nenhum teste registrado neste mês. Isso não significa ausência de receita fiscal.
              </p>
            ) : (
              <ul className="mt-3 divide-y">
                {dados.notas.map((n, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-semibold">
                        {n.numero ? "NFS-e nº " + n.numero : "NFS-e sem autorização"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {n.competencia} ·{" "}
                        {n.leiaute ? "Leiaute " + n.leiaute : "Leiaute não confirmado"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{moeda(n.valorCentavos)}</p>
                      <p className="text-xs text-muted-foreground">{ESTADOS[n.estado]}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Cobertura: apenas testes registrados. Este não é o fechamento contábil da clínica.
          </p>
        </>
      )}
    </section>
  );
}
