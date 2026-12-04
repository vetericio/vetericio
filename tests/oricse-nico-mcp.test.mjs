import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const id = n => "10000000-0000-4000-8000-" + String(n).padStart(12,"0");
test("pedido e resposta são privados, vinculados e idempotentes", async () => {
  const {PGlite}=await import(process.env.ORICSE_TEST_PGLITE_MODULE ?? "@electric-sql/pglite");
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema oricse_private;
      create table auth.users(id uuid primary key);
      create table public.app_users(user_id uuid primary key,role text);
      create function auth.uid() returns uuid stable language sql as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function public.oricse_is_platform_admin() returns boolean stable language sql security definer as
        $$select exists(select 1 from public.app_users where user_id=auth.uid() and role='admin')$$;
      insert into auth.users values ('${id(1)}'),('${id(2)}'),('${id(3)}');
      insert into public.app_users values ('${id(1)}','admin'),('${id(2)}','admin'),('${id(3)}','user');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261204013000_oricse_nico_pesquisas.sql",import.meta.url),"utf8"));
    await db.query("insert into oricse_private.nico_pesquisa_conexoes(id,titular,expira_em) values ($1,$2,now()+interval '1 day'),($3,$4,now()+interval '1 day')",[id(11),id(1),id(12),id(2)]);
    async function sessao(role,user="") {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
      await db.exec("set role "+role);
    }
    async function chama(funcao,args){return (await db.query("select public."+funcao+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as r",args)).rows[0].r;}
    const pedido="Pesquisa de satisfação com a agenda";
    const resposta={titulo:"Pesquisa fictícia",descricao:"",perguntas:[{tipo:"curto",titulo:"O que melhorar?",obrigatoria:false}]};
    await sessao("anon");
    await assert.rejects(()=>chama("oricse_nico_pesquisa_criar",[id(21),pedido]),/permission denied/);
    await sessao("authenticated",id(3));
    await assert.rejects(()=>chama("oricse_nico_pesquisa_criar",[id(21),pedido]),/Somente/);
    await sessao("authenticated",id(1));
    assert.equal(await chama("oricse_nico_pesquisa_criar",[id(21),pedido]),id(21));
    assert.equal(await chama("oricse_nico_pesquisa_criar",[id(21),pedido]),id(21));
    await assert.rejects(()=>chama("oricse_nico_pesquisa_criar",[id(21),pedido+" mudou"]),/inválido/);
    assert.equal((await chama("oricse_nico_pesquisa_status",[id(21)])).estado,"aguardando");
    await assert.rejects(()=>chama("oricse_nico_pesquisa_ler",[id(11),id(21)]),/permission denied/);
    await sessao("authenticated",id(2));
    assert.equal(await chama("oricse_nico_pesquisa_status",[id(21)]),null);
    await sessao("service_role");

    const [codigo,pkce,access,refresh,a2,r2]="abcdef".split("").map(x=>x.repeat(43));
    for(const titular of [id(3),id(42)])assert.equal(await chama("oricse_nico_oauth_consentir",[titular,codigo,pkce]),false);
    assert.equal(await chama("oricse_nico_oauth_consentir",[id(1),codigo,pkce]),true);
    assert.equal(await chama("oricse_nico_oauth_emitir",[codigo,"x".repeat(43),access,refresh,"authorization_code"]),false);
    assert.equal(await chama("oricse_nico_oauth_emitir",[codigo,pkce,access,refresh,"authorization_code"]),true);
    assert.equal(await chama("oricse_nico_oauth_emitir",[codigo,pkce,a2,r2,"authorization_code"]),false);
    assert.equal(await chama("oricse_nico_oauth_identidade",[refresh]),null);
    assert.equal(await chama("oricse_nico_oauth_identidade",[access]),id(11));
    assert.equal(await chama("oricse_nico_oauth_emitir",[refresh,"",a2,r2,"refresh_token"]),true);
    assert.equal(await chama("oricse_nico_oauth_emitir",[refresh,"",access,refresh,"refresh_token"]),false);
    assert.equal(await chama("oricse_nico_oauth_identidade",[a2]),id(11));
    const url="https://chatgpt.com/mcp-events/ficticio", outro="https://chatgpt.com/mcp-events/outro-endereco";
    const expira=new Date(Date.now()+60000).toISOString();
    assert.equal(await chama("oricse_nico_assinar",[id(11),id(31),url,"cifrado",expira]),true);
    assert.equal(await chama("oricse_nico_assinar",[id(11),id(32),outro,"cifrado",expira]),false);
    assert.equal((await chama("oricse_nico_assinatura_ativa",[id(1)])).conexao,id(11));
    assert.equal(await chama("oricse_nico_assinatura_ativa",[id(2)]),null);
    assert.equal(await chama("oricse_nico_desassinar",[id(11),outro]),true);
    assert.equal((await chama("oricse_nico_assinatura_ativa",[id(1)])).conexao,id(11));
    assert.equal(await chama("oricse_nico_desassinar",[id(11),url]),true);
    assert.equal(await chama("oricse_nico_assinatura_ativa",[id(1)]),null);
    assert.equal(await chama("oricse_nico_pesquisa_ler",[id(12),id(21)]),null);
    assert.equal((await chama("oricse_nico_pesquisa_ler",[id(11),id(21)])).pedido,pedido);
    assert.equal(await chama("oricse_nico_pesquisa_retorno",[id(12),id(21),JSON.stringify(resposta)]),false);
    await assert.rejects(()=>chama("oricse_nico_pesquisa_retorno",[id(11),id(21),JSON.stringify({...resposta,estado:"publicada"})]),/inválido/);
    assert.equal(await chama("oricse_nico_pesquisa_retorno",[id(11),id(21),JSON.stringify(resposta)]),true);
    assert.equal(await chama("oricse_nico_pesquisa_retorno",[id(11),id(21),JSON.stringify(resposta)]),true);
    assert.equal(await chama("oricse_nico_pesquisa_retorno",[id(11),id(21),JSON.stringify({...resposta,titulo:"Outro"})]),false);
    assert.equal(await chama("oricse_nico_pesquisa_ler",[id(11),id(21)]),null);
    await sessao("authenticated",id(1));
    assert.deepEqual((await chama("oricse_nico_pesquisa_status",[id(21)])).rascunho,resposta);
    await db.exec("reset role; update oricse_private.nico_pesquisa_conexoes set revogada_em=now() where id='"+id(11)+"'");
    await sessao("authenticated",id(1));
    assert.equal(await chama("oricse_nico_pesquisa_status",[id(21)]),null);
    await assert.rejects(()=>chama("oricse_nico_pesquisa_criar",[id(22),pedido]),/Conecte/);
  }finally{await db.close();}
});
