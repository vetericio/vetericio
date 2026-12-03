import test from "node:test";
import assert from "node:assert/strict";
import { identificarRespostaSender } from "../src/lib/oricse-crm-sender-respostas.ts";

const campanha="a912d8c3-1e24-45e2-9fc5-3ca6f52ec810";
const caixa="souoricse@gmail.com", alias="atendimento@oricse.com.br";
const base=()=>({id:"18ab329f",labelIds:["INBOX"],internalDate:String(Date.now()-1000),
  payload:{headers:[{name:"From",value:"Cliente <cliente@example.com>"},
    {name:"To",value:alias},{name:"Subject",value:`Re: Convite [OC:${campanha}]`},
    {name:"In-Reply-To",value:"<sender-original@example.com>"}]}});
test("associa uma resposta manual com código, destinatário e referência",()=>{
  const mensagem=base();
  assert.deepEqual(identificarRespostaSender(mensagem,caixa,alias),{
    campanha,email:"cliente@example.com",assunto:`Convite [OC:${campanha}]`,
    mensagemId:"18ab329f",recebidaEm:new Date(Number(mensagem.internalDate)).toISOString(),
  });
});
test("ignora automáticas, mensagens enviadas e cabeçalhos suspeitos",()=>{
  for(const editar of [
    m=>m.payload.headers.push({name:"Auto-Submitted",value:"auto-replied"}),
    m=>m.labelIds.push("SENT"),
    m=>m.payload.headers.push({name:"From",value:"outro@example.com"}),
    m=>m.payload.headers.find(h=>h.name==="In-Reply-To").value="",
    m=>m.payload.headers.find(h=>h.name==="Subject").value="Re: Convite sem código",
    m=>m.payload.headers.find(h=>h.name==="To").value="outro@example.com",
  ]) { const m=base();editar(m);assert.equal(identificarRespostaSender(m,caixa,alias),null); }
});
