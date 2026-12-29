import assert from "node:assert/strict";
import test from "node:test";
import {PDFDocument,PDFName,PDFHexString} from "pdf-lib";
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
