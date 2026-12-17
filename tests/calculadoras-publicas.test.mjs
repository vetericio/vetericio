import test from "node:test";
import assert from "node:assert/strict";
const { calcularPublico } = await import("../src/lib/calculadoras-publicas.ts");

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
