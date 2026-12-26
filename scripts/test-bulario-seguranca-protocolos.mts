import { cardRotina, cardDocumental, catalogoRotina } from "../src/lib/bulario-rotina";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BularioCard } from "../src/components/admin/BularioCards";
import { opcoesDoseContextualizadas, referenciasCard, rotuloEmSoro, type MedicamentoCard } from "../src/lib/bulario-cards";
const base=JSON.parse(readFileSync("src/lib/bulario-medicamentos.json","utf8")) as MedicamentoCard[];
const overlay=JSON.parse(readFileSync("docs/banco-medicamentos/contextos-bretas-revisao-visual.json","utf8"));
const names=new Set(["Vasopressina","Sulfato de Magnésio","Noradrenalina","Dobutamina","Alfentanila","Citrato de Sufentanila","Tiopental Sódico","Lidocaína 2%","Albumina Humana","Insulina Suína Lenta"]);
const affected=overlay.registros.filter((r:any)=>names.has(r.principio_ativo)||r.principio_ativo==="Acepromazina"||(r.principio_ativo==="Sarolaner"&&r.especie==="cão")||(r.principio_ativo==="Ondansetrona"&&r.especie==="gato"));
assert.equal(affected.length,24);
assert.equal(overlay.registros.length,1593);
assert.equal(base.length,1593);
for(const r of affected){
 const registro=base.find(z=>z.principio_ativo===r.principio_ativo&&z.especie===r.especie)!;
 assert.ok(registro);
 const options=opcoesDoseContextualizadas(registro).opcoes;
 assert.ok(options.length>0&&options.every(o=>!o.simulavel),r.principio_ativo);
 assert.ok(referenciasCard(registro).some(x=>x.texto===r.fonte));
 const html=renderToStaticMarkup(createElement(BularioCard,{registro}));
 assert.match(html,/cálculo bloqueado/i);
 assert.ok(!html.includes("Peso do animal (kg)"));
 assert.ok(!/<details[^>]*\bopen(?:=|>|\s)/.test(html));
 if(r.principio_ativo==="Vasopressina")assert.ok(options.every(o=>!o.viaFrequenciaTexto.includes("dose única")));
 if(r.principio_ativo==="Noradrenalina")assert.equal(options.filter(o=>rotuloEmSoro(o,r.principio_ativo)).length,2);
 if(r.principio_ativo==="Acepromazina"){assert.ok(options.every(o=>!o.viaFrequenciaTexto.includes("dose única"))); assert.ok(referenciasCard(registro).some(x=>x.texto==="https://vetnil.com.br/produto/acepran-r-0-2-2/"));}
 if(r.principio_ativo==="Sarolaner"){assert.ok(options.every(o=>!o.simulavel)); assert.ok(referenciasCard(registro).some(x=>x.texto.includes("Simparic_bula_2023_50091702-1.pdf")));}
 if(r.principio_ativo==="Ondansetrona"){assert.ok(options.every(o=>!o.viaFrequenciaTexto.includes("BID ou TID"))); assert.ok(referenciasCard(registro).some(x=>x.texto==="https://agener.com.br/wp-content/uploads/2022/06/4028022-BU-EMEDRON-COM-2-3.pdf"));}
 if(r.principio_ativo==="Tiopental Sódico")assert.ok(options.filter(o=>o.tipo!=="pendente").every(o=>o.doseMinima==="Não calcular"));
}
const html=readFileSync("docs/banco-medicamentos/cards.html","utf8");
const rows=JSON.parse(html.match(/<script id="dados" type="application\/json">([\s\S]*?)<\/script>/)![1]);
assert.equal(rows.length,1593);
for(const r of rows.filter((r:any[])=>names.has(r[0])||r[0]==="Acepromazina"||(r[0]==="Sarolaner"&&r[1]==="cão")||(r[0]==="Ondansetrona"&&r[1]==="gato")))assert.ok(r[2].every((o:any[])=>!o[1].includes("SIMULÁVEL")));
console.log("OK: 24 fichas com protocolos de anestesia, vasopressores e eletrólitos bloqueados.");

