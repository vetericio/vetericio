import assert from "node:assert/strict";
import test from "node:test";
import {exibirHtmlMensagem,lerMensagem,linkMensagem,referenciasMensagem,salvarMensagem} from "../src/lib/oricse-crm-mensagem.ts";
import {enviarEmailCampanhaGmail} from "../src/lib/oricse-crm-campanha-gmail.server.ts";
const id="abcdef0123456789abcdef0123456789";
const val=()=>salvarMensagem([{t:"font",f:"Georgia",z:"5",n:[{t:"b",n:["Antes & <literal>"]}]},{t:"img",a:id},{t:"p",n:["Depois"]}]);
const base={remetente:"comercial@example.test",destinatario:"contato@example.test",assunto:"Composição rica",corpo:val()};
const foto={id,nome:"banner.png",tipo:"image/png",dados:Uint8Array.of(137,80,78,71,13,10,26,10)};
test("só renderiza formatação enumerada e imagens conhecidas",()=>{
 assert.equal(lerMensagem("rascunho comum"),null);
 assert.deepEqual([...referenciasMensagem(lerMensagem(val())!)],[id]);
 assert.match(exibirHtmlMensagem(lerMensagem(val())!,()=>({src:"cid:foto",alt:"Foto"})),/font-family:Georgia;font-size:25px"><b>Antes &amp; &lt;literal&gt;<\/b>.*cid:foto.*Depois/);
 assert.equal(linkMensagem("javascript:alert(1)"),null);
 assert.equal(linkMensagem("https://usuario@host.example"),null);
 assert.equal(linkMensagem("mailto:pessoa%0A@host.example"),null);
 assert.equal(linkMensagem("https://oricse.com.br/demo"),"https://oricse.com.br/demo");
 assert.throws(()=>lerMensagem(salvarMensagem([{t:"script",n:["x"]}])));
 assert.equal(exibirHtmlMensagem(lerMensagem(salvarMensagem([{t:"font",f:"\" onclick=\"x",z:"99",n:["texto"]}]))!,()=>undefined),'<span style="">texto</span>');
});
test("envia HTML e texto alternativo; imagem no corpo entre os textos com CID exato",async()=>{
 const result=await enviarEmailCampanhaGmail("token",{...base,imagensCorpo:[foto],assinatura:"Equipe"},
 async(_url,init)=>{
  const mime=Buffer.from(JSON.parse(String(init?.body)).raw,"base64url").toString();
  const decode=(t:string)=>Buffer.from(mime.match(new RegExp("Content-Type: text/"+t+"; charset=UTF-8\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([A-Za-z0-9+/=\\r\\n]+)"))![1],"base64").toString();
  const html=decode("html"),plain=decode("plain");
  assert.match(html,/Antes.*<img src="cid:imagem-[a-f0-9-]+@oricse\.com\.br"[^>]+>.*Depois.*Equipe/);
  assert.match(plain,/Antes[\s\S]*\[Imagem: banner\.png\][\s\S]*Depois[\s\S]*Equipe/);
  const cid=html.match(/src="cid:([^"]+)/)![1];
  assert.ok(mime.includes("Content-ID: <"+cid+">"));
  assert.match(mime,/Content-Disposition: inline/);
  return Response.json({id:"msg",threadId:"thread"});
 });
 assert.equal(result.tipo,"enviado");
});
test("não chama Gmail se faltar imagem, se ela não tiver posição ou se estiver duplicada",async()=>{
 for(const imagensCorpo of [[],[{...foto,id:"0".repeat(32)}],[foto,foto]]) {
  const r=await enviarEmailCampanhaGmail("token",{...base,imagensCorpo},async()=>assert.fail("Não envia."));
  assert.deepEqual(r,{tipo:"recusado",motivo:"dados"});
 }
});
