import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RodapeInstitucional } from "../components/RodapeInstitucional";

const origem = "https://oricse.com.br";
const prefixo = "/calculadora";
const statico = "/calculadoras-oricse/v1";
const ferramentas = {
  fluidos: { aba:"Fluidos", titulo:"Volume diário de manutenção", slug:"fluidos", descricao:"Estimativa de fluidos de manutenção em 24 horas para cães e gatos adultos.",
    limite:"Resultado em mL por dia, não em mL por hora. Conte também os líquidos que o animal já recebe para não duplicar o volume. Não inclui reidratação, bolus nem reposição de perdas.",
    fonte:"AAHA · Fluidoterapia 2024, tabela 9", href:"https://www.aaha.org/resources/2024-aaha-fluid-therapy-guidelines-for-dogs-and-cats/section-3-fluids-for-replacement-and-maintenance/" },
  transfusao: { aba:"Transfusão", titulo:"Transfusão sanguínea", slug:"transfusao", descricao:"Estimativa do volume de sangue total.",
    limite:"Só para sangue total. O modelo não define indicação, volume a administrar ou velocidade.",
    fonte:"Referência do modelo de sangue total", href:"https://pmc.ncbi.nlm.nih.gov/articles/PMC7271342/pdf/#page=32" },
  norep: { aba:"NOREP", titulo:"Norepinefrina (NOREP)", slug:"norepinefrina", descricao:"Converta entre dose prescrita e taxa de infusão.",
    limite:"Conversão de valores já prescritos. Não indica dose nem diluição.",
    fonte:"InCor · Diferença entre norepinefrina base e sal", href:"https://www.incor.usp.br/onadocs/SFARM/SFARM-AFV-001-V00.pdf#page=1" },
  rer: { aba:"Energia", titulo:"Energia em repouso (RER)", slug:"energia-repouso", descricao:"Descubra a estimativa de calorias que um cão ou gato adulto gasta em repouso.",
    limite:"Não calcula a quantidade de ração nem a meta diária de alimentação. Esses valores dependem da avaliação do animal.",
    fonte:"AAHA 2021 · fórmula (Box 1)", href:"https://www.aaha.org/wp-content/uploads/2021/06/new-2021-aaha-nutrition-and-weight-management-guidelines-with-ref.pdf#page=8" },
} as const;
type Ferramenta=keyof typeof ferramentas;
const ids=Object.keys(ferramentas) as Ferramenta[];
export const rotasCalculadorasPublicas = [prefixo,...ids.map(id=>prefixo+"/"+ferramentas[id].slug)];

const atributos=(id:string)=>`id="${id}" data-campo aria-describedby="${id}-ajuda ${id}-erro"`;
function campo(id:string,titulo:string,ajuda:string,controle:string) {
  return `<div class="campo"><label id="${id}-rotulo" for="${id}">${titulo}</label><p class="ajuda" id="${id}-ajuda">${ajuda}</p>${controle}<p id="${id}-erro" data-erro role="alert"></p></div>`;
}
function numerico(id:string,titulo:string,ajuda:string,exemplo="") {
  return campo(id,titulo,ajuda,`<input ${atributos(id)} type="text" inputmode="decimal" maxlength="14" autocomplete="off" placeholder="${exemplo}">`);
}
function campos(id:Ferramenta) {
  if(id==="rer")return numerico("peso","Peso de referência (kg)","Digite, em kg, o peso que o veterinário escolheu para o cálculo. Pode ser diferente do peso atual.","Ex.: 4,5");
  const peso=numerico("peso",id==="transfusao"?"Peso do receptor (kg)":"Peso do paciente (kg)","Peso atual em kg. Ex.: 12,5.","Ex.: 12,5");
  if(id==="norep")return peso+
    campo("modo","O que você já tem?","Dose da prescrição ou taxa da bomba.",`<select ${atributos("modo")}><option value="">Selecione</option><option value="dose">Dose prescrita → calcular taxa</option><option value="taxa">Taxa de infusão → converter para dose</option></select>`)+
    `<div id="entrada-norep" hidden>${numerico("valor","Valor","Informe o valor conhecido.")}</div><div class="confirma"><label><input ${atributos("confirmacao")} type="checkbox"> Confirmei que a solução final contém 40 mcg/mL de norepinefrina base.</label><p class="ajuda" id="confirmacao-ajuda">Conferir o rótulo da solução final: base e sal não são equivalentes. 40 mcg/mL é o único valor aceito por este conversor, não uma recomendação de concentração. Se for diferente ou não estiver claro, não use o conversor.</p><p id="confirmacao-erro" data-erro role="alert"></p></div>`;
  const especie=campo("especie","Espécie",id==="transfusao"?"Espécie do animal que vai receber o sangue.":"Selecione a espécie do paciente adulto.",`<select ${atributos("especie")}><option value="">Selecione</option><option value="Cachorro">Cão</option><option value="Gato">Gato</option></select>`);
  if(id==="fluidos")return especie+peso;
  return especie+peso+
    numerico("vgAtual","Hematócrito do receptor (%)","Valor atual no exame do receptor. Se mostra 14%, digite 14.","Ex.: 14")+
    numerico("vgUnidade","Hematócrito da bolsa (%)","Informe o hematócrito medido no sangue total da bolsa já com anticoagulante.","Em %, sem o sinal")+
    numerico("vgAlvo","Hematócrito-alvo (%)","Meta definida pelo médico-veterinário. Não há valor padrão.","Em %, sem o sinal");
}

