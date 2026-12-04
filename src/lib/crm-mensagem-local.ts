export type DadosMensagem = {
  tutorNome: string;
  animalNome: string;
  sexo?: string | null;
  veterinarioNome?: string | null;
  motivo?: string | null;
};

export const AVISO_URGENCIA_ACOMPANHAMENTO =
  "Se houver piora ou sinais de urgência, procure atendimento veterinário de urgência. Não aguarde resposta por aqui.";

function nomeCurto(nome: string) {
  return nome.trim().split(/\s+/)[0]?.replace(/[\r\n<>]/g, "") || "";
}

function resumoQueixa(queixa?: string | null) {
  const texto = (queixa || "").replace(/[\r\n]+/g, " ").trim();
  return texto.split(/[.!?]/)[0].trim().slice(0, 180).replace(/[;,\s]+$/, "");
}

export function comporMensagemAcompanhamento(dados: DadosMensagem) {
  const tutor = nomeCurto(dados.tutorNome);
  const animal = dados.animalNome.trim().replace(/[\r\n<>]/g, " ").slice(0, 90) || "seu animal";
  const feminino = /f[eê]mea|feminino/i.test(dados.sexo || "");
  const masculino = /macho|masculino/i.test(dados.sexo || "");
  const artigo = feminino ? "a " : masculino ? "o " : "";
  const pronome = feminino ? "ela" : masculino ? "ele" : animal;
  const sujeito = feminino ? "Ela" : masculino ? "Ele" : animal;
  const veterinario = nomeCurto(dados.veterinarioNome || "");
  const apresentacao = veterinario
    ? `Aqui é o ${veterinario}, o médico-veterinário que atendeu ${artigo}${animal}.`
    : `Aqui é da equipe veterinária que atendeu ${artigo}${animal}.`;
  const motivo = resumoQueixa(dados.motivo);
  const queixa = motivo.charAt(0).toLowerCase() + motivo.slice(1);
  const referencia = motivo
    ? /^(passou|comeu|ingeriu|apresentou|teve|ficou|estava|foi|sofreu)\b/i.test(motivo)
      ? ` desde que ${queixa}` : ` desde o atendimento por ${queixa}`
    : " desde o atendimento";
  return `Oi${tutor ? ", " + tutor : ""}! Tudo bem? ${apresentacao}\n\nEstou passando para saber como ${pronome} está${referencia}. ${sujeito} melhorou? Está se alimentando bem? Quando puder, me dê notícias ${feminino ? "dela" : masculino ? "dele" : "do seu animal"}.`;
}
