import assert from "node:assert/strict";
import test from "node:test";
import {PDFDocument,PDFName,PDFHexString,PDFNull,PDFNumber} from "pdf-lib";
import {carregarPdfSemAssinatura,pdfTemMarcadorDeAssinatura} from "../src/lib/pdf-assinatura-existente.ts";
async function fixture(kind){
 const p=await PDFDocument.create();p.addPage().drawText("DOCUMENTO FICTICIO");
 const c=p.context;
 if(kind==="signed"||kind==="timestamp")p.catalog.set(PDFName.of("Teste"),c.register(c.obj({Type:PDFName.of(kind==="signed"?"Sig":"DocTimeStamp"),ByteRange:[0,10,20,30],Contents:PDFHexString.of("0000")})));
 if(kind==="active")p.catalog.set(PDFName.of("OpenAction"),c.obj({S:PDFName.of("JavaScript"),JS:"fixture"}));
 if(kind==="empty")p.catalog.set(PDFName.of("AcroForm"),c.obj({Fields:[c.register(c.obj({FT:PDFName.of("Sig")}))]}));
 return Uint8Array.from(await p.save({useObjectStreams:false})).buffer;
}
test("PDF comum e campo de assinatura vazio preservados",async()=>{for(const k of ["plain","empty"])assert.ok(await carregarPdfSemAssinatura(await fixture(k),true));});
test("Marcadores de assinatura e timestamp impedem regravacao",async()=>{for(const k of ["signed","timestamp"])await assert.rejects(()=>fixture(k).then(b=>carregarPdfSemAssinatura(b)));});
test("PDF com script ou malformado nao pode ser assinado",async()=>{await assert.rejects(()=>fixture("active").then(b=>carregarPdfSemAssinatura(b,true)));await assert.rejects(()=>carregarPdfSemAssinatura(new TextEncoder().encode("not pdf").buffer,true));});

test("LibreOffice: destino inicial local XYZ é estático e assinável",async()=>{
  const p=await PDFDocument.create();const page=p.addPage();
  p.catalog.set(PDFName.of("OpenAction"),p.context.obj([page.ref,PDFName.of("XYZ"),PDFNull,PDFNull,PDFNumber.of(0)]));
  const pdf=Uint8Array.from(await p.save({useObjectStreams:false})).buffer;
  assert.equal((await carregarPdfSemAssinatura(pdf,true)).getPageCount(),1);
});
test("OpenAction conserva o bloqueio de ações, destinos não locais e parâmetros malformados",async()=>{
  for(const kind of ["js","launch","remote","invalid-page","invalid-param","nested"]){
    const p=await PDFDocument.create(),page=p.addPage(),c=p.context;
    let a;
    if(kind==="js")a=c.obj({S:PDFName.of("JavaScript"),JS:"fixture"});
    if(kind==="launch")a=c.obj({S:PDFName.of("Launch")});
    if(kind==="remote")a=c.obj({S:PDFName.of("GoToR")});
    if(kind==="invalid-page")a=c.obj([c.register(c.obj({Type:PDFName.of("NotPage")})),PDFName.of("Fit")]);
    if(kind==="invalid-param")a=c.obj([page.ref,PDFName.of("XYZ"),c.obj({S:PDFName.of("JavaScript")}),PDFNull,PDFNumber.of(0)]);
    if(kind==="nested"){a=c.obj([page.ref,PDFName.of("Fit")]);page.node.set(PDFName.of("OpenAction"),a);}
    else p.catalog.set(PDFName.of("OpenAction"),a);
    const pdf=Uint8Array.from(await p.save({useObjectStreams:false})).buffer;
    await assert.rejects(()=>carregarPdfSemAssinatura(pdf,true),kind);
  }
});
