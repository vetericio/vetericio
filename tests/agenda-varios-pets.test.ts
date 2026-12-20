import assert from "node:assert/strict";
import test from "node:test";
import {
  mesclarGradeComInicios,
  sugerirProximaHora,
  validarHorariosPets,
} from "../src/lib/agenda-varios-pets.ts";

const grade = { inicio: "08:00:00", fim: "20:00:00" };
const pet = (animalId: string, hora: string, duracaoMin = 30) => ({
  animalId,
  hora,
  duracaoMin,
  tipo: "Consulta",
  observacoes: "",
});

test("sugere o fim do último horário, aceita limites contíguos e mantém datas separadas", () => {
  assert.equal(
    sugerirProximaHora([pet("lua", "09:00"), pet("sol", "10:00", 15)], grade.fim),
    "10:15",
  );
  assert.equal(sugerirProximaHora([pet("lua", "19:30")], grade.fim), "");
  assert.equal(validarHorariosPets([pet("lua", "08:00"), pet("sol", "08:30")], grade), null);
});
test("não confirma repetição, lacuna de preenchimento, conflito ou horários fora da grade", () => {
  assert.match(
    validarHorariosPets([pet("lua", "08:00"), pet("lua", "09:30")], grade) || "",
    /pet diferente/,
  );
  assert.match(validarHorariosPets([pet("lua", "08:00"), pet("sol", "")], grade) || "", /Preencha/);
  assert.match(
    validarHorariosPets([pet("lua", "08:00"), pet("sol", "08:15")], grade) || "",
    /sobrepõem/,
  );
  assert.match(
    validarHorariosPets([pet("lua", "08:00"), pet("sol", "19:45")], grade) || "",
    /funcionamento/,
  );
});

test("horários fora dos ticks aparecem na grade da recepção sem duplicar os ticks", () => {
  assert.deepEqual(mesclarGradeComInicios(["09:00", "09:30", "10:00"], ["09:00", "09:40"]), [
    "09:00",
    "09:30",
    "09:40",
    "10:00",
  ]);
});
