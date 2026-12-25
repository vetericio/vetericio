import { cardRotina, cardDocumental, catalogoRotina } from "../src/lib/bulario-rotina";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioAdminPanel } from "../src/components/admin/BularioAdminPanel";
import { BularioCard } from "../src/components/admin/BularioCards";
import { evidenciasApresentacoes } from "../src/lib/bulario-apresentacoes-oficiais";
import {
  apresentacoesPorMarca,
  buscaApresentacao,
  calculadoraDose,
  contextoDeDoseAtivo,
  filtrarCards,
  haDivergenciaDose,
  indiceDosePadrao,
  opcoesDose,
  opcoesDoseContextualizadas,
  referenciasCard,
  selecaoPorObjetivo,
  viaFrequencia,
  type MedicamentoCard,
} from "../src/lib/bulario-cards";

const registros = JSON.parse(
  readFileSync("src/lib/bulario-medicamentos.json", "utf8"),
) as MedicamentoCard[];
const docs = JSON.parse(
  readFileSync("docs/banco-medicamentos/medicamentos.json", "utf8"),
) as MedicamentoCard[];

assert.equal(registros.length, 1593);
assert.deepEqual(registros, docs);
assert.equal(filtrarCards(registros, "", "canino").length, 875);
assert.equal(filtrarCards(registros, "", "felino").length, 718);
assert.equal(filtrarCards(registros, "", "todos").length, 1593);
assert.ok(filtrarCards(registros, "meloxicam", "felino").length >= 1);
assert.ok(filtrarCards(registros, "Flamavet", "todos").length >= 1);
// Ordem alfabética por princípio ativo, sem acento, em todos os filtros.
for (const especie of ["canino", "felino", "todos"] as const) {
  const nomes = filtrarCards(registros, "", especie).map((r) =>
    r.principio_ativo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
  );
  assert.deepEqual(nomes, [...nomes].sort((a, b) => a.localeCompare(b)));
}
assert.equal(filtrarCards(registros, "", "todos")[0].principio_ativo, "Acarbose");
assert.equal(
  filtrarCards(registros, "", "todos").at(-1)?.principio_ativo,
  "Zonisamida",
);
assert.ok(registros.every((r) => r.uso_clinico === "bloqueado"));
assert.ok(registros.every((r) => r.dose_minima && r.dose_maxima));
assert.ok(!JSON.stringify(registros).includes("—"));

// Formato exato aprovado pelo Fabrício em 23/12/2026.
assert.equal(viaFrequencia("VO, SC", "VO BID; SC TID"), "VO - BID / SC - TID");
assert.equal(viaFrequencia("Oral", "a cada 12h ou 24h"), "VO - SID ou BID");
assert.equal(viaFrequencia("Oral", "a cada 12 ou 24h"), "VO - SID ou BID");
assert.equal(viaFrequencia("Oral", "a cada 8h ou 12h"), "VO - BID ou TID");
assert.equal(viaFrequencia("SC, VO", "SC dose única; VO SID"), "SC - dose única / VO - SID");
for (const r of registros) {
  const texto = viaFrequencia(r.via, r.frequencia);
  assert.ok(!texto.includes("BID ou 24h"), `${r.principio_ativo}: ${texto}`);
  assert.ok(!texto.includes("ou 24h"), `${r.principio_ativo}: ${texto}`);
}

const meloxicam = apresentacoesPorMarca(
  "Maxicam: comprimido 0,5 mg, comprimido 2 mg; Meloxinew: apresentação não confirmada",
);
assert.equal(meloxicam[0].marca, "Maxicam");
assert.deepEqual(meloxicam[0].itens, ["comprimido 0,5 mg", "comprimido 2 mg"]);
assert.equal(meloxicam[1].naoConfirmada, true);

// Calculadora ao lado da posologia, pedido do Fabrício em 24/12/2026.
assert.deepEqual(
  calculadoraDose({ dose_minima: "0,1 mg/kg", dose_maxima: "0,2 mg/kg" }, "4"),
  { tipo: "resultado", linhas: ["Dose mínima: 0,4 mg", "Dose máxima: 0,8 mg"] },
);
assert.deepEqual(
  calculadoraDose({ dose_minima: "25 mg/kg", dose_maxima: "25 mg/kg" }, "10"),
  { tipo: "resultado", linhas: ["Dose: 250 mg"] },
);
assert.deepEqual(
  calculadoraDose({ dose_minima: "0,25 UI/kg", dose_maxima: "0,5 UI/kg" }, "4,5"),
  { tipo: "resultado", linhas: ["Dose mínima: 1,125 UI", "Dose máxima: 2,25 UI"] },
);
assert.equal(
  calculadoraDose({ dose_minima: "10 mg/m²", dose_maxima: "10 mg/m²" }, "10").tipo,
  "aviso",
);
assert.equal(
  calculadoraDose({ dose_minima: "5 mg por animal", dose_maxima: "5 mg por animal" }, "10").tipo,
  "aviso",
);
assert.equal(calculadoraDose({ dose_minima: "1 mg/kg", dose_maxima: "2 mg/kg" }, "").tipo, "instrucao");
assert.equal(calculadoraDose({ dose_minima: "1 mg/kg", dose_maxima: "2 mg/kg" }, "abc").tipo, "instrucao");
assert.equal(calculadoraDose({ dose_minima: "1 mg/kg", dose_maxima: "2 mg/kg" }, "0").tipo, "instrucao");

