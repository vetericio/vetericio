import assert from "node:assert/strict";
import test from "node:test";
import { processarProximoEmailCampanhaGmail, processarProximoMarcadorCampanhaGmail,
  type ConcluirReservaEmailCampanhaGmail, type DependenciasProcessarEmailCampanhaGmail,
  type ReservaEmailCampanhaGmail } from "../src/lib/oricse-crm-campanha-processar.server.ts";
import type { ResultadoEnvioCampanhaGmail } from "../src/lib/oricse-crm-campanha-gmail.server.ts";

const agora = Date.parse("2030-01-01T10:00:00Z");
const expira = new Date(agora + 60_000).toISOString();
const contaComercial = "comercial@example.test";
const tokenDescadastro = "v1."+"a".repeat(16)+"."+"b".repeat(119);
const linkDescadastro = "https://oricse.example.test/api/comercial/descadastrar?token="+tokenDescadastro;
const comercial = { conta: contaComercial, token: "token-ficticio", modo: "campanhas" as const };
const envioAceito = { tipo: "enviado", mensagemId: "M_1", conversaId: "T_1" } as const;
const reserva: ReservaEmailCampanhaGmail = {
 campanha_id:"campanha1", contato_id:"contato1", reserva_id:"reserva1", reserva_expira_em:expira, remetente:contaComercial,
 destinatario:"cliente@example.test", assunto:"Conheça o Oricse", mensagem:"Olá, clínica!", assinatura:"Equipe Oricse",
 anexos:[{nome:"apresentacao.pdf",tipo:"application/pdf",base64:"JVBERi0="}],
};
const recibo: ConcluirReservaEmailCampanhaGmail = {
 p_reserva:"reserva1", p_resultado:"enviado", p_mensagem_id:"M_1", p_conversa_id:"T_1", p_tentar_em_segundos:null,
};
function criarDeps(overrides: Partial<DependenciasProcessarEmailCampanhaGmail> = {}): DependenciasProcessarEmailCampanhaGmail {
 return {
  agora:()=>agora, contaComercial, origemDescadastro:"https://oricse.example.test",
  obterCredencial:async()=>comercial, reservar:async()=>reserva,
  confirmarReserva:async()=>true, obterLinkDescadastro:async()=>linkDescadastro,
  enviar:async()=>envioAceito, concluir:async()=>true, ...overrides,
 };
}

test("uma reserva, revalidação final e um destinatário; confirma envio apenas após recibo durável",async()=>{
 const fases:string[]=[];
 const resultado=await processarProximoEmailCampanhaGmail(criarDeps({
  reservar:async()=>{fases.push("reserva");return reserva;},
  obterLinkDescadastro:async(args)=>{fases.push("link");assert.deepEqual(args,{contatoId:"contato1",campanhaId:"campanha1"});return linkDescadastro;},
  confirmarReserva:async(id)=>{fases.push("autorizacao");assert.equal(id,"reserva1");return true;},
  enviar:async(token,dados)=>{
   fases.push("enviar");assert.equal(token,comercial.token);assert.equal(dados.remetente,contaComercial);
   assert.equal(dados.destinatario,reserva.destinatario);assert.equal(dados.assunto,reserva.assunto);
   assert.match(dados.corpo,/^Olá, clínica!\n\nEquipe Oricse\n\nSe não quiser/);
   assert.ok(dados.corpo.endsWith(linkDescadastro));
   assert.deepEqual(dados.anexos?.[0].dados,Uint8Array.of(37,80,68,70,45));
   assert.equal(dados.assinatura,undefined);
   return envioAceito;
  },
  concluir:async(dados)=>{fases.push("recibo");assert.deepEqual(dados,recibo);return true;},
 }));
 assert.deepEqual(resultado,{tipo:"enviado"});
 assert.deepEqual(fases,["reserva","link","autorizacao","enviar","recibo"]);
});

