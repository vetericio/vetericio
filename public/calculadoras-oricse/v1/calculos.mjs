// Módulo da vitrine pública. Não importa nada da área clínica.
const NOREP = 40;
const erro = (campo,mensagem) => ({ok:false,campo,mensagem});
const temPonto = (valor) => typeof valor === "string" && valor.includes(".");
const formato = "Use vírgula para decimais (ex.: 0,5) e não separe milhares (ex.: 1000).";
function numero(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!/^\d{1,6}(?:,\d{1,6})?$/.test(s)) return null;
  const n = Number(s.replace(",","."));
  return Number.isFinite(n)&&n>0?n:null;
}
export function calcularPublico(tipo, dados) {
  const e=dados.especie;
  if (!["fluidos","transfusao","norep","rer"].includes(tipo)) return erro("especie","Calculadora indisponível.");
  if (tipo!=="norep"&&tipo!=="rer"&&e!=="Cachorro"&&e!=="Gato") return erro("especie","Selecione cão ou gato.");
  if (temPonto(dados.peso)) return erro("peso",formato);
  const peso=numero(dados.peso);
  if (peso===null) return erro("peso","Digite um peso maior que zero, em kg.");
  if (peso<0.05||peso>(e==="Gato"?30:200)) return erro("peso","Confira o peso em quilogramas. Não digite o valor em gramas.");
  if (tipo==="rer") {
    // AAHA 2021, Box 1; exemplos de arredondamento na tabela da WSAVA, p. 2.
    return {ok:true,valor:Math.round(70*peso**0.75),unidade:"kcal/dia",rotulo:"Necessidade energética de repouso estimada",
      detalhe:"Fórmula: 70 × (peso em kg)⁰·⁷⁵. Não é uma meta alimentar."};
  }
  if (tipo==="fluidos") {
    const fator=e==="Cachorro"?132:80; // AAHA 2024, tabela 9, manutenção em adultos.
    return {ok:true,valor:fator*peso**0.75,unidade:"mL/dia",rotulo:"Volume estimado de manutenção",
      detalhe:`Modelo: ${fator} × peso⁰·⁷⁵. Não inclui reposição de perdas nem reidratação.`};
  }
  if (tipo==="transfusao") {
    for (const campo of ["vgAtual","vgUnidade","vgAlvo"]) {
      if (temPonto(dados[campo])) return erro(campo,formato);
    }
    const a=numero(dados.vgAtual),u=numero(dados.vgUnidade),m=numero(dados.vgAlvo);
    if (a===null||a<1||a>=100) return erro("vgAtual","Informe o hematócrito do receptor como porcentagem de 1 a menos de 100, sem o sinal %.");
    if (u===null||u<1||u>=100) return erro("vgUnidade","Informe o hematócrito da bolsa como porcentagem de 1 a menos de 100, sem o sinal %.");
    if (m===null||m<1||m>=100) return erro("vgAlvo","Informe o hematócrito-alvo como porcentagem de 1 a menos de 100, sem o sinal %.");
    if (m<=a) return erro("vgAlvo","O hematócrito-alvo precisa ser maior que o do receptor.");
    if (m>=u) return erro("vgAlvo","O hematócrito-alvo precisa ser menor que o da bolsa para esta estimativa.");
    const fator=e==="Cachorro"?90:70;
    const volume=Math.round(peso*fator*(m-a)/u);
    if (volume<1) return erro("vgAlvo","A estimativa ficou abaixo de 1 mL, fora da precisão desta ferramenta. Confira as entradas.");
    return {ok:true,valor:volume,unidade:"mL",rotulo:"Volume estimado de sangue total",
      detalhe:`Fator do modelo: ${fator} mL/kg. O resultado não prevê o hematócrito real após a transfusão.`};
  }
  const modo=dados.modo;
  if (modo!=="dose"&&modo!=="taxa") return erro("modo","Escolha se você tem a dose prescrita ou a taxa de infusão.");
  if (dados.confirmacao!=="sim") return erro("confirmacao","Confirme a concentração final de norepinefrina base antes de converter.");
  if (temPonto(dados.valor)) return erro("valor",formato);
  const n=numero(dados.valor);
  if (n===null) return erro("valor",modo==="dose"?"Digite a dose prescrita, em mcg/kg/min, maior que zero.":"Digite a taxa, em mL/h, maior que zero.");
  const v=modo==="dose"?peso*n*60/NOREP:n*NOREP/(peso*60);
  if (!Number.isFinite(v)||v<0.000001) return erro("valor","Resultado fora da precisão desta ferramenta. Confira unidades e valores.");
  return {ok:true,valor:v,unidade:modo==="dose"?"mL/h":"mcg/kg/min",
    rotulo:modo==="dose"?"Taxa de infusão calculada":"Dose de norepinefrina base correspondente à taxa",
    detalhe:`Conversão para concentração final de ${NOREP} mcg/mL de norepinefrina base. Não seleciona dose ou diluição.`};
}