// Seleção de dose, pedido do Fabrício em 24/12/2026: várias doses com
// fonte, Bretas em destaque e já selecionada, calculadora acompanhando.
const comAlternativas = registros.filter((r) => r.doses_alternativas);
assert.ok(comAlternativas.length >= 453, `alternativas: ${comAlternativas.length}`);
for (const r of comAlternativas) {
  const opcoes = opcoesDose(r);
  assert.ok(opcoes.length >= 1, r.principio_ativo);
  if (/^Bretas|^Guia Terapêutico|\|\|\s*Bretas/i.test(r.doses_alternativas)) assert.ok(opcoes.some((o) => o.bretas), `${r.principio_ativo}: sem opção Bretas`);
  const padrao = opcoes[indiceDosePadrao(r, opcoes)];
  if (/Bretas/i.test(r.fonte_dose_principal) && opcoes.some(o => o.bretas)) {
    assert.ok(padrao.bretas, `${r.principio_ativo}: padrão não é Bretas`);
  }
  for (const o of opcoes) {
    assert.ok(!o.viaFrequenciaTexto.includes("ou 24h"), `${r.principio_ativo}: ${o.viaFrequenciaTexto}`);
    assert.ok(!o.fonte.includes("—"), r.principio_ativo);
  }
}
const meloxicamCanino = registros.find(
  (r) => r.principio_ativo === "Meloxicam" && r.especie === "cão",
)!;
const opcoesMeloxicam = opcoesDose(meloxicamCanino);
assert.ok(opcoesMeloxicam.length >= 2);
assert.equal(opcoesMeloxicam[indiceDosePadrao(meloxicamCanino, opcoesMeloxicam)].doseMinima, "0,2 mg/kg");
const outraMeloxicam = opcoesMeloxicam.find((o) => !o.bretas)!;
assert.equal(outraMeloxicam.doseMinima, "0,1 mg/kg");
// Calculadora acompanha a dose selecionada.
assert.deepEqual(
  calculadoraDose(
    { dose_minima: opcoesMeloxicam[0].doseMinima, dose_maxima: opcoesMeloxicam[0].doseMaxima },
    "10",
  ),
  { tipo: "resultado", linhas: ["Dose: 2 mg"] },
);
assert.deepEqual(
  calculadoraDose(
    { dose_minima: outraMeloxicam.doseMinima, dose_maxima: outraMeloxicam.doseMaxima },
    "10",
  ),
  { tipo: "resultado", linhas: ["Dose: 1 mg"] },
);
// Prednisolona cão: padrão é a faixa do Bretas que contém a dose principal.
const prednisolonaCanino = registros.find(
  (r) => r.principio_ativo === "Prednisolona" && r.especie === "cão",
)!;
const opcoesPred = opcoesDose(prednisolonaCanino);
const padraoPred = opcoesPred[indiceDosePadrao(prednisolonaCanino, opcoesPred)];
assert.ok(padraoPred.bretas);
assert.equal(padraoPred.doseMinima, "0,5 mg/kg");
assert.equal(padraoPred.doseMaxima, "2 mg/kg");
// Sem alternativas: uma opção só, a dose principal do card.
const semAlternativas = registros.find((r) => !r.doses_alternativas)!;
assert.equal(opcoesDose(semAlternativas).length, 1);
assert.equal(opcoesDose(semAlternativas)[0].doseMinima, semAlternativas.dose_minima);

