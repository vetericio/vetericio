import { CreditosOricse } from "@/components/CreditosOricse";
import { Backup } from "@/components/Backup";
import { VERSAO } from "@/lib/versao";

export function Rodape() {
  const anoAtual = new Date().getFullYear();

  return (
    <footer className="mx-auto w-full max-w-5xl px-4 pb-8 text-center">
      <Backup mostrarBotao={false} />
      <div className="mt-3 text-xs leading-relaxed text-muted-foreground">
        <CreditosOricse />
      </div>
      <p className="mt-1 text-center text-[9px] text-muted-foreground/70">
        © {anoAtual} · Versão {VERSAO}
      </p>
    </footer>
  );
}