export function responderVitrine(req: Request): Response {
  if(req.method!=="GET"&&req.method!=="HEAD")return new Response(null,{status:405,headers:{allow:"GET, HEAD"}});
  const url=new URL(req.url),path=url.pathname.replace(/\/$/,""),indice=path===prefixo;
  const id=indice?"fluidos":ids.find(id=>path===prefixo+"/"+ferramentas[id].slug);
  if(!id)return new Response("Calculadora não encontrada.",{status:404,headers:{"content-type":"text/plain; charset=utf-8"}});
  // Domínios clínicos apontam para a vitrine institucional, mas nunca a hospedam.
  if(!["oricse.com.br","localhost","127.0.0.1","[::1]"].includes(url.hostname)) {
    return Response.redirect(origem+path,308);
  }
  const f=ferramentas[id];
  const titulo=indice?"Calculadoras veterinárias gratuitas | ORICSE":f.titulo+" | Calculadoras ORICSE";
  const descricao=indice?"Calculadoras veterinárias de fluidos, transfusão, norepinefrina e energia em repouso. Acesso sem login.":f.descricao+" Acesso sem login.";
  const navegacao=ids.map(a=>`<a href="${prefixo}/${ferramentas[a].slug}"${a===id?' aria-current="page"':""}>${ferramentas[a].aba}</a>`).join("");
  // O novo cálculo não adiciona rastreamento nem envia entradas.
  const medir=id!=="rer";
  const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#4a1826">
    <title>${titulo}</title><meta name="description" content="${descricao}">
    <link rel="canonical" href="${origem}${path}">
    <meta property="og:title" content="${titulo}"><meta property="og:description" content="${descricao}"><meta property="og:url" content="${origem}${path}">
    <link rel="stylesheet" href="${statico}/vitrine.css?visual=4"><script type="module" src="${statico}/interface.mjs?seg=1"></script>${medir?`<script type="module" src="${statico}/metricas.mjs"></script>`:""}
    </head><body${medir?` data-pagina="${indice?"vitrine":f.slug}"`:""}>
    <header><div class="largura topo"><a class="marca" href="${origem}/" aria-label="Página inicial do ORICSE"><img src="/oricse-favicon-512.png" width="40" height="40" alt="">ORICSE</a>
    <a class="voltar" href="${origem}/"><span aria-hidden="true">←</span> Voltar</a></div></header>
    <div class="marca-dagua" aria-hidden="true"></div>
    <main class="largura" id="conteudo"><h1>Calculadoras veterinárias</h1><p class="sub">Sem login. Os valores não são enviados.</p>
    <nav class="abas" aria-label="Escolha uma calculadora">${navegacao}</nav>
    <p class="cuidado">Apoio ao médico-veterinário. O cálculo não substitui avaliação ou prescrição.</p>
    <section class="painel" id="${id}" aria-labelledby="titulo"><div class="painel-cab"><h2 id="titulo">${f.titulo}</h2><p>${f.descricao}</p>${id==="rer"?`<p class="ajuda" style="margin-top:8px"><strong>Para que serve?</strong> Estima a energia usada em funções básicas, como respirar e manter a temperatura. É um ponto de partida para o veterinário planejar a alimentação.</p>`:""}</div>
    <form data-ferramenta="${id}" method="get" autocomplete="off" novalidate>
    <p class="ajuda">Use vírgula para decimais (ex.: 0,5). Digite sem separador de milhar.</p>
    ${campos(id)}
    <div class="botoes"><button type="submit">Calcular</button><button type="reset">Limpar</button></div>
    <noscript><p class="noscript">Ative o JavaScript para fazer o cálculo no seu navegador.</p></noscript>
    <div class="saida"><h3>Resultado</h3><div id="resultado" role="status" aria-live="polite" aria-atomic="true"><p>Preencha os campos para calcular.</p></div></div>
    ${id==="norep"?`<aside class="confirma" aria-label="Conferência antes de usar"><p class="ajuda"><strong>Antes de programar a bomba:</strong> peça uma segunda conferência da prescrição, do peso, das unidades e da concentração final. O resultado não valida a dose.</p></aside>`:""}
    ${id==="transfusao"?`<aside class="confirma" aria-label="Conferência antes de usar"><p class="ajuda"><strong>Antes de usar o resultado:</strong> confira o volume para o paciente, tipagem, compatibilidade, risco de sobrecarga e monitorização. Em gatos, a estimativa tem incerteza e pode divergir do hematócrito após a transfusão.</p><a class="ref" href="https://journals.sagepub.com/doi/pdf/10.1177/1098612X211007071#page=16" target="_blank" rel="noreferrer">ISFM 2021 · transfusão em gatos</a></aside>`:""}
    <p class="limite">${f.limite}</p><a class="ref" href="${f.href}" target="_blank" rel="noreferrer">${f.fonte} ↗</a>
    ${id==="rer"?`<p class="ajuda">Exemplos publicados: 4 kg → 198 kcal/dia; 10 kg → 394 kcal/dia.</p>
    <a class="ref" href="https://wsava.org/wp-content/uploads/2020/08/Feeding-Guide-for-Hospitalized-Dogs-and-Cats.pdf#page=2" target="_blank" rel="noreferrer">WSAVA · tabela de referência (p. 2)</a>`:""}
    </form></section>
    ${medir?`<div class="privacidade">
      <button type="button" id="abrir-preferencias" aria-controls="preferencias-medicao" aria-expanded="false">Preferências de privacidade</button>
      <section id="preferencias-medicao" aria-labelledby="titulo-medicao" hidden>
        <h3 id="titulo-medicao">Medição de uso</h3>
        <p>Contamos aberturas sem identificar visitantes. Com sua permissão, medimos retornos neste navegador, horário, cidade aproximada, IP parcial, tempo ativo e ações. Não coletamos o que você digita.</p>
        <p>Os detalhes são mantidos por 30 dias. Recusar não impede o uso. Você pode retirar a permissão aqui.</p>
        <p id="estado-medicao" role="status"></p>
        <div class="preferencias-botoes"><button type="button" id="permitir-medicao">Permitir medição</button><button type="button" id="recusar-medicao">Não permitir</button></div>
        <a href="https://oricse.com.br/politica-de-privacidade">Política de privacidade do ORICSE</a>
      </section>
    </div>`:""}<a class="conhecer" href="${origem}/demonstracao" data-acao-conhecer>Conheça o ORICSE ↗</a></main>
    <div class="rodape-padrao">${renderToStaticMarkup(createElement(RodapeInstitucional))}</div></body></html>`;
  return new Response(req.method==="HEAD"?null:html,{headers:{"content-type":"text/html; charset=utf-8"}});
}
