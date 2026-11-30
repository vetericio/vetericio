import assert from "node:assert/strict";
import test from "node:test";
import { converterAssinaturaGmailParaTexto, importarAssinaturaCampanhaGmail, LIMITE_ASSINATURA_CAMPANHA_GMAIL } from "../src/lib/oricse-crm-campanha-assinatura.server.ts";
const conta = "comercial@example.test";
const token = "ficticio";
const semAssinatura = { tipo: "sem_assinatura" };
const semAcesso = { tipo: "indisponivel", motivo: "autorizacao" };
const semResposta = { tipo: "indisponivel", motivo: "resposta" };

test("lê somente a assinatura da conta principal verificada, via GET", async () => {
 let chamadas=0;
 const resultado=await importarAssinaturaCampanhaGmail(token,"COMERCIAL@example.test",async (req, init)=>{
  chamadas++;
  const url=new URL(String(req));
  assert.equal(url.origin,"https://gmail.googleapis.com");
  assert.equal(url.pathname,"/gmail/v1/users/me/settings/sendAs/comercial%40example.test");
  assert.equal(url.searchParams.get("fields"),"sendAsEmail,isPrimary,signature");
  assert.equal(init?.method,"GET");
  assert.equal(init?.redirect,"manual");
  assert.equal(init?.cache,"no-store");
  assert.equal(init?.body,undefined);
  assert.equal(new Headers(init?.headers).get("authorization"),"Bearer ficticio");
  return Response.json({sendAsEmail:conta,isPrimary:true,signature:""});
 });
 assert.deepEqual(resultado,semAssinatura);
 assert.equal(chamadas,1);
});

test("recusa credenciais inválidas, outra caixa ou alias não primário", async () => {
 const semRequisicao: typeof fetch = async () => assert.fail("não deve solicitar assinatura");
 assert.deepEqual(await importarAssinaturaCampanhaGmail("fixture\n",conta,semRequisicao),semAcesso);
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta+"/mail",semRequisicao),semAcesso);
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>Response.json({
   sendAsEmail:"outra@example.test",isPrimary:true,signature:"não mostrar",
 })),semAcesso);
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>Response.json({
   sendAsEmail:conta,isPrimary:false,signature:"não mostrar",
 })),semAcesso);
 for(const status of [401,403]){
  assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>new Response(null,{status})),semAcesso);
 }
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>new Response(null,{status:404})),{tipo:"indisponivel",motivo:"conta"});
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>new Response(null,{status:503})),{tipo:"indisponivel",motivo:"rede"});
});

test("não segue redirecionamento e limita conteúdo antes de interpretar JSON", async () => {
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>Response.redirect("https://externo.example.test",302)),semResposta);
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>new Response("{invalid json}")),semResposta);
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>new Response(new Uint8Array(70*1024))),semResposta);
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>new Response(null,{
   headers:{"content-length":"65537"},
 })),semResposta);
 assert.deepEqual(await importarAssinaturaCampanhaGmail(token,conta,async()=>Response.json({
   sendAsEmail:conta,isPrimary:true,signature:"a".repeat(30_000),
 })),semResposta);
});

const fixtureHtml = `<div><strong>Fabr&iacute;cio</strong>&nbsp;&amp;&nbsp;Equipe<br>
 <a href="https://nao-enviar.example.test">Site Oricse</a>
 <img src="https://imagem.example.test/sig.png" alt="Logo">
 <script>Não enviar JS</script><style>Não enviar CSS</style><template>Invisível</template>
 <div hidden>Oculto</div><span style="display: none">Oculto CSS</span><span aria-hidden="true">Oculto ARIA</span>
 <div>&lt;Oricse&gt; &#x1F43E;</div></div>`;
const reescritorDisponivel = typeof Reflect.get(globalThis,"HTMLRewriter") === "function";
test("o parser nativo mantém só texto visível, entidades e rótulo de link", {skip: !reescritorDisponivel},async () => {
 assert.equal(await converterAssinaturaGmailParaTexto(fixtureHtml), "Fabrício & Equipe\nSite Oricse\n‹Oricse› 🐾");
 assert.equal(await converterAssinaturaGmailParaTexto("<img src='https://externo.example.test/sig.png'>"), "");
});
test("o limite de 2000 unidades preserva caracteres Unicode inteiros", {skip: !reescritorDisponivel},async () => {
 const resultado=await importarAssinaturaCampanhaGmail(token,conta,async()=>Response.json({
  sendAsEmail:conta,isPrimary:true,signature:"a".repeat(LIMITE_ASSINATURA_CAMPANHA_GMAIL-1)+"🐾",
 }));
 assert.deepEqual(resultado,{tipo:"importada",assinatura:"a".repeat(1999),truncada:true});
});

test("só libera o remetente comercial exato se estiver verificado no Gmail",async()=>{
 const {confirmarRemetenteCampanhaGmail}=await import("../src/lib/oricse-crm-campanha-assinatura.server.ts");
 const email="atendimento@oricse.com.br";
 const consulta=(d:object):typeof fetch=>async(url,init)=>{
   const parsed=new URL(String(url));
   assert.equal(decodeURIComponent(parsed.pathname.split("/").at(-1)!),email);
   assert.equal(parsed.searchParams.get("fields"),"sendAsEmail,verificationStatus");
   assert.equal(init?.redirect,"manual");
   return Response.json(d);
 };
 assert.equal(await confirmarRemetenteCampanhaGmail(token,consulta({sendAsEmail:email,verificationStatus:"accepted"})),true);
 assert.equal(await confirmarRemetenteCampanhaGmail(token,consulta({sendAsEmail:email,verificationStatus:"pending"})),false);
 assert.equal(await confirmarRemetenteCampanhaGmail(token,consulta({sendAsEmail:conta,verificationStatus:"accepted"})),false);
 assert.equal(await confirmarRemetenteCampanhaGmail(token,async()=>new Response(null,{status:403})),false);
});
