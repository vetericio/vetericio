const form=document.querySelector("[data-ferramenta]");
const caixa=document.querySelector("#preferencias-medicao");
const abrir=document.querySelector("#abrir-preferencias");
const msg=document.querySelector("#estado-medicao");
const permitir=document.querySelector("#permitir-medicao");
const recusar=document.querySelector("#recusar-medicao");
const endpoint="/api/public/calculadora/acessos";
let escolha="pendente",abertura=null,emAlteracao=false,pronto=false;
const pagina=document.body.dataset.pagina;
let ativo=0,ultimo=performance.now(),interacao=ultimo,visivel=!document.hidden;

async function enviar(acao,segundos=0) {
  if(!pagina)return null;
  try {
    const resp=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",
      keepalive:true,body:JSON.stringify({pagina,acao,abertura,segundos})});
    if(!resp.ok||resp.status===204)return null;
    return await resp.json();
  }catch{return null;}
}
function texto() {
  permitir.hidden=escolha==="aceita"||escolha==="desativada";
  recusar.hidden=false;
  permitir.textContent="Permitir medição";
  recusar.textContent=escolha==="aceita"?"Retirar permissão":escolha==="desativada"?"Apagar histórico anterior":"Não permitir";
  msg.textContent=escolha==="aceita"?"Medição detalhada permitida neste navegador."
    :escolha==="recusada"?"Medição detalhada recusada."
    :escolha==="desativada"?"Medição desativada pela preferência do navegador.":"A medição detalhada é opcional.";
}
abrir?.addEventListener("click",()=>{
  if(!pronto){
    msg.textContent="A medição não está disponível agora.";
    permitir.hidden=true;recusar.hidden=true;
  }
  caixa.hidden=!caixa.hidden;abrir.setAttribute("aria-expanded",String(!caixa.hidden));
});
function mudar(acao) {
  return async ()=>{
    if(!pronto||emAlteracao)return;
    emAlteracao=true;permitir.disabled=true;recusar.disabled=true;ativo=0;
    const r=await enviar(acao);
    if(r && ["aceita","recusada","desativada"].includes(r.preferencia)){
      escolha=r.preferencia;abertura=r.abertura||null;ultimo=performance.now();interacao=ultimo;texto();
    }else{
      msg.textContent="Não consegui salvar a escolha. Tente novamente."; 
      if(acao==="recusar")abertura=null; // Interrompe na tela enquanto a retirada ainda não foi confirmada.
    }
    permitir.disabled=false;recusar.disabled=false;emAlteracao=false;
  };
}
permitir?.addEventListener("click",mudar("aceitar"));
recusar?.addEventListener("click",mudar("recusar"));
async function iniciar(){
  const r=await enviar("abrir");
  if(!r)return;
  escolha=r.preferencia;abertura=r.abertura||null;pronto=true;ultimo=performance.now();interacao=ultimo;texto();
  if(escolha==="pendente"){caixa.hidden=false;abrir.setAttribute("aria-expanded","true");}
}
function medir() {
  const agora=performance.now();
  if(escolha==="aceita"&&abertura&&visivel&&!emAlteracao&&agora-interacao<60000)ativo+=Math.min(30,(agora-ultimo)/1000);
  ultimo=agora;
}
function pulso() {
  medir();
  const s=Math.min(30,Math.floor(ativo));
  if(s<1||!abertura)return;
  ativo-=s;void enviar("pulso",s);
}
document.addEventListener("visibilitychange",()=>{medir();visivel=!document.hidden;if(!visivel)pulso();});
window.addEventListener("pagehide",pulso);
for(const tipo of ["pointerdown","keydown","scroll"])window.addEventListener(tipo,()=>{medir();interacao=performance.now();},{passive:true});
setInterval(pulso,15000);
form?.addEventListener("vitrine-acao",e=>{
  if(abertura&&!emAlteracao&&["calcular","limpar"].includes(e.detail)) void enviar(e.detail);
});
document.querySelector("[data-acao-conhecer]")?.addEventListener("click",()=>{if(abertura&&!emAlteracao)void enviar("conhecer");});
void iniciar();
