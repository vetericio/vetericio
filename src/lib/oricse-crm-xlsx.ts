import type { lerLinhasComerciais } from "./oricse-crm-comercial";
type Resultado = ReturnType<typeof lerLinhasComerciais>;
type Resposta = { ok: true; dados: Resultado } | { ok: false; mensagem: string };

export function lerExcelCrm(arquivo: File): Promise<Resultado> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./oricse-crm-xlsx.worker.ts", import.meta.url), { type: "module" });
    const finalizar = () => { clearTimeout(timeout); worker.terminate(); };
    const falhar = (mensagem: string) => { finalizar(); reject(new Error(mensagem)); };
    const timeout = setTimeout(() => falhar("A leitura demorou demais. Tente novamente ou cole os e-mails."), 18_000);
    worker.onmessage = ({ data }: MessageEvent<Resposta>) => {
      if (!data.ok) return falhar(data.mensagem);
      finalizar();
      resolve(data.dados);
    };
    worker.onerror = () => falhar("Não foi possível iniciar a leitura. Atualize a página e tente novamente.");
    worker.onmessageerror = () => falhar("A planilha não pôde ser lida.");
    try { worker.postMessage(arquivo); }
    catch { falhar("A planilha não pôde ser aberta."); }
  });
}
