import assert from "node:assert/strict";
import test from "node:test";
import { enviarEmailCampanhaGmail, marcarEmailCampanhaGmail, LIMITE_ANEXOS_CAMPANHA_GMAIL } from "../src/lib/oricse-crm-campanha-gmail.server.ts";

const base = {
 remetente:"comercial@example.test", destinatario:"contato@example.test", assunto:"Apresentação do Oricse 🐾",
 corpo:"Olá!\nConheça nossa ferramenta.", assinatura:"Equipe Oricse\nBelo Horizonte",
};
const token = "ficticio";
const decoded = (s: string) => Buffer.from(s, "base64").toString("utf8");

test("envia um e-mail MIME individual, preservando Unicode, assinatura e anexo", async () => {
 let chamadas=0;
 const r=await enviarEmailCampanhaGmail(token,{...base, anexos:[{
   nome:"apresentação.pdf", tipo:"application/pdf", dados:new Uint8Array([37,80,68,70,45]),
 }]},async (req,init) => {
   chamadas++;
   const url=new URL(String(req));
   assert.equal(url.origin,"https://gmail.googleapis.com");
   assert.equal(url.pathname,"/gmail/v1/users/me/messages/send");
   assert.equal(init?.method,"POST");
   assert.equal(init?.redirect,"manual");
   assert.equal(new Headers(init?.headers).get("authorization"),"Bearer ficticio");
   const {raw}=JSON.parse(String(init?.body));
   assert.match(raw,/^[A-Za-z0-9_-]+$/);
   const mime=decoded(raw);
   assert.match(mime, /^Date: [^\r\n]+\r\nFrom: comercial@example\.test\r\nTo: contato@example\.test\r\n/);
   assert.doesNotMatch(mime,/\r\n(?:Bcc|Cc):/i);
   assert.equal(decoded(mime.match(/Subject: =\?UTF-8\?B\?([^?]+)\?=/)![1]),base.assunto);
   const corpo=mime.match(/Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)\r\n--oricse-/)![1];
   assert.equal(decoded(corpo),"Olá!\r\nConheça nossa ferramenta.\r\n\r\nEquipe Oricse\r\nBelo Horizonte");
   assert.match(mime,/filename\*=UTF-8''apresenta%C3%A7%C3%A3o\.pdf/);
   assert.match(mime,/\r\nJVBERi0=\r\n--oricse-/);
   return Response.json({id:"M_01",threadId:"T_01"});
 });
 assert.deepEqual(r,{tipo:"enviado",mensagemId:"M_01",conversaId:"T_01"});
 assert.equal(chamadas,1);
});

test("recusa dados ou anexos inválidos sem iniciar requisição", async () => {
 const req: typeof fetch=async()=>assert.fail("Não deve enviar");
 const grande=new Uint8Array(LIMITE_ANEXOS_CAMPANHA_GMAIL + 1);
 grande.set([37,80,68,70,45]);
 const variacoes=[
  {...base,destinatario:"contato@example.test, outro@example.test"},
  {...base,destinatario:"contato@example.test\n"},
  {...base,remetente:"eu@example.test\r\nBcc: invasor@example.test"},
  {...base,assunto:"orçamento\nBcc: invasor@example.test"},
  {...base,anexos:[{nome:"planilha.csv\n",tipo:"text/csv",dados:Uint8Array.of(1)}]},
  {...base,anexos:[{nome:"fake.pdf",tipo:"text/html",dados:Uint8Array.of(1)}]},
  {...base,anexos:[{nome:"fake.pdf",tipo:"application/pdf",dados:Uint8Array.of(1)}]},
  {...base,anexos:[{nome:"muito.pdf",tipo:"application/pdf",dados:grande}]},
 ];
 for(const dados of variacoes) assert.deepEqual(await enviarEmailCampanhaGmail(token,dados,req),{tipo:"recusado",motivo:"dados"});
 assert.deepEqual(await enviarEmailCampanhaGmail("ficticio\n",base,req),{tipo:"recusado",motivo:"autorizacao"});
});

