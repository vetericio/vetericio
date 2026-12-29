import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFDict,
  PDFArray,
  PDFRawStream,
  PDFInvalidObject,
  PDFNull,
  PDFRef,
  type PDFObject,
} from "pdf-lib";

const k = (nome: string) => PDFName.of(nome);
const presente = (valor: PDFObject | undefined) => valor !== undefined && valor !== PDFNull;

export const AVISO_PDF_JA_ASSINADO =
  "Este PDF tem um marcador de assinatura digital. Preserve o arquivo original e aplique imagens na versão anterior à assinatura digital.";
export const AVISO_PDF_NAO_INSPECIONADO =
  "Não foi possível inspecionar o PDF com segurança. Use a versão original sem assinatura digital.";

// Alguns editores, incluindo LibreOffice, usam OpenAction como destino estático
// que apenas posiciona a visualização numa página do próprio PDF.
// Não aceitar dicionários de ação, JavaScript, destinos externos ou parâmetros indiretos.
function destinoInicialLocal(pdf: PDFDocument, valor: PDFObject | undefined): boolean {
  const destino = valor instanceof PDFRef ? pdf.context.lookup(valor) : valor;
  if (!(destino instanceof PDFArray)) return false;
  const itens = destino.asArray();
  const [pagina, ajuste, ...parametros] = itens;
  if (!(pagina instanceof PDFRef) || !(ajuste instanceof PDFName) ||
      !pdf.getPages().some(p => p.ref.objectNumber === pagina.objectNumber && p.ref.generationNumber === pagina.generationNumber)) return false;
  const tipo = ajuste.toString();
  const aridade: Record<string, number> = {
    "/XYZ": 3, "/Fit": 0, "/FitH": 1, "/FitV": 1,
    "/FitR": 4, "/FitB": 0, "/FitBH": 1, "/FitBV": 1,
  };
  if (!Object.prototype.hasOwnProperty.call(aridade, tipo) || parametros.length !== aridade[tipo]) return false;
  return parametros.every(p => (p instanceof PDFNumber && Number.isFinite(p.asNumber())) ||
    (tipo !== "/FitR" && p === PDFNull));
}

// A detecção estrutural é conservadora e não valida assinaturas digitais.
export function pdfTemMarcadorDeAssinatura(pdf: PDFDocument, rejeitarAtivo = false): boolean {
  const vistos = new Set<PDFObject>();
  let visitados = 0;
  const visitar = (objeto: PDFObject | undefined, profundidade = 0): boolean => {
    if (!objeto || objeto === PDFNull || vistos.has(objeto)) return false;
    if (++visitados > 200_000 || profundidade > 128 || objeto instanceof PDFInvalidObject) {
      throw new Error(AVISO_PDF_NAO_INSPECIONADO);
    }
    vistos.add(objeto);
    if (objeto instanceof PDFRef) {
      const resolvido = pdf.context.lookup(objeto);
      if (!resolvido) throw new Error(AVISO_PDF_NAO_INSPECIONADO);
      return visitar(resolvido, profundidade + 1);
    }
    if (objeto instanceof PDFRawStream) return visitar(objeto.dict, profundidade + 1);
    if (objeto instanceof PDFArray) return objeto.asArray().some((valor) => visitar(valor, profundidade + 1));
    if (!(objeto instanceof PDFDict)) return false;
    if (rejeitarAtivo && (["JavaScript","JS","AA","XFA","EmbeddedFiles","Launch","RichMedia"].some(n=>objeto.has(k(n))) || (objeto.has(k("OpenAction")) && (objeto !== pdf.catalog || !destinoInicialLocal(pdf,objeto.get(k("OpenAction"))))) || ["JavaScript","Launch","SubmitForm","ImportData","Rendition","GoToR"].some(n=>objeto.get(k("S"))===k(n)))) throw new Error(AVISO_PDF_NAO_INSPECIONADO);
    const tipo = objeto.get(k("Type"));
    if (tipo === k("Sig") || tipo === k("DocTimeStamp")) return true;
    if (objeto.has(k("ByteRange")) && objeto.has(k("Contents"))) return true;
    if (objeto.get(k("FT")) === k("Sig") && presente(objeto.get(k("V")))) return true;
    const perms = objeto.get(k("Perms"));
    const permissoes = perms instanceof PDFRef ? pdf.context.lookup(perms) : perms;
    if (permissoes instanceof PDFDict &&
        (permissoes.has(k("DocMDP")) || permissoes.has(k("UR3")) || permissoes.has(k("UR")))) return true;
    return objeto.entries().some(([, valor]) => visitar(valor, profundidade + 1));
  };
  return pdf.context.enumerateIndirectObjects().some(([, objeto]) => visitar(objeto));
}

export async function carregarPdfSemAssinatura(bytes: ArrayBuffer, rejeitarAtivo = false): Promise<PDFDocument> {
  let pdf: PDFDocument;
  let detectado: boolean;
  try {
    pdf = await PDFDocument.load(bytes.slice(0), { throwOnInvalidObject: true, updateMetadata: false });
    detectado = pdfTemMarcadorDeAssinatura(pdf, rejeitarAtivo);
  } catch {
    throw new PdfEdicaoProtegidaError(AVISO_PDF_NAO_INSPECIONADO);
  }
  if (detectado) throw new PdfEdicaoProtegidaError(AVISO_PDF_JA_ASSINADO);
  return pdf;
}

class PdfEdicaoProtegidaError extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "PdfEdicaoProtegidaError";
  }
}
