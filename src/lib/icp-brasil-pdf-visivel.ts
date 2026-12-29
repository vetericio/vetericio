import { Effect, Layer } from "effect";
import { PDFDocument, PDFName, PDFRef, PDFArray, PDFDict, PDFStream, StandardFonts } from "pdf-lib";
import { PdfCore, pdfCoreLayer } from "@signature-kit/pdf-core/pdf-core";
import type { PdfCoreEditOperations } from "@signature-kit/pdf-core/config";
import { preparePdfByteRange } from "@signature-kit/pdf/byte-range";
import { createDetachedSignedData } from "@signature-kit/cms/sign";
import { IcpBrasilPadesPolicy } from "@signature-kit/cms/icp-brasil";
import { signatures } from "@signature-kit/signatures";
import type { IdentidadeA1 } from "./icp-brasil-local";
import QRCode from "qrcode";
import { formatoCodigoA1, urlVerificacaoA1, prazoVerificacaoA1, type VerificacaoA1 } from "./icp-brasil-verificacao";

type Metadados={emissor:string;serial:string;inicio:Date;fim:Date;hora:Date;identidade:IdentidadeA1;verificacao?:VerificacaoA1};
const ref=(number:number)=>({number,generation:0});
const r=(o:{number:number;generation:number})=>o.number+" "+o.generation+" R";
const textoPdf=(s:string)=>"<FEFF"+s.split("").map(c=>c.charCodeAt(0).toString(16).padStart(4,"0")).join("")+">";
const dataPdf=(d:Date)=>"(D:"+d.toISOString().replace(/[-:]/g,"").slice(0,8)+d.toISOString().slice(11,19).replace(/:/g,"")+"Z)";
const dataBr=(d:Date)=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"medium",timeZone:"America/Sao_Paulo"}).format(d);

