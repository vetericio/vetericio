const clinic = {clinica_id:"clinica-ficticia-a",clinica_slug:"clinica-qa-ficticia",clinica_nome:"Clínica Fictícia QA",clinica_logo_url:null};
const tutor = {...clinic,tutor_id:"tutor-ficticio-a",tutor_nome:"Tutora Fictícia QA",tutor_telefone:null,tutor_email:null,usuario:"qa-tutor"};
const pets=[
 {id:"pet-qa-luna",nome:"Luna QA",especie:"Felina",raca:"SRD",sexo:"Fêmea",nascimento:null,peso_kg:null,foto_url:null},
 {id:"pet-qa-nino",nome:"Nino QA",especie:"Canina",raca:"SRD",sexo:"Macho",nascimento:null,peso_kg:null,foto_url:null},
];
if (new URLSearchParams(location.search).has("umPet")) pets.splice(1);
const listaAgendas = [
 {id:"agenda-ficticia",nome:"Consulta livre QA",responsavel:"Dra. QA",modalidade:"livre",tipo:"Consulta"},
 {id:"agenda-aprovacao",nome:"Aprovação QA",responsavel:"Dr. QA",modalidade:"aprovacao",tipo:"Consulta"},
 {id:"agenda-paga",nome:"Agenda paga QA",responsavel:"Dra. QA",modalidade:"pagamento",tipo:"Consulta",pagamento_valor:55},
];
const slotsChamadas:any[]=[];
const reservasRecebidas:any[]=[];
const pagamentos:any[]=[];
const flag={conflito:false, esgotado:false};
Object.assign(window,{slotsChamadas,reservasRecebidas,pagamentos,flag});
const marks=[
 {id:"agenda-qa-luna",agenda_id:"agenda-ficticia",animal_id:pets[0].id,inicio:"2026-12-23T12:00:00Z",fim:"2026-12-23T12:25:00Z",estado:"confirmado",tipo:"Consulta",observacoes:null},
 {id:"agenda-qa-nino",agenda_id:"agenda-ficticia",animal_id:pets[1]?.id||"outro-tutor",inicio:"2026-12-23T12:30:00Z",fim:"2026-12-23T12:55:00Z",estado:"confirmado",tipo:"Retorno",observacoes:null},
];
export const loadPublicClinicSiteForPortal = async () => null;
export const baixarDocumentoPortal = async () => {throw Error("Sem transmissão de documentos no cenário fictício")};
export const supabase = {
 auth:{
  onAuthStateChange(callback: (evento: string, sessao: object) => void) {
   const t=setTimeout(()=>callback("INITIAL_SESSION",{user:{id:"usuario-tutor-ficticio"}}),0);
   return {data:{subscription:{unsubscribe:()=>clearTimeout(t)}}};
  },
  signOut: async()=>({error:null}),
  getSession: async()=>({data:{session:{access_token:"LOCAL-NÃO-ENVIAR"}}}),
 },
 functions:{invoke: async(nome:string,args:any)=>{
    if(nome==="oricse-portal-pagamentos?action=agenda") pagamentos.push(args.body);
    return {data:null,error:Error("Checkout externo bloqueado no teste")};
 }},
 async rpc(nome:string, params:Record<string,unknown>) {
  if(nome==="oricse_clinica_publica_portal")return {data:[clinic],error:null};
  if(nome==="oricse_portal_meu_contexto")return {data:params.p_slug===clinic.clinica_slug?[tutor]:[],error:null};
  if(nome==="oricse_portal_config_publica")return {data:{exibir_agendamento:true},error:null};
  if(nome==="oricse_portal_extras_publicas")return {data:{opcoes:{}},error:null};
  if(nome==="oricse_portal_agendas")return {data:listaAgendas,error:null};
  if(nome==="oricse_portal_horarios_disponiveis"){
    slotsChamadas.push(params);
    const lista=flag.esgotado?[]:["09:30","10:00","10:30"].map(rotulo=>({
      inicio:params.p_data+"T"+rotulo+":00-03:00", rotulo, fim:params.p_data+"T"+rotulo+":00-03:00",
    })).filter(h=>!marks.some(m=>m.agenda_id===params.p_agenda_id&&m.inicio===h.inicio));
    return {data:lista,error:null};
  }
  if(nome==="oricse_portal_criar_agendamento"){
    reservasRecebidas.push(params);
    await new Promise(r=>setTimeout(r,200));
    if(flag.conflito){flag.conflito=false;flag.esgotado=true;return {data:null,error:{code:"23P01",message:"Ocupado"}};}
    const pet=pets.find(x=>x.id===params.p_animal_id);
    const ag=listaAgendas.find(x=>x.id===params.p_agenda_id);
    if(!pet||!ag||ag.modalidade==="pagamento")return {data:null,error:{message:"Acesso negado"}};
    const estado=ag.modalidade==="livre"?"confirmado":"solicitado";
    const id="novo-"+reservasRecebidas.length;
    marks.push({id,agenda_id:ag.id,animal_id:pet.id,inicio:String(params.p_inicio),fim:String(params.p_inicio),estado,tipo:ag.tipo,observacoes:params.p_observacoes as any});
    return {data:[{agendamento_id:id,estado}],error:null};
  }
  return {data:[],error:null};
 },
 from(nome:string) {
  const filtros = new Map();
  const q = {
   select(){ return this }, eq(k:string,v:unknown){ filtros.set(k,v); return this },
   in(){return this}, order(){return this}, limit(){return this}, maybeSingle(){return this},
   then(resolve: (retorno: unknown)=>unknown){
    if(nome==="oricse_animais"||nome==="oricse_agendamentos_online"){
     if(filtros.get("clinica_id")!==clinic.clinica_id || filtros.get("tutor_id")!==tutor.tutor_id)
       return resolve({data:[], error:Error("Consulta sem escopo do tutor")});
     return resolve({data:nome==="oricse_animais"?pets:marks,error:null});
    }
    return resolve({data:[],count:0,error:null});
   }
  };
  return q;
 }
};
export const supabaseBanco = supabase;
