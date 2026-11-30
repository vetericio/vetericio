import { Check, Gift } from "lucide-react";
import { PROMO_FIM_2026_DATA } from "@/lib/promocao-fim-2026";

export function PromocaoFim2026({compacto=false}:{compacto?:boolean}) {
  const itens = [
    "Portal do Tutor grátis em todos os planos.",
    "Site grátis em todos os planos.",
    "1 perfil extra grátis para sempre em todos os planos.",
    "No Master, perfis ilimitados para sempre, enquanto o plano estiver ativo.",
  ];
  return <aside aria-label="Promoção de contratação de 2026" className={`relative isolate overflow-hidden rounded-[28px] border border-[#d7a94f] bg-[#471629] text-[#fff6e6] shadow-[0_16px_40px_rgba(71,22,41,.16)] ${compacto?"p-5 sm:p-6":"p-6 sm:p-9"}`}>
    <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 -z-10 size-80 rounded-full bg-[#b86466]/35 blur-2xl"/>
    <p className="inline-flex items-center gap-2 rounded-full bg-[#f7d98b] px-3 py-1.5 text-xs font-extrabold text-[#471629]"><Gift size={16} aria-hidden="true"/> Contrate até {PROMO_FIM_2026_DATA}</p>
    <h2 className={`mt-3 font-display font-semibold leading-tight tracking-tight ${compacto?"text-2xl":"text-3xl sm:text-4xl"}`}>Promoção para quem contratar em 2026</h2>
    <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
      {itens.map(item=><li key={item} className="flex items-start gap-2 rounded-xl bg-white/10 px-3 py-2.5 text-sm font-semibold"><Check size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-[#f7d98b]"/><span>{item}</span></li>)}
    </ul>
    <p className="mt-3 text-xs leading-relaxed text-[#f2dce4]">Válida para novas contratações. Domínio próprio segue as condições do plano.</p>
  </aside>;
}
