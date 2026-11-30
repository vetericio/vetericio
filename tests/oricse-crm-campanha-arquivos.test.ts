import assert from "node:assert/strict";
import test from "node:test";
import {decodificarArquivoCampanha,lerArquivoCampanha,LIMITE_ARQUIVOS_CAMPANHA,tamanhoBase64} from "../src/lib/oricse-crm-campanha-arquivos.ts";

test("arquivo maior que 2 MB preserva os bytes ao salvar e abrir",async()=>{
 const bytes=new Uint8Array(3_043_701);bytes.set([37,80,68,70,45]);bytes[bytes.length-1]=201;
 const salvo=await lerArquivoCampanha(new File([bytes],"grande.pdf",{type:"application/pdf"}));
 assert.equal(tamanhoBase64(salvo.base64),bytes.length);
 assert.deepEqual(decodificarArquivoCampanha(salvo.base64,LIMITE_ARQUIVOS_CAMPANHA),bytes);
 assert.throws(()=>decodificarArquivoCampanha(salvo.base64,2_000_000),/inválido/);
});
test("rejeita extensões falsificadas ou Base64 inválido",async()=>{
 await assert.rejects(lerArquivoCampanha(new File(["<h1>Teste</h1>"],"imagem.png",{type:"image/png"})));
 assert.throws(()=>decodificarArquivoCampanha("A A=",20));
 assert.throws(()=>decodificarArquivoCampanha("AA",20));
});
