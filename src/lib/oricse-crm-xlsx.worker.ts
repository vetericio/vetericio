import { unzipSync, zipSync } from "fflate";
import { readSheet } from "read-excel-file/web-worker";
import { lerLinhasComerciais } from "./oricse-crm-comercial";

const limiteDescompactado = 24 * 1024 * 1024;
const limiteEntradas = 1200;

// O leitor tenta criar um worker blob para entradas muito comprimidas. A CSP
// não permite. Descompactar e remontar sem compressão aqui mantém a leitura
// num worker de mesma origem, sem mudar a política do site ou enviar o arquivo.
self.onmessage = async (evento: MessageEvent<File>) => {
  try {
    let tamanho=0, entradas=0;
    const bytes = new Uint8Array(await evento.data.arrayBuffer());
    const xml = unzipSync(bytes, {filter: (entrada) => {
      if (++entradas > limiteEntradas) throw new Error("A planilha tem conteúdo demais para ler.");
      if (!/\.xml(?:\.rels)?$/.test(entrada.name)) return false;
      tamanho += entrada.originalSize;
      if (tamanho > limiteDescompactado) throw new Error("A planilha é grande demais depois de descompactar.");
      return true;
    }});
    const arquivoSemCompressao = zipSync(xml,{level:0});
    const dados = lerLinhasComerciais(await readSheet(new Blob([arquivoSemCompressao])));
    self.postMessage({ ok: true, dados });
  } catch (erro) {
    const mensagem = erro instanceof Error && /cabeçalho|A planilha/.test(erro.message)
      ? erro.message : "O arquivo não pôde ser lido. Confira se é uma planilha .xlsx.";
    self.postMessage({ ok: false, mensagem });
  }
};