const numero=(n:number)=>Number(n.toFixed(4)).toString();
type Caixa={x:number;y:number;width:number;height:number};
function caixaPdf(c:Caixa){return "["+[c.x,c.y,c.x+c.width,c.y+c.height].map(numero).join(" ")+"]";}
function uniao(a:Caixa,b:Caixa):Caixa{
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
  return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};
}
// Rodapé na própria página final. Estende a caixa da página, mas não cobre,
// redimensiona ou altera os objetos e as coordenadas do conteúdo original.
export function geometriaSelo(c:Caixa,rotacao:number,altura:number){
  const rot=((rotacao%360)+360)%360,x=c.x,y=c.y,w=c.width,h=c.height;
  if(![0,90,180,270].includes(rot)||![x,y,w,h,altura].every(Number.isFinite)||w<=0||h<=0||altura<=0)throw Error("Dimensões PDF inválidas.");
  if(rot===90)return {caixa:{x,y,width:w+altura,height:h},matriz:[0,1,-1,0,x+w+altura,y],largura:h};
  if(rot===180)return {caixa:{x,y,width:w,height:h+altura},matriz:[-1,0,0,-1,x+w,y+h+altura],largura:w};
  if(rot===270)return {caixa:{x:x-altura,y,width:w+altura,height:h},matriz:[0,-1,1,0,x-altura,y+h],largura:h};
  return {caixa:{x,y:y-altura,width:w,height:h+altura},matriz:[1,0,0,1,x,y-altura],largura:w};
}
function refsPagina(documento:PDFDocument,valor:unknown,stream=false):PDFRef[]{
  if(!valor)return [];
  const objeto=valor instanceof PDFRef?documento.context.lookup(valor):valor;
  if(stream&&objeto instanceof PDFStream&&valor instanceof PDFRef)return [valor];
  if(objeto instanceof PDFArray&&objeto.asArray().every(x=>x instanceof PDFRef))return objeto.asArray() as PDFRef[];
  throw Error("Objetos de página não suportados.");
}
async function renderSelo(meta:Metadados,largura:number,normal:string,negrito:string){
  if(largura<240||largura>3000)throw Error("Página sem largura suficiente.");
  const tmp=await PDFDocument.create(),fonte=await tmp.embedFont(StandardFonts.Helvetica),bold=await tmp.embedFont(StandardFonts.HelveticaBold);
  const sanitizar=(v:string)=>v.replace(/[\u0000-\u001f\u007f]/g," ").replace(/[^\u0020-\u00ff]/g," ").trim();
  if(meta.verificacao&&(!formatoCodigoA1.test(meta.verificacao.codigo)||prazoVerificacaoA1(meta.verificacao.prazoDias)===null))throw Error("Código de verificação inválido.");
  const qrUrl=meta.verificacao?urlVerificacaoA1(meta.verificacao.id):"https://validar.iti.gov.br/";
  const qrDim=largura<360?70:86, qrX=largura-qrDim-10, textoLargura=qrX-22;
  const filas:{texto:string;tamanho:number;bold:boolean}[]=[];
  function fila(text:string,tamanho=9,b=false){
    let linha="";const f=b?bold:fonte;
    for(const c of sanitizar(text)){
      if(linha&&f.widthOfTextAtSize(linha+c,tamanho)>textoLargura){filas.push({texto:linha,tamanho,bold:b});linha="";}
      linha+=c;
    }
    if(linha)filas.push({texto:linha,tamanho,bold:b});
  }
  fila("ASSINADO DIGITALMENTE · ICP-BRASIL",11,true);
  fila(meta.identidade.nome,11,true);
  fila(meta.identidade.crmv+" | CPF final "+meta.identidade.cpf.replace(/\D/g,"").slice(-4));
  fila("Data e hora: "+dataBr(meta.hora)+" (Brasília)");
  fila("AC: "+meta.emissor.slice(0,200));
  fila("Série: "+meta.serial.slice(0,128));
  fila("Validade: "+dataBr(meta.inicio)+" a "+dataBr(meta.fim),8);
  if(meta.verificacao){fila("Verificação: "+qrUrl,8);fila("Código: "+meta.verificacao.codigo,9,true);fila("Acesso protegido por "+prazoVerificacaoA1(meta.verificacao.prazoDias)+" dias.",8);}
  fila("VALIDAR: https://validar.iti.gov.br/ · PAdES AD-RB",8);
  fila("Visualização ORICSE, não é relatório do ITI nem carimbo de tempo.",7.5);
  const altura=Math.max(qrDim+31,filas.reduce((a,f)=>a+f.tamanho+4,0)+22);
  const cmds=["1 1 1 rg 0 0 "+numero(largura)+" "+numero(altura)+" re f","0.14 0.36 0.29 RG 0.7 w 8 5 "+numero(largura-16)+" "+numero(altura-10)+" re S","0.09 0.24 0.19 rg"];
  let y=altura-16;
  for(const f of filas){const font=f.bold?bold:fonte;y-=f.tamanho;cmds.push("BT /"+(f.bold?negrito:normal)+" "+numero(f.tamanho)+" Tf 1 0 0 1 14 "+numero(y)+" Tm "+font.encodeText(f.texto).toString()+" Tj ET");y-=4;}
  const qr=QRCode.create(qrUrl,{errorCorrectionLevel:"M"}).modules;
  const lado=qrDim/(qr.size+8),qy=(altura-qrDim)/2;
  cmds.push("1 1 1 rg "+numero(qrX)+" "+numero(qy)+" "+numero(qrDim)+" "+numero(qrDim)+" re f","0 0 0 rg");
  for(let row=0;row<qr.size;row++)for(let col=0;col<qr.size;col++)if(qr.get(row,col))cmds.push(numero(qrX+(col+4)*lado)+" "+numero(qy+(qr.size-row+3)*lado)+" "+numero(lado)+" "+numero(lado)+" re f");
  return {altura,cmds,qrUrl,qrX,qy,qrDim};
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
    const paginas=documento.getPages();
    if(d.pages.length!==paginas.length||!paginas.length)throw Error("Estrutura de páginas inválida.");
    const pagina=paginas[paginas.length-1],page={number:pagina.ref.objectNumber,generation:pagina.ref.generationNumber};
    const next=d.nextObjectNumber,prefixo=ref(next),stream=ref(next+1),font=ref(next+2),bold=ref(next+3),sig=ref(next+4),widget=ref(next+5),form=ref(next+6),sigRef=ref(next+7),params=ref(next+8),link=ref(next+9);
    const chave="OricseA1"+crypto.randomUUID().replace(/-/g,""),n1=chave+"A",n2=chave+"B";
    const crop=pagina.getCropBox(),media=pagina.getMediaBox(),rot=pagina.getRotation().angle;
    const largura=geometriaSelo(crop,rot,1).largura;
    const selo=yield* Effect.promise(()=>renderSelo(meta,largura,n1,n2));
    const geo=geometriaSelo(crop,rot,selo.altura);
    const recursos=(pagina.node.Resources()??PDFDict.withContext(documento.context)).clone(documento.context);
    const fonts=(recursos.lookupMaybe(PDFName.of("Font"),PDFDict)??PDFDict.withContext(documento.context)).clone(documento.context);
    fonts.set(PDFName.of(n1),PDFRef.of(font.number,font.generation));
    fonts.set(PDFName.of(n2),PDFRef.of(bold.number,bold.generation));recursos.set(PDFName.of("Font"),fonts);
    const contents=refsPagina(documento,pagina.node.get(PDFName.of("Contents")),true);
    const annots=refsPagina(documento,pagina.node.get(PDFName.of("Annots")));
    const alvo={base:{kind:"object" as const,ref:page}};
    const [a,b,c,e,f,g]=geo.matriz;
    const ponto=(x:number,y:number)=>[a*x+c*y+f,b*x+e*y+g];
    const ps=[ponto(selo.qrX,selo.qy),ponto(selo.qrX+selo.qrDim,selo.qy+selo.qrDim)];
    const qrRect="["+[Math.min(ps[0][0],ps[1][0]),Math.min(ps[0][1],ps[1][1]),Math.max(ps[0][0],ps[1][0]),Math.max(ps[0][1],ps[1][1])].map(numero).join(" ")+"]";
    const data=new TextEncoder().encode(["Q","q",geo.matriz.map(numero).join(" ")+" cm",...selo.cmds,"Q"].join("\n"));
    const operations:Array<PdfCoreEditOperations[number]>=[
      {op:"standardFont",ref:font,baseFont:"Helvetica"},
      {op:"standardFont",ref:bold,baseFont:"Helvetica-Bold"},
      {op:"setStream",ref:prefixo,dict:"<< >>",data:new TextEncoder().encode("q\n")},
      {op:"setStream",ref:stream,dict:"<< >>",data},
      {op:"set",target:alvo,key:"MediaBox",value:caixaPdf(uniao(media,geo.caixa))},
      {op:"set",target:alvo,key:"CropBox",value:caixaPdf(geo.caixa)},
      {op:"set",target:alvo,key:"Resources",value:recursos.toString()},
      {op:"set",target:alvo,key:"Contents",value:"["+[r(prefixo),...contents.map(x=>x.toString()),r(stream)].join(" ")+"]"},
      {op:"setObject",ref:params,value:"<< /Type /TransformParams /P 2 /V /1.2 >>"},
      {op:"setObject",ref:sigRef,value:"<< /Type /SigRef /TransformMethod /DocMDP /TransformParams "+r(params)+" >>"},
      {op:"signature",ref:sig,contentsLength:32768,entries:"<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /Reason "+textoPdf("Assinatura digital pelo titular")+" /M "+dataPdf(meta.hora)+" /Name "+textoPdf(meta.identidade.nome)+" /Reference ["+r(sigRef)+"] >>"},
      {op:"setObject",ref:widget,value:"<< /Type /Annot /Subtype /Widget /FT /Sig /Rect [0 0 0 0] /V "+r(sig)+" /T (OricseA1"+crypto.randomUUID().replace(/-/g,"")+") /F 4 /P "+r(page)+" >>"},
      {op:"setObject",ref:link,value:"<< /Type /Annot /Subtype /Link /Rect "+qrRect+" /Border [0 0 0] /A << /S /URI /URI ("+selo.qrUrl+") >> /P "+r(page)+" >>"},
      {op:"set",target:alvo,key:"Annots",value:"["+[...annots.map(x=>x.toString()),r(widget),r(link)].join(" ")+"]"}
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
