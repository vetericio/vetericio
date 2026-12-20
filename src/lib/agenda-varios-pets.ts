/** Limite do formulário e da RPC; um pet por horário, em uma mesma grade. */
export const LIMITE_PETS_AGENDA = 6;

export type HorarioPetAgenda = {
  animalId: string;
  hora: string;
  duracaoMin: number;
  tipo: string;
  observacoes: string;
  servicoId?: string;
};

function minutoDaHora(hora: string) {
  const partes = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(hora);
  if (!partes) return NaN;
  const h = Number(partes[1]);
  const min = Number(partes[2]);
  return h < 24 && min < 60 ? h * 60 + min : NaN;
}

export function sugerirProximaHora(horarios: HorarioPetAgenda[], fimGrade: string) {
  if (!horarios.length) return "";
  const minuto = Math.max(...horarios.map((h) => minutoDaHora(h.hora) + h.duracaoMin));
  if (!Number.isInteger(minuto) || minuto >= minutoDaHora(fimGrade) || minuto >= 1440) return "";
  return `${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}`;
}

export function validarHorariosPets(
  horarios: HorarioPetAgenda[],
  grade: { inicio: string; fim: string },
) {
  if (horarios.length < 2 || horarios.length > LIMITE_PETS_AGENDA)
    return "Escolha de 2 a 6 pets para agendar juntos.";
  const escolhidos = new Set(horarios.map((h) => h.animalId));
  if (escolhidos.has("") || escolhidos.size !== horarios.length)
    return "Selecione um pet diferente em cada atendimento.";
  const comMinutos = horarios.map((h) => ({
    inicio: minutoDaHora(h.hora),
    fim: minutoDaHora(h.hora) + h.duracaoMin,
    duracao: h.duracaoMin,
  }));
  if (
    comMinutos.some(
      (h) =>
        !Number.isInteger(h.inicio) ||
        !Number.isInteger(h.duracao) ||
        h.duracao < 5 ||
        h.duracao > 720,
    )
  )
    return "Preencha o horário e a duração de cada atendimento.";
  if (
    comMinutos.some((h) => h.inicio < minutoDaHora(grade.inicio) || h.fim > minutoDaHora(grade.fim))
  )
    return "Os atendimentos precisam caber no horário de funcionamento desta agenda.";
  comMinutos.sort((a, b) => a.inicio - b.inicio);
  if (comMinutos.some((h, i) => i > 0 && h.inicio < comMinutos[i - 1].fim))
    return "Os horários dos pets se sobrepõem. Ajuste antes de salvar.";
  return null;
}

/** Mantém a grade e mostra o cartão do horário mesmo entre marcações padrão. */
export function mesclarGradeComInicios(grade: string[], inicios: string[]) {
  return [...new Set([...grade, ...inicios])].sort();
}