// Cada ficha desta reconciliação: referência, flag existente e bloqueio clínico.
const revisadas: [string,string,boolean][] = [
  [
    "Ondansetrona",
    "gato",
    false
  ],
  [
    "Acepromazina",
    "cão",
    false
  ],
  [
    "Acepromazina",
    "gato",
    false
  ],
  [
    "Lidocaína 2%",
    "cão",
    false
  ],
  [
    "Lidocaína 2%",
    "gato",
    false
  ],
  [
    "Sarolaner",
    "cão",
    false
  ],
  [
    "Metilprednisolona",
    "gato",
    false
  ],
  [
    "Noradrenalina",
    "cão",
    false
  ],
  [
    "Noradrenalina",
    "gato",
    false
  ],
  [
    "Dobutamina",
    "cão",
    false
  ],
  [
    "Dobutamina",
    "gato",
    false
  ],
  [
    "SAMe (S-Adenosilmetionina)",
    "cão",
    false
  ],
  [
    "SAMe (S-Adenosilmetionina)",
    "gato",
    false
  ],
  [
    "Bedinvetmab",
    "cão",
    false
  ],
  [
    "Etomidato",
    "gato",
    false
  ],
  [
    "Ciclofosfamida",
    "cão",
    false
  ],
  [
    "Ciclofosfamida",
    "gato",
    false
  ],
  [
    "Cisaprida",
    "gato",
    false
  ],
  [
    "Praziquantel",
    "cão",
    false
  ],
  [
    "Sulfadiazina + Trimetoprim",
    "cão",
    false
  ],
  [
    "Sulfadiazina + Trimetoprim",
    "gato",
    false
  ],
  [
    "Ilunocitinibe",
    "cão",
    false
  ],
  [
    "Insulina Suína Lenta",
    "cão",
    false
  ],
  [
    "Insulina Suína Lenta",
    "gato",
    false
  ],
  [
    "Fenilpropanolamina",
    "cão",
    false
  ],
  [
    "Carbonato de Cálcio + Quitosana",
    "cão",
    false
  ],
  [
    "Carbonato de Cálcio + Quitosana",
    "gato",
    false
  ],
  [
    "Ômega 3 EPA/DHA",
    "gato",
    false
  ],
  [
    "Polivitamínico / Suporte Hematopoiético",
    "cão",
    false
  ],
  [
    "Velagliflozina",
    "gato",
    false
  ],
  [
    "Atorvastatina",
    "cão",
    false
  ],
  [
    "Sulfato de Magnésio",
    "cão",
    false
  ],
  [
    "Sulfato de Magnésio",
    "gato",
    false
  ],
  [
    "Calcitriol",
    "gato",
    false
  ],
  [
    "Insulina PZI",
    "gato",
    false
  ],
  [
    "Insulina PZI",
    "cão",
    false
  ],
  [
    "Carboplatina",
    "cão",
    false
  ],
  [
    "Carboplatina",
    "gato",
    false
  ],
  [
    "Cisplatina",
    "cão",
    false
  ],
  [
    "Citarabina",
    "cão",
    false
  ],
  [
    "Doxorrubicina",
    "cão",
    false
  ],
  [
    "Doxorrubicina",
    "gato",
    false
  ],
  [
    "Masitinibe",
    "cão",
    false
  ],
  [
    "Vincristina",
    "cão",
    false
  ],
  [
    "Vincristina",
    "gato",
    false
  ],
  [
    "Cefpodoxima",
    "cão",
    true
  ],
  [
    "Albumina Humana",
    "cão",
    false
  ],
  [
    "Albumina Humana",
    "gato",
    false
  ],
  [
    "Alfentanila",
    "cão",
    false
  ],
  [
    "Alfentanila",
    "gato",
    false
  ],
  [
    "Citrato de Sufentanila",
    "cão",
    false
  ],
  [
    "Citrato de Sufentanila",
    "gato",
    false
  ],
  [
    "Dicloridrato de Etambutol",
    "gato",
    false
  ],
  [
    "Fluvoxamina",
    "cão",
    true
  ],
  [
    "Metoprolol",
    "cão",
    false
  ],
  [
    "Tinidazol",
    "cão",
    true
  ],
  [
    "Tiopental Sódico",
    "cão",
    false
  ],
  [
    "Tiopental Sódico",
    "gato",
    false
  ],
  [
    "Vasopressina",
    "cão",
    false
  ],
  [
    "Vasopressina",
    "gato",
    false
  ],
  [
    "Vinorelbina",
    "cão",
    false
  ],
  [
    "Vinorelbina",
    "gato",
    false
  ]
];
assert.equal(revisadas.length, 62);
for (const [nome, especie, simulacao] of revisadas) {
 const r=overlay.registros.find((x:any)=>x.principio_ativo===nome&&x.especie===especie);
 const c=base.find(x=>x.principio_ativo===nome&&x.especie===especie)!;
 assert.ok(r && c);
 assert.equal(c.uso_clinico,"bloqueado");
 assert.equal(r.opcoes.some((o:any)=>o.simulavel),simulacao);
 assert.equal(opcoesDoseContextualizadas(c).opcoes.some(o=>o.simulavel),simulacao);
 assert.ok(referenciasCard(c).some(f=>f.texto===r.fonte));
 const staticRow=rows.find((x:any[])=>x[0]===nome&&x[1]===especie);
 assert.ok(staticRow);
 assert.equal(staticRow[2].some((o:any[])=>o[1].includes("SIMULÁVEL")),simulacao);
 if(!simulacao){
  const markup=renderToStaticMarkup(createElement(BularioCard,{registro:c}));
  assert.ok(!markup.includes("Peso do animal (kg)"),nome);
  assert.match(markup,/cálculo bloqueado/i);
 }
}
console.log("OK: 62 fichas reconciliadas, uso clínico bloqueado e HTML sincronizado.");

