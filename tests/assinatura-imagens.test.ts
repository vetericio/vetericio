import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { decodificarImagemDaAssinatura } from "../src/lib/assinatura-imagens.ts";

const selo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
test("carimbo visual é lido localmente e incorporado a um PDF", async () => {
  const pdf = await PDFDocument.create();
  const pagina = pdf.addPage();
  const imagem = decodificarImagemDaAssinatura(selo);
  assert.equal(imagem.tipo, "png");
  pagina.drawImage(await pdf.embedPng(imagem.bytes), { x: 20, y: 20, width: 70, height: 70 });
  assert.equal((await PDFDocument.load(await pdf.save())).getPageCount(), 1);
});
test("a leitura local recusa links remotos, mime inválido ou bytes divergentes", () => {
  assert.throws(() => decodificarImagemDaAssinatura("https://example.test/carimbo.png"), /PNG ou JPEG/);
  assert.throws(() => decodificarImagemDaAssinatura("data:image/svg+xml;base64,YWJj"), /PNG ou JPEG/);
  assert.throws(() => decodificarImagemDaAssinatura(selo.replace("/png", "/jpeg")), /não confere/);
});
