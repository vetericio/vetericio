export function baixarPdfReceita(bytes: Uint8Array<ArrayBuffer>, nome: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const ID_IMPRESSAO = "oricse-receita-para-imprimir";

async function renderizarPaginas(bytes: Uint8Array<ArrayBuffer>, sinal: AbortSignal) {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  sinal.throwIfAborted();
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const tarefa = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false });
  const destruir = () => { void tarefa.destroy().catch(() => {}); };
  sinal.addEventListener("abort", destruir, { once: true });
  try {
    const pdf = await tarefa.promise;
    const paginas: HTMLCanvasElement[] = [];
    for (let numero = 1; numero <= pdf.numPages; numero++) {
      sinal.throwIfAborted();
      const pagina = await pdf.getPage(numero);
      const viewport = pagina.getViewport({ scale: 3 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const canvasContext = canvas.getContext("2d");
      if (!canvasContext) throw new Error("Não foi possível preparar uma página para impressão.");
      await pagina.render({ canvasContext, viewport }).promise;
      paginas.push(canvas);
    }
    return paginas;
  } finally {
    sinal.removeEventListener("abort", destruir);
    if (!sinal.aborted) destruir();
  }
}

/** Usa a aba ativa. A tela do prontuário nunca faz parte da área de impressão. */
export async function imprimirPdfReceita(bytes: Uint8Array<ArrayBuffer>) {
  if (document.getElementById(ID_IMPRESSAO)) {
    throw new Error("Feche a prévia de impressão antes de imprimir novamente.");
  }
  const controle = new AbortController();
  let tempoRender = 0;
  let paginas: HTMLCanvasElement[];
  try {
    paginas = await Promise.race([
      renderizarPaginas(bytes, controle.signal),
      new Promise<never>((_, rejeitar) => {
        tempoRender = window.setTimeout(() => {
          rejeitar(new Error("A impressão demorou demais. Use Download e imprima o PDF."));
          controle.abort();
        }, 20000);
      }),
    ]);
  } finally {
    window.clearTimeout(tempoRender);
  }

  const area = document.createElement("div");
  area.id = ID_IMPRESSAO;
  area.setAttribute("aria-hidden", "true");
  area.append(...paginas);
  const estilo = document.createElement("style");
  estilo.textContent = `
    @media screen { #${ID_IMPRESSAO} { display: none !important; } }
    @media print {
      @page { size: A4 portrait; margin: 0; }
      html, body { margin: 0 !important; padding: 0 !important; background: white !important; }
      body > :not(#${ID_IMPRESSAO}) { display: none !important; }
      #${ID_IMPRESSAO} { display: block !important; }
      #${ID_IMPRESSAO} canvas {
        display: block; width: 209.8mm; height: auto; margin: 0; break-inside: avoid;
      }
      #${ID_IMPRESSAO} canvas + canvas { break-before: page; }
    }`;
  let tempoLimpeza = 0;
  const limpar = () => {
    window.removeEventListener("afterprint", limpar);
    window.clearTimeout(tempoLimpeza);
    area.remove();
    estilo.remove();
  };
  document.head.append(estilo);
  document.body.append(area);
  window.addEventListener("afterprint", limpar, { once: true });
  tempoLimpeza = window.setTimeout(limpar, 300000);
  try {
    await new Promise(resolve => window.setTimeout(resolve, 75));
    if (!estilo.sheet || !estilo.sheet.cssRules.length) {
      throw new Error("O navegador bloqueou a impressão. Use Download e imprima o PDF.");
    }
    window.print();
  } catch (erro) {
    limpar();
    throw erro;
  }
}