test("só limites de envio confirmados são elegíveis a reagendamento; ambiguidade não reenvia", async () => {
 for(const status of [302,408,500,503,200]){
  let chamadas=0;
  const r=await enviarEmailCampanhaGmail(token,base,async (_req,init)=>{
    assert.equal(init?.redirect,"manual");
    chamadas++;
    return new Response(null,{status,headers:{Location:"https://externo.example.test/"}});
  });
  assert.deepEqual(r,{tipo:"incerto",motivo:"resposta"});
  assert.equal(chamadas,1);
 }
 assert.deepEqual(await enviarEmailCampanhaGmail(token,base,async()=>{throw new Error("detalhe interno");}),
   {tipo:"incerto",motivo:"rede"});
 assert.deepEqual(await enviarEmailCampanhaGmail(token,base,async()=>new Response(null,{status:429,headers:{"Retry-After":"900"}})),
   {tipo:"temporario",motivo:"limite",tentarAposSegundos:900});
 assert.deepEqual(await enviarEmailCampanhaGmail(token,base,async()=>Response.json({error:{errors:[{reason:"userRateLimitExceeded"}]}},{status:403})),
   {tipo:"temporario",motivo:"limite",tentarAposSegundos:300});
 assert.deepEqual(await enviarEmailCampanhaGmail(token,base,async()=>Response.json({error:{errors:[{reason:"forbidden"}]}},{status:403})),
   {tipo:"recusado",motivo:"politica"});
});

test("marcação é separada, idempotente e depende do marcador comercial exato", async () => {
 const chamados:string[]=[];
 const r=await marcarEmailCampanhaGmail(token,"M_01",async (req,init)=>{
   const url=new URL(String(req));
   chamados.push(url.pathname);
   assert.equal(url.origin,"https://gmail.googleapis.com");
   assert.equal(init?.redirect,"manual");
   if(url.pathname.endsWith("/labels")) return Response.json({labels:[
     {id:"Label_123",name:"Oricse CRM",type:"user"}, {id:"Label_130",name:"ORICSE CRM",type:"user"},
   ]});
   assert.equal(init?.method,"POST");
   assert.deepEqual(JSON.parse(String(init?.body)),{addLabelIds:["Label_123"]});
   return Response.json({id:"M_01",labelIds:["SENT","Label_123 triple","Label_123"]});
 });
 assert.deepEqual(r,{tipo:"marcado"});
 assert.deepEqual(chamados,["/gmail/v1/users/me/labels","/gmail/v1/users/me/messages/M_01/modify"]);
 const faltou=await marcarEmailCampanhaGmail(token,"M_01",async(req)=>{
   assert.match(String(req),/\/labels\?/);
   return Response.json({labels:[{id:"Label_9",name:"Oricse CRM antigo",type:"user"}]});
 });
 assert.deepEqual(faltou,{tipo:"sem_marcador"});
 const falhou=await marcarEmailCampanhaGmail(token,"M_01",async(req)=>{
   if(String(req).includes("/labels?")) return Response.json({labels:[{id:"Label_123",name:"Oricse CRM",type:"user"}]});
   assert.match(String(req),/\/modify\?/);
   return new Response(null,{status:403});
 });
 assert.deepEqual(falhou,{tipo:"nao_marcado"});
});

test("cria apenas o marcador comercial se estiver ausente", async () => {
  const {prepararMarcadorCampanhaGmail}=await import("../src/lib/oricse-crm-campanha-gmail.server.ts");
  const methods:string[]=[];
  const id=await prepararMarcadorCampanhaGmail("fixture-token",async (url,init)=>{
    assert.equal(new URL(String(url)).pathname,"/gmail/v1/users/me/labels");
    assert.equal(init?.redirect,"manual");
    methods.push(init?.method??"GET");
    if(init?.method==="POST"){
      assert.equal(JSON.parse(String(init.body)).name,"Oricse CRM");
      return Response.json({id:"Label_17",name:"Oricse CRM",type:"user"});
    }
    return Response.json({labels:[]});
  });
  assert.equal(id,"Label_17");
  assert.deepEqual(methods,["GET","POST"]);
});

