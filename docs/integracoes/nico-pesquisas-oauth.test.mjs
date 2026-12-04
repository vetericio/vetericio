import test from "node:test";
import assert from "node:assert/strict";
import {NICO_ISSUER,NICO_RESOURCE,NICO_SCOPE,hashNico,retornoNico,tokenOpacoNico,trocarCodigoNico,validarSolicitacaoNico} from "./nico-pesquisas-oauth.ts";

const client_id="https://chatgpt.com/oauth/client.json";
const redirect_uri="https://chatgpt.com/connector_platform_oauth_redirect";
const verifier="a".repeat(43);
const state="estado-ficticio-seguro";
const basico={client_id,redirect_uri,resource:NICO_RESOURCE};

test("só abre autorização para ChatGPT, destino cadastrado e escopo de rascunho",async()=>{
 const code_challenge=await hashNico(verifier);
 const query={...basico,state,code_challenge,code_challenge_method:"S256",scope:NICO_SCOPE,response_type:"code"};
 assert.deepEqual(validarSolicitacaoNico(new URLSearchParams(query)),{state,challenge:code_challenge});
 for(const alteracao of [{client_id:"https://nao-oficial.test/oauth/client.json"},{redirect_uri:redirect_uri+"/outro"},{resource:"https://oricse.com.br"},{code_challenge_method:"plain"},{scope:"admin"},{state:""}]){
   assert.throws(()=>validarSolicitacaoNico(new URLSearchParams({...query,...alteracao})));
 }
 const repetido=new URLSearchParams(query);repetido.append("redirect_uri",redirect_uri);
 assert.throws(()=>validarSolicitacaoNico(repetido));
 const r=new URL(retornoNico(tokenOpacoNico(),state));
 assert.equal(r.origin+r.pathname,redirect_uri);
 assert.equal(r.searchParams.get("iss"),NICO_ISSUER);
});

test("só troca com PKCE correto, sem reusar código nem gravar token em claro",async()=>{
 const code=tokenOpacoNico(), challenge=await hashNico(verifier), codigoHash=await hashNico(code);
 const base={...basico,grant_type:"authorization_code",code,code_verifier:verifier};
 let recebido;
 const consumir=async d=>{
   if(recebido||d.codigoHash!==codigoHash||d.challenge!==challenge||d.escopo!==NICO_SCOPE) return false;
   recebido=d;return true;
 };
 await assert.rejects(()=>trocarCodigoNico(new URLSearchParams({...base,code_verifier:"b".repeat(43)}),consumir));
 const token=await trocarCodigoNico(new URLSearchParams(base),consumir);
 assert.notEqual(recebido.tokenHash,token.access_token);
 assert.equal(recebido.tokenHash,await hashNico(token.access_token));
 assert.equal(token.expires_in,900);
 await assert.rejects(()=>trocarCodigoNico(new URLSearchParams(base),consumir));
});
