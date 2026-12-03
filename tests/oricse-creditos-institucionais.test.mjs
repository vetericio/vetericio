import test from "node:test";
import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {CreditosOricse} from "../src/components/CreditosOricse.tsx";
import {PortalFooter} from "../src/components/PortalFooter.tsx";
import {RodapeInstitucional} from "../src/components/RodapeInstitucional.tsx";

const creditoEsperado=/<div class="text-center"><p class="mb-1"><strong class="font-bold">(?:<a [^>]*>)?ORICSE(?:<\/a>)?<\/strong><\/p><p>Desenvolvido por Veterício Serviços Veterinários LTDA<\/p><p>CNPJ 67\.099\.538\/0001-76<\/p><\/div>/;
for(const [nome,C,props] of [
  ["assinatura padrão",CreditosOricse,{}],
  ["página pública",RodapeInstitucional,{}],
  ["portal do tutor com marca da clínica",RodapeInstitucional,{linkMarca:true,marcaDaClinica:createElement("span",null,"Clínica Exemplo")}],
  ["demonstração do portal",PortalFooter,{}],
]){
  test(nome,()=>{
    const html=renderToStaticMarkup(createElement(C,props));
    assert.match(html,creditoEsperado);
    assert.doesNotMatch(html,/dirce/i);
    if(props.linkMarca){
      assert.match(html,/href="https:\/\/oricse\.com\.br"/);
      assert.match(html,/Clínica Exemplo/);
    }
  });
}
