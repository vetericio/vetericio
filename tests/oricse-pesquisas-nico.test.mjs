import test from "node:test";
import assert from "node:assert/strict";
import {LIMITE_IMPORTACAO_NICO, lerRascunhoNico, pedidoParaColarNoChat} from "../src/lib/oricse-pesquisas-nico.ts";

const nota = {tipo:"escala",titulo:"Qual nota você dá para o Portal?",obrigatoria:true,min:0,max:10};
const escolha = {tipo:"unica",titulo:"Com que frequência usa?",obrigatoria:false,opcoes:["Nunca","Toda semana"]};
const dados = {titulo:"Experiência com o Portal",descricao:"Avaliação do módulo",perguntas:[nota,escolha]};
const ler = x => lerRascunhoNico(JSON.stringify(x));

test("só cria rascunho local, com IDs aleatórios e zero na escala",()=>{
  const a = ler(dados);
  const b = lerRascunhoNico("\`\`\`json\n"+JSON.stringify(dados)+"\n\`\`\`");
  assert.equal(a.id, "");
  assert.equal(a.estado, "rascunho");
  assert.equal(a.perguntas[0].min, 0);
  assert.deepEqual(a.perguntas[1].opcoes, ["Nunca", "Toda semana"]);
  assert.notEqual(a.perguntas[0].id,b.perguntas[0].id);
});

test("bloqueia IDs/estado externos, tipos inválidos, escalas e opções ruins",()=>{
  for (const variante of [
    {...dados,id:"existente"}, {...dados,estado:"publicada"}, {...dados,perguntas:[]},
    {...dados,perguntas:[{...escolha,id:"existente"}]},
    {...dados,perguntas:[{...escolha,opcoes:["Nunca"," Nunca "]}]},
    {...dados,perguntas:[{...nota,min:null}]}, {...dados,perguntas:[{...nota,max:40}]},
    {...dados,perguntas:[{...nota,tipo:"html"}]}, {...dados,titulo:"a".repeat(161)},
  ]) assert.throws(()=>ler(variante));
  assert.throws(()=>lerRascunhoNico("x".repeat(LIMITE_IMPORTACAO_NICO+1)));
});
test("pedido só inclui especificação e o briefing escrito",()=>{
  assert.match(pedidoParaColarNoChat("  Pesquisa do Portal  "), /Meu pedido: Pesquisa do Portal$/);
});