test("recusa modo leitura, outra caixa, remetente congelado divergente e consentimento revogado",async()=>{
 const nunca = async () => assert.fail("não deveria enviar");
 const leitura=await processarProximoEmailCampanhaGmail(criarDeps({obterCredencial:async()=>({...comercial,modo:"leitura"}),reservar:nunca}));
 assert.deepEqual(leitura,{tipo:"bloqueado",motivo:"autorizacao"});
 const caixa=await processarProximoEmailCampanhaGmail(criarDeps({obterCredencial:async()=>({...comercial,conta:"outro@example.test"}),reservar:nunca}));
 assert.deepEqual(caixa,{tipo:"bloqueado",motivo:"autorizacao"});
 const outraCampanha=await processarProximoEmailCampanhaGmail(criarDeps({reservar:async()=>({...reserva,remetente:"outro@example.test"}),confirmarReserva:nunca,enviar:nunca}));
 assert.deepEqual(outraCampanha,{tipo:"bloqueado",motivo:"autorizacao"});
 for(const resposta of [async()=>false,async()=>{throw Error("desconhecido");}]){
  assert.deepEqual(await processarProximoEmailCampanhaGmail(criarDeps({confirmarReserva:resposta,enviar:nunca,concluir:nunca})),{tipo:"bloqueado",motivo:"revalidacao"});
 }
});

test("sem URL de descadastro segura, sem reserva ativa ou anexo válido não chama Gmail",async()=>{
 const nunca = async () => assert.fail("não deveria enviar");
 for(const link of [
  null,"http://oricse.example.test/descadastro/segredo","https://externo.example.test/descadastro/segredo",
  "https://x@oricse.example.test/descadastro/segredo", "https://oricse.example.test/descadastro?contato=contato1",
  "https://oricse.example.test/descadastro?email=cliente%40example.test","https://oricse.example.test/",
  linkDescadastro.replace("/descadastrar","/rota-errada"), linkDescadastro+"#outro", linkDescadastro+"&duplicado=1",
  "https://oricse.example.test/api/comercial/descadastrar?token=ficticio",
 ]){
  assert.deepEqual(await processarProximoEmailCampanhaGmail(criarDeps({
   obterLinkDescadastro:async()=>link,confirmarReserva:nunca,enviar:nunca,
  })),{tipo:"bloqueado",motivo:"descadastro"});
 }
 assert.deepEqual(await processarProximoEmailCampanhaGmail(criarDeps({
  agora:()=>agora+60_000,confirmarReserva:nunca,enviar:nunca,
 })),{tipo:"bloqueado",motivo:"reserva_expirada"});
 assert.deepEqual(await processarProximoEmailCampanhaGmail(criarDeps({
  reservar:async()=>({...reserva,anexos:[{nome:"invalido.pdf",tipo:"application/pdf",base64:"..."}]}),confirmarReserva:nunca,enviar:nunca,
 })),{tipo:"bloqueado",motivo:"conteudo"});
});

test("perda da reserva durante a revalidação não envia nem permite repetir",async()=>{
 let relogio=agora;
 const resultado=await processarProximoEmailCampanhaGmail(criarDeps({
  agora:()=>relogio,
  confirmarReserva:async()=>{relogio=agora+60_000;return true;},
  enviar:async()=>assert.fail("reserva venceu"),
  concluir:async(dados)=>{assert.equal(dados.p_resultado,"incerto");return true;},
 }));
 assert.deepEqual(resultado,{tipo:"bloqueado",motivo:"reserva_expirada"});
});

test("limite respeita a espera explícita; política ou interrupção congela e nunca tenta de novo",async()=>{
 const casos = [
  [{tipo:"temporario",motivo:"limite",tentarAposSegundos:1_800},{tipo:"temporario",tentarAposSegundos:1_800},"temporario"],
  [{tipo:"recusado",motivo:"politica"},{tipo:"pausado",motivo:"politica"},"recusado"],
  [{tipo:"incerto",motivo:"rede"},{tipo:"pausado",motivo:"incerto"},"incerto"],
  [null,{tipo:"pausado",motivo:"incerto"},"incerto"],
 ] as const;
 for(const [resposta,saida,status] of casos){
  let tentativas=0;
  const result=await processarProximoEmailCampanhaGmail(criarDeps({
   enviar:async()=>{tentativas++;if(resposta==null)throw Error("token interno de teste");return resposta as ResultadoEnvioCampanhaGmail;},
   concluir:async(dados)=>{
    assert.equal(dados.p_resultado,status);
    assert.equal(dados.p_tentar_em_segundos,status==="temporario"?1_800:null);
    assert.equal(dados.p_mensagem_id,null);return true;
   },
  }));
  assert.deepEqual(result,saida);
  assert.equal(tentativas,1);
 }
});

