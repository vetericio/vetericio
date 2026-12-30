import test from "node:test";
import assert from "node:assert/strict";
import {CONTEXTO_NICO_PESQUISAS,esclarecerPesquisa,montarPesquisaGuiada,OBJETIVOS_NICO,dicaDeRevisao} from "../src/lib/oricse-nico-piloto.ts";
import {modeloFeedbackOricse,validarPerguntas} from "../src/lib/oricse-pesquisas-ui.ts";

test("cada objetivo e quantidade cria somente um rascunho válido e editável",()=>{
 for(const {id} of OBJETIVOS_NICO)for(const n of [3,5]){
   const p=montarPesquisaGuiada(" Portal   do Responsável pelo Animal ",id,n);
   assert.equal(p.id,"");
   assert.equal(p.estado,"rascunho");
   assert.equal(p.perguntas.length,n);
   assert.match(p.titulo,/Portal do Responsável pelo Animal/);
   assert.equal(validarPerguntas(p.perguntas),null);
   assert.equal(new Set(p.perguntas.map(q=>q.id)).size,n);
   assert(!("total_destinatarios" in p));
 }
 assert.throws(()=>montarPesquisaGuiada("","satisfacao",3));
 assert.throws(()=>montarPesquisaGuiada("Testar","indefinido",3));
});
test("ajuda identifica contexto, não lê dados, nem inventa resposta",()=>{
 assert.equal(esclarecerPesquisa("Onde estou?", "previa"),CONTEXTO_NICO_PESQUISAS.previa.dica);
 assert.match(esclarecerPesquisa("Como anexar arquivo?","editor"),/Tipo de pergunta/);
 assert.match(esclarecerPesquisa("Como publicar depois?","previa"),/Nico não publica/);
 assert.match(esclarecerPesquisa("Resuma as respostas","respostas"),/não lê respostas/);
 assert.match(esclarecerPesquisa("Qual o valor do carro?","lista"),/não consigo responder/);
 assert.match(dicaDeRevisao({...modeloFeedbackOricse(),perguntas:[]}),/pelo menos uma/);
});
