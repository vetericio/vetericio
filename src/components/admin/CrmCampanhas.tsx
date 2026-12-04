import {lerMensagem,referenciasMensagem} from "@/lib/oricse-crm-mensagem";
import {LIMITE_ARQUIVOS_CAMPANHA,MAX_IMAGENS_CORPO,tipoAnexoCampanha, LIMITE_IMAGENS_ASSINATURA, TIPOS_IMAGENS_ASSINATURA, lerArquivoCampanha, decodificarArquivoCampanha, tamanhoBase64, type ArquivoCampanhaPersistido} from "@/lib/oricse-crm-campanha-arquivos";
import { REMETENTE_CAMPANHAS_ORICSE } from "@/lib/oricse-crm-remetente";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, FileText, Mail, MessageCircle, UsersRound } from "lucide-react";
import { supabaseBanco } from "@/integrations/supabase/client";
import { importarAssinaturaGoogleCrm } from "@/lib/oricse-crm-gmail.functions";
import { consultarStatusSenderCrm } from "@/lib/oricse-crm-sender.functions";
import { AdminProgress } from "@/components/admin/AdminProgress";
import { CrmCampanhaEditor, type DadosCrmCampanhaEditor } from "./CrmCampanhaEditor";
import { CrmPublicoCampanha, type PreviaPublicoCrmCampanha, type PublicoCrmCampanha } from "./CrmPublicoCampanha";
import { CrmCampanhaDestinatarios } from "./CrmCampanhaDestinatarios";
import { CrmCampanhaWhatsApp } from "./CrmCampanhaWhatsApp";

const rascunhos = () => (supabaseBanco as any).from("oricse_crm_campanhas_rascunhos");
const contatos = () => (supabaseBanco as any).from("oricse_crm_comercial_contatos");
const maxAnexos = LIMITE_ARQUIVOS_CAMPANHA;
type Linha = { id: string; assunto: string; criado_em: string };
type Campanha = {campanha_id:string; assunto:string; horario:string; estado:string; total:number; enviados:number;
  provedor?:"gmail"|"sender";sender_estado?:string|null;
  pendentes:number; excluidos:number; cancelados:number; recusados:number; incertos:number; marcados:number; marcacao_falhou:number;
  bloqueio_global?:string|null};
type CampanhaWhatsAppSalva={id:string;titulo:string;mensagem:string;estado:"ativa"|"concluida"|"encerrada";criado_em:string;total:number;enviados:number};
const rotulosCampanha:Record<string,string>={agendada:"Agendada",pausada:"Pausada",concluida:"Concluída",cancelada:"Cancelada"};
const exibirHorario=(valor:string)=>new Date(valor).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
const chama = (rpc:string,args?:Record<string,unknown>) => (supabaseBanco as any).rpc(rpc,args);

