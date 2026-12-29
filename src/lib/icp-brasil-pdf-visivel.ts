import { Effect, Layer } from "effect";
import { PDFDocument, PDFName, PDFRef, StandardFonts } from "pdf-lib";
import { PdfCore, pdfCoreLayer } from "@signature-kit/pdf-core/pdf-core";
import type { PdfCoreEditOperations } from "@signature-kit/pdf-core/config";
import { preparePdfByteRange } from "@signature-kit/pdf/byte-range";
import { createDetachedSignedData } from "@signature-kit/cms/sign";
import { IcpBrasilPadesPolicy } from "@signature-kit/cms/icp-brasil";
import { signatures } from "@signature-kit/signatures";
import type { IdentidadeA1 } from "./icp-brasil-local";

type Metadados={emissor:string;serial:string;inicio:Date;fim:Date;hora:Date;identidade:IdentidadeA1};
const ref=(number:number)=>({number,generation:0});
const r=(o:{number:number;generation:number})=>o.number+" "+o.generation+" R";
const textoPdf=(s:string)=>"<FEFF"+s.split("").map(c=>c.charCodeAt(0).toString(16).padStart(4,"0")).join("")+">";
const dataPdf=(d:Date)=>"(D:"+d.toISOString().replace(/[-:]/g,"").slice(0,8)+d.toISOString().slice(11,19).replace(/:/g,"")+"Z)";
const dataBr=(d:Date)=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"medium",timeZone:"America/Sao_Paulo"}).format(d);

// Uma página adicional evita cobrir dados clínicos. A atualização incremental
// preserva literalmente os bytes e objetos das páginas originais.
async function paginaResumo(meta:Metadados){
  const tmp=await PDFDocument.create(),fonte=await tmp.embedFont(StandardFonts.Helvetica),bold=await tmp.embedFont(StandardFonts.HelveticaBold);
  const normalizar=(v:string)=>v.replace(/[\u0000-\u001f\u007f]/g," ").replace(/[^\u0020-\u00ff]/g," ").trim();
  const cmds=["0.10 0.28 0.23 rg 0 748 595 94 re f","1 1 1 rg"];
  function linha(v:string,x:number,y:number,size=12,negrito=false){
    const f=negrito?bold:fonte;
    cmds.push("BT /"+(negrito?"F2":"F1")+" "+size+" Tf 1 0 0 1 "+x+" "+y+" Tm "+f.encodeText(normalizar(v)).toString()+" Tj ET");
  }
  linha("ORICSE | Assinatura digital ICP-Brasil",42,795,18,true);
  linha("Resumo da assinatura incorporada a este PDF",42,770,12);
  cmds.push("0.12 0.17 0.16 rg");
  let y=706;
  function campo(rotulo:string,valor:string){
    linha(rotulo,42,y,10,true);y-=17;
    let atual="";
    const palavras=normalizar(valor).match(/.{1,60}(?:\s|$)|.{1,60}/g)||[""];
    for(const parte of palavras){
      if(fonte.widthOfTextAtSize(atual+parte,12)>500&&atual){linha(atual,42,y);y-=16;atual="";}
      atual+=parte;
    }
    if(atual){linha(atual,42,y);y-=16;}y-=13;
  }
  campo("Titular",meta.identidade.nome.slice(0,150));
  campo("Registro profissional",meta.identidade.crmv.slice(0,60));
  campo("CPF do titular","Final "+meta.identidade.cpf.replace(/\D/g,"").slice(-4));
  campo("Autoridade certificadora",meta.emissor.slice(0,200));
  campo("Número de série do certificado",meta.serial.slice(0,128));
  campo("Validade do certificado",dataBr(meta.inicio)+" a "+dataBr(meta.fim));
  campo("Data e hora da assinatura (relógio do dispositivo, Brasília)",dataBr(meta.hora));
  campo("Formato","PAdES ICP-Brasil - AD-RB - SHA-256");
  y=Math.min(y-8,170);
  if(y<78)throw Error("Resumo de assinatura excedeu a página.");
  linha("Valide o arquivo PDF assinado em:",42,y,11,true);y-=18;
  linha("https://validar.iti.gov.br/",42,y,12);y-=18;
  linha("Este resumo não é relatório oficial do ITI nem carimbo de tempo.",42,y,10);
  return new TextEncoder().encode(cmds.join("\n"));
}

/** Coloca a identificação na página final e gera exatamente uma assinatura
 * com as referências DocMDP recomendadas no Guia do Desenvolvedor VALIDAR.
 * P=2 preserva conteúdo e admite somente as alterações incrementais previstas
 * pelo PDF para preenchimento/novas assinaturas. Sem entrada /Perms, conforme
 * orientação de compatibilidade do ITI. A criptografia usa SignatureKit. */
