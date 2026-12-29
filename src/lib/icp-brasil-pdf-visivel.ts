import { Effect, Layer } from "effect";
import { PDFDocument, PDFName, PDFRef, PDFArray, PDFDict, PDFStream, PDFNumber, PDFNull, StandardFonts } from "pdf-lib";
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
// A4 físico em pontos PDF (1/72 pol). A rotação original é preservada;
// só o modo A1 acomoda o conteúdo original, sem distorção nem corte.
export const A4_CURTO=210*72/25.4,A4_LONGO=297*72/25.4;
export const MARGEM_A4=18, ESPACO_SELO_A4=8;
function intersecao(a:Caixa,b:Caixa):Caixa{
  const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),width=Math.min(a.x+a.width,b.x+b.width)-x,height=Math.min(a.y+a.height,b.y+b.height)-y;
  if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)throw Error("Caixa PDF inválida.");
  return {x,y,width,height};
}
function pontoMatriz(m:number[],x:number,y:number){return [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];}
function retanguloTransformado(m:number[],c:Caixa):Caixa{
  const pontos=[pontoMatriz(m,c.x,c.y),pontoMatriz(m,c.x+c.width,c.y+c.height)];
  return {x:Math.min(pontos[0][0],pontos[1][0]),y:Math.min(pontos[0][1],pontos[1][1]),width:Math.abs(pontos[1][0]-pontos[0][0]),height:Math.abs(pontos[1][1]-pontos[0][1])};
}
export function geometriaPaginaA4(crop:Caixa,rotacao:number,alturaSelo=0){
  const rot=((rotacao%360)+360)%360;
  if(![0,90,180,270].includes(rot)||![crop.x,crop.y,crop.width,crop.height,alturaSelo].every(Number.isFinite)||crop.width<=0||crop.height<=0||alturaSelo<0)throw Error("Dimensões PDF inválidas.");
  const trocado=rot===90||rot===270;
  const retrato=(trocado?crop.height:crop.width)<=(trocado?crop.width:crop.height);
  const largura=retrato?A4_CURTO:A4_LONGO,altura=retrato?A4_LONGO:A4_CURTO;
  const caixa={x:0,y:0,width:trocado?altura:largura,height:trocado?largura:altura};
  const m=rot===90?[0,1,-1,0,caixa.width,0]:rot===180?[-1,0,0,-1,caixa.width,caixa.height]:rot===270?[0,-1,1,0,0,caixa.height]:[1,0,0,1,0,0];
  const inferior=MARGEM_A4+(alturaSelo?alturaSelo+ESPACO_SELO_A4:0);
  const visual={x:MARGEM_A4,y:inferior,width:largura-2*MARGEM_A4,height:altura-MARGEM_A4-inferior};
  if(visual.height<=0)throw Error("Selo não cabe numa folha A4.");
  const area=retanguloTransformado(m,visual);
  const escala=Math.min(1,area.width/crop.width,area.height/crop.height);
  const tx=area.x+(area.width-crop.width*escala)/2-crop.x*escala;
  const ty=area.y+(area.height-crop.height*escala)/2-crop.y*escala;
  const transformacao=[escala,0,0,escala,tx,ty];
  const [sx,sy]=pontoMatriz(m,MARGEM_A4,MARGEM_A4);
  const matrizSelo=[m[0],m[1],m[2],m[3],sx,sy];
  return {caixa,largura,altura,area,transformacao,matrizSelo,larguraSelo:largura-2*MARGEM_A4,escala};
}
type Operacao=PdfCoreEditOperations[number];
type AlvoRef={base:{kind:"object";ref:{number:number;generation:number}}};
const alvoRef=(p:PDFRef):AlvoRef=>({base:{kind:"object",ref:{number:p.objectNumber,generation:p.generationNumber}}});
function listaNumeros(pdf:PDFDocument,v:unknown):number[]{
  const obj=v instanceof PDFRef?pdf.context.lookup(v):v;
  if(!(obj instanceof PDFArray))throw Error("Coordenadas de anotação inválidas.");
  return obj.asArray().map(n=>{const valor=n instanceof PDFRef?pdf.context.lookup(n):n;if(!(valor instanceof PDFNumber)||!Number.isFinite(valor.asNumber()))throw Error("Coordenadas de anotação inválidas.");return valor.asNumber();});
}
const listaPdf=(v:number[])=>"["+v.map(numero).join(" ")+"]";
function transformarAnotacao(pdf:PDFDocument,p:PDFRef,m:number[],crop:Caixa,ops:Operacao[],vistos:Set<string>){
  const chave=p.toString();if(vistos.has(chave))return;vistos.add(chave);
  const d=pdf.context.lookup(p);
  if(!(d instanceof PDFDict))throw Error("Anotação inválida.");
  const alvo=alvoRef(p),get=(k:string)=>d.get(PDFName.of(k));
  const set=(key:string,value:string)=>ops.push({op:"set",target:alvo,key,value});
  // Anotações antes limitadas pelo CropBox não podem invadir o rodapé A4.
  const pares=(v:number[])=>{if(v.length%2)throw Error("Coordenadas de anotação inválidas.");const a:number[]=[];for(let i=0;i<v.length;i+=2){
    const x=Math.max(crop.x,Math.min(crop.x+crop.width,v[i])),y=Math.max(crop.y,Math.min(crop.y+crop.height,v[i+1]));
    a.push(...pontoMatriz(m,x,y));
  }return a;};
  const rect=get("Rect");
  if(rect){const v=listaNumeros(pdf,rect);if(v.length!==4)throw Error("Anotação inválida.");set("Rect",listaPdf(pares(v)));}
  for(const k of ["QuadPoints","L","Vertices","CL"]){const v=get(k);if(v)set(k,listaPdf(pares(listaNumeros(pdf,v))));}
  const rd=get("RD");if(rd)set("RD",listaPdf(listaNumeros(pdf,rd).map(n=>n*m[0])));
  const tinta=get("InkList");
  if(tinta){const arr=tinta instanceof PDFRef?pdf.context.lookup(tinta):tinta;if(!(arr instanceof PDFArray))throw Error("Anotação inválida.");set("InkList","["+arr.asArray().map(v=>listaPdf(pares(listaNumeros(pdf,v)))).join(" ")+"]");}
  const popup=get("Popup");if(popup instanceof PDFRef)transformarAnotacao(pdf,popup,m,crop,ops,vistos);
}
function destinoTransformado(pdf:PDFDocument,v:unknown,map:Map<string,number[]>):string|null{
  const d=v instanceof PDFRef?pdf.context.lookup(v):v;
  if(!(d instanceof PDFArray))return null;
  const itens=d.asArray();const [pagina,tipo]=itens;
  if(!(pagina instanceof PDFRef)||!(tipo instanceof PDFName))return null;
  const m=map.get(pagina.toString());if(!m)return null;
  const nomes=tipo.toString();
  const indices:Record<string,[number,boolean][]>= {"/XYZ":[[2,true],[3,false]],"/FitH":[[2,false]],"/FitBH":[[2,false]],"/FitV":[[2,true]],"/FitBV":[[2,true]],"/FitR":[[2,true],[3,false],[4,true],[5,false]]};
  if(!indices[nomes])return null;
  const partes=itens.map(x=>x.toString());
  for(const [i,x] of indices[nomes]){const v=itens[i];if(v instanceof PDFNumber)partes[i]=numero(v.asNumber()*m[0]+(x?m[4]:m[5]));else if(v!==PDFNull)return null;}
  return "["+partes.join(" ")+"]";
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
  // Modelo compacto em duas colunas, com texto vetorial e QR de 25,4 mm.
  // A altura cresce quando os dados precisam de mais linhas, sem reduzir a
  // legibilidade, cortar nomes/certificados ou cobrir o documento original.
  const qrDim=72, qrX=largura-qrDim-8, margem=8, fimTexto=qrX-6, textoLargura=fimTexto-margem;
  const duasColunas=textoLargura>=420, separador=margem+textoLargura*0.49;
  const colDireita=separador+6;
  type Linha={texto:string;tamanho:number;bold:boolean;x:number;y:number};
  const linhas:Linha[]=[];
  function escrever(text:string,x:number,w:number,y:number,tamanho=8,b=false,espaco=1.5){
    const f=b?bold:fonte;
    let linha="";
    const avancar=()=>{
      if(!linha)return;
      linhas.push({texto:linha.trimEnd(),tamanho,bold:b,x,y:y+tamanho});
      y+=tamanho+espaco;
      linha="";
    };
    for(const palavra of sanitizar(text).split(/ +/)){
      if(!palavra)continue;
      if(linha&&f.widthOfTextAtSize(linha+" "+palavra,tamanho)>w)avancar();
      if(linha)linha+=" ";
      for(const c of palavra){
        if(linha&&f.widthOfTextAtSize(linha+c,tamanho)>w)avancar();
        linha+=c;
      }
    }
    avancar();
    return y;
  }
  const cpf=meta.identidade.cpf.replace(/\D/g,"").slice(-4);
  let esquerda=4;
  const larguraEsq=duasColunas?separador-margem-5:textoLargura;
  esquerda=escrever(meta.identidade.nome,margem,larguraEsq,esquerda,9.5,true);
  esquerda=escrever(meta.identidade.crmv+" | CPF final "+cpf,margem,larguraEsq,esquerda);
  esquerda=escrever("ASSINADO DIGITALMENTE · ICP-BRASIL",margem,larguraEsq,esquerda,8,true);
  esquerda=escrever("Data/hora: "+dataBr(meta.hora)+" (Brasília)",margem,larguraEsq,esquerda,7.8);
  let direita=duasColunas?4:esquerda+2;
  const rightX=duasColunas?colDireita:margem,rightW=duasColunas?fimTexto-colDireita:textoLargura;
  direita=escrever("AC: "+meta.emissor,rightX,rightW,direita,8);
  direita=escrever("Série: "+meta.serial,rightX,rightW,direita,8);
  direita=escrever("Validade do certificado:",rightX,rightW,direita,7.8,true);
  direita=escrever(dataBr(meta.inicio)+" a "+dataBr(meta.fim),rightX,rightW,direita,7.5);
  const divisao=Math.max(esquerda,direita)+0.5;
  let y=divisao+2;
  if(meta.verificacao){
    y=escrever("Verificação: "+qrUrl,margem,textoLargura,y,7.5);
    const codigo="Código: "+meta.verificacao.codigo;
    const prazo="Acesso protegido por "+prazoVerificacaoA1(meta.verificacao.prazoDias)+" dias.";
    const codigoW=bold.widthOfTextAtSize(codigo,8);
    const prazoW=fonte.widthOfTextAtSize(prazo,7.5);
    if(codigoW+10+prazoW<=textoLargura){
      escrever(codigo,margem,codigoW+0.1,y,8,true);
      escrever(prazo,margem+codigoW+10,prazoW+0.1,y,7.5);
      y+=9.5;
    }else{
      y=escrever(codigo,margem,textoLargura,y,8,true);
      y=escrever(prazo,margem,textoLargura,y,7.5);
    }
  }
  y=escrever("VALIDAR: https://validar.iti.gov.br/ · PAdES AD-RB | Visualização ORICSE, não é relatório do ITI nem carimbo de tempo.",margem,textoLargura,y,7.2);
  const altura=Math.max(qrDim+6,y+3);
  const cmds=["1 1 1 rg 0 0 "+numero(largura)+" "+numero(altura)+" re f",
    "0.14 0.36 0.29 RG 0.9 w "+numero(margem)+" "+numero(altura-1.2)+" m "+numero(largura-margem)+" "+numero(altura-1.2)+" l S",
    "0.14 0.36 0.29 RG 0.9 w "+numero(margem)+" 1.2 m "+numero(largura-margem)+" 1.2 l S",
    "0.56 0.65 0.60 RG 0.45 w "+numero(margem)+" "+numero(altura-divisao)+" m "+numero(fimTexto)+" "+numero(altura-divisao)+" l S"];
  if(duasColunas)cmds.push(numero(separador)+" "+numero(altura-4)+" m "+numero(separador)+" "+numero(altura-divisao-0.5)+" l S");
  cmds.push("0.09 0.24 0.19 rg");
  for(const f of linhas){const font=f.bold?bold:fonte;cmds.push("BT /"+(f.bold?negrito:normal)+" "+numero(f.tamanho)+" Tf 1 0 0 1 "+numero(f.x)+" "+numero(altura-f.y)+" Tm "+font.encodeText(f.texto).toString()+" Tj ET");}
  const qr=QRCode.create(qrUrl,{errorCorrectionLevel:"M"}).modules;
  const lado=qrDim/(qr.size+8),qy=(altura-qrDim)/2;
  cmds.push("1 1 1 rg "+numero(qrX)+" "+numero(qy)+" "+numero(qrDim)+" "+numero(qrDim)+" re f","0 0 0 rg");
  for(let row=0;row<qr.size;row++)for(let col=0;col<qr.size;col++)if(qr.get(row,col))cmds.push(numero(qrX+(col+4)*lado)+" "+numero(qy+(qr.size-row+3)*lado)+" "+numero(lado)+" "+numero(lado)+" re f");
  return {altura,cmds,qrUrl,qrX,qy,qrDim};
}
/** Acomoda todos os documentos não assinados em A4, preserva conteúdo e
 * referências, coloca a identificação dentro da última página antes de gerar exatamente uma assinatura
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
    let next=d.nextObjectNumber;const novo=()=>ref(next++);
    const font=novo(),bold=novo(),sig=novo(),widget=novo(),form=novo(),sigRef=novo(),params=novo(),link=novo();
    const chave="OricseA1"+crypto.randomUUID().replace(/-/g,""),n1=chave+"A",n2=chave+"B";
    const cropFinal=intersecao(pagina.getCropBox(),pagina.getMediaBox()),rotFinal=pagina.getRotation().angle;
    const selo=yield* Effect.promise(()=>renderSelo(meta,geometriaPaginaA4(cropFinal,rotFinal).larguraSelo,n1,n2));
    const geoFinal=geometriaPaginaA4(cropFinal,rotFinal,selo.altura);
    const recursos=(pagina.node.Resources()??PDFDict.withContext(documento.context)).clone(documento.context);
    const fonts=(recursos.lookupMaybe(PDFName.of("Font"),PDFDict)??PDFDict.withContext(documento.context)).clone(documento.context);
    fonts.set(PDFName.of(n1),PDFRef.of(font.number,font.generation));
    fonts.set(PDFName.of(n2),PDFRef.of(bold.number,bold.generation));recursos.set(PDFName.of("Font"),fonts);
    const alvo=alvoRef(pagina.ref),annots=refsPagina(documento,pagina.node.get(PDFName.of("Annots")));
    const qr=retanguloTransformado(geoFinal.matrizSelo,{x:selo.qrX,y:selo.qy,width:selo.qrDim,height:selo.qrDim});
    const qrRect=caixaPdf(qr);
    const operations:Array<Operacao>=[
      {op:"standardFont",ref:font,baseFont:"Helvetica"},
      {op:"standardFont",ref:bold,baseFont:"Helvetica-Bold"}
    ];
    const mapas=new Map<string,number[]>();
    const anotacoes=new Set<string>();
    for(let i=0;i<paginas.length;i++){
      const p=paginas[i],ultimo=i===paginas.length-1;
      const crop=intersecao(p.getCropBox(),p.getMediaBox());
      const geo=ultimo?geoFinal:geometriaPaginaA4(crop,p.getRotation().angle);
      mapas.set(p.ref.toString(),geo.transformacao);
      const t=alvoRef(p.ref),prefixo=novo(),sufixo=novo();
      const contents=refsPagina(documento,p.node.get(PDFName.of("Contents")),true);
      const entrada=["q",geo.transformacao.map(numero).join(" ")+" cm",[crop.x,crop.y,crop.width,crop.height].map(numero).join(" ")+" re W n"].join("\n")+"\n";
      const saida=ultimo?["Q","q",geo.matrizSelo.map(numero).join(" ")+" cm",...selo.cmds,"Q"].join("\n"):"Q\n";
      operations.push({op:"setStream",ref:prefixo,dict:"<< >>",data:new TextEncoder().encode(entrada)},{op:"setStream",ref:sufixo,dict:"<< >>",data:new TextEncoder().encode(saida)});
      // MediaBox/CropBox físicas A4. Todos os boxes de impressão existentes
      // também são normalizados para que o visualizador/impressora não corte.
      for(const key of ["MediaBox","CropBox","TrimBox","BleedBox","ArtBox"])operations.push({op:"set",target:t,key,value:caixaPdf(geo.caixa)});
      operations.push({op:"set",target:t,key:"UserUnit",value:"1"},{op:"set",target:t,key:"Contents",value:"["+[r(prefixo),...contents.map(x=>x.toString()),r(sufixo)].join(" ")+"]"});
      for(const a of refsPagina(documento,p.node.get(PDFName.of("Annots"))))transformarAnotacao(documento,a,geo.transformacao,crop,operations,anotacoes);
    }
    // Ajuste dos destinos estáticos já existentes para a nova posição do conteúdo.
    const catalog={base:{kind:"catalog" as const}},acro={base:{kind:"catalog" as const},path:["AcroForm"]};
    const abertura=destinoTransformado(documento,documento.catalog.get(PDFName.of("OpenAction")),mapas);
    if(abertura)operations.push({op:"set",target:catalog,key:"OpenAction",value:abertura});
    for(const p of paginas)for(const a of refsPagina(documento,p.node.get(PDFName.of("Annots")))){
      const ad=documento.context.lookup(a);if(!(ad instanceof PDFDict))continue;
      const dest=destinoTransformado(documento,ad.get(PDFName.of("Dest")),mapas);
      if(dest)operations.push({op:"set",target:alvoRef(a),key:"Dest",value:dest});
      const ac=ad.lookupMaybe(PDFName.of("A"),PDFDict);
      if(ac&&ac.get(PDFName.of("S"))===PDFName.of("GoTo")){
        const go=destinoTransformado(documento,ac.get(PDFName.of("D")),mapas);
        if(go){
          // A ação continua estática e local; mantenha o restante do dicionário.
          const acRef=ad.get(PDFName.of("A"));
          if(acRef instanceof PDFRef)operations.push({op:"set",target:alvoRef(acRef),key:"D",value:go});
          else operations.push({op:"set",target:{...alvoRef(a),path:["A"]},key:"D",value:go});}
      }
    }
    const viewer=documento.catalog.get(PDFName.of("ViewerPreferences"));
    if(viewer)operations.push({op:"set",target:{...catalog,path:["ViewerPreferences"]},key:"PrintScaling",value:"/None"});
    else operations.push({op:"set",target:catalog,key:"ViewerPreferences",value:"<< /PrintScaling /None >>"});
    operations.push(
      {op:"set",target:alvo,key:"Resources",value:recursos.toString()},
      {op:"setObject",ref:params,value:"<< /Type /TransformParams /P 2 /V /1.2 >>"},
      {op:"setObject",ref:sigRef,value:"<< /Type /SigRef /TransformMethod /DocMDP /TransformParams "+r(params)+" >>"},
      {op:"signature",ref:sig,contentsLength:32768,entries:"<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /Reason "+textoPdf("Assinatura digital pelo titular")+" /M "+dataPdf(meta.hora)+" /Name "+textoPdf(meta.identidade.nome)+" /Reference ["+r(sigRef)+"] >>"},
      {op:"setObject",ref:widget,value:"<< /Type /Annot /Subtype /Widget /FT /Sig /Rect [0 0 0 0] /V "+r(sig)+" /T (OricseA1"+crypto.randomUUID().replace(/-/g,"")+") /F 4 /P "+r(page)+" >>"},
      {op:"setObject",ref:link,value:"<< /Type /Annot /Subtype /Link /Rect "+qrRect+" /Border [0 0 0] /A << /S /URI /URI ("+selo.qrUrl+") >> /P "+r(page)+" >>"},
      {op:"set",target:alvo,key:"Annots",value:"["+[...annots.map(x=>x.toString()),r(widget),r(link)].join(" ")+"]"}
    );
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
