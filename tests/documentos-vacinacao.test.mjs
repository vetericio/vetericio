import assert from "node:assert/strict";
import { test } from "node:test";
import {
  vacinaDocumentoVazia, pendenciasVacinacao, textoVacinacao, especieDocumento,
} from "../src/lib/documentos-vacinacao.ts";

const raiva = {
  ...vacinaDocumentoVazia(), nome: "AB-R teste", fabricante: "Fabricante fictício", lote: "T-01",
  aplicacao: "2026-12-10", imunizacaoAte: "2027-12-10", antirrabica: true,
};
const v4 = {
  ...vacinaDocumentoVazia(), nome: "V4 teste", fabricante: "Laboratório fictício", lote: "T-02",
  dose: "1 mL", fabricacao: "2026-10-10", validadeProduto: "2027-10-10", aplicacao: "2026-12-11", retorno: "2027-01-01",
};
const base = { tipo: "transito", especie: "Felina", nascimento: "2024-01-01", hoje: "2026-12-19", temTutor: true, exameConfirmado: true };

test("somente as vacinas selecionadas entram no corpo do PDF", () => {
  const texto = textoVacinacao([raiva]);
  assert.match(texto, /AB-R teste/);
  assert.doesNotMatch(texto, /V4 teste|T-02|Imunização até: $/);
  const duas = textoVacinacao([raiva, v4]);
  assert.match(duas, /V4 teste/);
  assert.match(duas, /Próxima dose prevista: 01\/01\/2027/);
  assert.equal(textoVacinacao([]), "");
});
test("atestado de vacinação exige dados do produto e do ato", () => {
  const c = { ...base, tipo: "vacina" };
  assert.deepEqual(pendenciasVacinacao({ ...c, vacinas: [v4] }), []);
  assert.match(pendenciasVacinacao({ ...c, vacinas: [raiva] }).join(" "), /dose, fabricação/);
  assert.match(pendenciasVacinacao({ ...c, vacinas: [] }).join(" "), /pelo menos uma/);
  assert.match(pendenciasVacinacao({ ...c, vacinas: [v4], temTutor: false }).join(" "), /tutor/);
});
test("trânsito nacional aceita antirrábica vigente sem exigir vacina adicional", () => {
  assert.equal(especieDocumento("Canina"), "Cão");
  assert.deepEqual(pendenciasVacinacao({ ...base, vacinas: [raiva] }), []);
  assert.match(pendenciasVacinacao({ ...base, vacinas: [v4] }).join(" "), /antirrábica/);
  assert.match(pendenciasVacinacao({ ...base, vacinas: [raiva], exameConfirmado: false }).join(" "), /avaliação clínica/);
  assert.match(pendenciasVacinacao({ ...base, vacinas: [raiva], especie: "Coelho" }).join(" "), /exclusivo/);
});
test("data de nascimento desconhecida ou inválida não dispensa antirrábica", () => {
  assert.deepEqual(pendenciasVacinacao({ ...base, nascimento: "2026-11-20", vacinas: [] }), []);
  for (const nascimento of ["", "2026-11-31", "2027-01-01"]) {
    assert.match(pendenciasVacinacao({ ...base, nascimento, vacinas: [] }).join(" "), /antirrábica/);
  }
});
test("datas futuras, fora de ordem ou inválidas são recusadas", () => {
  assert.match(pendenciasVacinacao({ ...base, vacinas: [{ ...raiva, aplicacao: "2026-12-20" }] }).join(" "), /datas futuras/);
  assert.match(pendenciasVacinacao({ ...base, vacinas: [{ ...raiva, imunizacaoAte: "2026-12-15" }] }).join(" "), /antirrábica/);
  assert.match(pendenciasVacinacao({ ...base, vacinas: [raiva, { ...v4, fabricacao: "2026-10-32", retorno: "2026-12-01" }] }).join(" "), /fabricação.*próxima dose/);
});