test("se recibo não pôde ser persistido, não confirma envio nem repete depois de acesso perdido",async()=>{
 for(const concluir of [async()=>false,async()=>{throw Error("interrompeu após gravar");}]){
  let envios=0; let res=0; let entrouNaTentativa=false;
  const deps=criarDeps({
   confirmarReserva:async()=>{if(entrouNaTentativa) return false; entrouNaTentativa=true; return true;},
   enviar:async()=>{envios++;return envioAceito;},
   concluir:async(dados)=>{res++;assert.deepEqual(dados,recibo);return concluir();},
  });
  assert.deepEqual(await processarProximoEmailCampanhaGmail(deps),{tipo:"indisponivel",etapa:"registro"});
  assert.deepEqual(await processarProximoEmailCampanhaGmail(deps),{tipo:"bloqueado",motivo:"revalidacao"});
  assert.equal(envios,1);assert.equal(res,1);
 }
});

test("fila de marcadores é independente de envio e repete apenas marcação do recibo persistido",async()=>{
 let salvo=false;
 const etapas:string[]=[];
 const processarMarcacao=()=>{
  return processarProximoMarcadorCampanhaGmail({
   contaComercial, obterCredencial:async()=>comercial, agora:()=>agora,
   reservarMarcacao:async()=>salvo?{reserva_id:"reserva-marcador",mensagem_id:"M_1",reserva_expira_em:expira,remetente:contaComercial}:null,
   marcar:async(token,id)=>{
    assert.equal(token,comercial.token);assert.equal(id,"M_1");etapas.push("Gmail modify");
    return {tipo:etapas.filter(x=>x==="Gmail modify").length===1?"nao_marcado":"marcado"};
   },
   confirmarMarcacao:async(id,marcado)=>{assert.equal(id,"reserva-marcador");etapas.push("marcacao "+marcado);return true;},
  });
 };
 assert.deepEqual(await processarMarcacao(),{tipo:"sem_trabalho"});
 await processarProximoEmailCampanhaGmail(criarDeps({concluir:async(dados)=>{
  assert.deepEqual(dados,recibo);etapas.push("recibo escrito");salvo=true;return true;
 }}));
 assert.deepEqual(await processarMarcacao(),{tipo:"marcacao_pendente",motivo:"nao_marcado"});
 assert.deepEqual(await processarMarcacao(),{tipo:"marcado"});
 assert.deepEqual(etapas,["recibo escrito","Gmail modify","marcacao false","Gmail modify","marcacao true"]);
});


test("reserva de marcador expirada ou de outra caixa não faz alteração no Gmail",async()=>{
 const nunca = async () => assert.fail("marcação sem reserva ativa");
 assert.deepEqual(await processarProximoMarcadorCampanhaGmail({
  contaComercial, obterCredencial:async()=>comercial, agora:()=>agora,
  reservarMarcacao:async()=>({reserva_id:"reserva",mensagem_id:"M_1",reserva_expira_em:new Date(agora).toISOString(),remetente:contaComercial}),
  marcar:nunca, confirmarMarcacao:nunca,
 }),{tipo:"bloqueado",motivo:"reserva_expirada"});
 assert.deepEqual(await processarProximoMarcadorCampanhaGmail({
  contaComercial, obterCredencial:async()=>comercial, agora:()=>agora,
  reservarMarcacao:async()=>({reserva_id:"reserva",mensagem_id:"M_1",reserva_expira_em:expira,remetente:"outra@example.test"}),
  marcar:nunca, confirmarMarcacao:nunca,
 }),{tipo:"bloqueado",motivo:"autorizacao"});
});
