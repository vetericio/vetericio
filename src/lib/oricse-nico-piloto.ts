import {novaPergunta, type Pesquisa, type PerguntaPesquisa} from "./oricse-pesquisas-ui.ts";

export type TelaNicoPesquisa="lista"|"editor"|"previa"|"respostas";
export type ObjetivoNico="satisfacao"|"prioridade"|"facilidade";
export const CONTEXTO_NICO_PESQUISAS:Record<TelaNicoPesquisa,{rotulo:string;dica:string}>={
  lista:{rotulo:"Lista de pesquisas",dica:"Aqui você pode montar um formulário novo ou abrir um rascunho que já salvou."},
  editor:{rotulo:"Editor de perguntas",dica:"Deixe cada pergunta com um assunto só. Use a prévia para conferir antes de publicar."},
  previa:{rotulo:"Prévia da pesquisa",dica:"Você pode preencher esta prévia à vontade. Ela não guarda respostas nem envia convites."},
  respostas:{rotulo:"Respostas da pesquisa",dica:"Veja as respostas no módulo. Este painel não lê nem resume os dados dos assinantes."},
};
export const OBJETIVOS_NICO:ReadonlyArray<{id:ObjetivoNico;rotulo:string}>= [
  {id:"satisfacao",rotulo:"Medir satisfação"},
  {id:"prioridade",rotulo:"Priorizar melhorias"},
  {id:"facilidade",rotulo:"Entender dificuldades"},
];

export function montarPesquisaGuiada(assunto:string,objetivo:ObjetivoNico,quantidade:3|5):Pesquisa{
  const tema=assunto.trim().replace(/\s+/g," ");
  if(tema.length<3||tema.length>90||!OBJETIVOS_NICO.some(x=>x.id===objetivo)||![3,5].includes(quantidade))throw new Error("Revise o assunto da pesquisa.");
  const escala=(titulo:string):PerguntaPesquisa=>({...novaPergunta(),tipo:"escala",titulo,obrigatoria:true,min:0,max:10});
  const texto=(titulo:string):PerguntaPesquisa=>({...novaPergunta(),tipo:"paragrafo",titulo});
  const escolha=(titulo:string,opcoes:string[]):PerguntaPesquisa=>({...novaPergunta(),tipo:"unica",titulo,opcoes});
  let titulo="";
  let perguntas:PerguntaPesquisa[]=[];
  switch(objetivo){
    case "satisfacao":
      titulo="Satisfação com "+tema;
      perguntas=[
        escala(`De 0 a 10, como você avalia sua experiência com ${tema}?`),
        texto("O que funcionou bem na sua última experiência?"),
        texto("O que você mudaria primeiro?"),
        escolha("Com que frequência você usa esse recurso?",["Todos os dias","Toda semana","Raramente","Ainda não usei"]),
        texto("Tem algo que não perguntamos e que você gostaria de contar?"),
      ];break;
    case "prioridade":
      titulo="Prioridades de melhoria: "+tema;
      perguntas=[
        escolha("Qual tipo de melhoria faria mais diferença na sua rotina?",["Facilidade de uso","Desempenho","Organização das informações","Recursos novos","Outra"]),
        texto("Em qual situação essa melhoria ajudaria?"),
        escala("De 0 a 10, qual é a prioridade dessa melhoria para você?"),
        escolha("Com que frequência você precisa contornar o problema hoje?",["Sempre","Com frequência","Às vezes","Nunca","Não se aplica"]),
        texto("Como você saberia que essa melhoria resolveu o problema?"),
      ];break;
    case "facilidade":
      titulo="Facilidade de uso: "+tema;
      perguntas=[
        escala(`De 0 a 10, qual foi a facilidade de usar ${tema} na última vez?`),
        texto("Em qual etapa você teve dificuldade, se teve alguma?"),
        escolha("Você conseguiu concluir o que precisava?",["Sim, sem ajuda","Sim, com ajuda","Concluí só uma parte","Não consegui","Ainda não usei"]),
        texto("O que você esperava encontrar nessa etapa?"),
        texto("O que deixaria esse fluxo mais simples?"),
      ];break;
  }
  return {id:"",estado:"rascunho",titulo,descricao:`Queremos entender sua experiência com ${tema}. Não inclua dados pessoais, de responsáveis pelos animais ou de pacientes.`,perguntas:perguntas.slice(0,quantidade)};
}

export function dicaDeRevisao(pesquisa:Pesquisa){
  const obrigatorias=pesquisa.perguntas.filter(p=>p.obrigatoria).length;
  if(!pesquisa.perguntas.length)return "Adicione pelo menos uma pergunta antes de revisar.";
  if(pesquisa.perguntas.length>10)return "O formulário está longo. Confira se dá para retirar perguntas que não mudariam sua decisão.";
  if(obrigatorias>2&&obrigatorias===pesquisa.perguntas.length)return "Todas as perguntas estão obrigatórias. Deixe opcionais as que puderem ficar sem resposta.";
  if(pesquisa.perguntas.some(p=>p.tipo==="anexo"))return "Confira se o anexo é mesmo necessário e evite pedir arquivos com dados pessoais.";
  return "Leia a prévia como se fosse um assinante. Confirme se dá para entender cada pergunta sem explicações extras.";
}

export function esclarecerPesquisa(pergunta:string,tela:TelaNicoPesquisa):string{
  const texto=pergunta.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if(/(?:analisa|resum[aeo]|interpret|quem respondeu)/.test(texto)&&/respond|respost/.test(texto))return "Este piloto não lê respostas dos assinantes. Você pode consultá-las na aba Respostas de uma pesquisa publicada.";
  if(/anex|arquivo|upload|pdf|imagem/.test(texto))return "No editor, escolha Anexar arquivos no campo Tipo de pergunta. Se aparecer Verificar e habilitar anexos, faça essa verificação antes de publicar.";
  if(/quem (?:recebe|responde)|publico|destinat|assinant/.test(texto))return "O convite no app vai para um responsável por clínica com assinatura ativa. Antes de confirmar, o editor mostra a estimativa de destinatários.";
  if(/whats|email|e-mail/.test(texto))return "A publicação coloca o convite na Caixa de mensagens do app. O link pode ser compartilhado manualmente. Este painel não dispara e-mail nem WhatsApp.";
  if(/public|envi|dispar|distrib/.test(texto))return "Salve o rascunho, confira a prévia e clique em Publicar na Caixa de mensagens. Confira o público estimado antes de confirmar. O Nico não publica por você.";
  if(/previ|visual|test|simula/.test(texto))return "Na pesquisa, clique em Visualizar. É uma prévia: as respostas que você testar lá não serão gravadas.";
  if(/salv|rascunho/.test(texto)&&!/cri|mont|ger/.test(texto))return "No editor, clique em Salvar rascunho. O formulário fica salvo no Admin, sem aparecer para os assinantes.";
  if(/respost|respond|resultad/.test(texto))return "Abra uma pesquisa publicada e clique em Respostas para consultar o que chegou.";
  if(/cria|monta|gerar|pergunt|formular|modelo/.test(texto))return "Escreva o assunto em Montar um rascunho e escolha o que quer descobrir. Depois clique em Montar sugestão e, se gostar, abra no editor.";
  if(/ajuda|onde estou|qual tela/.test(texto))return CONTEXTO_NICO_PESQUISAS[tela].dica;
  return "Ainda não consigo responder essa pergunta no modo guiado. Tente perguntar sobre criar, salvar, visualizar, publicar, anexar arquivos ou ver respostas.";
}
