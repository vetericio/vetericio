type TutorMinimo = {
  id: string;
  nome: string;
  telefone?: string | null;
  outroTelefone?: string | null;
  codigo?: string | null;
};
type PetMinimo = { id: string; nome: string };
export type LinhaTutorPossivel = { tutor: TutorMinimo; pet?: PetMinimo | null };
export type TutorPossivel = {
  id: string;
  nome: string;
  codigo?: string | null;
  telefoneEmComum: boolean;
  telefoneDaBusca: boolean;
  nomeParecido: boolean;
  pets: PetMinimo[];
};
type Consulta = { termo: string; telefone: boolean };
export type SugestoesTutor = { candidatos: TutorPossivel[]; buscaIncompleta: boolean };

const normalizarNome = (nome: string) =>
  nome
    .slice(0, 160)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const partesNome = (nome: string) => normalizarNome(nome).split(" ").filter(Boolean);

export function normalizarTelefoneTutor(numero: string) {
  const digitos = numero.replace(/\D/g, "");
  return (digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")
    ? digitos.slice(2)
    : digitos;
}

function perto(texto: string, candidato: string) {
  if (texto === candidato) return true;
  if (texto.length >= 4 && candidato.startsWith(texto)) return true;
  if (Math.min(texto.length, candidato.length) < 4 || Math.abs(texto.length - candidato.length) > 1)
    return false;
  const limite = Math.max(texto.length, candidato.length);
  let i = 0,
    j = 0,
    erros = 0;
  while (Math.max(i, j) < limite) {
    if (texto[i] === candidato[j]) {
      i++;
      j++;
      continue;
    }
    if (++erros > 1) return false;
    if (texto.length >= candidato.length) i++;
    if (texto.length <= candidato.length) j++;
  }
  return true;
}

export function nomeTutorParecido(digitado: string, registrado: string) {
  const a = partesNome(digitado),
    b = partesNome(registrado);
  if (!a.length || !b.length) return false;
  if (a.join(" ") === b.join(" ")) return a.join(" ").length >= 3;
  if (a.length === 1) return a[0].length >= 3 && b[0].startsWith(a[0]);
  if (b.length < 2 || !perto(a[0], b[0])) return false;
  return a
    .slice(1)
    .some((parte) => parte.length >= 3 && b.slice(1).some((outra) => perto(parte, outra)));
}

function telefonesCompletos(telefone: string, outroTelefone: string): Set<string> {
  return new Set(
    [telefone, outroTelefone]
      .map(normalizarTelefoneTutor)
      .filter((f) => [10, 11].includes(f.length)),
  );
}

export function consultasSugestoesTutor(
  nome: string,
  telefone: string,
  outroTelefone = "",
): Consulta[] {
  const fones = telefonesCompletos(telefone, outroTelefone);
  const partes = partesNome(nome).filter((parte) => parte.length >= 3);
  const [primeiro, ...outros] = partes;
  const sobrenome = outros.at(-1);
  return [
    ...Array.from(fones, (termo) => ({ termo, telefone: true })),
    ...(primeiro ? [{ termo: primeiro, telefone: false }] : []),
    ...(sobrenome && sobrenome !== primeiro ? [{ termo: sobrenome, telefone: false }] : []),
  ];
}

export function montarSugestoesTutor(
  nome: string,
  telefone: string,
  linhas: LinhaTutorPossivel[],
  remotas: { consulta: Consulta; linhas: LinhaTutorPossivel[] }[] = [],
  outroTelefone = "",
) {
  const fones = telefonesCompletos(telefone, outroTelefone);
  const encontrados = new Map<string, TutorPossivel>();
  function adicionar({ tutor, pet }: LinhaTutorPossivel, porConsultaTelefone = false) {
    const nomeParecido = nomeTutorParecido(nome, tutor.nome);
    const telefoneEmComum = [tutor.telefone, tutor.outroTelefone].some(
      (f) => f && fones.has(normalizarTelefoneTutor(f)),
    );
    const anterior = encontrados.get(tutor.id);
    if (!anterior && !nomeParecido && !telefoneEmComum && !porConsultaTelefone) return;
    const item = anterior || {
      id: tutor.id,
      nome: tutor.nome,
      codigo: tutor.codigo,
      nomeParecido: false,
      telefoneEmComum: false,
      telefoneDaBusca: false,
      pets: [],
    };
    item.nomeParecido ||= nomeParecido;
    item.telefoneEmComum ||= telefoneEmComum;
    item.telefoneDaBusca ||= porConsultaTelefone;
    if (pet && !item.pets.some((a) => a.id === pet.id) && item.pets.length < 3) item.pets.push(pet);
    encontrados.set(tutor.id, item);
  }
  for (const lote of remotas)
    for (const linha of lote.linhas) adicionar(linha, lote.consulta.telefone);
  for (const linha of linhas) adicionar(linha);
  const ordenar = (t: TutorPossivel) =>
    (t.telefoneEmComum ? 5 : t.telefoneDaBusca ? 3 : 0) +
    (normalizarNome(t.nome) === normalizarNome(nome) ? 2 : 0) +
    (t.nomeParecido ? 1 : 0);
  return [...encontrados.values()]
    .sort(
      (a, b) =>
        ordenar(b) - ordenar(a) ||
        a.nome.localeCompare(b.nome, "pt-BR") ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 4);
}

export async function buscarSugestoesTutor(
  nome: string,
  telefone: string,
  locais: LinhaTutorPossivel[],
  pesquisar?: (termo: string) => Promise<LinhaTutorPossivel[]>,
  outroTelefone = "",
): Promise<SugestoesTutor> {
  const consultas = pesquisar ? consultasSugestoesTutor(nome, telefone, outroTelefone) : [];
  const resultados = await Promise.allSettled(
    consultas.map(async (consulta) => ({
      consulta,
      linhas: await pesquisar!(consulta.termo),
    })),
  );
  return {
    candidatos: montarSugestoesTutor(
      nome,
      telefone,
      locais,
      resultados.flatMap((res) => (res.status === "fulfilled" ? [res.value] : [])),
      outroTelefone,
    ),
    buscaIncompleta: resultados.some((res) => res.status === "rejected"),
  };
}
