import test from "node:test";
import assert from "node:assert/strict";
const { calcularPublico } = await import("../public/calculadoras-oricse/v1/calculos.mjs");
const { responderVitrine } = await import("../src/public-calculadoras/render.ts");

test("manutenção alométrica da vitrine, em mL/dia, para cão e gato",()=>{
  assert.deepEqual(calcularPublico("fluidos",{especie:"Cachorro",peso:"16,0"}),{
    ok:true,valor:1056,unidade:"mL/dia",rotulo:"Volume estimado de manutenção",
    detalhe:"Modelo: 132 × peso⁰·⁷⁵. Não inclui reposição de perdas nem reidratação."
  });
  assert.equal(calcularPublico("fluidos",{especie:"Gato",peso:"16"}).valor,640);
  for(const peso of ["","-1","+2","Infinity","1e3","1.2,2","0","3000"]) {
    assert.equal(calcularPublico("fluidos",{especie:"Cachorro",peso}).ok,false,peso);
  }
});
test("sangue total, usando o Ht medido da bolsa; sem alvo padrão",()=>{
  const d={especie:"Cachorro",peso:"8",vgAtual:"15",vgUnidade:"40",vgAlvo:"25"};
  assert.equal(calcularPublico("transfusao",d).valor,180);
  assert.equal(calcularPublico("transfusao",{...d,especie:"Gato",peso:"4"}).valor,70);
  for(const [campo,val] of [["vgAtual","0,15"],["vgUnidade","0"],["vgAlvo",""],["vgAlvo","14"],["vgAlvo","101"],["vgAlvo","40"]]){
    const got=calcularPublico("transfusao",{...d,[campo]:val});assert.equal(got.ok,false);
    assert.equal(got.campo,campo);
  }
});
test("NOREP converte nos dois sentidos, bloqueado sem confirmar a concentração final",()=>{
  const d={peso:"10",modo:"dose",valor:"0,2",confirmacao:"sim"};
  assert.equal(calcularPublico("norep",d).valor,3);
  assert.equal(calcularPublico("norep",{...d,modo:"taxa",valor:"3"}).valor,0.2);
  assert.equal(calcularPublico("norep",{...d,confirmacao:""}).campo,"confirmacao");
  assert.equal(calcularPublico("norep",{...d,modo:""}).campo,"modo");
});

test("cada calculadora abre direto e carrega somente a interface independente",async()=>{
  for(const [slug,kind,nome] of [["","fluidos","Taxa de infusão"],["/fluidos","fluidos","Taxa de infusão"],["/transfusao","transfusao","Transfusão sanguínea"],["/norepinefrina","norep","Norepinefrina"]]){
    const url="https://oricse.com.br/calculadora"+slug;
    const response=responderVitrine(new Request(url+"?teste=1"));
    assert.equal(response.status,200);
    const html=await response.text();
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`));
    assert.ok(html.includes(`data-ferramenta="${kind}"`));
    assert.ok(html.includes(nome));
    assert.match(html, /<a class="voltar" href="https:\/\/oricse\.com\.br\/">[^]*?Voltar<\/a>/);
    assert.match(html, /class="marca-dagua" aria-hidden="true"/);
    assert.match(html, /src="\/oricse-favicon-512\.png"/);
    assert.match(html, /Informações institucionais do Oricse/);
    if(kind==="norep") assert.ok(html.includes("40 mcg/mL de norepinefrina base"));
    assert.ok(html.includes("/calculadora/transfusao"));
    assert.ok(html.includes("/calculadoras-oricse/v1/interface.mjs"));
    assert.equal((html.match(/<form /g)||[]).length,1);
    assert.doesNotMatch(html,/(?:supabase|oricse-session|data-visual-id|\/internacao|name="peso"|name="valor")/);
  }
  const redir=responderVitrine(new Request("https://clinica.oricse.com.br/calculadora/norepinefrina?exemplo=8"));
  assert.equal(redir.status,308);
  assert.equal(redir.headers.get("location"),"https://oricse.com.br/calculadora/norepinefrina");
  assert.equal(responderVitrine(new Request("https://oricse.com.br/calculadora/inexistente")).status,404);
  assert.equal(responderVitrine(new Request("https://oricse.com.br/calculadora",{method:"POST"})).status,405);
});
