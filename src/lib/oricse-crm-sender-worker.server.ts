import { supabaseAdmin } from "../integrations/supabase/client.server";
import { diagnosticarConfiguracaoSenderCrm } from "./oricse-crm-sender-config.server";
import { criarClienteSender } from "./oricse-crm-sender-api.server";
import { exibirHtmlMensagem, exibirTextoMensagem, lerMensagem, referenciasMensagem } from "./oricse-crm-mensagem";

type Campanha = {
  id:string;estado:string;sender_estado:string;sender_grupo_id:string|null;sender_campanha_id:string|null;
  sender_reserva:string|null;sender_reserva_ate:string|null; assunto:string;mensagem:string;assinatura:string;
  anexos:unknown;total:number;caixa_email:string;
};
type Contato = {contato_id:string;email:string;hash_email:string};
const tabela="oricse_crm_campanhas_agendadas";
const admin=supabaseAdmin as any;
const agora=()=>new Date().toISOString();
const escapar=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
  .replace(/"/g,"&quot;").replace(/\{/g,"&#123;").replace(/\}/g,"&#125;");
const conteudo=(c:Campanha)=>{
  const rich=lerMensagem(c.mensagem);
  if(rich&&referenciasMensagem(rich).size)throw new Error("Imagens incorporadas não podem ser enviadas pelo Sender.");
  const texto=c.mensagem;
  const ass=c.assinatura.trim();
  if(!(rich?exibirTextoMensagem(rich):texto).trim()||texto.length>50_000||ass.length>4_000)
    throw new Error("Mensagem Sender inválida.");
  const paragrafo=(s:string)=>escapar(s).replace(/\r\n?|\n/g,"<br>");
  const corpo=rich?exibirHtmlMensagem(rich,()=>undefined):paragrafo(texto);
  return `<div>${corpo}</div>`+(ass?`<div style="margin-top:16px">${paragrafo(ass)}</div>`:"")+
    '<p><a href="{{unsubscribe_link}}">{{unsubscribe_text}}</a></p>';
};
async function atualizar(c:Campanha,reserva:string,campos:Record<string,unknown>) {
  const {data,error}=await admin.from(tabela).update(campos).eq("id",c.id).eq("sender_reserva",reserva)
    .select("id").maybeSingle();
  if(error||!data)throw new Error("Estado Sender não persistido.");
}
async function audiencia(id:string):Promise<Contato[]> {
  const {data,error}=await admin.rpc("oricse_crm_sender_revalidar",{p_campanha:id});
  if(error)throw new Error("Consentimento Sender indisponível.");
  const resposta=await admin.rpc("oricse_crm_sender_audiencia",{p_campanha:id});
  if(resposta.error||!Array.isArray(resposta.data)||resposta.data.length>2500)
    throw new Error("Público Sender acima do limite ou indisponível.");
  const vistos=new Set<string>();
  for(const linha of resposta.data){
    const email=linha.email?.toLowerCase();
    if(typeof email!=="string"||!email.includes("@")||vistos.has(email))throw new Error("Público Sender duplicado.");
    vistos.add(email);
  }
  return resposta.data;
}
async function tomar():Promise<{campanha:Campanha;reserva:string}|null> {
  const {data,error}=await admin.from(tabela)
    .select("id,estado,sender_estado,sender_grupo_id,sender_campanha_id,sender_reserva,sender_reserva_ate,assunto,mensagem,assinatura,anexos,total,caixa_email")
    .eq("provedor","sender").eq("estado","agendada").lte("horario",agora())
    .in("sender_estado",["pendente","preparando","pronta","despachando","reconciliando"])
    .order("horario").limit(5);
  if(error)throw new Error("Fila Sender indisponível.");
  for(const candidato of (data??[]) as Campanha[]){
    const expirou=candidato.sender_reserva!==null && candidato.sender_reserva_ate!==null &&
      Date.parse(candidato.sender_reserva_ate)<Date.now();
    if(candidato.sender_reserva!==null&&!expirou)continue;
    const reserva=crypto.randomUUID();
    let q=admin.from(tabela).update({sender_reserva:reserva,sender_reserva_ate:new Date(Date.now()+180_000).toISOString()})
      .eq("id",candidato.id).eq("sender_estado",candidato.sender_estado).eq("estado","agendada");
    q=candidato.sender_reserva===null?q.is("sender_reserva",null):q.eq("sender_reserva",candidato.sender_reserva);
    const {data:tomada,error:erro}=await q.select("id").maybeSingle();
    if(erro)throw new Error("Reserva Sender indisponível.");
    if(tomada)return {campanha:candidato,reserva};
  }
  return null;
}

export async function executarFilaSenderCrm() {
  const config=diagnosticarConfiguracaoSenderCrm().config;
  if(!config)return;
  const tomada=await tomar();
  if(!tomada){await sincronizarDescadastrosSender(config.token);return;}
  const {campanha:c,reserva}=tomada;
  const cliente=criarClienteSender(config.token);
  let estado=c.sender_estado;
  try {
    if(c.caixa_email!==config.conta || !Array.isArray(c.anexos)||c.anexos.length||c.total>500)
      throw new Error("Campanha Sender fora das regras de envio.");
    if(estado==="despachando") {
      // Um envio interrompido pode ter sido aceito. Consultar o provedor, nunca reenviar.
      if(!c.sender_campanha_id)throw new Error("Campanha Sender sem recibo.");
      const remoto=await cliente.estadoCampanha(c.sender_campanha_id);
      if(remoto!=="SENDING"&&remoto!=="SENT")throw new Error("Envio Sender não confirmado.");
      estado="reconciliando";
      await atualizar(c,reserva,{sender_estado:estado});
    }
    if(estado==="reconciliando") {
      if(!c.sender_campanha_id)throw new Error("Campanha Sender sem identificador.");
      const remoto=await cliente.estadoCampanha(c.sender_campanha_id);
      if(remoto!=="SENDING"&&remoto!=="SENT")throw new Error("Campanha Sender não está em envio.");
      const recibos=await cliente.enviados(c.sender_campanha_id);
      const descadastros=await cliente.descadastros(c.sender_campanha_id);
      if(descadastros.size){
        const {error:erroDescadastro}=await admin.rpc("oricse_crm_sender_importar_descadastros",{
          p_campanha:c.id,p_emails:[...descadastros],
        });
        if(erroDescadastro)throw new Error("Descadastros Sender não persistidos.");
      }
      const {data:todos,error}=await admin.rpc("oricse_crm_sender_destinos",{p_campanha:c.id});
      if(error||!Array.isArray(todos)||todos.length>2500)throw new Error("Destinatários Sender indisponíveis.");
      const permitidos=new Set(todos.map((d:{email:string})=>d.email.toLowerCase()));
      if([...recibos.keys()].some(e=>!permitidos.has(e)))throw new Error("Sender relatou destinatário externo à campanha.");
      const {error:erro}=await admin.rpc("oricse_crm_sender_gravar_envios",{p_campanha:c.id,
        p_dados:[...recibos].map(([email,recipient_id])=>({email,recipient_id}))});
      if(erro)throw new Error("Recibos Sender não persistidos.");
      if(remoto==="SENT") {
        const restantes=todos.filter((d:{estado:string;email:string})=>d.estado==="pendente"&&!recibos.has(d.email.toLowerCase()));
        if(restantes.length)throw new Error("Sender terminou com destinatários sem recibo.");
        await atualizar(c,reserva,{sender_estado:"concluida",estado:"concluida",sender_concluido_em:agora(),sender_reserva:null,sender_reserva_ate:null});
      } else await atualizar(c,reserva,{sender_reserva:null,sender_reserva_ate:null});
      return;
    }
    if(!c.sender_grupo_id){
      if(estado!=="pendente"&&estado!=="preparando")throw new Error("Grupo Sender ausente.");
      await atualizar(c,reserva,{sender_estado:"preparando"});estado="preparando";
      const grupo=await cliente.criarGrupo(`Oricse CRM ${c.id}`);
      await atualizar(c,reserva,{sender_grupo_id:grupo,sender_reserva:null,sender_reserva_ate:null});
      return;
    }
    const alvos=await audiencia(c.id);
    if(!alvos.length){
      await atualizar(c,reserva,{sender_estado:"concluida",estado:"concluida",sender_reserva:null,sender_reserva_ate:null});
      return;
    }
    const esperados=new Set(alvos.map(x=>x.email.toLowerCase()));
    const membros=await cliente.membros(c.sender_grupo_id);
    if(c.sender_campanha_id && ([...membros.keys()].some(x=>!esperados.has(x)) ||
      alvos.some(x=>!membros.has(x.email.toLowerCase()))))
      throw new Error("Público da campanha Sender mudou após criar rascunho externo.");
    const extras=[...membros.keys()].filter(x=>!esperados.has(x)).slice(0,10);
    if(extras.length){
      await cliente.remover(c.sender_grupo_id,extras);
      await atualizar(c,reserva,{sender_estado:"preparando",sender_reserva:null,sender_reserva_ate:null});return;
    }
    const faltantes=alvos.filter(x=>!membros.has(x.email.toLowerCase())).slice(0,10);
    if(faltantes.length){
      for(const item of faltantes){
        const status=await cliente.obterAssinante(item.email);
        if(status==="indisponivel")throw new Error("Contato bloqueado ou descadastrado no Sender.");
        if(status==="novo")await cliente.criarAssinante(item.email,c.sender_grupo_id);
        else await cliente.adicionar(c.sender_grupo_id,[item.email]);
      }
      await atualizar(c,reserva,{sender_estado:"preparando",sender_reserva:null,sender_reserva_ate:null});return;
    }
    if([...membros.values()].some(m=>!m.ativo))throw new Error("Grupo Sender contém contato inativo.");
    if(estado!=="pronta"){
      await atualizar(c,reserva,{sender_estado:"pronta",sender_reserva:null,sender_reserva_ate:null});return;
    }
    if(!c.sender_campanha_id){
      const campanha=await cliente.criarCampanha({grupo:c.sender_grupo_id,assunto:`${c.assunto} [OC:${c.id}]`,conteudo:conteudo(c),
        remetente:config.conta,titulo:`Oricse ${c.id}`});
      await atualizar(c,reserva,{sender_campanha_id:campanha,sender_reserva:null,sender_reserva_ate:null});return;
    }
    // Estado durável antes de iniciar envio: se a resposta se perder, consultar status sem POST duplicado.
    const {data:iniciada,error:erro}=await admin.rpc("oricse_crm_sender_iniciar",{
      p_campanha:c.id,p_reserva:reserva,
    });
    if(!erro && (iniciada==="aguardar_limite" || iniciada==="aguardar_horario")) {
      // Mantém a autorização e o mesmo rascunho remoto; só tenta após a reserva expirar.
      await atualizar(c,reserva,{sender_reserva_ate:new Date(Date.now()+300_000).toISOString()});
      return;
    }
    if(erro||iniciada!=="iniciada")throw new Error("Campanha Sender cancelada, sem autorização ou acima da cota.");
    estado="despachando";
    await cliente.iniciarCampanha(c.sender_campanha_id);
    await atualizar(c,reserva,{sender_estado:"reconciliando",sender_reserva:null,sender_reserva_ate:null});
  } catch {
    // Quotas, falhas de consentimento e respostas ambíguas bloqueiam a campanha sem atribuir envios.
    const incerta=estado==="despachando";
    await admin.from(tabela).update({sender_estado:incerta?"incerta":"falhou",estado:"pausada",
      sender_reserva:null,sender_reserva_ate:null}).eq("id",c.id).eq("sender_reserva",reserva);
  }
}

async function sincronizarDescadastrosSender(token:string) {
  // Descadastros após o fim da campanha também precisam bloquear campanhas futuras no CRM.
  const {data,error}=await admin.from(tabela).select("id,sender_campanha_id,sender_ultimo_sync")
    .eq("provedor","sender").eq("sender_estado","concluida")
    .or(`sender_ultimo_sync.is.null,sender_ultimo_sync.lt.${new Date(Date.now()-3600_000).toISOString()}`)
    .order("sender_ultimo_sync",{ascending:true,nullsFirst:true}).limit(1);
  if(error||!data?.length)return;
  const c=data[0];
  if(!c.sender_campanha_id)return;
  try {
    const emails=await criarClienteSender(token).descadastros(c.sender_campanha_id);
    if(emails.size){
      const r=await admin.rpc("oricse_crm_sender_importar_descadastros",{p_campanha:c.id,p_emails:[...emails]});
      if(r.error)return;
    }
    let atualizacao=admin.from(tabela).update({sender_ultimo_sync:agora()}).eq("id",c.id);
    atualizacao=c.sender_ultimo_sync?atualizacao.eq("sender_ultimo_sync",c.sender_ultimo_sync):atualizacao.is("sender_ultimo_sync",null);
    await atualizacao;
  } catch {
    // Em falha de leitura, manter checkpoint antigo para a próxima execução.
  }
}
