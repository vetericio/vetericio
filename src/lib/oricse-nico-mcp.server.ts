import {supabaseAdmin as admin} from "@/integrations/supabase/client.server";
import {contaDemoAlvorada} from "@/lib/demo-alvorada";
import {lerRascunhoNico} from "./oricse-pesquisas-nico";
import {NICO_ISSUER,NICO_RESOURCE,NICO_SCOPE,hashNico,nicoIssuerMetadata,nicoResourceMetadata,retornoNico,tokenOpacoNico,validarSolicitacaoNico} from "./oricse-nico-oauth.server";

import {callbackNico,catalogoEventosNico,cifrarNico,nomeEventoNico,verificarNico} from "./oricse-nico-eventos.server";

const origem="https://oricse.com.br";
const recurso=new URL(NICO_RESOURCE).pathname;
const oauth=new URL(NICO_ISSUER).pathname;
const metaRecurso="/.well-known/oauth-protected-resource"+recurso;
const metaOAuth="/.well-known/oauth-authorization-server"+oauth;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const seguro=/^[A-Za-z0-9_-]{43}$/;
const json=(body:unknown,status=200,headers:HeadersInit={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer",...headers}});
const apenas=(v: unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);

async function corpo(req:Request,max=40000) {
  if(!req.body) throw Error();
  const reader=req.body.getReader(); let total=0,txt="";
  const d=new TextDecoder("utf-8",{fatal:true});
  try{for(;;){const item=await reader.read();if(item.done)break;total+=item.value.length;
    if(total>max){await reader.cancel().catch(()=>{});throw Error();}
    txt+=d.decode(item.value,{stream:true});
  } return txt+d.decode();} finally{reader.releaseLock();}
}

function sozinho(p:URLSearchParams,key:string) {
  const a=p.getAll(key);return a.length===1?a[0]:"";
}

async function token(req:Request) {
  if(req.method!=="POST"||!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))return json({error:"invalid_request"},400);
  const p=new URLSearchParams(await corpo(req,4000));
  const tipo=sozinho(p,"grant_type");
  if(sozinho(p,"client_id")!=="https://chatgpt.com/oauth/client.json"||sozinho(p,"resource")!==NICO_RESOURCE)
    return json({error:"invalid_request"},400);
  let anterior="",pkce="";
  if(tipo==="authorization_code"){
    anterior=sozinho(p,"code");const verifier=sozinho(p,"code_verifier");
    if(sozinho(p,"redirect_uri")!=="https://chatgpt.com/connector_platform_oauth_redirect"||!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier))
      return json({error:"invalid_request"},400);
    pkce=await hashNico(verifier);
  }else if(tipo==="refresh_token"){anterior=sozinho(p,"refresh_token");}
  else return json({error:"unsupported_grant_type"},400);
  if(!seguro.test(anterior))return json({error:"invalid_grant"},400);
  const acesso=tokenOpacoNico(), refresh=tokenOpacoNico();
  const r=await admin.rpc("oricse_nico_oauth_emitir",{p_anterior:await hashNico(anterior),p_pkce:pkce,p_token:await hashNico(acesso),p_refresh:await hashNico(refresh),p_tipo:tipo});
  return r.data===true?json({access_token:acesso,refresh_token:refresh,token_type:"Bearer",expires_in:900,scope:NICO_SCOPE}):json({error:"invalid_grant"},400);
}

async function consentir(req:Request){
  if(req.headers.get("origin")!==origem||!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"invalid_request"},403);
  const bearer=(req.headers.get("authorization")??"").match(/^Bearer ([A-Za-z0-9._-]{20,8192})$/)?.[1];
  if(!bearer)return json({error:"invalid_token"},401);
  const {data,error}=await admin.auth.getUser(bearer);
  if(error||!data?.user||contaDemoAlvorada(data.user))return json({error:"access_denied"},403);
  const b=JSON.parse(await corpo(req,7000));if(typeof b?.params!=="string")return json({error:"invalid_request"},400);
  const {state,challenge}=validarSolicitacaoNico(new URLSearchParams(b.params));
  const codigo=tokenOpacoNico();
  const r=await admin.rpc("oricse_nico_oauth_consentir",{p_titular:data.user.id,p_codigo:await hashNico(codigo),p_pkce:challenge});
  return r.data===true?json({redirect:retornoNico(codigo,state)}):json({error:"access_denied"},403);
}

