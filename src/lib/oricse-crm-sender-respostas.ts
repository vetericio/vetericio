/** Só metadados de mensagens recebidas; o corpo e os anexos nunca são lidos. */
export type MetadadosRespostaSender = {
  id?: string;
  labelIds?: string[];
  internalDate?: string;
  payload?: { headers?: Array<{ name?: string; value?: string }> };
};

const idGmail = /^[A-Za-z0-9_-]{1,128}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const endereco = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

function cabecalho(m: MetadadosRespostaSender, nome: string) {
  const valores = m.payload?.headers?.filter(h=>h.name?.toLowerCase()===nome.toLowerCase()) ?? [];
  return valores.length===1 ? (valores[0].value??"").trim() : "";
}
function email(valor: string) {
  const limpo=valor.trim();
  const grupo=limpo.match(/^[^<>@,;\r\n]*<([^<>\s]+)>$/);
  const resultado=(grupo?.[1]??limpo).toLowerCase();
  return endereco.test(resultado)?resultado:null;
}

export function identificarRespostaSender(m:MetadadosRespostaSender,caixa:string,alias:string) {
  if(!m.id||!idGmail.test(m.id)||!m.labelIds?.includes("INBOX")||
    m.labelIds.some(l=>["SENT","DRAFT","SPAM","TRASH"].includes(l)))return null;
  const remetente=email(cabecalho(m,"From"));
  const destino=email(cabecalho(m,"To"));
  if(!remetente||!destino||remetente===email(caixa)||remetente===email(alias)||
    (destino!==email(caixa)&&destino!==email(alias)))return null;
  const assunto=cabecalho(m,"Subject");
  if(!/^re:\s/i.test(assunto)||assunto.length>260)return null;
  const base=assunto.replace(/^re:\s*/i,"");
  const trecho=base.match(/\s\[OC:([0-9a-f-]{36})\]$/i);
  if(!trecho||!uuid.test(trecho[1])||!base.slice(0,-trecho[0].length).trim())return null;
  const resposta=cabecalho(m,"In-Reply-To");
  if(!/^<[^<>\s]+@[^<>\s]+>$/.test(resposta)||resposta.length>300)return null;
  const automatico=(m.payload?.headers??[]).some(h=>{
    const nome=h.name?.toLowerCase(),valor=(h.value??"").trim().toLowerCase();
    return nome==="auto-submitted"&&!!valor&&valor!=="no" ||
      nome==="precedence"&&["bulk","junk","list","auto_reply"].includes(valor) ||
      (nome==="x-autoreply"||nome==="x-autorespond") ||
      nome==="return-path"&&valor==="<>" ||
      nome==="content-type"&&valor.startsWith("multipart/report");
  });
  const instante=Number(m.internalDate);
  if(automatico||!Number.isSafeInteger(instante)||instante<=0||instante>Date.now()+60_000)return null;
  return {campanha:trecho[1].toLowerCase(),email:remetente,assunto:base,
    mensagemId:m.id,recebidaEm:new Date(instante).toISOString()};
}
