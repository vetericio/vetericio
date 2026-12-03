import test from "node:test";
import assert from "node:assert/strict";
import { Route } from "../src/routes/api/comercial/descadastrar.ts";
import {
  enviarConfirmacaoDescadastroPublico, gerarTokenDescadastroPublico, hashTokenDescadastroPublico,
  hashOrigemDescadastroPublico, normalizarEmailDescadastroPublico, tokenPublicoValido,
} from "../src/lib/oricse-crm-descadastro-publico.server.ts";

const url="https://oricse.com.br/api/comercial/descadastrar";
const {GET,POST}=Route.options.server.handlers;
test("link público mostra campo vazio e não ecoa endereço; link inválido continua bloqueado",async()=>{
  const res=await GET({request:new Request(url)});
  assert.equal(res.status,200);
  assert.equal(res.headers.get("cache-control"),"no-store");
  const html=await res.text();
  assert.match(html,/<input id="email" name="email" type="email" required/);
  assert.doesNotMatch(html,/<input[^>]+\bvalue=/i);
  const invalido=await GET({request:new Request(url+"?token=invalido")});
  assert.equal(invalido.status,400);
});
test("abrir confirmação não descadastra e a página não imprime chave nem e-mail",async()=>{
  const token=gerarTokenDescadastroPublico();
  const res=await GET({request:new Request(url+"?confirmar="+token)});
  assert.equal(res.status,200);
  const html=await res.text();
  assert.match(html,/Confirmar descadastro/);
  assert.doesNotMatch(html,/name="email"/);
  assert(!html.includes(token));
  const cross=await POST({request:new Request(url+"?confirmar="+token,{method:"POST",headers:{origin:"https://example.invalid"}})});
  assert.equal(cross.status,400);
});
test("confirmação transacional envia só ao endereço informado e não executa o descadastro",async()=>{
  const token=gerarTokenDescadastroPublico();
  assert(tokenPublicoValido(token));
  assert.notEqual(token,await hashTokenDescadastroPublico(token));
  assert.notEqual(await hashOrigemDescadastroPublico("a".repeat(43),"192.0.2.1"),await hashOrigemDescadastroPublico("a".repeat(43),"192.0.2.2"));
  assert.equal(normalizarEmailDescadastroPublico(" One@Example.Invalid "),"one@example.invalid");
  assert.equal(normalizarEmailDescadastroPublico("one@example.invalid,two@example.invalid"),null);
  await enviarConfirmacaoDescadastroPublico("one@example.invalid",token,"credencial-ficticia",async(endpoint,init)=>{
    assert.equal(endpoint,"https://api.sender.net/v2/message/send");
    assert.equal(init.method,"POST");
    const payload=JSON.parse(init.body);
    assert.deepEqual(payload.to,{email:"one@example.invalid"});
    assert.equal(payload.from.email,"atendimento@oricse.com.br");
    assert(payload.text.includes(url+"?confirmar="+token));
    return new Response(null,{status:200});
  });
});
