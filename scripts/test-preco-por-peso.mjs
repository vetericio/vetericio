import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { calcularPrecoOrcamento } from "../src/lib/preco-orcamento.ts";

const arquivo = await build({
  entryPoints:["src/lib/preco-por-peso.ts"],
  platform:"node", format:"esm", bundle:true, write:false, target:"node22",
  tsconfig:"tsconfig.json", logLevel:"silent",
});
const lib = await import("data:text/javascript;base64,"+
  Buffer.from(arquivo.outputFiles[0].text).toString("base64"));
const linhas = [
  {ateKg:10,valor:280},{ateKg:20,valor:320},
  {ateKg:30,valor:380},{ateKg:null,valor:440},
];
assert.equal(lib.validarFaixasPeso(linhas), null);
assert.equal(lib.sugerirFaixaPeso(linhas,0.1),0);
assert.equal(lib.sugerirFaixaPeso(linhas,10),0,"10 kg deve pertencer à primeira faixa");
assert.equal(lib.sugerirFaixaPeso(linhas,10.001),1);
assert.equal(lib.sugerirFaixaPeso(linhas,20),1);
assert.equal(lib.sugerirFaixaPeso(linhas,20.001),2);
assert.equal(lib.sugerirFaixaPeso(linhas,30),2);
assert.equal(lib.sugerirFaixaPeso(linhas,30.001),3);
assert.equal(lib.sugerirFaixaPeso(linhas,90),3);
assert.equal(lib.sugerirFaixaPeso(linhas,0),-1);
assert.equal(lib.sugerirFaixaPeso(linhas,null),-1);
assert.equal(lib.sugerirFaixaPeso(linhas,NaN),-1);
assert.equal(lib.validarFaixasPeso([{ateKg:10,valor:280},{ateKg:9,valor:320},{ateKg:null,valor:440}])!==null,true);
assert.equal(lib.validarFaixasPeso([{ateKg:10,valor:280},{ateKg:20,valor:320}])!==null,true);
assert.equal(lib.validarFaixasPeso([{ateKg:10,valor:280},{ateKg:null,valor:-1}])!==null,true);
assert.equal(lib.faixasValidas([{ateKg:10,valor:280},{ateKg:null,valor:320}]).length,2);
assert.equal(lib.faixasValidas(null).length,0);
const castracao = [
  {ateKg:null,valor:250,especie:"Cão",sexo:"Macho"},
  {ateKg:null,valor:380,especie:"Cão",sexo:"Fêmea"},
  {ateKg:null,valor:290,especie:"Gato",sexo:"Macho"},
  {ateKg:null,valor:420,especie:"Gato",sexo:"Fêmea"},
];
assert.equal(lib.validarFaixasPeso(castracao), null);
assert.equal(lib.faixasParaAnimal(castracao,"Cão","Macho")[0].valor,250);
assert.equal(lib.faixasParaAnimal(castracao,"Gato","Fêmea")[0].valor,420);
assert.equal(lib.agruparFaixasPorCondicao(castracao).length,4);
assert.equal(lib.tituloFaixa([{ateKg:null,valor:65}],0),"Sem limite de peso");
assert.equal(lib.tituloFaixa(linhas,0),"Até 10 kg");
assert.match(lib.tituloFaixa(linhas,3),/Acima de 30 kg/);

const tabelaOrcamento = [
  ...linhas,
  ...castracao.slice(1),
  { ateKg: 10, valor: 250, especie: "Cão", sexo: "Macho" },
  { ateKg: 15, valor: 250, especie: "Cão", sexo: "Macho" },
  { ateKg: 60, valor: 300, especie: "Cão", sexo: "Macho" },
  { ateKg: null, valor: 450, especie: "Cão", sexo: "Macho" },
];
const perfilOrcamento = { especie: "Cão", sexo: "Macho", peso: "15" };
assert.equal(calcularPrecoOrcamento(tabelaOrcamento, perfilOrcamento).valor, 250);
assert.deepEqual(calcularPrecoOrcamento(tabelaOrcamento, perfilOrcamento).mudancas, [{ aposKg: 15, valor: 300 }]);
assert.equal(calcularPrecoOrcamento(tabelaOrcamento, { ...perfilOrcamento, peso: "15,001" }).valor, 300);
assert.equal(calcularPrecoOrcamento(tabelaOrcamento, { ...perfilOrcamento, peso: "60" }).valor, 300);
assert.equal(calcularPrecoOrcamento(tabelaOrcamento, { ...perfilOrcamento, especie: "Gato", sexo: "Fêmea" }).valor, 420);
assert.equal(calcularPrecoOrcamento(tabelaOrcamento, { ...perfilOrcamento, sexo: null }).valor, null);
for (const peso of ["", "0", "60,001", "0x10"]) {
  assert.equal(calcularPrecoOrcamento(tabelaOrcamento, { ...perfilOrcamento, peso }).valor, null);
}
assert.equal(calcularPrecoOrcamento(castracao, { ...perfilOrcamento, especie: "Gato" }).valor, 290);
assert.equal(calcularPrecoOrcamento(castracao.slice(0, 1), { ...perfilOrcamento, especie: "Gato" }).valor, null);
assert.equal(calcularPrecoOrcamento([{ ateKg: null, valor: 0 }], perfilOrcamento).valor, 0);
const regrasParciais = [{ ateKg: null, valor: 200, sexo: "Macho" }, { ateKg: null, valor: 300, especie: "Cão" }];
assert.equal(calcularPrecoOrcamento(regrasParciais, perfilOrcamento).valor, 300);

