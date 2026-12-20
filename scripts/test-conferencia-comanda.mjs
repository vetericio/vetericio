import assert from "node:assert/strict";
import {
  itemJaIncluidoAutomaticamente,
  lerItensConferencia,
  nomesDuplicadosComAutomaticos,
  origemItemAtendimento,
} from "../src/lib/conferencia-comanda.ts";

const exame = { catalogoId: "fake-exame", nome: "Hemograma", tipo: "exame", automatico: true };
assert.equal(itemJaIncluidoAutomaticamente([exame], { ...exame, tipo: "servico" }), true);
assert.equal(itemJaIncluidoAutomaticamente([exame], { ...exame, tipo: "produto" }), false);
assert.equal(itemJaIncluidoAutomaticamente([exame], { ...exame, catalogoId: "outro" }), false);
assert.equal(itemJaIncluidoAutomaticamente(
  [{ nome: "Raio-X Tórax", tipo: "exame", automatico: true }],
  { catalogoId: "fake-rx", nome: " Raio-X Torax ", tipo: "servico" },
), true);
assert.deepEqual(nomesDuplicadosComAutomaticos([exame, { ...exame, automatico: false }]), ["Hemograma"]);
assert.deepEqual(nomesDuplicadosComAutomaticos([exame]), []);
assert.equal(origemItemAtendimento(true, "servico"), "consulta");
assert.equal(origemItemAtendimento(true, "exame", true), "agenda");
assert.equal(origemItemAtendimento(true, "exame"), "exame");
assert.equal(origemItemAtendimento(false, "produto"), "manual");

const linha = { descricao: "Ração", quantidade: 0.375, valorUnitario: 28.99, vendaPorPeso: true };
assert.deepEqual(lerItensConferencia([{...linha, origemAtendimento: "manual"}]), [
  { ...linha, origemAtendimento: "manual" },
]);
assert.deepEqual(lerItensConferencia([{ ...linha, origemAtendimento: "qualquer coisa" }]), [
  { ...linha, origemAtendimento: undefined },
]);
assert.equal(lerItensConferencia([linha, { ...linha, quantidade: "1x" }]), null);
assert.equal(lerItensConferencia([linha, { ...linha, valorUnitario: -1 }]), null);
assert.equal(lerItensConferencia([linha, null]), null);
assert.equal(lerItensConferencia([{...linha, origemAtendimento:"agenda"}])?.[0].origemAtendimento, "agenda");
assert.equal(lerItensConferencia({}), null);
console.log("Conferência da comanda: origem, valores por peso, registros antigos e prevenção de itens repetidos passaram.");