test("rodapé clicável leva ao descadastro e vem depois da assinatura, também em texto puro",async()=>{
  const link="https://oricse.com.br/api/comercial/descadastrar?token=v1."+"a".repeat(16)+"."+"b".repeat(119);
  const rotulo="Não receber mais email da Oricse";
  let visto=false;
  const r=await enviarEmailCampanhaGmail(token,{...base,corpo:"Olá <teste>",linkDescadastro:link},async (_req,init)=>{
    const mime=decoded(JSON.parse(String(init?.body)).raw);
    const blocos=[...mime.matchAll(/Content-Type: text\/(plain|html); charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)\r\n--oricse-/g)];
    assert.equal(blocos.length,2);
    const [plain,html]=blocos.map(b=>decoded(b[2]));
    assert.ok(plain.endsWith(rotulo+": "+link));
    assert.match(html,/Olá &lt;teste&gt;/);
    assert.ok(html.indexOf("Equipe Oricse")<html.indexOf(rotulo));
    assert.ok(html.includes('<a href="'+link+'">'+rotulo+'</a>'));
    visto=true;
    return Response.json({id:"M_01",threadId:"T_01"});
  });
  assert.equal(visto,true);assert.equal(r.tipo,"enviado");
  assert.deepEqual(await enviarEmailCampanhaGmail(token,{...base,linkDescadastro:link.replace("oricse.com.br","externo.example.test")},async()=>assert.fail("não enviar")), {tipo:"recusado",motivo:"dados"});
});

const criarPdf = (bytes: number) => {
  const dados = new Uint8Array(bytes);
  dados.set([37,80,68,70,45]);
  return {nome:"folheto.pdf",tipo:"application/pdf",dados};
};

test("usa MIME em fluxo no limite de 25 MB e não acumula o upload em uma string",async()=>{
  const {LIMITE_MIME_CAMPANHA_GMAIL}=await import("../src/lib/oricse-crm-campanha-gmail.server.ts");
  assert.equal(LIMITE_ANEXOS_CAMPANHA_GMAIL,25_000_000);
  const grande=criarPdf(LIMITE_ANEXOS_CAMPANHA_GMAIL);
  let chamadas=0; let bytes=0; let primeiro=""; let ultimo="";
  const r=await enviarEmailCampanhaGmail(token,{...base,anexos:[grande]},async (req,init)=>{
    chamadas++;
    const url=new URL(String(req));
    const headers=new Headers(init?.headers);
    assert.equal(url.origin,"https://gmail.googleapis.com");
    assert.equal(url.pathname,"/upload/gmail/v1/users/me/messages/send");
    assert.equal(url.searchParams.get("uploadType"),"media");
    assert.equal(url.searchParams.get("fields"),"id,threadId");
    assert.equal(init?.method,"POST");
    assert.equal(init?.redirect,"manual");
    assert.equal(headers.get("Content-Type"),"message/rfc822");
    assert.equal(headers.get("Content-Length"),null);
    assert.ok(init?.body instanceof ReadableStream);
    const leitor=init.body.getReader();
    for(;;){
      const bloco=await leitor.read();
      if(bloco.done)break;
      assert.ok(bloco.value.byteLength<=40_000,"roda em partes pequenas e com contrapressão");
      bytes+=bloco.value.byteLength;
      const texto=new TextDecoder().decode(bloco.value);
      if(primeiro.length<700)primeiro=(primeiro+texto).slice(0,700);
      ultimo=(ultimo+texto).slice(-255);
    }
    return Response.json({id:"M_25MB",threadId:"T_25MB"});
  });
  assert.equal(chamadas,1);
  assert.deepEqual(r,{tipo:"enviado",mensagemId:"M_25MB",conversaId:"T_25MB"});
  assert.ok(bytes>=34_000_000&&bytes<LIMITE_MIME_CAMPANHA_GMAIL, "overhead MIME está dentro do teto do Google");
  assert.match(primeiro,/^Date: [^\r\n]+\r\nFrom: comercial@example\.test\r\nTo: contato@example\.test\r\n/);
  assert.match(primeiro,/Content-Type: application\/pdf/);
  assert.match(primeiro,/JVBER/);
  assert.match(ultimo,/\r\n--oricse-[a-f\d-]+--\r\n$/);
});