const [catalogo,consulta,comanda,aprovacao,banco,tipos,ficha] = await Promise.all([
  readFile("src/routes/estoque.tsx","utf8"),
  readFile("src/routes/registro-clinico.tsx","utf8"),
  readFile("src/routes/comandas.tsx","utf8"),
  readFile("src/components/AprovarPrecoPorPeso.tsx","utf8"),
  readFile("supabase/migrations/20261122170000_catalogo_servicos_faixas_peso.sql","utf8"),
  readFile("src/lib/comandas.ts","utf8"),
  readFile("src/routes/animal.tsx","utf8"),
]);
assert.match(catalogo,/Definir preços conforme o perfil do animal/);
assert.match(catalogo,/const contexto = usePermissoes\(\);[\s\S]*?carregarDados\(clinicaId,/,
  "O Estoque deve consultar o catálogo na clínica ativa da sessão");
assert.doesNotMatch(catalogo,/oricse-admin-clinica-estoque|\.select\("clinica_id,papel"\).*\.limit\(1\)/,
  "O Estoque não deve escolher uma clínica por estado local ou pelo primeiro vínculo");
assert.match(catalogo,/Excluir \{modal\.tipo === "servico" \? "serviço" : "produto"\}/);
assert.match(catalogo,/Espécie/);
assert.match(catalogo,/Sexo/);
assert.match(catalogo,/Ver tabela de preços/);
assert.match(catalogo,/createPortal\(/, "Modal deve abrir fora da área de rolagem do menu");
assert.match(catalogo,/h-\[calc\(100dvh-1rem\)\]/, "Editor deve ocupar uma altura fixa dentro da tela");
assert.match(catalogo,/fixed inset-0 z-\[200\].*overflow-hidden/, "A camada externa não pode deslocar o modal para fora da tela");
assert.match(catalogo,/min-h-0 flex-1 overflow-y-auto overscroll-contain/, "Campos precisam rolar dentro do editor");
assert.match(catalogo,/shrink-0 border-t bg-background/, "Botão Salvar deve continuar sempre visível");
assert.match(catalogo,/valor:e\.target\.value/, "Preço deve ser livremente editável, sem máscara por tecla");
assert.doesNotMatch(catalogo,/Serviços antigos separados por peso\? Organize/, "Banner antigo não deve aparecer no catálogo");
assert.match(catalogo,/agruparServicosExistentes/);
assert.match(catalogo,/oricse_agrupar_servicos_peso/);
assert.match(catalogo,/faixas_peso: modal\.tipo === "servico"/);
assert.match(consulta,/AprovarPrecoPorPeso/);
assert.match(consulta,/precoPorPeso: item\.precoPorPeso/);
assert.match(consulta,/itensSemPreco=itensComanda\.filter/);
assert.match(consulta,/Etapas da consulta\s*<select value=\{etapa\}[\s\S]*?ETAPAS\.map/);
assert.match(ficha,/"Galeria",\s*"Comanda",/);
assert.match(ficha,/\/comandas\?animalId=\$\{encodeURIComponent\(animal\.id\)\}/);
assert.match(comanda,/consultarAnimais\(\)\.eq\("id", idAnimalValido\)/);
assert.match(comanda,/consultarTutores\(\)\.eq\("id", animalDaFicha\.tutor_id\)/);
assert.match(comanda,/await confirmarComandas\(proximas, clinicaId\)/);
assert.match(comanda,/servicoComFaixas && \(!precoPesoAprovado/);
assert.match(comanda,/precoPorPeso: precoPesoAprovado/);
assert.match(comanda,/\.select\("id,nome,tutor_id,especie,sexo,peso_kg,dados"\)/);
assert.match(comanda, /supabaseBanco\s*\.from\("oricse_catalogo_itens"\)[\s\S]*?\.eq\("clinica_id", clinicaId\)\s*\.eq\("ativo", true\)/,
  "A Comanda deve listar os itens ativos do mesmo catálogo do Estoque e da clínica ativa");
assert.match(comanda, /queryKey: \["comandas", "catalogo", usuarioId, clinicaId\]/,
  "O catálogo da Comanda deve ser isolado por usuário e clínica");
assert.match(comanda, /supabase\s*\.from\("oricse_regras_comissao"\)\s*\.select\("\*"\)\s*\.eq\("clinica_id", clinicaId\)/,
  "As regras de comissão devem continuar vindo da fonte usada pelo RH, na clínica ativa");
assert.match(aprovacao,/Aprovar valor/);
assert.match(aprovacao,/faixasParaAnimal/);
assert.match(aprovacao,/aprovadoPor, aprovadoEm: new Date/);
assert.match(aprovacao,/motivo\.trim\(\)\.length < 5/);
assert.match(tipos,/precoPorPeso\?:/);
assert.match(banco,/create or replace function public\.oricse_agrupar_servicos_peso/);
assert.match(banco,/security invoker/);
assert.match(banco,/public\.oricse_usuario_pode_permissao\(p_clinica, 'estoque.catalogo.gerenciar'\)/);
assert.match(banco,/where clinica_id=p_clinica and tipo='servico' and ativo=true/);
assert.match(banco,/update public\.oricse_catalogo_itens set ativo=false/);
assert.doesNotMatch(banco,/delete from public\.oricse_catalogo_itens/i);
console.log("OK: limites inclusivos, preço sugerido, aprovação, auditoria e conversão sem apagar serviços antigos.");

// Release: preços conforme o perfil do animal.
