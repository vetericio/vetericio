import { calcularNorep, CONCENTRACAO_NOREP } from "./norep";
import { FATORES_SANGUE_TOTAL, validarTransfusao, type EspecieTransfusao } from "./transfusao";

export type Ferramenta = "fluidos" | "transfusao" | "norep";
export type Registros = Record<string, string>;
export type CalculoPublico =
  | { ok: true; valor: number; unidade: string; rotulo: string; detalhe: string }
  | { ok: false; campo: string; mensagem: string };

function falha(campo: string, mensagem: string): CalculoPublico {
  return { ok: false, campo, mensagem };
}

// Sem notação científica, sinal, separador de milhar ou unidade digitada no valor.
function numero(valor: string | undefined): number | null {
  const limpo = valor?.trim();
  if (!limpo || !/^\d{1,6}(?:[,.]\d{1,6})?$/.test(limpo)) return null;
  const n = Number(limpo.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function calcularPublico(tipo: Ferramenta, dados: Registros): CalculoPublico {
  const e = dados.especie;
  if (tipo !== "norep" && e !== "Cachorro" && e !== "Gato") {
    return falha("especie", "Selecione cão ou gato.");
  }
  const peso = numero(dados.peso);
  if (peso === null) return falha("peso", "Digite um peso maior que zero, em kg.");
  if (peso < 0.05 || peso > (e === "Gato" ? 30 : 200)) return falha("peso", "Confira o peso em quilogramas. Não digite o valor em gramas.");
  if (tipo === "fluidos") {
    // Fórmula alométrica adulta: AAHA 2024, tabela 9. Esta vitrine não altera a interna.
    const fator = e === "Cachorro" ? 132 : 80;
    return { ok: true, valor: fator * peso ** 0.75, unidade: "mL/dia",
      rotulo: "Volume estimado de manutenção", detalhe: `Modelo: ${fator} × peso⁰·⁷⁵. Não inclui reposição de perdas nem reidratação.` };
  }
  if (tipo === "transfusao") {
    const a = numero(dados.vgAtual);
    const u = numero(dados.vgUnidade);
    const m = numero(dados.vgAlvo);
    if (a === null || a < 1 || a >= 100) return falha("vgAtual", "Informe o hematócrito do receptor como porcentagem de 1 a menos de 100, sem o sinal %.");
    if (u === null || u < 1 || u >= 100) return falha("vgUnidade", "Informe o hematócrito da bolsa como porcentagem de 1 a menos de 100, sem o sinal %.");
    if (m === null || m < 1 || m >= 100) return falha("vgAlvo", "Informe o hematócrito-alvo como porcentagem de 1 a menos de 100, sem o sinal %.");
    if (m <= a) return falha("vgAlvo", "O hematócrito-alvo precisa ser maior que o do receptor.");
    if (m >= u) return falha("vgAlvo", "O hematócrito-alvo precisa ser menor que o da bolsa para esta estimativa.");
    const especie = e as EspecieTransfusao;
    const r = validarTransfusao({ especie, peso: String(peso), vgAtual: String(a), vgUnidade: String(u), vgAlvo: String(m) });
    if (r.volume === null) return falha("vgAlvo", r.erro ?? "Confira os três hematócritos.");
    if (r.volume < 1) return falha("vgAlvo", "A estimativa ficou abaixo de 1 mL, fora da precisão desta ferramenta. Confira as entradas.");
    return { ok: true, valor: r.volume, unidade: "mL", rotulo: "Volume estimado de sangue total",
      detalhe: `Fator do modelo: ${FATORES_SANGUE_TOTAL[especie]} mL/kg. O resultado não prevê o hematócrito real após a transfusão.` };
  }
  if (dados.modo !== "dose" && dados.modo !== "taxa") return falha("modo", "Escolha se você tem a dose prescrita ou a taxa de infusão.");
  if (dados.confirmacao !== "sim") return falha("confirmacao", "Confirme a concentração final antes de converter.");
  const modo = dados.modo;
  const n = numero(dados.valor);
  if (n === null) return falha("valor", modo === "dose"
    ? "Digite a dose prescrita, em mcg/kg/min, maior que zero."
    : "Digite a taxa de infusão, em mL/h, maior que zero.");
  const r = calcularNorep({ peso:String(peso), dose:modo === "dose" ? String(n) : "", taxa:modo === "taxa" ? String(n) : "" }, modo);
  const v = modo === "dose" ? r.taxaCalculada : r.doseCalculada;
  if (!v || !Number.isFinite(v) || v < 0.000001) return falha("valor", "Resultado fora da precisão desta ferramenta. Confira unidades e valores.");
  return { ok:true, valor:v, unidade:modo === "dose" ? "mL/h" : "mcg/kg/min",
    rotulo:modo === "dose" ? "Taxa de infusão calculada" : "Dose correspondente à taxa",
    detalhe:`Conversão matemática para concentração final de ${CONCENTRACAO_NOREP} mcg/mL. Não seleciona dose ou diluição.` };
}
