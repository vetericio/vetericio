import assert from "node:assert/strict";
import test from "node:test";
import {perfisContratacao2026,promocaoFim2026Ativa} from "../src/lib/promocao-fim-2026.ts";

const ultimo = Date.parse("2026-12-31T23:59:59.999-03:00");
test("a oferta expira na virada do ano em Brasília",()=>{
  assert.equal(promocaoFim2026Ativa(ultimo),true);
  assert.equal(promocaoFim2026Ativa(ultimo+1),false);
});
test("a oferta adiciona um perfil em Solo, Essencial e Profissional e não limita o Master",()=>{
  for(const [codigo,base] of [["solo-2026",1],["essencial-2026",1],["profissional-2026",3]] as const){
    assert.deepEqual(perfisContratacao2026(codigo,base,ultimo),{ativo:true,ilimitados:false,incluidos:base+1});
    assert.deepEqual(perfisContratacao2026(codigo,base,ultimo+1),{ativo:false,ilimitados:false,incluidos:base});
  }
  assert.equal(perfisContratacao2026("master-2026",5,ultimo).ilimitados,true);
  assert.equal(perfisContratacao2026("master-2026",5,ultimo+1).ilimitados,false);
  assert.equal(perfisContratacao2026("teste-gratis",1,ultimo).ativo,false);
});
