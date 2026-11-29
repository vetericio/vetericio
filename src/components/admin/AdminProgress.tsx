import { useId } from "react";

/** Use value apenas para progresso medido ou etapas já concluídas. Omitir enquanto o tempo é desconhecido. */
export function AdminProgress({ label, value, detalhe }: { label: string; value?: number; detalhe?: string }) {
  const id = useId();
  const percentual = typeof value === "number" && Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value))) : undefined;
  return (
    <div className="grid gap-2 rounded-xl border border-primary/15 bg-primary/5 p-3 sm:p-4">
      <div className="flex items-start justify-between gap-3 text-sm font-semibold">
        <span id={id} role="status" aria-live="polite">{label}</span>
        {percentual !== undefined && <span className="tabular-nums" aria-hidden="true">{percentual}%</span>}
      </div>
      <div role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={percentual} className="h-2.5 overflow-hidden rounded-full bg-primary/15">
        {percentual === undefined
          ? <div className="h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse" />
          : <div className="h-full rounded-full bg-primary motion-safe:transition-[width]" style={{ width: percentual + "%" }} />}
      </div>
      {detalhe && <p className="text-xs text-muted-foreground">{detalhe}</p>}
    </div>
  );
}
