import {REMETENTE_CAMPANHAS_ORICSE} from "./oricse-crm-remetente";

const bytes=(texto:string)=>new TextEncoder().encode(texto);
const hex=(valor:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(valor),byte=>byte.toString(16).padStart(2,"0")).join("");
export const tokenPublicoValido=(token:string)=>/^[a-f0-9]{64}$/.test(token);
export const gerarTokenDescadastroPublico=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
export const hashTokenDescadastroPublico=async(token:string)=>hex(await crypto.subtle.digest("SHA-256",bytes(token)));
export function normalizarEmailDescadastroPublico(valor:string|null) {
  const email=(valor??"").trim().toLowerCase();
  return email.length<=254 && (email.split("@")[0]?.length??0)<=64 &&
    /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(email) ? email : null;
}
export async function hashOrigemDescadastroPublico(chave:string,ip:string) {
  const key=await crypto.subtle.importKey("raw",bytes(chave),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return hex(await crypto.subtle.sign("HMAC",key,bytes("crm:descadastro:origem:v1:"+ip)));
}
export async function enviarConfirmacaoDescadastroPublico(email:string,token:string,apiToken:string,requisicao:typeof fetch=fetch) {
  if(!tokenPublicoValido(token) || normalizarEmailDescadastroPublico(email)!==email) throw new Error("Pedido inválido.");
  const link="https://oricse.com.br/api/comercial/descadastrar?confirmar="+token;
  const resposta=await requisicao("https://api.sender.net/v2/message/send",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{authorization:"Bearer "+apiToken,"content-type":"application/json",accept:"application/json"},
    body:JSON.stringify({
      from:{email:REMETENTE_CAMPANHAS_ORICSE,name:"Oricse"},
      to:{email},
      subject:"Confirme o descadastro de e-mails do Oricse",
      text:"Para parar de receber e-mails comerciais do Oricse, abra este link e confirme:\n"+link+"\n\nO link vale 30 minutos. Se você não pediu o descadastro, ignore esta mensagem.",
    }),
  });
  if(!resposta.ok) throw new Error("Confirmação de descadastro não aceita pelo provedor.");
  await resposta.body?.cancel().catch(()=>{});
}
