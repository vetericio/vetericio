import assert from "node:assert/strict";
import test from "node:test";
import { lerEmailsColados, lerLinhasComerciais } from "../src/lib/oricse-crm-comercial.ts";

test("lê planilha de contatos, valida e deduplica sem sobrescrever", () => {
  const { validos, invalidos, duplicados } = lerLinhasComerciais([
    ["Nome", "Cidade / Estado", "E-mail", "WhatsApp"],
    ["Clínica Fictícia", "Belo Horizonte / MG", " CONTATO@EXAMPLE.TEST ", "(31) 99999-4567"],
    ["Mesma pelo email", "São Paulo / SP", "contato@example.test", "11999994568"],
    ["Mesma pelo número", "São Paulo / SP", "outra@example.test", "+55 (31) 99999-4567"],
    ["Errada", "São Paulo / XX", "sem-arroba", ""],
  ]);
  assert.equal(invalidos, 1);
  assert.equal(duplicados, 2);
  assert.deepEqual(validos, [{
    nome: "Clínica Fictícia", cidade: "Belo Horizonte", uf: "MG", email: "contato@example.test", whatsapp: "5531999994567",
  }]);
});

test("aceita cidade e estado separados, preservando símbolo e acento em nomes", () => {
  const { validos } = lerLinhasComerciais([
    ["Estabelecimento", "Município", "UF", "E-mail comercial", "WhatsApp"],
    ["Clínica Á & B", "Belo Horizonte", "mg", "teste@example.test", 5531999994567],
  ]);
  assert.equal(validos[0].nome, "Clínica Á & B");
  assert.equal(validos[0].uf, "MG");
});

test("rejeita cabeçalho errado e lote grande", () => {
  assert.throws(() => lerLinhasComerciais([["Outra planilha"]]), /cabeçalho/);
  const linhas = Array.from({ length: 1501 }, () => ["C", "Belo Horizonte / MG", "a@example.test", "31999994567"]);
  assert.throws(() => lerLinhasComerciais([["Nome", "Cidade / Estado", "E-mail", "WhatsApp"], ...linhas]), /1.500/);
});


test("aceita Excel apenas com e-mail e lista colada sem campos extras", () => {
  const a = lerLinhasComerciais([["E-mail"], ["Contato@Example.Test"], ["OUTRO@example.test"]]);
  const b = lerEmailsColados("Contato@Example.Test; OUTRO@example.test\ncontato@example.test, inválido");
  assert.equal(a.validos.length, 2);
  assert.deepEqual(a.validos, b.validos);
  assert.equal(b.invalidos, 1);
  assert.equal(b.duplicados, 1);
  assert.equal(b.validos[0].nome, "contato@example.test");
  assert.equal(b.validos[0].whatsapp, null);
});