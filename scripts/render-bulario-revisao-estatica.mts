import { readFileSync, writeFileSync } from "node:fs";
import { type MedicamentoCard, opcoesDoseContextualizadas, rotuloEmSoro } from "../src/lib/bulario-cards";
import { revisaoContexto } from "../src/lib/bulario-contextos";

const registros = JSON.parse(readFileSync("src/lib/bulario-medicamentos.json", "utf8")) as MedicamentoCard[];
const rows = registros.map(r => {
  const revisao = revisaoContexto(r.principio_ativo, r.especie);
  const resultado = opcoesDoseContextualizadas(r);
  // The static review does not offer any calculator, even for a reviewed card.
  const contextos = revisao ? resultado.opcoes.filter(o => o.tipo !== "pendente").map(o =>
    [o.contexto, o.tipo === "limite" ? "LIMITE, NÃO É DOSE" : "CÁLCULO BLOQUEADO",
      o.doseMinima === o.doseMaxima ? o.doseMinima : o.doseMinima + " a " + o.doseMaxima,
      o.viaFrequenciaTexto, rotuloEmSoro(o) ?? ""],
  ) : [];
  return [r.principio_ativo, r.especie, contextos, !!revisao,
    resultado.opcoes.some(o => o.tipo === "limite"), revisao?.fonte ?? "",
    revisao?.alerta ?? "", revisao?.fontes_complementares ?? []];
});
const data = JSON.stringify(rows).replace(/</g, "\\u003c");
const html = `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ORICSE · Revisão de medicamentos</title>
<style>
*{box-sizing:border-box}body{background:#fbf7f2;color:#4a1826;font:16px system-ui;margin:16px}header,main{max-width:1100px;margin:auto}header p{line-height:1.45}h1{margin:0}h2{margin:0 0 5px;font-size:20px}input,select{padding:12px;border:1px solid #c59a5c;border-radius:8px;font:inherit;max-width:100%;width:100%;margin:4px 0}main{display:grid;gap:8px}.card{border:1px solid #e5dccb;background:#fff;border-radius:12px;padding:12px;overflow-wrap:anywhere}.status{font-size:13px;font-weight:700}.item{background:#f4ebe0;border-radius:6px;padding:7px;margin:6px 0}.aviso{background:#fdecec;color:#7a1020;padding:10px;border-radius:8px}details{margin-top:8px}summary{cursor:pointer}a{color:#4a1826}.badge{font-weight:800;color:#075985}button{padding:10px;font:inherit;border:1px solid #c59a5c;background:#fff;cursor:pointer;border-radius:8px}
</style>
<header><h1>ORICSE · Medicamentos</h1><p class="aviso"><b>Revisão estática, sem calculadora ou uso clínico.</b> Os 1.213 registros continuam preservados no catálogo. As doses da base histórica não são recomendações de tratamento.</p><p>Consulte o <a href="https://oricse.com.br/admin?bulario=teste">Bulário do Admin Geral</a> para o card completo. Os arquivos <a href="./medicamentos.json">medicamentos.json</a>, <a href="./contextos-bretas.json">contextos históricos</a> e <a href="./apresentacoes-oficiais.json">apresentações oficiais</a> preservam os dados para auditoria.</p>
<label>Espécie<select id="especie"><option value="">Todos</option><option value="cão">Canino</option><option value="gato">Felino</option></select></label><label>Buscar por princípio<input id="busca" type="search" placeholder="Ex.: Lidocaína"></label><p id="contador" aria-live="polite"></p></header><main id="grid"></main>
<script id="dados" type="application/json">${data}</script>
<script>
const dados=JSON.parse(document.getElementById('dados').textContent);
const normal=t=>t.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();
const grid=document.getElementById('grid'),busca=document.getElementById('busca'),especie=document.getElementById('especie');
let limite=60;
function el(tag,text,cls){const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e}
function render(){grid.replaceChildren();const term=normal(busca.value.trim());const lista=dados.filter(r=>(!especie.value||r[1]===especie.value)&&normal(r[0]).includes(term)).sort((a,b)=>normal(a[0]).localeCompare(normal(b[0])));
 document.getElementById('contador').textContent=lista.length+' encontrados · mostrando '+Math.min(limite,lista.length);
 lista.slice(0,limite).forEach(r=>{const c=el('article',null,'card');c.setAttribute('aria-label',r[0]+', '+r[1]);c.append(el('h2',r[0]),el('div',r[1]==='gato'?'🐱 FELINO':'🐶 CANINO','status'));
 if(!r[3]){c.append(el('p','Finalidade e via em revisão. Cálculo bloqueado.','aviso'));if(r[4])c.append(el('p','LIMITE HISTÓRICO, NÃO É DOSE','status'))}
 else{c.append(el('p','Contextos conferidos visualmente. Cálculo bloqueado nesta revisão estática.','status'));r[2].forEach(o=>{const bloco=el('div',null,'item');bloco.append(el('b',o[0]),el('div',o[1],'status'),el('div',o[2]),el('div',o[3]));if(o[4])bloco.append(el('div',o[4],'badge'));c.append(bloco)});if(r[6])c.append(el('p',r[6],'aviso'));const d=el('details');d.append(el('summary','Fontes'),el('p',r[5]));for(const u of r[7]){if(!/^https:\\/\\//.test(u))continue;const a=el('a',u);a.href=u;a.rel='noopener noreferrer';d.append(a,el('br'))}c.append(d)}grid.append(c)});
 if(lista.length>limite){const b=el('button','Mostrar mais');b.onclick=()=>{limite+=60;render()};grid.append(b)}
}
busca.addEventListener('input',()=>{limite=60;render()});especie.addEventListener('change',()=>{limite=60;render()});render();
</script></html>\n`;
writeFileSync("docs/banco-medicamentos/cards.html", html);
console.log("Referência estática de", rows.length, "fichas, sem calculadora.");
