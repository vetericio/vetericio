import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { gerarCodigoCurtoA1,gerarVerificacaoA1,formatoCodigoCurtoA1,formatoCodigoA1,cifrarPdfVerificacaoA1,bytesEnvelopeVerificacaoA1,abrirPdfVerificacaoA1,autorizarConsultaA1,hashCodigoA1 } from "../src/lib/icp-brasil-verificacao.ts";
import { codigoCurtoDisponivelA1,protegerHashCodigoCurtoA1,protegerChavePdfA1,conferirCodigoCurtoA1,abrirChavePdfA1 } from "../src/lib/icp-brasil-verificacao-v2.server.ts";
test("Código de 12 caracteres, seis letras maiúsculas e seis dígitos, sem O e zero",()=>{
  const amostra=new Set(),posicoes=new Set();
  for(let i=0;i<2000;i++){
    const c=gerarCodigoCurtoA1();
    assert.ok(formatoCodigoCurtoA1.test(c));assert.ok(formatoCodigoA1.test(c));
    assert.equal(c.replace(/[^A-Z]/g,"").length,6);assert.equal(c.replace(/[^1-9]/g,"").length,6);
    assert.doesNotMatch(c,/[O0a-z]/);
    amostra.add(c);posicoes.add(c.replace(/[A-Z]/g,"L").replace(/[1-9]/g,"N"));
  }
  assert.equal(amostra.size,2000);assert.ok(posicoes.size>500);
  for(const c of ["ABCDEF123450","OBCDEF123456","ABCDE1234567","ABCDEFG12345","abcdef123456","ABCDEF1234567"])assert.equal(formatoCodigoCurtoA1.test(c),false);
  assert.match(gerarVerificacaoA1().codigo,/^[A-F0-9]{32}$/);
});
test("V2 exige segredo exclusivo, chave aleatória envelopada e código exato; V1 continua válido",async()=>{
  const keys=["ORICSE_A1_VERIFICATION_KEY_V2","ORICSE_A1_VERIFICATION_SHORT_ENABLED"],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try{
    delete process.env[keys[0]];delete process.env[keys[1]];assert.equal(codigoCurtoDisponivelA1(),false);
    process.env[keys[1]]="true";assert.throws(()=>codigoCurtoDisponivelA1());
    process.env[keys[0]]=randomBytes(32).toString("base64");assert.equal(codigoCurtoDisponivelA1(),true);
    const v=gerarVerificacaoA1(true),pdf=new TextEncoder().encode("%PDF-1.7\nTESTE FICTICIO");
    const x=await cifrarPdfVerificacaoA1(pdf,v);
    assert.equal(x.versao,2);assert.ok(x.chavePdf);
    const protectedHash=await protegerHashCodigoCurtoA1(v.id,x.hashCodigo);
    assert.notEqual(protectedHash,x.hashCodigo);
    const wrap=await protegerChavePdfA1(v.id,x.hashCodigo,x.pdfSha256,x.tamanho,x.chavePdf);
    assert.notEqual(wrap,x.chavePdf);
    const meta={origem:"icp_verificacao_v2",prazoDias:180,hashCodigo:protectedHash,chaveProtegida:wrap,pdfSha256:x.pdfSha256,tamanhoOriginal:x.tamanho,expiraEm:new Date(Date.now()+86_400_000).toISOString()};
    const registro={id:v.id,categoria:"icp_verificacao",entidade_tipo:"profissional",visibilidade:"interno",mime_type:"application/octet-stream",drive_file_id:"fixture",tamanho_bytes:x.tamanho+28,metadata:meta};
    assert.equal((await autorizarConsultaA1(registro,v.id,v.codigo)).status,401);
    assert.equal((await autorizarConsultaA1(registro,v.id,v.codigo,Date.now(),conferirCodigoCurtoA1)).status,200);
    const errado=gerarCodigoCurtoA1();assert.equal((await autorizarConsultaA1(registro,v.id,errado,Date.now(),conferirCodigoCurtoA1)).status,401);
    assert.equal((await autorizarConsultaA1(registro,crypto.randomUUID(),v.codigo,Date.now(),conferirCodigoCurtoA1)).status,404);
    assert.equal((await autorizarConsultaA1(registro,v.id,v.codigo,Date.now()+2*86400000,conferirCodigoCurtoA1)).status,404);
    const bytes=bytesEnvelopeVerificacaoA1(x.cifrado,x.tamanho);
    await assert.rejects(()=>abrirPdfVerificacaoA1(bytes,v,x.pdfSha256,x.tamanho));
    await assert.rejects(()=>abrirChavePdfA1(v.id,errado,x.pdfSha256,x.tamanho,wrap));
    await assert.rejects(()=>abrirChavePdfA1(v.id,v.codigo,"0".repeat(64),x.tamanho,wrap));
    const raw=await abrirChavePdfA1(v.id,v.codigo,x.pdfSha256,x.tamanho,wrap);
    assert.deepEqual(await abrirPdfVerificacaoA1(bytes,v,x.pdfSha256,x.tamanho,raw),pdf);raw.fill(0);
    // Desabilitar novas emissões curtas não compromete o acesso existente.
    delete process.env[keys[1]];assert.equal(codigoCurtoDisponivelA1(),false);assert.ok(await conferirCodigoCurtoA1(v.id,v.codigo,protectedHash));
    delete process.env[keys[0]];await assert.rejects(()=>conferirCodigoCurtoA1(v.id,v.codigo,protectedHash));
    const antigo=gerarVerificacaoA1(),y=await cifrarPdfVerificacaoA1(pdf,antigo);
    assert.equal(y.versao,undefined);assert.equal(y.chavePdf,undefined);
    assert.deepEqual(await abrirPdfVerificacaoA1(bytesEnvelopeVerificacaoA1(y.cifrado,y.tamanho),antigo,y.pdfSha256,y.tamanho),pdf);
  }finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
});
