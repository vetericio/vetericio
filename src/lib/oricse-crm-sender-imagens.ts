import {decodificarArquivoCampanha,nomeArquivoSeguro,tamanhoBase64,tipoArquivoCampanhaConfere,type ArquivoCampanhaPersistido} from "./oricse-crm-campanha-arquivos.ts";
import {exibirHtmlMensagem,exibirTextoMensagem,imagemCorpoId,lerMensagem,referenciasMensagem} from "./oricse-crm-mensagem.ts";

export const ROTA_IMAGEM_CAMPANHA_SENDER="/api/comercial/sender-imagem";
const origem="https://oricse.com.br";
const idValido=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const tipos=/^image\/(png|jpeg|gif|webp)$/;
const encoder=new TextEncoder();
const contexto="oricse:sender-imagem:v1";
const esc=(s:string)=>s.replace(/[&<>"'{}]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;","{":"&#123;","}":"&#125;"}[c]!));
const b64=(bs:Uint8Array)=>btoa(String.fromCharCode(...bs)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"="),c=>c.charCodeAt(0));
const maxImagem=2_500_000;
const maxTotal=5_000_000;

type CampanhaImagem={id:string;mensagem:string;assinatura:string;anexos:unknown};
export function arquivoImagemSender(a:unknown):a is ArquivoCampanhaPersistido{
  if(!a||typeof a!=="object"||Array.isArray(a))return false;
  const f=a as ArquivoCampanhaPersistido;
  return typeof f.nome==="string"&&nomeArquivoSeguro(f.nome)&&typeof f.tipo==="string"&&tipos.test(f.tipo)
    &&typeof f.base64==="string"&&tamanhoBase64(f.base64)>0&&tamanhoBase64(f.base64)<=maxImagem
    &&((f.inline===true&&f.imagemCorpo===undefined)||(f.inline===undefined&&typeof f.imagemCorpo==="string"&&imagemCorpoId.test(f.imagemCorpo)));
}
export function lerImagemSender(a:unknown){
  if(!arquivoImagemSender(a))return null;
  try{
    const dados=decodificarArquivoCampanha(a.base64,maxImagem);
    return tipoArquivoCampanhaConfere(a.tipo,dados)?{tipo:a.tipo,dados}:null;
  }catch{return null;}
}
async function chaveAssinatura(s:string){
  if(!/^[A-Za-z0-9_-]{43}$/.test(s))throw new Error("Chave de imagem indisponível.");
  const mat=await crypto.subtle.importKey("raw",unb64(s),"HKDF",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:encoder.encode(origem),info:encoder.encode(contexto)},
    mat,{name:"HMAC",hash:"SHA-256",length:256},false,["sign","verify"]);
}
const canon=(id:string,i:number)=>encoder.encode(contexto+":"+id+":"+i);
export async function montarHtmlCampanhaSender(c:CampanhaImagem, segredo:string|null){
  if(!idValido.test(c.id)||!Array.isArray(c.anexos)||c.anexos.length>11||c.mensagem.length>50_000||c.assinatura.length>4_000)
    throw new Error("Mensagem Sender inválida.");
  const nos=lerMensagem(c.mensagem);
  if(!(nos?exibirTextoMensagem(nos):c.mensagem).trim())throw new Error("Mensagem vazia.");
  const espera=nos?referenciasMensagem(nos):new Set<string>();
  const imagens=new Map<string,{src:string;alt:string}>();
  const assinatura:string[]=[];
  let total=0;
  const chave=c.anexos.length&&segredo?await chaveAssinatura(segredo):null;
  for(const [i,a] of c.anexos.entries()){
    if(!chave||!arquivoImagemSender(a)||!lerImagemSender(a))throw new Error("A imagem não pode ser incluída.");
    if((total+=tamanhoBase64(a.base64))>maxTotal)throw new Error("Imagens excedem o limite.");
    const sig=b64(new Uint8Array(await crypto.subtle.sign("HMAC",chave,canon(c.id,i))));
    const src=origem+ROTA_IMAGEM_CAMPANHA_SENDER+"?c="+c.id+"&i="+i+"&s="+sig;
    if(a.imagemCorpo){
      if(!espera.delete(a.imagemCorpo))throw new Error("Imagem sem posição.");
      imagens.set(a.imagemCorpo,{src,alt:a.nome});
    }else{
      assinatura.push('<div><img src="'+esc(src)+'" alt="'+esc(a.nome)+'" style="max-width:100%;height:auto"></div>');
    }
  }
  if(espera.size||assinatura.length>3)throw new Error("Confira as imagens da campanha.");
  const texto=(s:string)=>esc(s).replace(/\r\n?|\n/g,"<br>");
  const corpo=nos?exibirHtmlMensagem(nos,id=>imagens.get(id)):texto(c.mensagem);
  return '<div style="font-family:Arial,sans-serif">'+corpo+'</div>'
    +(c.assinatura.trim()?'<div style="font-family:Arial,sans-serif;margin-top:16px">'+texto(c.assinatura)+'</div>':'')
    +assinatura.join("")+'<p><a href="{{unsubscribe_link}}">{{unsubscribe_text}}</a></p>';
}
export async function validarPedidoImagemSender(url:URL, segredo:string|null){
  const c=url.searchParams.get("c")??"", i=url.searchParams.get("i")??"", s=url.searchParams.get("s")??"";
  if(!segredo||url.origin!==origem||url.pathname!==ROTA_IMAGEM_CAMPANHA_SENDER||[...url.searchParams].length!==3||
     !idValido.test(c)||! /^(?:[0-9]|10)$/.test(i)||!/^[A-Za-z0-9_-]{43}$/.test(s))return null;
  try{
    const sig=unb64(s);
    if(b64(sig)!==s||!(await crypto.subtle.verify("HMAC",await chaveAssinatura(segredo),sig,canon(c,+i))))return null;
    return {id:c,indice:+i};
  }catch{return null;}
}