// Lote concorrente #498: preservar a referência original, impedir opções sem fonte individual.
const historico498=JSON.parse(readFileSync("docs/banco-medicamentos/contextos-bretas.json","utf8"));
const pendentes498=overlay.registros.filter((r:any)=>r.alerta?.includes("Referência anterior preservada, sem URL primária individual conferida nesta revisão."));
assert.equal(pendentes498.length,49);
const snapshot498=JSON.parse(readFileSync("docs/banco-medicamentos/auditoria-fontes-lote-498.json","utf8"));
assert.equal(snapshot498.sha_base_auditoria,"46971bded5cedb115adafe934ff701e71715ec93");
let flagsPendentes=0;
for(const r of pendentes498){
 const registro=base.find(z=>z.principio_ativo===r.principio_ativo&&z.especie===r.especie)!;
 const original=historico498.registros.find((z:any)=>z.principio_ativo===r.principio_ativo&&z.especie===r.especie);
 assert.ok(registro && original);
 const previo=snapshot498.registros.find((z:any)=>z.principio_ativo===r.principio_ativo&&z.especie===r.especie);
 assert.ok(previo);
 assert.equal(r.fonte,previo.fonte_original_lote_498);
 flagsPendentes+=previo.simulaveis_originais_lote_498;
 assert.ok(referenciasCard(registro).some(f=>f.texto===original.fonte));
 assert.ok(r.opcoes.every((o:any)=>o.tipo==="pendente"&&!o.simulavel));
 const html=renderToStaticMarkup(createElement(BularioCard,{registro}));
 assert.ok(html.includes("PARA QUE SERVE")&&!html.includes("Peso do animal (kg)"));
 const staticRow=rows.find((z:any[])=>z[0]===r.principio_ativo&&z[1]===r.especie);
 assert.ok(staticRow && staticRow[2].length===0);
}
assert.equal(flagsPendentes,63);
console.log("OK: 49 fichas novas sem fonte individual ficam pendentes; 63 opções bloqueadas, histórico preservado.");

