import test from "node:test";
import assert from "node:assert/strict";
import {montarHtmlCampanhaSender,validarPedidoImagemSender,lerImagemSender} from "../src/lib/oricse-crm-sender-imagens.ts";
import {salvarMensagem} from "../src/lib/oricse-crm-mensagem.ts";
const key=Buffer.alloc(32,7).toString("base64url");
const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0XcAAAAASUVORK5CYII=";
const c={id:"00000000-0000-4000-8000-000000000008",mensagem:salvarMensagem([{t:"p",n:["Teste"]},{t:"img",a:"0123456789abcdef0123456789abcdef"}]),assinatura:"ORICSE",anexos:[
 {nome:"Arte.png",tipo:"image/png",base64:png,imagemCorpo:"0123456789abcdef0123456789abcdef"},
 {nome:"Assinatura.png",tipo:"image/png",base64:png,inline:true}
]};
test("imagens da campanha e assinatura viram duas URLs HTTPS, sem dados base64 ou identificador de destinatário",async()=>{
 const html=await montarHtmlCampanhaSender(c,key);
 assert.match(html,/Arte\.png/);
 assert.match(html,/Assinatura\.png/);
 assert.match(html,/unsubscribe_link/);
 assert.doesNotMatch(html,/data:image|cid:/);
 const links=[...html.matchAll(/<img src="([^"]+)"/g)].map(m=>new URL(m[1].replaceAll("&amp;","&")));
 assert.equal(links.length,2);
 for(const [i,url] of links.entries()) assert.deepEqual(await validarPedidoImagemSender(url,key),{id:c.id,indice:i});
 const alterada=new URL(links[0]); alterada.searchParams.set("i","1");
 assert.equal(await validarPedidoImagemSender(alterada,key),null);
 const outro=new URL(links[0]); outro.hostname="exemplo.test";
 assert.equal(await validarPedidoImagemSender(outro,key),null);
 const repetido=new URL(links[0]); repetido.searchParams.append("c",c.id);
 assert.equal(await validarPedidoImagemSender(repetido,key),null);
});
test("recusa anexo, tipo falso, imagem órfã ou falta de chave",async()=>{
 assert.equal(lerImagemSender({nome:"arquivo.png",tipo:"image/png",base64:"PHNjcmlwdD4=",inline:true}),null);
 await assert.rejects(montarHtmlCampanhaSender(c,null));
 await assert.rejects(montarHtmlCampanhaSender({...c,anexos:[{nome:"arquivo.pdf",tipo:"application/pdf",base64:png}]},key));
 await assert.rejects(montarHtmlCampanhaSender({...c,anexos:[c.anexos[1]]},key));
});
