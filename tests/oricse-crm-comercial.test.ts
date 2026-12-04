import assert from "node:assert/strict";
import test from "node:test";
import { conferirDuplicadosComerciais, lerEmailsColados, lerLinhasComerciais } from "../src/lib/oricse-crm-comercial.ts";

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

test("separa novos de contatos encontrados por e-mail, WhatsApp ou na Lixeira", async () => {
  const { validos } = lerLinhasComerciais([
    ["Nome", "E-mail", "WhatsApp"],
    ["Por e-mail", " REDE@EXAMPLE.TEST ", "(31) 99999-0001"],
    ["Por telefone", "outro@example.test", "(31) 99999-0002"],
    ["Por ambos", "ambos@example.test", "(31) 99999-0003"],
    ["Novo", "novo@example.test", "(31) 99999-0004"],
  ]);
  const cadastrados = [
    { id: "1", nome: "Rede", email: "rede@example.test", whatsapp: null, excluido_em: null },
    { id: "2", nome: "Na Lixeira", email: "antigo@example.test", whatsapp: "5531999990002", excluido_em: "2026-12-04" },
    { id: "3", nome: "Registro do e-mail", email: "ambos@example.test", whatsapp: null, excluido_em: null },
    { id: "4", nome: "Registro do telefone", email: "tambem@example.test", whatsapp: "5531999990003", excluido_em: null },
  ];
  const result = await conferirDuplicadosComerciais(validos, async (campo, valores) =>
    cadastrados.filter((contato) => valores.some((valor) => valor === contato[campo])),
  );
  assert.deepEqual(result.novos, [validos[3]]);
  assert.deepEqual(result.existentes, [
    { linha: validos[0], email: cadastrados[0], whatsapp: undefined },
    { linha: validos[1], email: undefined, whatsapp: cadastrados[1] },
    { linha: validos[2], email: cadastrados[2], whatsapp: cadastrados[3] },
  ]);
});

test("consulta até 1.500 e-mails sem filtros gigantes e verifica endereços especiais isoladamente", async () => {
  const emailEspecial = "nome(o)@example.test";
  const arquivos = lerLinhasComerciais([
    ["E-mail"],
    [emailEspecial],
    ...Array.from({ length: 1499 }, (_, i) => [`contato${i}@example.test`]),
  ]);
  const consultados: string[] = [];
  const { novos } = await conferirDuplicadosComerciais(arquivos.validos, async (campo, valores) => {
    assert.equal(campo, "email");
    assert.ok(valores.length <= 80);
    assert.ok(valores.reduce((s, v) => s + new URLSearchParams({ v }).toString().length + 8, 0) <= 2600);
    if (valores.includes(emailEspecial)) assert.deepEqual(valores, [emailEspecial]);
    consultados.push(...valores);
    return [];
  });
  assert.equal(novos.length, 1500);
  assert.equal(new Set(consultados).size, 1500);
});

test("falha de consulta não classifica um e-mail como novo", async () => {
  const { validos } = lerEmailsColados("contato@example.test");
  await assert.rejects(conferirDuplicadosComerciais(validos, async () => {
    throw new Error("Consulta indisponível");
  }), /Consulta indisponível/);
});

test("mostra os dois e-mails distintos que compartilham o WhatsApp", async () => {
  const { candidatos } = lerLinhasComerciais([
    ["Nome", "E-mail", "WhatsApp"],
    ["Unidade A", "unidade-a@example.test", "(31) 99999-1234"],
    ["Unidade B", "unidade-b@example.test", "+55 (31) 99999-1234"],
  ]);
  const resultado = await conferirDuplicadosComerciais(candidatos, async () => []);
  assert.deepEqual(resultado.novos, [candidatos[0]]);
  assert.deepEqual(resultado.repetidosNaLista, [{ linha: candidatos[1], email: undefined, whatsapp: candidatos[0] }]);
});

test("unidade já cadastrada sem WhatsApp não esconde outro e-mail com o telefone da lista", async () => {
  const { candidatos } = lerLinhasComerciais([
    ["Nome", "E-mail", "WhatsApp"],
    ["Unidade A", "unidade-a@example.test", "(31) 99999-1234"],
    ["Unidade B", "unidade-b@example.test", "+55 (31) 99999-1234"],
  ]);
  const existente = { id: "1", nome: "Unidade A", email: "unidade-a@example.test", whatsapp: null, excluido_em: null };
  const resultado = await conferirDuplicadosComerciais(candidatos, async (campo, valores) =>
    campo === "email" && valores.includes(existente.email) ? [existente] : [],
  );
  assert.deepEqual(resultado.novos, [candidatos[1]]);
  assert.deepEqual(resultado.repetidosNaLista, []);
  assert.deepEqual(resultado.existentes.map((item) => item.email), [existente]);
});
