// Não carrega os arquivos do painel e não acessa o refresh token.
export function documentoConsentimentoNico() {
  const nonce=crypto.randomUUID().replaceAll("-","");
  let projeto="mwrmfcyrdxfxssebgknz";
  try{
    const configurada=import.meta.env["VITE_SUPABASE_URL"] || process.env["SUPABASE_URL"];
    if(configurada){const p=new URL(configurada).hostname.split(".")[0];if(/^[a-z0-9]{10,40}$/i.test(p))projeto=p;}
  }catch{/* Projeto padrão da plataforma. */}
  const key="sb-"+projeto+"-auth-token";
  const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar ORICSE Pesquisas</title>
<style nonce="${nonce}">*{box-sizing:border-box}body{margin:0;background:#faf6f0;color:#3c1925;font:1rem system-ui,sans-serif}main{max-width:34rem;margin:8vh auto;padding:1.5rem;border:1px solid #e8d5cb;border-radius:1rem;background:#fff}h1{font-size:1.4rem}button{padding:.7rem 1rem;border:0;border-radius:.6rem;background:#762138;color:#fff;font:inherit;font-weight:600;cursor:pointer}button:disabled{opacity:.6}a{color:#762138;font-weight:600}@media(max-width:38rem){main{margin:2rem 1rem}}</style></head><body>
<main><h1>Conectar ORICSE Pesquisas ao ChatGPT</h1><p>Esta conexão permite ler seus pedidos e devolver rascunhos. Não acessa prontuários, contatos ou campanhas e não publica pesquisas.</p>
<p id="login"><a href="/login" target="_blank" rel="noopener noreferrer">Entrar como Admin Geral</a> (abre em outra aba). Depois, volte aqui.</p>
<button type="button" id="autorizar">Autorizar conexão</button><p id="status" role="status" aria-live="polite"></p><noscript>Ative o JavaScript para concluir a autorização.</noscript></main>
<script nonce="${nonce}">
const chave=${JSON.stringify(key)};
const botao=document.getElementById("autorizar"), mensagem=document.getElementById("status"), login=document.getElementById("login");
function tokenAtivo(){
 try{ const s=JSON.parse(localStorage.getItem(chave)||"null");
  const token=s?.access_token;
  if(typeof token==="string"&&/^[A-Za-z0-9._-]{20,8192}$/.test(token)) return token;
 }catch{}
 return "";
}
function mostrar(){login.hidden=Boolean(tokenAtivo());}
mostrar();addEventListener("focus",mostrar);addEventListener("storage",mostrar);
botao.onclick=async()=>{
 const token=tokenAtivo();
 if(!token){login.hidden=false;mensagem.textContent="Entre no ORICSE como Admin Geral e volte a esta aba.";return;}
 botao.disabled=true;mensagem.textContent="Autorizando…";
 try{
  const resp=await fetch("/api/integracoes/nico-pesquisas/oauth/consentir",{method:"POST",signal:AbortSignal.timeout(12000),
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
    body:JSON.stringify({params:location.search})});
  if(!resp.ok){
    if(resp.status===401||resp.status===403){login.hidden=false;mensagem.textContent="A sessão não é de Admin Geral ou expirou. Entre novamente e volte a esta aba.";}
    else mensagem.textContent="O pedido de conexão expirou ou não é válido. Volte ao ChatGPT e inicie a conexão novamente.";
    return;
  }
  const u=new URL((await resp.json()).redirect);
  if(u.origin!=="https://chatgpt.com"||u.pathname!=="/connector_platform_oauth_redirect")throw Error();
  location.assign(u.href);
 }catch{mensagem.textContent="Não consegui concluir a conexão. Tente novamente.";}
 finally{botao.disabled=false;}
};
</script></body></html>`;
  return new Response(html,{headers:{
    "Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer",
    "Content-Security-Policy":`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    "X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff",
  }});
}