export const prepararEAssinarPdfIti=(pdf:Uint8Array,documento:PDFDocument,meta:Metadados,modulo:WebAssembly.Module,signerLayer: ReturnType<typeof import("@signature-kit/a1/signer").a1SignaturesLayer>)=>{
  const layer=pdfCoreLayer(modulo);
  return Effect.runPromise(Effect.gen(function*(){
    const core=yield* PdfCore;
    const d=yield* core.document(pdf,{fieldNamePrefix:"OricseA1Signature"});
    const tree=documento.catalog.get(PDFName.of("Pages"));
    if(!(tree instanceof PDFRef)||d.pages.length!==documento.getPageCount()||!d.pages.length)throw Error("Estrutura de páginas inválida.");
    const parent={number:tree.objectNumber,generation:tree.generationNumber};
    const next=d.nextObjectNumber,page=ref(next),stream=ref(next+1),font=ref(next+2),bold=ref(next+3),sig=ref(next+4),widget=ref(next+5),form=ref(next+6),sigRef=ref(next+7),params=ref(next+8);
    const data=yield* Effect.promise(()=>paginaResumo(meta));
    const operations:Array<PdfCoreEditOperations[number]>=[
      {op:"standardFont",ref:font,baseFont:"Helvetica"},
      {op:"standardFont",ref:bold,baseFont:"Helvetica-Bold"},
      {op:"setStream",ref:stream,dict:"<< >>",data},
      {op:"setObject",ref:page,value:"<< /Type /Page /Parent "+r(parent)+" /MediaBox [0 0 595 842] /Resources << /Font << /F1 "+r(font)+" /F2 "+r(bold)+" >> >> /Contents "+r(stream)+" /Annots ["+r(widget)+"] >>"},
      {op:"append",target:{base:{kind:"object",ref:parent}},key:"Kids",value:r(page)},
      {op:"set",target:{base:{kind:"object",ref:parent}},key:"Count",value:String(d.pages.length+1)},
      {op:"setObject",ref:params,value:"<< /Type /TransformParams /P 2 /V /1.2 >>"},
      {op:"setObject",ref:sigRef,value:"<< /Type /SigRef /TransformMethod /DocMDP /TransformParams "+r(params)+" >>"},
      {op:"signature",ref:sig,contentsLength:32768,entries:"<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /Reason "+textoPdf("Assinatura digital pelo titular")+" /M "+dataPdf(meta.hora)+" /Name "+textoPdf(meta.identidade.nome)+" /Reference ["+r(sigRef)+"] >>"},
      {op:"setObject",ref:widget,value:"<< /Type /Annot /Subtype /Widget /FT /Sig /Rect [0 0 0 0] /V "+r(sig)+" /T (OricseA1"+crypto.randomUUID().replace(/-/g,"")+") /F 4 /P "+r(page)+" >>"}
    ];
    const catalog={base:{kind:"catalog" as const}},acro={base:{kind:"catalog" as const},path:["AcroForm"]};
    if(!d.acroForm)operations.push({op:"setObject",ref:form,value:"<< /Fields [] >>"},{op:"set",target:catalog,key:"AcroForm",value:r(form)});
    operations.push({op:"setFlags",target:acro,key:"SigFlags",flags:3},{op:"append",target:acro,key:"Fields",value:r(widget)});
    const placeholder=yield* core.edit(pdf,operations,{mode:"incremental"});
    if(!pdf.every((b,i)=>b===placeholder[i]))throw Error("Conteúdo original alterado.");
    const prepared=yield* preparePdfByteRange(placeholder);
    const [certificate,signingKey]=yield* Effect.all([signatures.certificate(),signatures.importSigningKey("rsa-sha256")],{concurrency:"unbounded"});
    const cms=yield* createDetachedSignedData({content:prepared.signedData,signingKey,certificateDer:certificate.certificateDer,chainDer:certificate.intermediateCertificates,hashAlgorithm:"sha256",icpBrasil:IcpBrasilPadesPolicy.adRbV11});
    const hex=Array.from(cms,b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
    if(hex.length>prepared.placeholderLength)throw Error("Assinatura excede o espaço PDF.");
    const padded=new TextEncoder().encode("<"+hex+"0".repeat(prepared.placeholderLength-hex.length)+">");
    const saida=Uint8Array.from(prepared.pdf);
    if(padded.length!==prepared.contentsEnd-prepared.contentsStart+1)throw Error("Tamanho de assinatura inconsistente.");
    saida.set(padded,prepared.contentsStart);
    return saida;
  }).pipe(Effect.provide(Layer.merge(layer,signerLayer))));
};
