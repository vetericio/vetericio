import { confirmarRemetenteCampanhaGmail } from "./oricse-crm-campanha-assinatura.server";
import { REMETENTE_CAMPANHAS_ORICSE } from "./oricse-crm-remetente";
import { supabaseAdmin } from "../integrations/supabase/client.server";
import { acessoComercialGoogleCrm } from "./oricse-crm-gmail-runtime.server";
import { diagnosticarConfiguracaoGmailCrm } from "./oricse-crm-gmail-config.server";
import { obterChaveDescadastroCrm } from "./oricse-crm-campanha-descadastro-cofre.server";
import { gerarUrlDescadastroCrm } from "./oricse-crm-campanha-descadastro.server";
import { enviarEmailCampanhaGmail, marcarEmailCampanhaGmail, prepararMarcadorCampanhaGmail } from "./oricse-crm-campanha-gmail.server";
import { processarProximoEmailCampanhaGmail, processarProximoMarcadorCampanhaGmail } from "./oricse-crm-campanha-processar.server";
import { cancelarEspelhoCampanhaNoCalendarioGoogle, criarCalendarioCampanhasGoogle, espelharCampanhaNoCalendarioGoogle, ESCOPO_CALENDARIO_CAMPANHAS } from "./oricse-crm-campanha-calendar.server";

const tabelaCalendarios="oricse_crm_campanhas_google_agendas";
const tabelaCampanhas="oricse_crm_campanhas_agendadas";
const requisicao:typeof fetch=(url,ops)=>globalThis.fetch(url,ops);
async function rpc(nome:string, dados?:Record<string,unknown>) {
  const r=await supabaseAdmin.rpc(nome,dados);
  if(r.error)throw new Error("Fila comercial indisponível.");
  return r.data;
}
async function integrarCalendario(cred:Awaited<ReturnType<typeof acessoComercialGoogleCrm>>) {
  if(cred.modo!=="campanhas_agenda")return;
  const google={accessToken:cred.token,scope:ESCOPO_CALENDARIO_CAMPANHAS};
  const {data}=await supabaseAdmin.from(tabelaCalendarios).select("estado,calendario_id").eq("conta",cred.conta).maybeSingle();
  let calendario=data?.estado==="pronta" ? data.calendario_id : null;
  if(!data) {
    // Somente uma execução pode criar a agenda. Se o provedor não confirmar, não repita a criação.
    const trava=await supabaseAdmin.from(tabelaCalendarios).insert({conta:cred.conta,estado:"criando"}).select("conta").maybeSingle();
    if(trava.error||!trava.data)return;
    try {
      calendario=(await criarCalendarioCampanhasGoogle(google,requisicao)).calendarioId;
      const gravado=await supabaseAdmin.from(tabelaCalendarios).update({estado:"pronta",calendario_id:calendario})
        .eq("conta",cred.conta).eq("estado","criando").select("conta").maybeSingle();
      if(gravado.error||!gravado.data)return;
    } catch {
      await supabaseAdmin.from(tabelaCalendarios).update({estado:"falhou"}).eq("conta",cred.conta).eq("estado","criando");
      return;
    }
  }
  if(typeof calendario!=="string")return;
  const r=(await rpc("oricse_crm_campanha_reservar_agenda",{p_conta:cred.conta}))?.[0];
  if(!r)return;
  try {
    const args={calendarioId:calendario,campanhaId:r.id,agendadoPara:new Date(r.horario).toISOString()};
    const evento=r.cancelar?await cancelarEspelhoCampanhaNoCalendarioGoogle(google,args,requisicao):await espelharCampanhaNoCalendarioGoogle(google,args,requisicao);
    await supabaseAdmin.from(tabelaCampanhas).update({google_evento_id:r.cancelar?null:evento.eventoId,
      google_estado:r.cancelar?"removido":"espelhado",google_reserva:null,google_reserva_ate:null}).eq("id",r.id).eq("google_reserva",r.reserva);
  } catch {
    await supabaseAdmin.from(tabelaCampanhas).update({google_estado:"falhou",google_reserva:null,google_reserva_ate:null})
      .eq("id",r.id).eq("google_reserva",r.reserva);
  }
}

export async function executarFilaCampanhasOricse() {
  const config=diagnosticarConfiguracaoGmailCrm().config;
  if(!config)return;
  const trabalho=(await rpc("oricse_crm_campanha_trabalho"))?.[0];
  if(!trabalho||!(trabalho.envio||trabalho.marcador||trabalho.agenda))return;
  const cred=await acessoComercialGoogleCrm(true).catch(()=>null);
  if(!cred)return;
  const comum={contaComercial:config.conta,obterCredencial:async()=>cred};
  // Uma única mensagem por disparo. Recibo e marcador são duas filas independentes.
  const chaveDescadastro=trabalho.envio ? await obterChaveDescadastroCrm().catch(()=>null) : null;
  if(trabalho.envio && chaveDescadastro && await confirmarRemetenteCampanhaGmail(cred.token,requisicao) && await prepararMarcadorCampanhaGmail(cred.token,requisicao)){
    await processarProximoEmailCampanhaGmail({...comum,origemDescadastro:"https://oricse.com.br",
      reservar:async()=> (await rpc("oricse_crm_campanha_reservar"))?.[0]??null,
      confirmarReserva:async p_reserva=>await rpc("oricse_crm_campanha_confirmar_reserva",{p_reserva})===true,
      obterLinkDescadastro:({campanhaId,contatoId})=>gerarUrlDescadastroCrm(campanhaId,contatoId,chaveDescadastro),
      enviar:(token,msg)=>enviarEmailCampanhaGmail(token,{...msg,remetente:REMETENTE_CAMPANHAS_ORICSE},requisicao),
      concluir:async dados=>await rpc("oricse_crm_campanha_concluir",{...dados})===true,
    });
  }
  if(trabalho.marcador){
    await processarProximoMarcadorCampanhaGmail({...comum,
      reservarMarcacao:async()=> (await rpc("oricse_crm_campanha_reservar_marcacao"))?.[0]??null,
      marcar:(token,id)=>marcarEmailCampanhaGmail(token,id,requisicao),
      confirmarMarcacao:async(p_reserva,p_marcado)=>await rpc("oricse_crm_campanha_marcar",{p_reserva,p_marcado})===true,
    });
  }
  if(trabalho.agenda) await integrarCalendario(cred);
}