// Fontes: registro exato, apresentação, fontes alternativas e histórico, com duplicatas agrupadas.
const origem = {
  ...registros[0],
  principio_ativo: "Princípio fictício para teste de fontes",
  fonte_dose_principal: "Livro fictício p. 12",
  fonte_url: "https://example.test/a",
  fonte_complementar_url: "https://example.test/c",
  fonte_apresentacoes: "https://example.test/a; https://example.test/b",
  fonte_legada_url: "https://example.test/legacy",
  registro_mapa_bula: "REG FICTÍCIO",
  doses_alternativas: "Livro fictício p. 12: 1 mg/kg, VO BID || Outra referência p. 9: 2 mg/kg, VO SID || Fonte anterior (Referência histórica): 3 mg/kg",
  dose_conferida: "DIVERGENCIA: textos fictícios",
};
const refs = referenciasCard(origem);
assert.deepEqual(refs.find((r) => r.texto === "https://example.test/a")?.papeis, ["Ficha", "Apresentações"]);
assert.deepEqual(refs.find((r) => r.texto === "Livro fictício p. 12")?.papeis, ["Dose principal", "Opção 1"]);
for (const valor of ["https://example.test/b", "https://example.test/c", "https://example.test/legacy", "REG FICTÍCIO", "Outra referência p. 9", "Referência histórica", "DIVERGENCIA: textos fictícios"]) {
  assert.ok(refs.some((r) => r.texto === valor), valor);
}
assert.equal(refs.find((r) => r.texto === "https://example.test/a")?.href, "https://example.test/a");
assert.equal(referenciasCard({...origem, fonte_url: "javascript:alert(1)"}).find((r) => r.texto.startsWith("javascript:"))?.href, undefined);
for (const registro of registros) {
  const refs = referenciasCard(registro);
  for (const campo of ["fonte_url", "fonte_complementar_url", "fonte_apresentacoes", "fonte_legada_url", "fonte_dose_principal", "registro_mapa_bula"] as const) {
    for (const trecho of (registro[campo] ?? "").split(/\s*[;|]\s*(?=https?:\/\/)/i).map((v) => v.trim()).filter(Boolean)) {
      assert.ok(refs.some((r) => r.texto === trecho), `${registro.principio_ativo}: ${campo}`);
    }
  }
}

// Opções iguais não repetem fontes na posologia; frequência ou unidade diferentes exigem identificação.
const mesmaDose = { fonte: "Fonte A", doseMinima: "1 mg/kg", doseMaxima: "1 mg/kg", viaFrequenciaTexto: "VO - BID", bretas: false };
assert.equal(haDivergenciaDose([mesmaDose, {...mesmaDose, fonte: "Fonte B"}], "OK: A, B"), false);
assert.equal(haDivergenciaDose([mesmaDose, {...mesmaDose, viaFrequenciaTexto: "VO - SID"}], "OK: A, B"), true);
assert.equal(haDivergenciaDose([mesmaDose, {...mesmaDose, doseMinima: "1 UI/kg"}], ""), true);
assert.equal(haDivergenciaDose([mesmaDose], "DIVERGENCIA: histórico"), true);
const iguais = renderToStaticMarkup(createElement(BularioCard, { registro: {
  ...origem, dose_minima: "1 mg/kg", dose_maxima: "1 mg/kg", via: "Oral", frequencia: "BID",
  doses_alternativas: "Fonte A: 1 mg/kg, VO BID || Fonte B: 1 mg/kg, VO BID", dose_conferida: "OK: A, B",
} }));
const corpoIguais = iguais.slice(0, iguais.indexOf("<footer"));
assert.ok(!corpoIguais.includes("Fonte:"));
assert.ok(!corpoIguais.includes("ESCOLHA A DOSE"));
assert.ok(iguais.slice(iguais.indexOf("<footer")).includes("Fonte A"));
assert.ok(iguais.slice(iguais.indexOf("<footer")).includes("Fonte B"));