const ferramentas=[
  {name:"ler_pedido_pesquisa",description:"Lê um pedido de pesquisa vinculado à conta ORICSE conectada.",inputSchema:{type:"object",properties:{pedido_id:{type:"string",format:"uuid"}},required:["pedido_id"],additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}},
  {name:"devolver_rascunho_pesquisa",description:"Devolve um rascunho editável no ORICSE, sem salvar uma pesquisa nem publicar. Campo rascunho: JSON com titulo, descricao e perguntas.",inputSchema:{type:"object",properties:{pedido_id:{type:"string",format:"uuid"},rascunho:{type:"object",properties:{titulo:{type:"string"},descricao:{type:"string"},perguntas:{type:"array",items:{type:"object"}}},required:["titulo","descricao","perguntas"],additionalProperties:false}},required:["pedido_id","rascunho"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}},
];

async function mcp(req:Request) {
  const desafio={"WWW-Authenticate":`Bearer resource_metadata="${origem+metaRecurso}", scope="${NICO_SCOPE}"`};
  if(req.headers.get("origin")&&!["https://chatgpt.com",origem].includes(req.headers.get("origin")!))return json({error:"forbidden_origin"},403);
  if(req.method!=="POST")return json({error:"method_not_allowed"},405,{Allow:"POST"});
  const segredo=req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if(!segredo)return json({error:"invalid_token"},401,desafio);
  const ident=await admin.rpc("oricse_nico_oauth_identidade",{p_hash:await hashNico(segredo)});
  if(typeof ident.data!=="string"||!uuid.test(ident.data))return json({error:"invalid_token"},401,desafio);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"invalid_request"},415);
  const x=JSON.parse(await corpo(req));const id=typeof x?.id==="string"||typeof x?.id==="number"?x.id:null;
  const ok=(result:unknown)=>json({jsonrpc:"2.0",id,result});
  const erro=(code:number,message:string)=>json({jsonrpc:"2.0",id,error:{code,message}});
  if(x?.jsonrpc!=="2.0"||typeof x.method!=="string")return erro(-32600,"Solicitação inválida");
  if(x.method.startsWith("notifications/")&&id===null)return new Response(null,{status:202});
  switch(x.method){
    case "initialize":{
      const versão=x.params?.protocolVersion;
      return ok({protocolVersion:["2025-03-26","2025-06-18","2025-11-25"].includes(versão)?versão:"2025-11-25",capabilities:{tools:{},events:{}},serverInfo:{name:"ORICSE Pesquisas",version:"0.1.0"}});
    }
    case "ping":return ok({});
    case "events/list":return ok({events:catalogoEventosNico});
    case "events/subscribe":
    case "events/unsubscribe":{
      const p=x.params,d=p?.delivery;
      if(p?.name!==nomeEventoNico||(p.arguments!=null&&(!apenas(p.arguments)||Object.keys(p.arguments).length!==0))
        ||d?.mode!=="webhook"||typeof d.url!=="string")return erro(-32602,"Assinatura inválida.");
      try{
        const url=callbackNico(d.url);
        if(x.method==="events/unsubscribe"){
          const r=await admin.rpc("oricse_nico_desassinar",{p_conexao:ident.data,p_url:url});
          return r.data===true?ok({}):erro(-32015,"Não foi possível desconectar.");
        }
        if(typeof d.secret!=="string")return erro(-32602,"Assinatura inválida.");
        const cap=await admin.rpc("oricse_nico_limitar",{p_conexao:ident.data,p_acao:"assinar"});
        if(cap.data!==true)return erro(-32015,"Aguarde antes de tentar novamente.");
        const raw=(await hashNico(ident.data+":"+url));
        const chave=raw.slice(0,40);
        // O ID estável usa o hash; o armazenamento aceita UUIDs.
        const hex=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(chave)))).map(b=>b.toString(16).padStart(2,"0")).join("");
        const assinatura=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join("-");
        if(!await verificarNico(url,assinatura,d.secret))return erro(-32015,"Falha ao verificar o destino.");
        const expira=new Date(Date.now()+24*3600_000).toISOString();
        const r=await admin.rpc("oricse_nico_assinar",{p_conexao:ident.data,p_id:assinatura,p_url:url,p_cifrado:await cifrarNico(d.secret,assinatura),p_expira:expira});
        return r.data===true?ok({id:assinatura,refreshBefore:expira,cursor:null,truncated:false}):erro(-32015,"Já há uma assinatura neste ORICSE.");
      }catch{return erro(-32015,"Falha ao verificar o destino.");}
    }

    case "tools/list":return ok({tools:ferramentas});
    case "tools/call":{
      const args=x.params?.arguments;
      if(!apenas(args)||typeof args.pedido_id!=="string"||!uuid.test(args.pedido_id))return erro(-32602,"Pedido inválido.");
      const p={p_conexao:ident.data,p_id:args.pedido_id};
      if(x.params?.name==="ler_pedido_pesquisa"){
        const r=await admin.rpc("oricse_nico_pesquisa_ler",p);
        const item=r.data??{estado:"indisponivel"};
        return ok({content:[{type:"text",text:JSON.stringify(item)}],isError:!r.data});
      }
      if(x.params?.name==="devolver_rascunho_pesquisa"){
        try{lerRascunhoNico(JSON.stringify(args.rascunho));}catch{return erro(-32602,"Rascunho inválido.");}
        const r=await admin.rpc("oricse_nico_pesquisa_retorno",{...p,p_rascunho:args.rascunho});
        const entregue=r.data===true;
        return ok({content:[{type:"text",text:entregue?"Rascunho disponível no ORICSE.":"Pedido indisponível."}],isError:!entregue});
      }
      return erro(-32602,"Ferramenta inválida.");
    }
    default:return erro(-32601,"Método indisponível.");
  }
}

export async function respostaNicoMcp(req:Request):Promise<Response|null>{
  const u=new URL(req.url);
  if(![recurso,metaRecurso,metaOAuth,oauth+"/token",oauth+"/consentir"].includes(u.pathname))return null;
  if(u.origin!==origem)return json({error:"not_found"},404);
  try{
    if(u.pathname===metaRecurso||u.pathname===metaOAuth){
      if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
      return json(u.pathname===metaRecurso?nicoResourceMetadata:nicoIssuerMetadata);
    }
    if(u.pathname===recurso)return await mcp(req);
    if(u.pathname===oauth+"/token")return await token(req);
    if(req.method==="POST")return await consentir(req);
    return json({error:"method_not_allowed"},405,{Allow:"POST"});
  }catch{return json({error:"invalid_request"},400);}
}
