import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const modulePath=process.env.ORICSE_TEST_PGLITE_MODULE;
const migration=new URL("../supabase/migrations/20261204011000_oricse_pesquisas.sql",import.meta.url);
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const [admin,owner,rt,outro,trial,outroOwner,bloqueado,clinicA,clinicB,clinicTrial,clinicBloqueada,questionA,questionB,questionC,questionD,questionE]=
  [1,2,3,4,5,6,7,101,102,103,104,201,202,203,204,205].map(id);

test("pesquisas: publicação, isolamento, elegibilidade, anexos e resposta única", {
  skip: !modulePath && "Defina ORICSE_TEST_PGLITE_MODULE para o caminho do módulo PGlite isolado.",
}, async()=>{
  const {PGlite}=await import(pathToFileURL(modulePath).href);
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; grant usage on schema auth to authenticated,service_role,anon;
      create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb);
      create function auth.uid() returns uuid stable language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.clinicas(id uuid primary key,nome text,status text,excluido_em timestamptz);
      create table public.clinica_usuarios(clinica_id uuid,user_id uuid,ativo boolean,papel text,created_at timestamptz default now(),primary key(clinica_id,user_id));
      create table public.oricse_assinaturas(clinica_id uuid,status text,bloqueado_em timestamptz);
      create table public.app_users(user_id uuid,role text);
      create table public.oricse_config(chave text primary key,valor jsonb);
      create function public.oricse_is_platform_admin() returns boolean language sql stable security definer set search_path='' as
        $$select exists(select 1 from public.app_users a where a.user_id=auth.uid() and a.role='admin')$$;
      insert into auth.users(id) values ('${admin}'),('${owner}'),('${rt}'),('${outro}'),('${trial}'),('${outroOwner}'),('${bloqueado}');
      insert into public.app_users values ('${admin}','admin');
      insert into public.clinicas(id,nome,status) values ('${clinicA}','Clínica A','ativa'),('${clinicB}','Clínica B','ativa'),('${clinicTrial}','Clínica teste','ativa'),('${clinicBloqueada}','Clínica bloqueada','ativa');
      insert into public.oricse_assinaturas values ('${clinicA}','ativa',null),('${clinicB}','ativa',null),('${clinicBloqueada}','ativa',now());
      insert into public.clinica_usuarios(clinica_id,user_id,ativo,papel) values
        ('${clinicA}','${owner}',true,'responsavel'),('${clinicA}','${rt}',true,'rt'),('${clinicA}','${outro}',true,'veterinario'),
        ('${clinicB}','${outroOwner}',true,'rt'),('${clinicTrial}','${trial}',true,'responsavel'),
        ('${clinicBloqueada}','${bloqueado}',true,'responsavel');
    `);
    await db.exec(await readFile(migration,"utf8"));
    const session=async(role,uid="")=>{
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
      await db.exec("set role "+role);
    };
    const call=async(sql,params=[])=> (await db.query(sql,params)).rows[0]?.result;
    const save=(p=null)=>call("select public.oricse_pesquisa_salvar($1,'Teste','Descrição',$2) result",[p,JSON.stringify(perguntas)]);
    const publish=(id,confirm,expected)=>call("select public.oricse_pesquisa_publicar($1,$2,$3) result",[id,confirm,expected]);
    const my=(id)=>call("select public.oricse_pesquisas_minhas($1) result",[id]);
    const responde=(form,clinica,a)=>call("select public.oricse_pesquisa_responder($1,$2,$3) result",[form,clinica,JSON.stringify(a)]);
    const perguntas=[
      {id:questionA,tipo:"curto",titulo:"Nome fictício",obrigatoria:true},
      {id:questionB,tipo:"multipla",titulo:"Escolha",obrigatoria:false,opcoes:["um","dois"]},
      {id:questionC,tipo:"data",titulo:"Data",obrigatoria:false},
      {id:questionD,tipo:"escala",titulo:"Nota",obrigatoria:true,min:0,max:10},
      {id:questionE,tipo:"anexo",titulo:"Arquivo",obrigatoria:false},
    ];
    await session("authenticated",admin);
    const form=await save();
    assert.equal(typeof form,"string");
    assert.equal(await call("select public.oricse_pesquisa_anexos_habilitados() result"),false);
    assert.equal(await call("select public.oricse_pesquisa_publico_total() result"),2);
    await assert.rejects(()=>publish(form,false,2),/Confirme/);
    await assert.rejects(()=>publish(form,true,2),/área privada/);
    await assert.rejects(()=>call("select public.oricse_pesquisa_salvar(null,'x','',$1)",[JSON.stringify([perguntas[1],perguntas[1]])]),/Revise/);

    await db.exec("reset role; insert into public.oricse_config values ('pesquisas_anexos_privados_v1','{\"ativo\":true}');");
    await session("authenticated",admin);
    await assert.rejects(()=>publish(form,true,1),/número de destinatários mudou/);
    assert.equal(await publish(form,true,2),2);
    assert.equal(await publish(form,true,2),2); // safe retry after a client timeout
    await assert.rejects(()=>save(form),/rascunho/);

    await session("authenticated",owner);
    assert.equal((await my(clinicA)).length,1);
    assert.deepEqual(await my(clinicB),[]);
    await assert.rejects(()=>call("select public.oricse_pesquisas_admin_listar() result"),/restrito/);
    await assert.rejects(()=>call("select id result from public.oricse_pesquisas"),/permission denied/);
    await assert.rejects(()=>responde(form,clinicB,{[questionA]:"Nome",[questionD]:5}),/indisponível/);
    assert.equal(await call("select public.oricse_pesquisa_pode_enviar_anexo($1,$2,$3) result",[form,clinicA,questionE]),true);
    await assert.rejects(()=>call("select public.oricse_pesquisa_registrar_anexo($1,$2,$3,$4,$5,$6,$7,$8) result",
      [form,clinicA,questionE,owner,"id_ficticio_1","relatorio.pdf","application/pdf",100]),/permission denied/);

    for(const [actor,clinic] of [[rt,clinicA],[outro,clinicA],[trial,clinicTrial],[bloqueado,clinicBloqueada]]) {
      await session("authenticated",actor);
      assert.deepEqual(await my(clinic),[]);
    }

    await session("service_role");
    const register=(clinic,actor,file,question=questionE)=>{
      return call("select public.oricse_pesquisa_registrar_anexo($1,$2,$3,$4,$5,$6,$7,$8) result",
        [form,clinic,question,actor,file,"relatorio.pdf","application/pdf",100]);
    };
    const detail=(attachment,actor)=>{
      return call("select public.oricse_pesquisa_anexo_detalhe($1,$2) result",[attachment,actor]);
    };
    await assert.rejects(()=>register(clinicA,rt,"id_ficticio_1"),/indisponível/);
    await assert.rejects(()=>register(clinicA,owner,"id_ficticio_1",questionA),/indisponível/);
    const arquivoA=await register(clinicA,owner,"id_ficticio_1");
    const arquivoB=await register(clinicB,outroOwner,"id_ficticio_2");
    const arquivoNaoSelecionado=await register(clinicA,owner,"id_ficticio_3");
    await register(clinicA,owner,"id_ficticio_4");
    await assert.rejects(()=>register(clinicA,owner,"id_ficticio_5"),/Limite de anexos/);
    assert.equal(await detail(arquivoA,admin),null); // no admin access before submission
    assert.equal(await detail(arquivoA,outroOwner),null);
    assert.equal((await detail(arquivoA,owner)).drive_id,"id_ficticio_1");

    await session("authenticated",owner);
    const visible=await my(clinicA);
    assert.equal(visible[0].anexos.some(a=>a.id===arquivoA),true);
    assert.equal(visible[0].anexos.every(a=>a.drive_id===undefined),true);
    assert.equal(await call("select public.oricse_pesquisa_pode_enviar_anexo($1,$2,$3) result",[form,clinicA,questionE]),false);
    const answers={[questionA]:"Nome",[questionB]:["um","dois"],[questionC]:"2028-02-29",[questionD]:5,[questionE]:[arquivoA]};
    await assert.rejects(()=>responde(form,clinicA,{...answers,[questionE]:[arquivoB]}),/formato/);
    await assert.rejects(()=>responde(form,clinicA,{...answers,[questionA]:"   "}),/obrigatórias/);
    await assert.rejects(()=>responde(form,clinicA,{...answers,[questionC]:"2027-02-29"}),/formato/);
    await assert.rejects(()=>responde(form,clinicA,{...answers,[questionB]:["dois","dois"]}),/formato/);
    await assert.rejects(()=>responde(form,clinicA,{...answers,[questionD]:11}),/formato/);
    await assert.rejects(()=>responde(form,clinicA,{...answers,[id(987)]:"extra"}),/não existem/);
    const sent=await responde(form,clinicA,answers);
    assert(sent);
    assert.deepEqual(await responde(form,clinicA,answers),sent);
    await assert.rejects(()=>responde(form,clinicA,{...answers,[questionA]:"Outra resposta"}),/já enviou/);
    assert.equal((await my(clinicA))[0].anexos.some(a=>a.id===arquivoA),true);
    assert.equal(await call("select public.oricse_pesquisa_pode_enviar_anexo($1,$2,$3) result",[form,clinicA,questionE]),false);

    await session("service_role");
    assert.equal((await detail(arquivoA,admin)).drive_id,"id_ficticio_1");
    assert.equal(await detail(arquivoB,admin),null);
    assert.equal(await detail(arquivoNaoSelecionado,admin),null);
    await assert.rejects(()=>register(clinicA,owner,"id_ficticio_5"),/indisponível/);

    await session("authenticated",admin);
    const all=await call("select public.oricse_pesquisas_admin_listar() result");
    assert.equal(all[0].total_destinatarios,2);
    assert.equal(all[0].total_respostas,1);
    const reports=await call("select public.oricse_pesquisa_respostas($1) result",[form]);
    assert.equal(reports[0].clinica_nome,"Clínica A");
    assert.deepEqual(reports[0].respostas,answers);
    assert.equal(reports[0].anexos[0].drive_id,undefined);
    await session("anon");
    await assert.rejects(()=>my(clinicA),/permission denied/);
    await assert.rejects(()=>call("select public.oricse_pesquisa_anexo_detalhe($1,$2) result",[arquivoA,admin]),/permission denied/);
  } finally {
    await db.close();
  }
});
