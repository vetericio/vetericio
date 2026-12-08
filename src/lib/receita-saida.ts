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

/** Imprime as páginas em uma janela isolada, sem depender do visor PDF ou de frames blob. */
export async function imprimirPdfReceita(janela: Window, bytes: Uint8Array<ArrayBuffer>) {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const tarefa = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false });
  try {
    const pdf = await tarefa.promise;
    if (janela.closed) return;
    const doc = janela.document;
    doc.title = "Imprimir receita veterinária";
    const estilo = doc.createElement("style");
    estilo.textContent = `
      @page { size: A4 portrait; margin: 0; }
      body { margin: 0; background: #eee; }
      canvas { display: block; width: 210mm; height: 297mm; max-width: 100%; margin: 0 auto; background: white; }
      @media print {
        body { background: white; }
        canvas { max-width: none; break-inside: avoid; }
        canvas + canvas { break-before: page; }
      }`;
    doc.head.append(estilo);
    const paginas: HTMLCanvasElement[] = [];
    for (let numero = 1; numero <= pdf.numPages; numero++) {
      const pagina = await pdf.getPage(numero);
      const viewport = pagina.getViewport({ scale: 3 });
      const canvas = doc.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const canvasContext = canvas.getContext("2d");
      if (!canvasContext) throw new Error("Não foi possível preparar uma página para impressão.");
      await pagina.render({ canvasContext, viewport }).promise;
      paginas.push(canvas);
    }
    if (janela.closed) return;
    doc.body.replaceChildren(...paginas);
    await new Promise(resolve => window.setTimeout(resolve, 75));
    if (janela.closed) return;
    janela.focus();
    janela.print();
  } finally {
    await tarefa.destroy().catch(() => {});
  }
}