type CanalCampanha="email"|"whatsapp";
export function CrmCampanhas({ revisao, canalInicial="email", emailInicial, consulta=false, irParaConsulta }: {
  revisao:number; canalInicial?:CanalCampanha; emailInicial?:string|null; consulta?:boolean; irParaConsulta?:()=>void;
}) {
  const [canal,setCanal]=useState<CanalCampanha>(canalInicial);
  const [painel,setPainel]=useState<"montar"|"rascunhos">("montar");
  const [publico,setPublico]=useState<PublicoCrmCampanha|null>(()=>emailInicial?{modo:"individuais",emails:[emailInicial]}:null);
  const [previaPublico,setPreviaPublico]=useState<PreviaPublicoCrmCampanha|null>(null);
  const [consultaPublico,setConsultaPublico]=useState(false);
  const [erroPublico,setErroPublico]=useState("");
  const [mensagemLiberada,setMensagemLiberada]=useState(false);
  const versaoConsulta=useRef(0);
  const revisaoFinal=useRef<{id:string;hash:string;total:number}|null>(null);
  const total=previaPublico?.total??0;
  const [senderPronto,setSenderPronto]=useState(false);
  const [pendenciasSender,setPendenciasSender]=useState<string[]>([]);
  const [espelhos,setEspelhos]=useState<Record<string,string>>({});
  const [campanhas,setCampanhas]=useState<Campanha[]>([]);
  const [campanhasWhatsApp,setCampanhasWhatsApp]=useState<CampanhaWhatsAppSalva[]>([]);
  const [whatsappAberto,setWhatsappAberto]=useState<string|null>(null);
  const [encerrandoWhatsApp,setEncerrandoWhatsApp]=useState<string|null>(null);
  const [detalhes,setDetalhes]=useState<string|null>(null);
  const [cancelarId,setCancelarId]=useState<string|null>(null);
  const [cancelando,setCancelando]=useState(false);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [atualizacao, setAtualizacao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [chaveEditor, setChaveEditor] = useState(0);
  const [aberto, setAberto] = useState<{id:string;dados:DadosCrmCampanhaEditor} | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [remover, setRemover] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState(false);
  useEffect(()=>{
    let ativo=true;
    setCarregando(true);
    setErro("");
    void (async ()=>{
      try {
        const [d,c,g,sender,w]=await Promise.all([
          consulta ? {data:[],error:null} : rascunhos().select("id,assunto,criado_em").is("lote_origem_id",null).order("criado_em",{ ascending:false }).order("id",{ ascending:false }).limit(20),
          consulta ? chama("oricse_crm_campanha_listar") : {data:[],error:null},
          consulta ? chama("oricse_crm_campanha_espelhos") : {data:[],error:null},
          consulta ? null : supabaseBanco.auth.getSession().then(({data})=>data.session?.access_token
            ? consultarStatusSenderCrm({data:{accessToken:data.session.access_token}}).catch(()=>null) : null),
          consulta ? chama("oricse_crm_whatsapp_listar") : {data:[],error:null},
        ]);
        if(d.error||c.error||w.error) throw new Error();
        if(ativo){setLinhas(d.data??[]);setCampanhas(c.data??[]);setCampanhasWhatsApp(w.data??[]);setEspelhos(Object.fromEntries((g.data??[]).map((x:{campanha_id:string;google_estado:string})=>[x.campanha_id,x.google_estado])));setSenderPronto(sender?.pronto===true);setPendenciasSender(sender?.pendencias??[]);}
      } catch {if(ativo)setErro("Não foi possível carregar as campanhas.");}
      finally {if(ativo)setCarregando(false);}
    })();
    return ()=>{ativo=false};
  },[revisao,atualizacao,consulta]);

  function alterarPublico(valor:PublicoCrmCampanha|null) {
    versaoConsulta.current+=1;
    setPublico(valor);setPreviaPublico(null);setErroPublico("");setConsultaPublico(false);setMensagemLiberada(false);revisaoFinal.current=null;
  }
  async function consultarPublico(aConsultar:PublicoCrmCampanha) {
    const versao=++versaoConsulta.current;
    setConsultaPublico(true);setErroPublico("");setPreviaPublico(null);revisaoFinal.current=null;
    try {
      const r=await chama(canal==="whatsapp"?"oricse_crm_campanha_prever_whatsapp":"oricse_crm_campanha_prever_publico",
        canal==="whatsapp"?{p_publico:aConsultar,p_pagina:0}:{p_publico:aConsultar});
      if(versao!==versaoConsulta.current)return;
      const p=r.data?.[0];
      if(r.error||!p||typeof p.total!=="number") throw new Error();
      setPreviaPublico({total:p.total,amostra:Array.isArray(p.amostra)?p.amostra:[]});
      if(aConsultar.modo==="individuais" && p.total!==aConsultar.emails.length)
        setErroPublico(canal==="email"
          ? "Um ou mais endereços estão descadastrados, bloqueados, na Lixeira ou sem autorização. Retire-os para continuar."
          : "Um ou mais endereços não têm um WhatsApp apto no CRM. Retire-os para continuar.");
    } catch {if(versao===versaoConsulta.current)setErroPublico("Não foi possível conferir esse público. Revise os filtros e tente de novo.");}
    finally {if(versao===versaoConsulta.current)setConsultaPublico(false);}
  }
  function escolherCanal(valor:CanalCampanha) {
    if(canal===valor)return;
    setCanal(valor);alterarPublico(publico);
  }
  async function resolverWhatsApp({pagina,limite}:{pagina:number;limite:number}) {
    if(!mensagemLiberada||!publico||limite!==50)throw new Error();
    const {data,error}=await chama("oricse_crm_campanha_prever_whatsapp",{p_publico:publico,p_pagina:pagina-1});
    if(error||!data?.[0])throw new Error();
    return {contatos:data[0].amostra??[],total:data[0].total??0};
  }
  async function registrarWhatsApp(id:string) {
    const {data,error}=await contatos().update({status_whatsapp:"enviado"}).eq("id",id)
      .eq("nao_contatar",false).is("excluido_em",null).not("autorizacao_email_em","is",null).select("id").single();
    if(error||data?.id!==id)throw new Error("Contato não disponível para WhatsApp.");
  }
  async function salvarCampanhaWhatsApp(titulo:string,mensagem:string) {
    if(!publico||!mensagemLiberada||!total)throw new Error();
    const {data,error}=await chama("oricse_crm_whatsapp_criar",{p_titulo:titulo,p_mensagem:mensagem,p_publico:publico,p_total:total});
    if(error||!data)throw new Error();
    alterarPublico(null);setWhatsappAberto(data);irParaConsulta?.();setAtualizacao(n=>n+1);
  }
  async function paginaWhatsAppSalva(id:string,{pagina,limite}:{pagina:number;limite:number}) {
    if(limite!==50)throw new Error();
    const {data,error}=await chama("oricse_crm_whatsapp_pagina",{p_campanha:id,p_pagina:pagina-1});
    if(error||!data?.[0])throw new Error();
    return {contatos:data[0].amostra??[],total:data[0].total??0};
  }
  async function marcarWhatsAppSalvo(campanhaId:string,contatoId:string) {
    const {data,error}=await chama("oricse_crm_whatsapp_marcar",{p_campanha:campanhaId,p_contato:contatoId});
    if(error||data!==true)throw new Error();
    setCampanhasWhatsApp(lista=>lista.map(c=>{
      if(c.id!==campanhaId)return c;
      const enviados=Math.min(c.total,c.enviados+1);
      return {...c,enviados,estado:c.estado==="ativa"&&enviados===c.total?"concluida":c.estado};
    }));
  }
  async function encerrarWhatsApp(id:string) {
    const {data,error}=await chama("oricse_crm_whatsapp_encerrar",{p_campanha:id});
    if(error||data!==true){setErro("Não foi possível encerrar a campanha.");return;}
    setEncerrandoWhatsApp(null);setWhatsappAberto(null);setAtualizacao(n=>n+1);
  }
  async function importarAssinatura() {
    const {data,error}=await supabaseBanco.auth.getSession();
    if(error||!data.session?.access_token) throw new Error("Entre novamente no Admin Geral.");
    const r=await importarAssinaturaGoogleCrm({data:{accessToken:data.session.access_token}});
    if(r.tipo==="importada")return {assinatura:r.assinatura,imagens:r.imagens??[],imagensOmitidas:r.imagensOmitidas??0};
    if(r.tipo==="sem_assinatura")return {aviso:r.motivo==="sem_texto"
      ? "Não consegui copiar a imagem que o Gmail usa nessa assinatura. Adicione o arquivo da imagem no campo de assinatura."
      : "O Gmail não devolveu a assinatura padrão de novos e-mails. Confira o campo Para novos e-mails nas configurações do Gmail."};
    return {aviso:r.motivo==="autorizacao"
      ? "O Gmail recusou a leitura da assinatura. Você pode colar a assinatura no CRM sem mexer na original."
      : "O Gmail não confirmou a consulta da assinatura. Você pode colar a assinatura no CRM sem mexer na original."};
  }
  async function salvar(dados: DadosCrmCampanhaEditor) {
    const { anexos } = dados;
    const imagens=dados.assinaturaImagens??[];
    const bytesAssinatura=imagens.reduce((n,a)=>n+tamanhoBase64(a.base64),0);
    if(imagens.length>3||bytesAssinatura>LIMITE_IMAGENS_ASSINATURA||imagens.some(a=>
      !TIPOS_IMAGENS_ASSINATURA.some(t=>t===a.tipo)||!tamanhoBase64(a.base64)||tamanhoBase64(a.base64)>256*1024))
      throw new Error("Confira as imagens da assinatura.");
    const corpo=dados.imagensMensagem??[];
    const nos=lerMensagem(dados.mensagem);
    const refs=nos?referenciasMensagem(nos):new Set<string>();
    if(corpo.length!==refs.size||corpo.length>MAX_IMAGENS_CORPO||new Set(corpo.map(x=>x.imagemCorpo)).size!==refs.size||
       corpo.some(x=>!refs.has(x.imagemCorpo)||!/^image\/(png|jpeg|gif|webp)$/.test(x.tipo)||!tamanhoBase64(x.base64)))
       throw new Error("Confira as imagens no corpo da mensagem.");
    if(anexos.length>5 || anexos.some(f=>f.size===0||tipoAnexoCampanha(f.name)!==f.type) ||
        anexos.reduce((n,f)=>n+f.size,0)+bytesAssinatura+corpo.reduce((n,a)=>n+tamanhoBase64(a.base64),0)>maxAnexos) {
      throw new Error("Os anexos e as imagens da assinatura juntos não podem passar de 25 MB.");
    }
    const campos={assunto:dados.assunto.trim(),mensagem:dados.mensagem.trim(),
      assinatura:dados.assinatura.trim(),anexos:[...await Promise.all(anexos.map(lerArquivoCampanha)),...imagens.map(a=>({...a,inline:true as const})),...corpo],
      horario_desejado:dados.agendadoPara,publico};
    const query=aberto ? rascunhos().update(campos).eq("id",aberto.id) : rascunhos().insert(campos);
    const {data,error}=await query.select("id").single();
    if(error||!data?.id) throw new Error("Não foi possível salvar o rascunho.");
    if(!aberto)setAberto({id:data.id,dados});
    setAtualizacao(n=>n+1);
    return data.id as string;
  }
  async function prepararRevisao(dados:DadosCrmCampanhaEditor) {
    revisaoFinal.current=null;
    if(!publico||!mensagemLiberada||!total)throw new Error();
    if(total>2500)throw new Error("O Sender gratuito aceita até 2.500 destinatários por campanha.");
    if(dados.anexos.length)
      throw new Error("Campanhas pelo Sender aceitam imagens no e-mail, mas não arquivos anexos.");
    const imagens=[...(dados.assinaturaImagens??[]),...(dados.imagensMensagem??[])];
    if(imagens.some(a=>tamanhoBase64(a.base64)>2_500_000)||imagens.reduce((n,a)=>n+tamanhoBase64(a.base64),0)>5_000_000)
      throw new Error("Imagens do Sender: até 2,5 MB por imagem e 5 MB no total.");
    const id=await salvar(dados);
    const {data,error}=await chama("oricse_crm_campanha_revisar_publico",{p_rascunho:id});
    const previa=data?.[0];
    if(error||!previa||previa.total!==total||typeof previa.assinatura_revisao!=="string")throw new Error();
    revisaoFinal.current={id,hash:previa.assinatura_revisao,total:previa.total};
    return {total:previa.total,amostra:Array.isArray(previa.amostra)?previa.amostra:[]};
  }
  async function agendar(dados: DadosCrmCampanhaEditor) {
    const r=revisaoFinal.current;
    if(!senderPronto||!dados.agendadoPara||!r||r.total!==total)throw new Error("O Sender ainda não está pronto. Revise novamente antes de agendar.");
    const final=await chama("oricse_crm_campanha_agendar_sender_lotes",{p_rascunho:r.id,p_assinatura_revisao:r.hash,p_total:r.total});
    if(final.error||typeof final.data!=="string")throw new Error("Agendamento não confirmado. Confira a lista antes de tentar de novo.");
    setAberto(null);alterarPublico(null);irParaConsulta?.();
    setAtualizacao(n=>n+1);
  }
  async function cancelar(campanhaId:string) {
    setCancelando(true);
    setErro("");
    try {
      const {data,error}=await chama("oricse_crm_campanha_cancelar_lotes",{p_campanha:campanhaId});
      if(error||!data?.[0]?.cancelada)throw new Error();
      setCancelarId(null);
      setAtualizacao(n=>n+1);
    } catch {setErro("Não foi possível cancelar. Atualize a lista e confira.");}
    finally {setCancelando(false);}
  }
  async function abrir(id: string) {
    setAbrindo(true);
    setErro("");
    try {
      const {data,error}=await rascunhos().select("id,assunto,mensagem,assinatura,anexos,horario_desejado,publico").eq("id",id).single();
      if(error||!data)throw new Error();
      const arquivos=data.anexos as ArquivoCampanhaPersistido[];
      const assinaturaImagens=arquivos.filter(a=>a.inline).map(({nome,tipo,base64})=>({nome,tipo,base64}));
      const imagensMensagem=arquivos.flatMap(a=>a.imagemCorpo?[{...a,imagemCorpo:a.imagemCorpo}]:[]);
      const anexos=arquivos.filter(a=>!a.inline&&!a.imagemCorpo).map(a=>
        new File([decodificarArquivoCampanha(a.base64,maxAnexos)],a.nome,{type:a.tipo}));
      setChaveEditor(n=>n+1);setPainel("montar");setCanal("email");alterarPublico(data.publico??null);
      setAberto({id,dados:{assunto:data.assunto,mensagem:data.mensagem,assinatura:data.assinatura,assinaturaImagens,imagensMensagem,anexos,agendadoPara:data.horario_desejado}});
    } catch {setErro("Não foi possível abrir o rascunho.");}
    finally {setAbrindo(false);}
  }
  async function excluir(id: string) {
    setRemovendo(true);
    setErro("");
    try {
      const {data,error}=await rascunhos().delete().eq("id",id).select("id").single();
      if(error||data?.id!==id) throw new Error();
      setRemover(null);
      if(aberto?.id===id){setAberto(null);setChaveEditor(n=>n+1);}
      setAtualizacao(n=>n+1);
    } catch {setErro("Não foi possível excluir o rascunho.");}
    finally {setRemovendo(false);}
  }
  return <section className="grid gap-4" aria-label={consulta?"Consultar campanha":"Criar campanha"}>
    <header className="rounded-[1.5rem] border bg-card px-5 py-5 shadow-sm sm:px-6">
      <p className="text-[11px] font-black uppercase tracking-[0.22em] text-primary">Estúdio comercial</p>
      <h3 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">{consulta?"Consultar campanha":"Criar campanha"}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{consulta?"Veja os envios, as respostas e os descadastros de cada campanha.":"Escolha o público, escreva a mensagem e revise antes de confirmar."}</p>
      {!consulta&&<nav className="mt-4 flex flex-wrap gap-1.5" aria-label="Telas de campanha">
        {([{id:"montar",label:"Montar campanha",Icone:UsersRound},{id:"rascunhos",label:"Rascunhos",Icone:FileText}] as const).map(({id,label,Icone})=>
          <button key={id} type="button" aria-current={id===painel?"page":undefined} onClick={()=>setPainel(id)}
            className={"inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-bold "+(id===painel?"bg-primary/10 text-primary":"text-muted-foreground hover:bg-muted")}><Icone size={16} aria-hidden="true"/>{label}</button>)}
      </nav>}
    </header>
    {!consulta && painel==="montar" && <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-2" aria-label="Canal da campanha">
        {([{id:"email",titulo:"E-mail",texto:"Programe e acompanhe o envio individual",Icone:Mail},{id:"whatsapp",titulo:"WhatsApp",texto:"Prepare as mensagens e envie por lá",Icone:MessageCircle}] as const).map(({id,titulo,texto,Icone})=>
          <button key={id} type="button" aria-pressed={canal===id} onClick={()=>escolherCanal(id)}
            className={"flex min-h-16 items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm "+(canal===id?"border-primary/70 ring-2 ring-primary/15":"hover:border-primary/50")}>
            <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Icone size={19} aria-hidden="true"/></span>
            <span><span className="block font-black">{titulo}</span><span className="block text-xs text-muted-foreground">{texto}</span></span>
          </button>)}
      </div>
      <ol className="grid grid-cols-3 gap-1.5 rounded-xl border bg-card p-1.5 text-xs font-bold sm:text-sm" aria-label="Etapas">
        {["Público","Mensagem","Revisão"].map((titulo,i)=><li key={titulo} className={"rounded-lg px-2 py-2 text-center "+((mensagemLiberada?1:0)===i?"bg-primary/10 text-primary":"text-muted-foreground")}>
          {i===0&&mensagemLiberada?<Check className="mr-1 inline" size={13} aria-hidden="true"/>:i+1+". "}{titulo}</li>)}
      </ol>
      {!mensagemLiberada && <>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Públicos rápidos</span>
          <button type="button" className="rounded-full border bg-card px-3 py-1.5 hover:border-primary" onClick={()=>alterarPublico({modo:"segmento",assinatura:"ativa"})}>Assinantes ativos</button>
          <button type="button" className="rounded-full border bg-card px-3 py-1.5 hover:border-primary" onClick={()=>alterarPublico({modo:"segmento",assinatura:"cancelada"})}>Ex-assinantes</button>
          <button type="button" className="rounded-full border bg-card px-3 py-1.5 hover:border-primary" onClick={()=>alterarPublico({modo:"segmento",resposta:"sem_resposta"})}>Sem resposta por e-mail</button>
        </div>
        <CrmPublicoCampanha canal={canal} valor={publico} onChange={alterarPublico} onConsultar={consultarPublico} aConsultar={consultaPublico} previa={previaPublico} erro={erroPublico} />
        <button type="button" disabled={!total||total>(canal==="whatsapp"?100_000:2500)||!!erroPublico||consultaPublico} onClick={()=>setMensagemLiberada(true)}
          className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground disabled:opacity-45">
          Continuar com {total.toLocaleString("pt-BR")} {total===1?"contato":"contatos"} <ArrowRight size={17} aria-hidden="true"/>
        </button>
      </>}
      {mensagemLiberada && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
        <span className="font-bold">{total.toLocaleString("pt-BR")} {total===1?"contato conferido":"contatos conferidos"}</span>
        <button type="button" className="inline-flex items-center gap-1 font-bold text-primary" onClick={()=>{setMensagemLiberada(false);revisaoFinal.current=null;}}><ArrowLeft size={15} aria-hidden="true"/> Alterar público</button>
      </div>}
      {canal==="email" && <p className="rounded-xl border bg-card px-4 py-3 text-sm">
        <strong>De:</strong> {REMETENTE_CAMPANHAS_ORICSE} · Até 2.500 destinatários por campanha no Sender gratuito, em lotes de até 500, com 500 por hora e 1.500 em 24 horas. Envios das 8h às 21h de Brasília, com imagens e sem arquivos anexos. Um código de acompanhamento será acrescentado ao assunto para identificar as respostas no Gmail.
        {total>2500 && <span className="mt-1 block text-destructive">O Sender gratuito aceita até 2.500 destinatários por campanha.</span>}
        {!carregando && !senderPronto && <span className="mt-1 block text-destructive">{pendenciasSender.join(" ")||"O Sender ainda não está pronto para campanhas."}</span>}
      </p>}
      <div hidden={!mensagemLiberada || canal!=="email"}>
        <CrmCampanhaEditor key={chaveEditor} abrirDireto rascunhoInicial={aberto?.dados} totalElegiveis={total} permitirArquivos={false} permitirImagens
          onSalvarRascunho={async d=>{await salvar(d)}} onImportarAssinatura={importarAssinatura} onPrepararRevisao={prepararRevisao}
          onAgendar={agendar} podeAgendar={senderPronto && total<=2500 && !carregando && mensagemLiberada} />
      </div>
      {mensagemLiberada && canal==="whatsapp" && <CrmCampanhaWhatsApp chavePublico={JSON.stringify(publico)}
        totalElegiveis={total} resolverPagina={resolverWhatsApp} marcarComoEnviado={registrarWhatsApp}
        onSalvarCampanha={salvarCampanhaWhatsApp} />}
    </div>}
    {abrindo && <AdminProgress label="Abrindo rascunho…" />}
    {carregando && <AdminProgress label={consulta?"Carregando campanhas…":"Carregando rascunhos e contatos autorizados…"} />}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    {consulta && <div className="grid gap-3 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Campanhas ativas · WhatsApp</h4>
        <button type="button" disabled={carregando} className="text-sm font-semibold underline" onClick={()=>setAtualizacao(n=>n+1)}>Atualizar lista</button>
      </div>
      {!carregando && !campanhasWhatsApp.length && <p className="text-sm text-muted-foreground">Nenhuma campanha de WhatsApp salva.</p>}
      {campanhasWhatsApp.map(c=><div key={c.id} className="grid gap-2 rounded-xl border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>{c.titulo}</strong>
          <span>{c.estado==="ativa"?"Ativa":c.estado==="concluida"?"Concluída":"Encerrada"} · {exibirHorario(c.criado_em)}</span></div>
        <progress className="h-2 w-full" max={Math.max(1,c.total)} value={c.enviados} aria-label={"Progresso de " + c.titulo} />
        <p>{c.enviados.toLocaleString("pt-BR")} enviados de {c.total.toLocaleString("pt-BR")} · {(c.total-c.enviados).toLocaleString("pt-BR")} pendentes</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="font-semibold text-primary underline" onClick={()=>setWhatsappAberto(v=>v===c.id?null:c.id)}>{whatsappAberto===c.id?"Fechar contatos":c.estado==="ativa"?"Continuar envios":"Ver contatos"}</button>
          {c.estado==="ativa" && (encerrandoWhatsApp===c.id
            ? <><span>Encerrar os envios pendentes?</span><button type="button" className="text-destructive underline" onClick={()=>void encerrarWhatsApp(c.id)}>Confirmar</button><button type="button" onClick={()=>setEncerrandoWhatsApp(null)}>Voltar</button></>
            : <button type="button" className="text-destructive underline" onClick={()=>setEncerrandoWhatsApp(c.id)}>Encerrar campanha</button>)}
        </div>
        {whatsappAberto===c.id && <CrmCampanhaWhatsApp key={c.id} chavePublico={c.id} campanhaSalva campanhaAtiva={c.estado==="ativa"} mensagemInicial={c.mensagem}
          totalElegiveis={c.total} resolverPagina={params=>paginaWhatsAppSalva(c.id,params)}
          marcarComoEnviado={id=>marcarWhatsAppSalvo(c.id,id)} />}
      </div>)}
    </div>}
    {consulta && <div className="grid gap-2 rounded-2xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">Histórico e agendamentos</h4>
        <button type="button" disabled={carregando} className="text-sm font-semibold underline" onClick={()=>setAtualizacao(n=>n+1)}>Atualizar lista</button>
      </div>
      {cancelando && <AdminProgress label="Cancelando campanha…" />}
      {!carregando && !campanhas.length && <p className="text-sm text-muted-foreground">Nenhuma campanha para consultar.</p>}
      {campanhas.map(c=>{
        const processados=c.total-c.pendentes;
        return <div key={c.campanha_id} className="grid gap-2 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <strong className="break-all">{c.assunto}</strong>
            <span>{rotulosCampanha[c.estado]??"Em revisão"} · {c.provedor==="sender"?"Sender":"Gmail"} · {exibirHorario(c.horario)}</span>
          </div>
          <progress className="h-2 w-full" max={Math.max(1,c.total)} value={Math.max(0,processados)} aria-label="Progresso da campanha" />
          <p>{c.enviados} enviados de {c.total}{c.pendentes>0 ? ` · ${c.pendentes} pendentes` : ""}{c.incertos>0 ? ` · ${c.incertos} sem confirmação` : ""}
            {c.recusados>0 ? ` · ${c.recusados} recusados` : ""}{c.excluidos>0 ? ` · ${c.excluidos} excluídos` : ""}{c.cancelados>0 ? ` · ${c.cancelados} cancelados` : ""}
            {c.marcacao_falhou>0 ? ` · ${c.marcacao_falhou} com marcador pendente` : ""}</p>
          <button type="button" aria-expanded={detalhes===c.campanha_id}
            className="justify-self-start rounded-lg border px-3 py-2 font-semibold"
            onClick={()=>setDetalhes(d=>d===c.campanha_id?null:c.campanha_id)}>
            {detalhes===c.campanha_id?"Fechar destinatários":"Ver destinatários"}</button>
          {espelhos[c.campanha_id]==="espelhado" && <p className="text-muted-foreground">No Google Calendário</p>}
          {espelhos[c.campanha_id]==="falhou" && <p className="text-destructive">Não foi possível atualizar o Google Calendário.</p>}
          {c.provedor==="sender" && ["incerta","falhou"].includes(c.sender_estado??"") && <p className="text-destructive">O Sender não confirmou este envio. Confira a campanha no Sender antes de qualquer nova tentativa.</p>}
          {c.provedor!=="sender" && c.bloqueio_global && <p className="text-destructive">A fila está pausada. Confira os envios sem confirmação antes de retomar.</p>}
          {["agendada","pausada"].includes(c.estado) && (cancelarId===c.campanha_id
            ? <div className="flex flex-wrap items-center gap-3"><span>Os e-mails já enviados não podem ser recolhidos.</span>
              <button type="button" disabled={cancelando} className="text-destructive underline" onClick={()=>void cancelar(c.campanha_id)}>Confirmar cancelamento</button>
              <button type="button" disabled={cancelando} onClick={()=>setCancelarId(null)}>Voltar</button></div>
            : <button type="button" className="justify-self-start text-destructive underline" onClick={()=>setCancelarId(c.campanha_id)}>Cancelar campanha</button>)}
          {detalhes===c.campanha_id && <CrmCampanhaDestinatarios key={c.campanha_id} id={c.campanha_id} enviados={c.enviados} provedor={c.provedor??"gmail"} />}
        </div>;
      })}
    </div>}
    {!consulta && painel==="rascunhos" && <div className="grid gap-2 rounded-2xl border bg-card p-4">
      <h4 className="font-semibold">Últimos rascunhos</h4>
      {!linhas.length && !carregando && <p className="text-sm text-muted-foreground">Nenhum rascunho por aqui ainda.</p>}
      <button type="button" className="justify-self-start text-sm font-bold text-primary" onClick={()=>{setAberto(null);alterarPublico(null);setChaveEditor(n=>n+1);setPainel("montar");}}>Nova campanha</button>
      {linhas.map(l=><div key={l.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button type="button" className="break-all text-left font-medium underline underline-offset-2" disabled={abrindo} onClick={()=>void abrir(l.id)}>{l.assunto}</button>
        {remover===l.id ? <span className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border px-3 py-2" onClick={()=>setRemover(null)} disabled={removendo}>Cancelar</button>
          <button type="button" className="rounded-lg border px-3 py-2 text-destructive" onClick={()=>void excluir(l.id)} disabled={removendo}>Confirmar exclusão</button>
        </span> : <button type="button" className="rounded-lg border px-3 py-2" onClick={()=>setRemover(l.id)}>Excluir rascunho</button>}
      </div>)}
    </div>}
  </section>;
}
