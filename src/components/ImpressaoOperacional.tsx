import { useRef, useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { imprimirPdfReceita } from "@/lib/receita-saida";

type Linha = readonly [rotulo: string, valor: string | undefined];

export type ResumoOperacional = {
  titulo: string;
  campos: Linha[];
  colunas?: readonly string[];
  itens?: readonly (readonly string[])[];
  totais?: Linha[];
  notas?: Linha[];
};

const idArea = "oricse-resumo-para-imprimir";
const classe = "inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-50";

/** Imprime somente o resumo escolhido na aba atual. Não exporta o DOM da tela nem grava dados. */
export function imprimirResumoOperacional(resumo: ResumoOperacional) {
  if (document.getElementById(idArea) || document.getElementById("oricse-receita-para-imprimir")) {
    throw new Error("Feche a prévia de impressão antes de imprimir novamente.");
  }

  const area = document.createElement("article");
  area.id = idArea;
  area.setAttribute("aria-hidden", "true");
  const texto = <T extends keyof HTMLElementTagNameMap>(tag: T, valor: string) => {
    const no = document.createElement(tag);
    no.textContent = valor;
    return no;
  };
  const adicionarCampos = (linhas: Linha[] | undefined) => {
    const visiveis = linhas?.filter(([, valor]) => Boolean(valor?.trim()));
    if (!visiveis?.length) return;
    const lista = document.createElement("dl");
    for (const [rotulo, valor] of visiveis) {
      const bloco = document.createElement("div");
      bloco.append(texto("dt", rotulo), texto("dd", valor ?? ""));
      lista.append(bloco);
    }
    area.append(lista);
  };

  area.append(texto("h1", resumo.titulo));
  adicionarCampos(resumo.campos);
  if (resumo.colunas?.length && resumo.itens?.length) {
    const tabela = document.createElement("table");
    const cabecalho = tabela.createTHead().insertRow();
    for (const rotulo of resumo.colunas) {
      const coluna = texto("th", rotulo);
      coluna.scope = "col";
      cabecalho.append(coluna);
    }
    const corpo = tabela.createTBody();
    for (const item of resumo.itens) {
      const linha = corpo.insertRow();
      for (const valor of item) linha.append(texto("td", valor));
    }
    area.append(tabela);
  }
  adicionarCampos(resumo.totais);
  adicionarCampos(resumo.notas);
  area.append(texto("footer", "ORICSE · Resumo do sistema. Não é documento fiscal."));

  const estilo = document.createElement("style");
  estilo.textContent = `
    @media screen { #${idArea} { display: none !important; } }
    @media print {
      @page { size: A4 portrait; margin: 14mm; }
      html, body { margin: 0 !important; padding: 0 !important; min-height: 0 !important; background: white !important; }
      body > :not(#${idArea}) { display: none !important; }
      #${idArea} { display: block !important; color: #141414; background: #fff; font: 10pt/1.4 Arial, sans-serif; overflow-wrap: anywhere; }
      #${idArea} h1 { font-size: 19pt; margin: 0 0 12pt; font-weight: 700; }
      #${idArea} dl { margin: 0 0 12pt; }
      #${idArea} dl > div { margin-bottom: 5pt; break-inside: avoid; }
      #${idArea} dt { display: inline; font-weight: 700; }
      #${idArea} dt::after { content: ": "; }
      #${idArea} dd { display: inline; margin: 0; white-space: pre-wrap; }
      #${idArea} table { width: 100%; border-collapse: collapse; margin-bottom: 12pt; text-align: left; }
      #${idArea} thead { display: table-header-group; }
      #${idArea} tr { break-inside: avoid; }
      #${idArea} th, #${idArea} td { border-bottom: 1px solid #bbb; padding: 5pt; vertical-align: top; }
      #${idArea} th { font-weight: 700; }
      #${idArea} footer { font-size: 9pt; border-top: 1px solid #bbb; padding-top: 8pt; }
    }`;
  let tempo = 0;
  const limpar = () => {
    window.removeEventListener("afterprint", limpar);
    window.clearTimeout(tempo);
    area.remove();
    estilo.remove();
  };

  document.head.append(estilo);
  document.body.append(area);
  window.addEventListener("afterprint", limpar, { once: true });
  tempo = window.setTimeout(limpar, 300000);
  try {
    if (!estilo.sheet?.cssRules.length) throw new Error("O navegador não preparou esta impressão.");
    window.print();
  } catch (erro) {
    limpar();
    throw erro;
  }
}

export function BotaoImprimirOperacional({ rotulo, montar, className }: {
  rotulo: string;
  montar: () => ResumoOperacional;
  className?: string;
}) {
  return (
    <button type="button" className={className ?? classe} onClick={() => {
      try { imprimirResumoOperacional(montar()); }
      catch (erro) { toast.error(erro instanceof Error ? erro.message : "Não foi possível imprimir."); }
    }}>
      <Printer size={16} aria-hidden="true" /> {rotulo}
    </button>
  );
}

/** Reimprime o PDF que já está aberto. Não cria outra receita, via ou autorização. */
export function BotaoImprimirPdfArquivado({ bytes }: { bytes: Uint8Array }) {
  const [ocupado, setOcupado] = useState(false);
  const emCurso = useRef(false);
  async function imprimir() {
    if (emCurso.current) return;
    emCurso.current = true;
    setOcupado(true);
    try { await imprimirPdfReceita(bytes.slice()); }
    catch (erro) { toast.error(erro instanceof Error ? erro.message : "Não foi possível imprimir. Use Baixar."); }
    finally { emCurso.current = false; setOcupado(false); }
  }
  return (
    <button type="button" className={classe} disabled={ocupado} onClick={() => void imprimir()}>
      <Printer size={16} aria-hidden="true" /> {ocupado ? "Preparando…" : "Imprimir"}
    </button>
  );
}