// Curadoria de apresentações: evidência específica da marca e espécie, sem herdar entre espécies.
const aceCao = evidenciasApresentacoes("Acepromazina", "cão");
const aceGato = evidenciasApresentacoes("Acepromazina", "gato");
assert.ok(aceCao.oficiais.some((x) => x.marca === "Acepran 0,2%"));
assert.ok(!aceGato.oficiais.some((x) => x.marca === "Acepran 0,2%"));
assert.ok(aceGato.oficiais.some((x) => x.marca === "Acepran Gotas"));
assert.ok(aceGato.conflitos.some((x) => x.marca === "Acepran 1% injetável"));
assert.ok(evidenciasApresentacoes("Amoxicilina", "cão").marcasOcultas.has("agemoxi"));
assert.equal(evidenciasApresentacoes("Amoxicilina", "cão").oficiais.length, 0);
assert.ok(evidenciasApresentacoes("Amoxicilina + Clavulanato", "cão").oficiais.some((x) => x.marca === "Agemoxi CL"));
assert.ok(evidenciasApresentacoes("Enrofloxacina", "gato").oficiais.every((x) => !x.apresentacao.includes("200 mg")));
assert.ok(filtrarCards(registros, "Maxicam", "todos").some((x) => x.principio_ativo === "Meloxicam"));
assert.ok(filtrarCards(registros, "Emedron", "todos").some((x) => x.principio_ativo === "Ondansetrona"));
const evidenciasDoc = JSON.parse(readFileSync("docs/banco-medicamentos/apresentacoes-oficiais.json", "utf8"));
for (const item of evidenciasDoc.itens) {
  assert.match(item.fonte_url, /^https:\/\//);
  for (const especie of item.especies_bula) {
    const registro = registros.find((r) => r.principio_ativo === item.principio_ativo && r.especie === especie);
    assert.ok(registro, item.marca);
    assert.equal(registro.uso_clinico, "bloqueado");
    assert.ok(referenciasCard(registro).some((r) => r.texto === item.fonte_url), item.marca);
  }
}
// A exclusão por espécie deve preservar a apresentação canina efetivamente documentada.
const maroC = evidenciasApresentacoes("Maropitant Injetável", "cão");
const maroG = evidenciasApresentacoes("Maropitant Injetável", "gato");
assert.ok(maroC.oficiais.some(x => x.marca === "Marovet"));
assert.ok(!maroC.conflitos.some(x => x.marca === "Marovet"));
assert.ok(!maroG.oficiais.some(x => x.marca === "Marovet"));
assert.ok(maroG.marcasOcultas.has("marovet"));
assert.ok(filtrarCards(registros, "Marovet", "canino").some(x => x.principio_ativo === "Maropitant Injetável"));
assert.ok(!filtrarCards(registros, "Marovet", "felino").some(x => x.principio_ativo === "Maropitant Injetável"));
for (const especie of ["canino", "felino"] as const) {
  assert.ok(!filtrarCards(registros, "Diurix", especie).some(x => x.principio_ativo === "Furosemida Oral"));
  assert.ok(!filtrarCards(registros, "Cort-Trat", especie).some(x => x.principio_ativo === "Prednisolona"));
  assert.ok(!filtrarCards(registros, "Agemoxi", especie).some(x => x.principio_ativo === "Amoxicilina"));
}
for (const especie of ["cão", "gato"]) {
  const registro = registros.find(x => x.principio_ativo === "Maropitant Injetável" && x.especie === especie)!;
  const markup = renderToStaticMarkup(createElement(BularioCard, { registro }));
  assert.equal(markup.includes("<b>Marovet</b>"), especie === "cão");
  assert.equal(markup.includes("Revisão: Marovet."), especie === "gato");
  assert.ok(referenciasCard(registro).some(x => x.texto === "https://botupharmapet.com.br/marovet/" && x.papeis.some(p => p === (especie === "cão" ? "Apresentação Marovet" : "Revisão de identidade: Marovet"))));
}

assert.ok(maroG.marcasOcultas.has("cerenia injetável"));
assert.ok(evidenciasApresentacoes("Peróxido de Benzoíla 2,5%", "cão").oficiais.some(x => x.marca === "Sanadog"));
assert.ok(evidenciasApresentacoes("Peróxido de Benzoíla 2,5%", "gato").marcasOcultas.has("sanadog"));
assert.ok(evidenciasApresentacoes("Peróxido de Benzoíla 2,5%", "cão").marcasOcultas.has("peroxydex"));
assert.ok(evidenciasApresentacoes("Cefalexina", "gato").oficiais.some(x => x.marca === "Celesporin 150 mg"));
assert.ok(!evidenciasApresentacoes("Cefalexina", "gato").oficiais.some(x => x.marca === "Celesporin 600 mg"));
assert.ok(evidenciasApresentacoes("Furosemida Oral", "cão").marcasOcultas.has("diurix"));
assert.ok(evidenciasApresentacoes("Prednisolona", "gato").marcasOcultas.has("cort-trat"));
assert.ok(evidenciasApresentacoes("Clotrimazol tópico", "cão").marcasOcultas.has("otomax"));
assert.ok(evidenciasApresentacoes("Easotic / Otomax", "cão").oficiais.some(x => x.marca === "Otomax"));
assert.ok(!evidenciasApresentacoes("Easotic / Otomax", "gato").oficiais.some(x => x.marca === "Otomax"));
const amoxi = registros.find((r) => r.principio_ativo === "Amoxicilina" && r.especie === "cão")!;
const amoxiHtml = renderToStaticMarkup(createElement(BularioCard, { registro: amoxi }));
assert.ok(!amoxiHtml.includes("<b>Agemoxi</b>"));
assert.ok(amoxiHtml.includes("Revisão: Agemoxi CL."));
// Apresentações com espécie ou composto incompatível não aparecem como opções válidas.
for (const [principio, marca] of [["Bedinvetmab","Librela"],["Sarolaner","Simparic"],["Ilunocitinibe","Zenrelia"],["Enalapril","Enalaprev"]] as const) {
  assert.ok(evidenciasApresentacoes(principio,"cão").oficiais.some(x=>x.marca.startsWith(marca)));
  assert.ok(evidenciasApresentacoes(principio,"gato").marcasOcultas.has(marca.toLowerCase()));
  assert.ok(!filtrarCards(registros,marca,"felino").some(x=>x.principio_ativo===principio));
}
for (const especie of ["cão","gato"]) {
  const sulfa=evidenciasApresentacoes("Sulfadiazina + Trimetoprim",especie);
  assert.ok(sulfa.oficiais.some(x=>x.marca==="Ibatrim Oral"));
  assert.ok(sulfa.marcasOcultas.has("sulfatrim") && sulfa.marcasOcultas.has("sulfatrox"));
  assert.ok(evidenciasApresentacoes("Vitamina K1 (Fitomenadiona)",especie).marcasOcultas.has("monovin k"));
  assert.ok(evidenciasApresentacoes("Enalapril",especie).oficiais.filter(x=>x.marca.startsWith("Petpril")).every(x=>x.nota.includes("5 kg")));
}
// Revisão visual do livro: contexto correto por espécie; limite, associação e pendência não calculáveis.
const porNome = (nome: string, especie: string) => registros.find((r) => r.principio_ativo === nome && r.especie === especie)!;
const alf = opcoesDoseContextualizadas(porNome("Alfaxalona", "cão")).opcoes;
assert.equal(alf.find((o) => o.doseMinima === "12 mg/kg")?.tipo, "limite");
assert.ok(alf.find((o) => o.doseMinima === "12 mg/kg")?.simulavel === false);
assert.equal(alf.find((o) => o.doseMinima === "1,5 mg/kg")?.contexto, "Manutenção anestésica");
const alfGato = opcoesDoseContextualizadas(porNome("Alfaxalona", "gato")).opcoes;
assert.ok(!alfGato.some((o) => o.doseMinima === "12 mg/kg"));
const cet = opcoesDoseContextualizadas(porNome("Cetamina", "cão")).opcoes;
assert.ok(!cet.some((o) => ["0,5 mg/kg", "0,066 mg/kg", "1,1 mg/kg", "2,2 mg/kg", "20 mg/kg", "35 mg/kg"].includes(o.doseMinima)));
assert.ok(cet.every((o) => !o.simulavel));
const pred = opcoesDoseContextualizadas(porNome("Prednisolona", "gato")).opcoes;
assert.ok(pred.some((o) => o.contexto === "Imunossupressão" && o.doseMinima === "3 mg/kg" && o.fonte.includes("p. 335")));
const contextoDoc = JSON.parse(readFileSync("docs/banco-medicamentos/contextos-bretas-revisao-visual.json", "utf8"));
for (const r of contextoDoc.registros) {
  assert.ok(porNome(r.principio_ativo, r.especie), r.principio_ativo);
  assert.ok(r.fonte, r.principio_ativo + ": referência ausente");
  const temSimulacao = r.opcoes.some((o: { simulavel: boolean }) => o.simulavel);
  if (temSimulacao && /Bretas/i.test(r.fonte)) {
    assert.ok(r.pagina_impressa && r.pagina_pdf, r.principio_ativo + " / " + r.especie + ": página do Bretas não conferida");
  }
  if (temSimulacao && !/Bretas/i.test(r.fonte)) {
    assert.ok(/https:\/\//.test(r.fonte) || r.fontes_complementares?.some((v: string) => /^https:\/\//.test(v)), r.principio_ativo + " / " + r.especie + ": falta URL da fonte primária");
  }
  for (const o of r.opcoes) if (o.tipo !== "dose") assert.equal(o.simulavel, false);
}
const pendentes = opcoesDoseContextualizadas(porNome("Acebutolol", "cão")).opcoes;
assert.ok(pendentes.every((o) => o.tipo === "pendente" && !o.simulavel));
const alfMarkup = renderToStaticMarkup(createElement(BularioCard, { registro: porNome("Alfaxalona", "cão") }));
assert.ok(alfMarkup.includes("LIMITE, NÃO É DOSE"));
assert.ok(alfMarkup.includes("Indução anestésica"));
assert.ok(alfMarkup.includes("Manutenção anestésica"));
assert.ok(alfMarkup.includes("Peso do animal (kg)"));
assert.ok(alfMarkup.includes("ESCOLHA A DOSE"));
assert.ok(!alfMarkup.includes("dose certa"));
const html = renderToStaticMarkup(createElement(BularioAdminPanel));
assert.ok(html.includes("Cards de medicamentos"));
assert.ok(html.includes("Fichas detalhadas"));
assert.ok(html.includes("Uso clínico bloqueado"));
assert.ok(html.includes("CANINO") && html.includes("FELINO") && html.includes("TODOS"));
assert.ok(html.includes("Buscar por princípio, marca ou apresentação"));
// A lista usa import dinâmico no cliente. O SSR do painel inicialmente está carregando.
assert.ok(html.includes("Carregando cards"));
const cardHtml = renderToStaticMarkup(createElement(BularioCard, { registro: meloxicamCanino }));
for (const texto of ["INDICAÇÕES", "APRESENTAÇÃO", "POSOLOGIA", "CALCULADORA",
  "Peso do animal (kg)", "CONTRAINDICAÇÕES", "INTERAÇÕES", "Fontes (", "ESCOLHA A DOSE"]) {
  assert.ok(cardHtml.includes(texto), texto);
}
assert.ok(cardHtml.includes('aria-label="Posologia e calculadora"'));
assert.ok(cardHtml.includes('aria-label="Fontes registradas"'));
assert.ok(cardHtml.includes("Histórico não validado"));
assert.ok(cardHtml.includes("Referências registradas não equivalem a validação clínica."));
const antesRodape = cardHtml.slice(0, cardHtml.indexOf("<footer"));
assert.ok(!antesRodape.includes("Fonte:")); // Contextos distintos ou não confirmados não são divergência clínica.
assert.ok(cardHtml.slice(cardHtml.indexOf("<footer")).includes("Bretas"));
assert.ok(cardHtml.includes('xl:grid-cols-'));
assert.match(cardHtml, /<details[^>]*aria-label="Fontes registradas"[^>]*>/);
assert.ok(!/<details[^>]*\bopen(?:=|>|\s)/.test(cardHtml));
assert.match(cardHtml, /<summary[^>]*>.*?Fontes \(/s);
const cardSource = readFileSync("src/components/admin/BularioCards.tsx", "utf8");
assert.ok(cardSource.includes('className="grid grid-cols-1 gap-2"'));


// Regra de objetivo único, pedido do Fabrício em 24/12/2026.
let autoSelecionados = 0;
let comSeletor = 0;
let autoComCalculadora = 0;
let semObjetivo = 0;
for (const r of registros) {
  const { opcoes, alerta } = opcoesDoseContextualizadas(r);
  const selecao = selecaoPorObjetivo(r, opcoes);
  const padrao = opcoes[selecao.indicePadrao];
  const ativas = opcoes.filter(contextoDeDoseAtivo);
  assert.deepEqual(selecao.objetivos, [...new Set(ativas.map(o => o.contexto))]);
  assert.equal(selecao.mostrarSeletor, selecao.objetivos.length > 1);
  if (ativas.length) {
    assert.ok(padrao && contextoDeDoseAtivo(padrao), r.principio_ativo);
  } else {
    assert.equal(selecao.indicePadrao, -1);
    const markup = renderToStaticMarkup(createElement(BularioCard, { registro: r }));
    const especial=cardRotina(r);
    if(especial){
      assert.ok(markup.includes("PARA QUE SERVE"));
      assert.ok(!markup.includes('aria-label="Posologia e calculadora"') && !markup.includes("Peso do animal (kg)"));
      if(cardDocumental(especial)) assert.ok(markup.includes("Cálculo bloqueado"));
      else assert.ok(!markup.includes("ADMINISTRAÇÃO E DOSES DOCUMENTADAS") && !markup.includes("Dose mínima:") && !markup.includes("Dose máxima:"));
    } else {
    const secao = markup.split('aria-label="Posologia e calculadora"')[1].split('CONTRAINDICAÇÕES')[0];
    assert.ok(secao.includes("Finalidade em revisão"), r.principio_ativo);
    if (alerta) assert.ok(!secao.includes(alerta), r.principio_ativo + ": alerta histórico bruto");
    assert.doesNotMatch(secao, /\d[\d,.]*\s*(?:mg|mcg|µg|mL|UI|g)\s*\//i, r.principio_ativo);
    for (const texto of ["Dose mínima:", "Dose máxima:", "Peso do animal (kg)", "ESCOLHA A DOSE", "Bula:"]) {
      assert.ok(!secao.includes(texto), r.principio_ativo + ": " + texto);
    }
    }
  }
  if (selecao.mostrarSeletor) {
    comSeletor += 1;
    assert.ok(selecao.objetivos.length > 1, r.principio_ativo);
  } else {
    if (selecao.objetivos.length === 1) autoSelecionados += 1;
    assert.ok(selecao.objetivos.length <= 1, r.principio_ativo);
    if (selecao.objetivos.length === 0) {
      semObjetivo += 1;
      assert.ok(opcoes.every(o => !o.simulavel), r.principio_ativo + ": cálculo sem objetivo");
    }
    if (padrao?.tipo === "dose" && padrao.simulavel) autoComCalculadora += 1;
  }
  // Bretas principal selecionada por padrão quando há dose simulável do Bretas.
  if (opcoes.some((o) => o.bretas && o.tipo === "dose" && o.simulavel)) {
    assert.ok(padrao?.bretas && padrao.tipo === "dose" && padrao.simulavel, `${r.principio_ativo}: padrão não é Bretas simulável`);
  }
}
assert.ok(semObjetivo > 0);
assert.ok(autoComCalculadora > 0 && comSeletor > 0);
console.log({ autoSelecionados, comSeletor, autoComCalculadora, semObjetivo });
assert.equal(autoSelecionados + comSeletor + semObjetivo, 1593);
// Objetivo único: sem seletor, calculadora liberada, sem aviso de seleção.
const dipirona = porNome("Dipirona (Metamizol)", "cão");
const dipironaHtml = renderToStaticMarkup(createElement(BularioCard, { registro: dipirona }));
assert.ok(!dipironaHtml.includes("ESCOLHA A DOSE"));
assert.ok(dipironaHtml.includes("Peso do animal (kg)"));
assert.ok(!dipironaHtml.includes("Selecione uma finalidade"));
assert.ok(!dipironaHtml.includes("Simulação indisponível"));
// Mesmo objetivo com duas doses do Bretas: principal auto selecionada, sem seletor.
const urso = porNome("Ácido Ursodesoxicólico", "cão");
const ursoSelecao = selecaoPorObjetivo(urso, opcoesDoseContextualizadas(urso).opcoes);
assert.equal(ursoSelecao.mostrarSeletor, false);
assert.equal(opcoesDoseContextualizadas(urso).opcoes[ursoSelecao.indicePadrao].doseMinima, "15 mg/kg");
const ursoHtml = renderToStaticMarkup(createElement(BularioCard, { registro: urso }));
assert.ok(!ursoHtml.includes("ESCOLHA A DOSE"));
assert.ok(ursoHtml.includes("Peso do animal (kg)"));
assert.ok(ursoHtml.includes("OUTRAS INFORMAÇÕES POSOLÓGICAS"));
assert.ok(ursoHtml.includes("Outra opção não selecionada"));
// Mais de um objetivo: seletor ESCOLHA A DOSE, Bretas já selecionada.
assert.ok(cardHtml.includes("SELECIONADA"));
for (const r of registros) {
  const { opcoes } = opcoesDoseContextualizadas(r);
  const selecao = selecaoPorObjetivo(r, opcoes);
  if (cardRotina(r) || !selecao.mostrarSeletor || !opcoes.some(o => !contextoDeDoseAtivo(o))) continue;
  const markup = renderToStaticMarkup(createElement(BularioCard, { registro: r }));
  assert.equal((markup.match(/role="radio"/g) ?? []).length, opcoes.filter(contextoDeDoseAtivo).length, r.principio_ativo);
  assert.ok(!markup.includes("PENDENTE, CÁLCULO BLOQUEADO"), r.principio_ativo);
}
assert.ok(!cardHtml.includes("Selecione uma finalidade"));


console.log(
  `OK: 1593 cards, 875 caninos e 718 felinos, seletor, busca, formato VO - BID / SC - TID, seleção de dose com Bretas em ${comAlternativas.length} registros, uso clínico bloqueado, objetivo único auto selecionado em ${autoSelecionados} seletor em ${comSeletor} e finalidade em revisão em ${semObjetivo}.`,
);

// Busca da embalagem: a concentração deve ocorrer na mesma linha documental.
const melox = registros.filter(r=>r.principio_ativo==="Meloxicam");
assert.equal(melox.length,2);
for (const r of melox) {
 for (const busca of ["Maxicam 0,2%","Maxicam 0.2%","Maxicam 0,2 %","Maxicam 2 mg/mL","Maxicam 2mg/ml","Maxicam 2 mg / mL"]) {
   const resultado=buscaApresentacao(r,busca);
   assert.equal(resultado.encontrados.length,1,busca);
   assert.match(resultado.encontrados[0],/Maxicam 0,2%: solução injetável 2 mg\/mL/);
   assert.equal(resultado.marcaSemApresentacao,false);
   assert.ok(filtrarCards(registros,busca,"todos").includes(r));
 }
 for (const busca of ["Maxicam 0,2% 0,5 mg","Maxicam 20 mg/mL","Maxicam 2 mg","Maxicam 2%"]) {
   const resultado=buscaApresentacao(r,busca);
   assert.equal(resultado.encontrados.length,0,busca);
   assert.equal(resultado.marcaSemApresentacao,true);
 }
 const comp=buscaApresentacao(r,"Maxicam 0.5mg");
 assert.equal(comp.encontrados.length,1);
 assert.match(comp.encontrados[0],/comprimido 0,5 mg/);
 const htmlCerto=renderToStaticMarkup(createElement(BularioCard,{registro:r,termo:"Maxicam 2 mg/mL"}));
 assert.match(htmlCerto,/APRESENTAÇÃO LOCALIZADA NA REFERÊNCIA/);
 const htmlConflito=renderToStaticMarkup(createElement(BularioCard,{registro:r,termo:"Maxicam 0,2% 0,5 mg"}));
 assert.match(htmlConflito,/Apresentação pesquisada não localizada/);
 assert.doesNotMatch(htmlConflito,/APRESENTAÇÃO LOCALIZADA NA REFERÊNCIA/);
}
assert.ok(!filtrarCards(registros,"Marovet 10 mg/mL","felino").some(r=>r.principio_ativo==="Maropitant Injetável"));
assert.ok(!filtrarCards(registros,"Maxicam Plus 2mg","todos").some(r=>r.principio_ativo==="Meloxicam"));
const produtosBusca=catalogoRotina(registros);
const trissulfinGato=produtosBusca.find(r=>r.principio_ativo==="Trissulfin SID"&&r.especie==="gato")!;
assert.equal(buscaApresentacao(trissulfinGato,"Trissulfin 400mg").encontrados.length,1);
assert.equal(buscaApresentacao(trissulfinGato,"Trissulfin 1600mg").encontrados.length,0);
assert.ok(!filtrarCards(produtosBusca,"Trissulfin 1600mg","felino").some(r=>buscaApresentacao(r,"Trissulfin 1600mg").encontrados.length));
console.log("OK: nome comercial e apresentação na mesma referência, decimal e unidade exatos, duplicidades e exclusões preservadas.");

// Lote documental: preservar os teores por espécie, marcas e fontes.
for (const [nome,esp,marca,teor] of [
 ["Doxiciclina","gato","Doxifin","50 mg"],
 ["Doxiciclina","cão","Doxifin","200 mg"],
 ["Doxiciclina","gato","Doxitec","100 mg"],
 ["Doxiciclina","cão","Doxitec","200 mg"],
 ["Doxiciclina","gato","Doxitrat","80 mg"],
 ["Omeprazol","gato","Gaviz V","10 mg"],
 ["Prednisolona","cão","Prediderm","20 mg"],
 ["Mirtazapina","gato","Mirtz","2 mg"],
 ["Insulina Suína Lenta","cão","Caninsulin","40 UI/mL"],
] as const) {
  const card=porNome(nome,esp);
  assert.ok(buscaApresentacao(card,marca+" "+teor).encontrados.length>0,marca);
}
for (const busca of ["Doxifin 100 mg","Doxifin 200 mg","Doxitec 200 mg","Doxitrat 50 mg"]) {
  const res=buscaApresentacao(porNome("Doxiciclina","gato"),busca);
  assert.equal(res.encontrados.length,0,busca);
  assert.equal(res.marcaSemApresentacao,true,busca);
}
assert.ok(!filtrarCards(registros,"Prediderm","felino").some(r=>r.principio_ativo==="Prednisolona"));
assert.ok(!filtrarCards(registros,"Mirtz","canino").some(r=>r.principio_ativo==="Mirtazapina"));
assert.ok(evidenciasApresentacoes("Insulina Suína Lenta","cão").marcasOcultas.has("vetpen"));
assert.ok(evidenciasApresentacoes("Insulina Suína Lenta","cão").oficiais.some(x=>x.apresentacao.includes("VetPen é dispositivo")));
console.log("OK: lote de 15 apresentações, cinco alertas de identidade e espécie, sem alterar doses.");

// Protocolo dentro da calculadora, pedido do Fabrício em 25/12/2026.
const acarbose = porNome("Acarbose", "cão");
const acarboseHtml = renderToStaticMarkup(createElement(BularioCard, { registro: acarbose }));
assert.ok(acarboseHtml.includes("CALCULADORA"));
assert.ok(acarboseHtml.includes("PROTOCOLO"));
assert.ok(acarboseHtml.includes("Dose fixa por cão, não é mg/kg."));
assert.ok(acarboseHtml.includes("titular conforme resposta e tolerância gastrointestinal."));
assert.ok(acarboseHtml.includes("ESCOLHA A DOSE"));
assert.ok(!acarboseHtml.includes("Cálculo bloqueado: protocolo"));
let cardsProtocolo = 0;
let opcoesProtocolo = 0;
for (const r of registros) {
  const { opcoes } = opcoesDoseContextualizadas(r);
  const protocolos = opcoes.filter((o) => o.tipo === "protocolo" && contextoDeDoseAtivo(o));
  if (protocolos.length) cardsProtocolo += 1;
  opcoesProtocolo += protocolos.length;
}
console.log({ cardsProtocolo, opcoesProtocolo });
assert.ok(cardsProtocolo > 0 && opcoesProtocolo >= cardsProtocolo);