// Auditoria documental por ficha: fontes positivas, conflitantes e de segurança
// são rastreáveis, sem transformar evidência limitada em calculadora clínica.
const audit498=JSON.parse(readFileSync("docs/banco-medicamentos/auditoria-fontes-lote-498.json","utf8"));
assert.equal(audit498.registros.length,49);
assert.equal(new Set(audit498.registros.map((r:any)=>r.principio_ativo+":"+r.especie)).size,49);
assert.equal(Object.values(audit498.classificacoes).reduce((a:number,b:any)=>a+b,0),49);
for(const a of audit498.registros){
 const registro=base.find(z=>z.principio_ativo===a.principio_ativo&&z.especie===a.especie)!;
 const r=pendentes498.find((z:any)=>z.principio_ativo===a.principio_ativo&&z.especie===a.especie);
 const staticRow=rows.find((z:any[])=>z[0]===a.principio_ativo&&z[1]===a.especie);
 assert.ok(registro && r && staticRow);
 assert.ok(a.resultado && a.fontes.length>0);
 assert.equal(a.uso_clinico,"bloqueado");
 assert.equal(a.calculadora,"bloqueada");
 assert.ok(r.opcoes.every((o:any)=>o.tipo==="pendente"&&!o.simulavel));
 for(const url of a.fontes){
  assert.match(url,/^https:\/\//);
  assert.ok(referenciasCard(registro).some(f=>f.texto===url),url);
  assert.ok(staticRow[7].includes(url),url);
 }
 if(a.bretas)assert.ok(referenciasCard(registro).some(f=>f.texto===a.bretas));
}
console.log("OK: auditoria individual das 49 fichas, fontes registradas nos cards e HTML, cálculo e uso clínico bloqueados.");

// Preferência de 25/12: demais fichas somente finalidade; marcas não herdam dose de componentes.
const catalogo=catalogoRotina(base);
assert.equal(catalogo.length,1599);
let informativos=0,documentais=0;
for(const a of audit498.registros){
 const r=base.find(z=>z.principio_ativo===a.principio_ativo&&z.especie===a.especie)!;
 const especial=cardRotina(r)!;
 const html=renderToStaticMarkup(createElement(BularioCard,{registro:r}));
 assert.ok(html.includes("PARA QUE SERVE")&&!html.includes("Peso do animal (kg)")&&!html.includes("ESCOLHA A DOSE"));
 if(cardDocumental(especial)){documentais++;assert.equal(r.principio_ativo,"Secnidazol");assert.ok(html.includes("ADMINISTRAÇÃO E DOSES DOCUMENTADAS"));}
 else{informativos++;assert.doesNotMatch(html,/Dose mínima:|Dose máxima:|ADMINISTRAÇÃO E DOSES DOCUMENTADAS|aria-label="Posologia e calculadora"/);assert.ok(!html.includes("APRESENTAÇÃO"));}
}
assert.equal(informativos,47);assert.equal(documentais,2);
for(const nome of ["Drontal Plus + Sabor","Drontal Puppy","Drontal Gatos comprimidos","Drontal Gatos SpotOn","Trissulfin SID"]){
 const produtos=catalogo.filter(x=>x.principio_ativo===nome);
 assert.equal(produtos.length,nome==="Trissulfin SID"?2:1);
 for(const r of produtos){
  const item=cardRotina(r)!;
  assert.ok(cardDocumental(item)&&item.fontes.length&&item.calculadora==="bloqueada");
  const html=renderToStaticMarkup(createElement(BularioCard,{registro:r}));
  assert.ok(html.includes("ADMINISTRAÇÃO E DOSES DOCUMENTADAS")&&!html.includes("Peso do animal (kg)"));
  if(nome==="Trissulfin SID"&&r.especie==="gato")assert.ok(!html.includes("Isosporose canina:"));
 }
}
assert.ok(catalogo.filter(r=>r.principio_ativo==="Pamoato de Pirantel").every(r=>!r.nomes_comerciais.includes("Drontal")));
console.log("OK: 47 fichas informativas, secnidazol por espécie, seis referências de produto e histórico preservado.");

const puppy=catalogo.find(r=>r.principio_ativo==="Drontal Puppy")!;
const puppyHTML=renderToStaticMarkup(createElement(BularioCard,{registro:puppy}));
assert.match(puppyHTML,/SP 000626-2\.000014/);
assert.match(puppyHTML,/Giardíase:/);
assert.match(puppyHTML,/10, 20 e 100 mL/);
assert.match(puppyHTML,/Bula%20Drontal%20Puppy\.pdf/);
const spot=catalogo.find(r=>r.principio_ativo==="Drontal Gatos SpotOn")!;
const spotHTML=renderToStaticMarkup(createElement(BularioCard,{registro:spot}));
assert.match(spotHTML,/Peso mínimo em conferência/);
assert.match(spotHTML,/0,5 kg/);
assert.match(spotHTML,/1 kg/);
assert.match(spotHTML,/bula-drontal-gatos-spoton\.pdf/);
assert.match(spotHTML,/elanco-para-gatos/);
assert.match(spotHTML,/9\.230\/2006/);
assert.doesNotMatch(spotHTML,/Peso do animal \(kg\)|Catálogo informa idade mínima de oito semanas e peso mínimo de 0,5 kg/);
console.log("OK: bulas Puppy e SpotOn registradas, divergência de peso explícita e cálculo bloqueado.");

assert.deepEqual(
 JSON.parse(html.match(/<script id="prioridades" type="application\/json">([\s\S]*?)<\/script>/)![1]),
 JSON.parse(readFileSync("docs/banco-medicamentos/prioridades-rotina-20261225.json","utf8")),
 "A referência estática deve preservar integralmente as prioridades e divergências atuais."
);
console.log("OK: prioridades sincronizadas com a referência estática.");

// Lote 9: indicação, fase e formulação, sem doses novas ou cálculos clínicos.
const lote9=JSON.parse(readFileSync("docs/banco-medicamentos/revisao-contextual-lote-9.json","utf8"));
assert.equal(lote9.registros.length,16);
assert.equal(lote9.registros.reduce((s:number,r:any)=>s+r.flags_bloqueadas,0),28);
for(const item of lote9.registros){
 const c=base.find(r=>r.principio_ativo===item.principio_ativo&&r.especie===item.especie)!;
 const r=overlay.registros.find((r:any)=>r.principio_ativo===item.principio_ativo&&r.especie===item.especie);
 assert.ok(c&&r);
 assert.equal(c.uso_clinico,"bloqueado");
 assert.ok(r.opcoes.every((o:any)=>!o.simulavel));
 assert.ok(opcoesDoseContextualizadas(c).opcoes.every(o=>!o.simulavel));
 for(const url of item.fontes_publicas)assert.ok(referenciasCard(c).some(f=>f.texto===url),url);
 const row=rows.find((x:any[])=>x[0]===item.principio_ativo&&x[1]===item.especie);
 assert.ok(row);
 assert.ok(row[2].every((o:any[])=>!o[1].includes("SIMULÁVEL")));
 assert.ok(!renderToStaticMarkup(createElement(BularioCard,{registro:c})).includes("Peso do animal (kg)"));
 if(item.principio_ativo==="Hidrocortisona")assert.ok(r.opcoes.every((o:any)=>!o.viaFrequenciaTexto.includes("dose única")));
 if(item.principio_ativo==="Mitotano")assert.ok(r.opcoes.some((o:any)=>o.contexto==="Antineoplásico"&&o.tipo==="pendente"));
}
console.log("OK: lote 9, 16 fichas e 28 opções bloqueadas; fonte por alteração.");

// Lote 8: bloqueios específicos, sem converter unidade nem presumir finalidade.
const lote8=JSON.parse(readFileSync("docs/banco-medicamentos/revisao-contextual-lote-8.json","utf8"));
assert.equal(lote8.registros.length,20);
assert.equal(lote8.registros.reduce((s:number,r:any)=>s+r.flags_bloqueadas,0),26);
for(const item of lote8.registros){
 const c=base.find(x=>x.principio_ativo===item.principio_ativo&&x.especie===item.especie)!;
 const r=overlay.registros.find((x:any)=>x.principio_ativo===item.principio_ativo&&x.especie===item.especie);
 assert.ok(c&&r);
 assert.equal(c.uso_clinico,"bloqueado");
 for(const i of item.indices_bloqueados)assert.equal(r.opcoes[i].simulavel,false);
 assert.ok(referenciasCard(c).some(f=>f.texto===r.fonte));
 for(const url of item.fontes_publicas)assert.ok(referenciasCard(c).some(f=>f.texto===url));
 const row=rows.find((x:any[])=>x[0]===item.principio_ativo&&x[1]===item.especie);
 assert.ok(row);
 assert.equal(row[2].filter((o:any[])=>o[1].includes("SIMULÁVEL")).length,r.opcoes.filter((o:any)=>o.simulavel&&o.tipo==="dose").length);
 if(r.opcoes.every((o:any)=>!o.simulavel)){
  const markup=renderToStaticMarkup(createElement(BularioCard,{registro:c}));
  assert.ok(!markup.includes("Peso do animal (kg)"));
 }
}
const metroGato=overlay.registros.find((r:any)=>r.principio_ativo==="Metronidazol"&&r.especie==="gato");
assert.equal(metroGato.opcoes[1].tipo,"pendente");
assert.equal(metroGato.opcoes[1].doseMinima,"Não calcular");
assert.ok(!rows.find((r:any[])=>r[0]==="Metronidazol"&&r[1]==="gato")[2].some((o:any[])=>o[2]==="50 mg/kg"));
const amiGato=overlay.registros.find((r:any)=>r.principio_ativo==="Amicacina"&&r.especie==="gato");
assert.equal(amiGato.opcoes[1].tipo,"limite");
assert.equal(amiGato.opcoes[1].doseMinima,amiGato.opcoes[1].doseMaxima);
assert.equal(amiGato.opcoes[2].tipo,"pendente");
console.log("OK: lote 8, 20 fichas e 26 flags específicas bloqueadas; unidade e espécie verificadas.");