test("acima do transporte JSON, continua íntegro em MIME cru sem seguir redirecionamento nem repetir",async()=>{
  const grande=criarPdf(1_600_000);
  const fim=Uint8Array.of(1,2,3,4,5,6,7);
  grande.dados.set(fim,grande.dados.length-fim.length);
  let chamadas=0;
  const r=await enviarEmailCampanhaGmail(token,{...base,anexos:[grande]},async (req,init)=>{
    chamadas++;
    assert.match(String(req),/\/upload\//);
    assert.ok(init?.body instanceof ReadableStream);
    const request=new Request(String(req),init);
    assert.equal(request.redirect,"manual");
    const documento=await request.text();
    const b64=documento.split("Content-Type: application/pdf\r\n")[1]?.split("\r\n\r\n")[1]?.split("\r\n--oricse-")[0];
    assert.ok(b64);
    const conteudo=Buffer.from(b64,"base64");
    assert.equal(conteudo.length,grande.dados.length);
    assert.deepEqual(conteudo.slice(-fim.length),Buffer.from(fim));
    assert.equal(b64.split("\r\n").slice(0,-1).every(s=>s.length===76), true);
    // Redirecionamento após bytes enviados é ambíguo, nunca autoriza outra chamada.
    return new Response(null,{status:307,headers:{Location:"https://externo.example.test"}});
  });
  assert.deepEqual(r,{tipo:"incerto",motivo:"resposta"});
  assert.equal(chamadas,1);
});

test("assinatura CID fica entre o texto e o descadastro, com alternativa em texto e sem URL de imagem externa",async()=>{
  const imagem={nome:'Marca "Oricse".png',tipo:"image/png",dados:Uint8Array.of(137,80,78,71,13,10,26,10)};
  const gif={nome:"pixel.gif",tipo:"image/gif",dados:Uint8Array.of(71,73,70,56,57,97)};
  const link="https://oricse.com.br/api/comercial/descadastrar?token=v1."+"a".repeat(16)+"."+"b".repeat(119);
  const r=await enviarEmailCampanhaGmail(token,{...base,assinaturaImagens:[imagem,gif],linkDescadastro:link},async(_req,init)=>{
    const mime=decoded(JSON.parse(String(init?.body)).raw);
    const partes=[...mime.matchAll(/Content-Type: text\/(plain|html); charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)\r\n--oricse-/g)];
    const [plain,html]=partes.map(item=>decoded(item[2]));
    const cids=[...mime.matchAll(/Content-ID: <([^>]+)>/g)].map(item=>item[1]);
    assert.equal(partes.length,2);assert.equal(cids.length,2);
    assert.match(mime,/Content-Type: multipart\/related;.*type="text\/html"/);
    assert.match(mime,/Content-Disposition: inline;/);
    assert.match(mime,/Content-Type: image\/gif/);
    assert.ok(plain.endsWith("Não receber mais email da Oricse: "+link));
    assert.doesNotMatch(plain,/cid:/);
    assert.ok(html.indexOf("Equipe Oricse")<html.indexOf("cid:"+cids[0]));
    assert.ok(html.indexOf("cid:"+cids[1])<html.indexOf("Não receber mais email da Oricse"));
    assert.ok(html.includes("cid:"+cids[0])&&html.includes("cid:"+cids[1]));
    assert.doesNotMatch(html,/<img [^>]+https?:/);
    assert.match(html,/alt="Marca &quot;Oricse&quot;\.png"/);
    return Response.json({id:"M_CID",threadId:"T_CID"});
  });
  assert.equal(r.tipo,"enviado");
  const naoEnviar: typeof fetch=async()=>assert.fail("assinatura inválida não envia");
  const grande=new Uint8Array(256*1024+1);grande.set(imagem.dados);
  const cheia=new Uint8Array(256*1024);cheia.set(imagem.dados);
  for(const inline of [
    [{...imagem,dados:grande}],
    [{...imagem,dados:cheia},{...imagem,dados:cheia},imagem],
    [imagem,gif,imagem,gif],
    [{nome:"svg.svg",tipo:"image/svg+xml",dados:imagem.dados}],
    [{nome:"errado.gif",tipo:"image/gif",dados:imagem.dados}],
  ]){
    assert.deepEqual(await enviarEmailCampanhaGmail(token,{...base,assinaturaImagens:inline},naoEnviar),{tipo:"recusado",motivo:"dados"});
  }
  assert.deepEqual(await enviarEmailCampanhaGmail(token,{...base,assinaturaImagens:[imagem],
    anexos:[criarPdf(LIMITE_ANEXOS_CAMPANHA_GMAIL)]},naoEnviar),{tipo:"recusado",motivo:"dados"});
});

test("recibo digitado acima do tamanho permitido não é considerado sucesso",async()=>{
  const r=await enviarEmailCampanhaGmail(token,base,async()=>Response.json({id:"abc",threadId:"xyz",raw:"a".repeat(64*1024)}));
  assert.deepEqual(r,{tipo:"incerto",motivo:"resposta"});
});
