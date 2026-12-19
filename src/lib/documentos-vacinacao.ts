export const MODELOS_VACINACAO = [
  { id: "d04d0000-0000-4000-8000-000000000004", nome: "Atestado de vacinação", categoria: "documento", vacinacao: "vacina" },
  { id: "d04d0000-0000-4000-8000-000000000005", nome: "Atestado sanitário para trânsito nacional", categoria: "documento", vacinacao: "transito" },
] as const;

export type TipoDocumentoVacinacao = (typeof MODELOS_VACINACAO)[number]["vacinacao"];
export type VacinaDocumento = {
  nome: string;
  fabricante: string;
  lote: string;
  dose: string;
  fabricacao: string;
  validadeProduto: string;
  aplicacao: string;
  imunizacaoAte: string;
  retorno: string;
  antirrabica: boolean;
};

export function vacinaDocumentoVazia(): VacinaDocumento {
  return { nome: "", fabricante: "", lote: "", dose: "", fabricacao: "", validadeProduto: "",
    aplicacao: "", imunizacaoAte: "", retorno: "", antirrabica: false };
}

export function especieDocumento(especie?: string): string {
  const nome = (especie || "").trim();
  if (/^(cão|cao|canin[oa])$/i.test(nome)) return "Cão";
  if (/^(gat[oa]|felin[oa])$/i.test(nome)) return "Gato";
  return nome;
}

export function dataBrDocumento(iso: string) {
  return iso.split("-").reverse().join("/");
}

function dataValida(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const data = new Date(iso + "T00:00:00Z");
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === iso;
}

function idadeAte90Dias(nascimento: string, hoje: string) {
  if (!dataValida(nascimento) || !dataValida(hoje) || nascimento > hoje) return false;
  return (Date.parse(hoje) - Date.parse(nascimento)) / 86_400_000 <= 90;
}

export function pendenciasVacinacao({
  tipo, vacinas, especie, nascimento, hoje, responsavel, exameConfirmado,
}: {
  tipo: TipoDocumentoVacinacao; vacinas: VacinaDocumento[]; especie: string;
  nascimento: string; hoje: string; exameConfirmado: boolean;
  responsavel: { nomeCompleto: boolean; cpfValido: boolean; enderecoCompleto: boolean };
}) {
  const pendencias: string[] = [];
  if (!responsavel.nomeCompleto) pendencias.push("Nome completo do responsável");
  if (!responsavel.cpfValido) pendencias.push("CPF válido do responsável");
  if (!responsavel.enderecoCompleto) pendencias.push("Endereço completo do responsável");
  if (tipo === "vacina" && !vacinas.length) pendencias.push("Adicione pelo menos uma vacina");
  if (tipo === "transito") {
    if (!["Cão", "Gato"].includes(especieDocumento(especie))) pendencias.push("Este modelo é exclusivo para cães e gatos");
    if (!exameConfirmado) pendencias.push("Confirme a avaliação clínica e as medidas sanitárias para trânsito");
    const raivaEmDia = vacinas.some(v => v.antirrabica && dataValida(v.aplicacao) && v.aplicacao <= hoje &&
      dataValida(v.imunizacaoAte) && v.imunizacaoAte >= hoje && v.imunizacaoAte >= v.aplicacao);
    if (!idadeAte90Dias(nascimento, hoje) && !raivaEmDia) {
      pendencias.push("Informe uma antirrábica com imunização vigente; sem data de nascimento confirmada, ela é exigida nesta prévia");
    }
  }
  vacinas.forEach((v, i) => {
    const prefixo = "Vacina " + (i + 1) + ": ";
    if (!v.nome.trim() || !v.fabricante.trim() || !v.lote.trim()) pendencias.push(prefixo + "nome, fabricante e lote");
    if (!dataValida(v.aplicacao) || v.aplicacao > hoje) pendencias.push(prefixo + "data de aplicação válida, sem datas futuras");
    if (tipo === "vacina" && (!v.dose.trim() || !v.fabricacao || !v.validadeProduto)) {
      pendencias.push(prefixo + "dose, fabricação e validade do produto");
    }
    if (v.fabricacao && (!dataValida(v.fabricacao) || v.fabricacao > v.aplicacao)) pendencias.push(prefixo + "fabricação deve ser anterior ou igual à aplicação");
    for (const [data, rotulo] of [[v.validadeProduto, "validade do produto"], [v.imunizacaoAte, "imunização até"], [v.retorno, "próxima dose"]]) {
      if (data && (!dataValida(data) || data < v.aplicacao)) pendencias.push(prefixo + rotulo + " não pode ser anterior à aplicação");
    }
    if (tipo === "transito" && v.antirrabica && !v.imunizacaoAte) pendencias.push(prefixo + "validade da imunização antirrábica");
  });
  return pendencias;
}

export function textoVacinacao(vacinas: VacinaDocumento[]) {
  if (!vacinas.length) return "";
  return ["Vacinas informadas", ...vacinas.map(v => [
    v.nome.trim() + (v.antirrabica ? " (antirrábica)" : ""),
    "Fabricante: " + v.fabricante.trim() + " · Lote: " + v.lote.trim(),
    "Aplicação: " + dataBrDocumento(v.aplicacao) + (v.dose.trim() ? " · Dose: " + v.dose.trim() : ""),
    [v.fabricacao && "Fabricação: " + dataBrDocumento(v.fabricacao),
      v.validadeProduto && "Validade do produto: " + dataBrDocumento(v.validadeProduto)].filter(Boolean).join(" · "),
    [v.imunizacaoAte && "Imunização até: " + dataBrDocumento(v.imunizacaoAte),
      v.retorno && "Próxima dose prevista: " + dataBrDocumento(v.retorno)].filter(Boolean).join(" · "),
  ].filter(Boolean).join("\n"))].join("\n\n");
}
