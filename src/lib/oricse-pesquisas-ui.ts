export const TIPOS_PERGUNTA = {
  curto:"Resposta curta", paragrafo:"Parágrafo", unica:"Múltipla escolha",
  multipla:"Caixas de seleção", lista:"Lista suspensa", escala:"Escala linear",
  data:"Data", horario:"Horário", anexo:"Anexar arquivos",
} as const;
export type TipoPergunta=keyof typeof TIPOS_PERGUNTA;
export type PerguntaPesquisa={id:string;tipo:TipoPergunta;titulo:string;obrigatoria:boolean;opcoes?:string[];min?:number;max?:number};
export type RespostaPesquisa=string|number|string[];
export type RespostasPesquisa=Record<string,RespostaPesquisa>;
export type AnexoPesquisa={id:string;pergunta_id:string;nome:string;mime:string;tamanho:number};
export type Pesquisa={id:string;titulo:string;descricao:string|null;estado:"rascunho"|"publicada";perguntas:PerguntaPesquisa[];publicada_em?:string|null;atualizada_em?:string;total_destinatarios?:number;total_respostas?:number;respondida_em?:string|null;respostas?:RespostasPesquisa|null;clinica_id?:string;anexos?:AnexoPesquisa[]};
export type LinhaResposta={clinica_nome:string;respostas:RespostasPesquisa;respondida_em:string;anexos?:AnexoPesquisa[]};
export const temOpcoes=(tipo:TipoPergunta)=>["unica","multipla","lista"].includes(tipo);
export const novaPergunta=():PerguntaPesquisa=>({id:crypto.randomUUID(),tipo:"curto",titulo:"",obrigatoria:false});
export function mudarTipo(p:PerguntaPesquisa,tipo:TipoPergunta):PerguntaPesquisa {
  const base={id:p.id,titulo:p.titulo,obrigatoria:p.obrigatoria,tipo};
  if(temOpcoes(tipo))return {...base,opcoes:temOpcoes(p.tipo)?p.opcoes??["",""]:["",""]};
  if(tipo==="escala")return {...base,min:1,max:5};
  return base;
}
export function limparPerguntas(perguntas:PerguntaPesquisa[]) {
  return perguntas.map(p=>({
    id:p.id,tipo:p.tipo,titulo:p.titulo.trim(),obrigatoria:p.obrigatoria,
    ...(temOpcoes(p.tipo)?{opcoes:p.opcoes?.map(x=>x.trim()).filter(Boolean)??[]}:{}),
    ...(p.tipo==="escala"?{min:p.min??1,max:p.max??5}:{}),
  }));
}
export function validarPerguntas(perguntas:PerguntaPesquisa[]) {
  if(!perguntas.length)return "Adicione pelo menos uma pergunta.";
  for(const [i,p] of limparPerguntas(perguntas).entries()){
    if(!p.titulo)return `Escreva o enunciado da pergunta ${i+1}.`;
    if(temOpcoes(p.tipo)&&((p.opcoes?.length??0)<2||new Set(p.opcoes).size!==p.opcoes?.length))
      return `Inclua pelo menos duas opções diferentes na pergunta ${i+1}.`;
    if(p.tipo==="escala"&&(!Number.isInteger(p.min)||!Number.isInteger(p.max)||p.min!<0||p.min!>1||p.max!<2||p.max!>10))
      return `A escala da pergunta ${i+1} deve começar em 0 ou 1 e terminar entre 2 e 10.`;
  }
  return null;
}
export function faltaObrigatoria(perguntas:PerguntaPesquisa[],respostas:RespostasPesquisa) {
  return perguntas.find(p=>{
    const v=respostas[p.id];
    return p.obrigatoria&&(v===undefined||v===""||(typeof v==="string"&&!v.trim())||(Array.isArray(v)&&!v.length));
  });
}
export function resultadoLegivel(valor:RespostaPesquisa|undefined,anexos:AnexoPesquisa[]=[]) {
  if(Array.isArray(valor))return valor.map(x=>anexos.find(a=>a.id===x)?.nome??x).join(", ");
  if(valor===undefined||valor==="")return "Sem resposta";
  return String(valor);
}

export function modeloFeedbackOricse():Pesquisa {
  return {
    id:"",estado:"rascunho",titulo:"Como está sua experiência com o ORICSE?",
    descricao:"Conte o que funciona bem e o que podemos melhorar. Não inclua dados pessoais, de responsáveis pelos animais ou de pacientes.",
    perguntas:[
      {...novaPergunta(),titulo:"De 0 a 10, que nota você dá para sua experiência com o ORICSE?",tipo:"escala",min:0,max:10,obrigatoria:true},
      {...novaPergunta(),titulo:"Quais áreas você mais usa?",tipo:"multipla",opcoes:["Agenda e recepção","Consultório e prontuários","Portal do Responsável pelo Animal","Financeiro e estoque","Banho e tosa ou hotelzinho","Ainda estou conhecendo"]},
      {...novaPergunta(),titulo:"O que mais facilita a rotina da sua equipe?",tipo:"paragrafo"},
      {...novaPergunta(),titulo:"Se pudesse melhorar uma coisa no sistema, qual seria?",tipo:"paragrafo"},
    ],
  };
}
