import test from "node:test";
import assert from "node:assert/strict";
import { criarReceituario, type DadosReceituario } from "../src/lib/receituario.ts";
import { receitaEditavelSchema } from "../src/lib/receita-edicao.ts";
const dados: DadosReceituario = {
  paciente: "Paciente fictício", especie: "Canina", raca: "SRD", sexo: "Macho", peso: "7",
  tutor: "Tutor fictício", telefoneTutor: "3100000000", data: "08/12/2026", endereco: "Endereço fictício",
  observacoes: "", posicoesSelos: {}, selos: { assinatura: null, carimbo: null },
  profissional: { nomeCompleto: "Veterinário fictício", crmv: "00000", crmvUf: "MG" },
  itens: [{ id: "item1", medicamento: "Dipirona", apresentacao: "500 mg", quantidadeDispensar: "1 frasco",
    quantidade: "2", forma: "gota", intervalo: "8", dias: "2", observacao: "" }],
};
async function pdf(tipo: "normal" | "especial" = "normal", dispensar = dados.itens[0]!.quantidadeDispensar) {
  const d = await criarReceituario({ ...dados, tipo, itens: [{ ...dados.itens[0]!, quantidadeDispensar: dispensar }] });
  assert.equal(d.getNumberOfPages(),1);
  return Buffer.from(d.output("arraybuffer")).toString("latin1");
}
test("receita comum mostra medicamento e apresentação juntos, com o total separado da posologia",async()=>{
  const s=await pdf();
  assert.match(s,/1\. Dipirona 500 mg/);
  assert.match(s,/1 frasco/);
  assert.match(s,/2 gotas/);
});
test("não infere quantidade a dispensar quando o veterinário não preenche",async()=>{
  const s=await pdf("normal","");
  assert.match(s,/1\. Dipirona 500 mg/);
  assert.doesNotMatch(s,/frasco/);
});
test("controle especial mantém as colunas de antes e ignora o novo campo",async()=>{
  const s=await pdf("especial");
  assert.match(s,/\(1\. Dipirona\)/);
  assert.match(s,/\(500 mg\)/);
  assert.doesNotMatch(s,/1 frasco/);
});
test("o campo novo pode ser salvo no formulário da receita comum",()=>{
  const medico = dados.itens[0]!;
  const f=receitaEditavelSchema.parse({...dados,nascimentoTutor:"",cpfTutor:"",enderecoTutor:"",idade:"",outraEspecie:"",pelagem:"",castrado:"",microchip:""});
  assert.equal(f.itens[0]!.quantidadeDispensar,medico.quantidadeDispensar);
});
