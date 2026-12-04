import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { filtrarHistoricoCotaAnimaisDrive } from "../src/lib/cota-animais-drive.ts";

const pglite = await import(process.env.ORICSE_PGLITE_MODULE
  ? pathToFileURL(process.env.ORICSE_PGLITE_MODULE).href : "@electric-sql/pglite").catch(() => null);

test("cota mensal: competência da assinatura e cadastro único compartilhado por PostgreSQL, JSON e Drive", {skip: !pglite}, async (t) => {
  const db = new pglite.PGlite();
  t.after(() => db.close());
  const c = "00000000-0000-4000-8000-000000000101";
  const b = "00000000-0000-4000-8000-000000000102";
  const longa = "00000000-0000-4000-8000-000000000103";
  const a = "00000000-0000-4000-8000-000000000201";
  const j = "00000000-0000-4000-8000-000000000202";
  const livre = "00000000-0000-4000-8000-000000000203";
  await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create table public.clinicas(id uuid primary key,plano text,created_at timestamptz not null);
  create table public.oricse_planos_limites(plano_codigo text primary key,plano_nome text,limite_animais int,atualizado_em timestamptz);
  create table public.oricse_assinaturas(clinica_id uuid, inicio_em date,dia_ancora smallint,dia_primeiro_permanente boolean,ciclo text,proximo_vencimento_em date,ciclos_cobrados integer);
  create table public.oricse_animais(id uuid primary key,clinica_id uuid,created_at timestamptz not null default now());
  create table public.oricse_dados_modulos(clinica_id uuid,chave text,dados jsonb,primary key(clinica_id,chave));
  create function public.oricse_conferir_cota_animais() returns trigger language plpgsql as $$ begin return new; end $$;
  create trigger oricse_limite_animais_por_plano before insert or update of clinica_id on public.oricse_animais for each row execute function public.oricse_conferir_cota_animais();
  create function public.relogio_teste() returns timestamptz language sql as $$ select current_setting('teste.agora')::timestamptz $$;
  select set_config('teste.agora','2026-11-30 10:00:00-03',false);
  insert into public.clinicas values('${c}','solo-2026','2026-08-15 03:00Z'),('${b}','master-2026','2026-08-15 03:00Z');
  insert into public.clinicas values('${longa}','solo-2026','2026-08-15 03:00Z');
  insert into public.oricse_assinaturas values('${c}','2026-08-15',15,false,'mensal','2026-12-15',4),
    ('${longa}','2026-08-15',15,false,'mensal','2026-09-27',1);
  insert into public.oricse_planos_limites values ('solo-2026','Solo',25,now()),('master-2026','Master',null,now()),('profissional-2026','Profissional',1000,now()),('essencial-2026','Essencial',200,now());
  insert into public.oricse_animais values('${a}','${c}','2026-11-15 02:59:59Z');
  insert into public.oricse_animais select gen_random_uuid(),'${c}','2026-11-15 03:00:00Z' from generate_series(1,18);
  insert into public.oricse_dados_modulos values('${c}','estado_sistema',jsonb_build_object('oricse-animais-v1',jsonb_build_array(jsonb_build_object('id','${j}','criadoEm','2026-11-20T14:00:00Z'))::text));
  `);
  const migration=await readFile(new URL("../supabase/migrations/20261130144037_oricse_cota_mensal_animais.sql",import.meta.url),"utf8");
  await db.exec("begin;\n"+migration.replaceAll("clock_timestamp()","public.relogio_teste()").replaceAll("statement_timestamp()","public.relogio_teste()")+"\ncommit;");
  const periodo=async (...args)=>(await db.query("select oricse_cota_privada.periodo($1,$2,$3,$4,$5,$6,$7)::text p",args)).rows[0].p;
  assert.equal(await periodo("2026-11-14","2026-08-15",15,false,"mensal","2026-12-15",4),"[2026-10-15,2026-11-15)");
  assert.equal(await periodo("2026-11-15","2026-08-15",15,false,"mensal","2026-12-15",4),"[2026-11-15,2026-12-15)");
  assert.equal(await periodo("2027-02-28","2027-01-31",31,false,"anual","2028-01-31",1),"[2027-02-28,2027-03-31)");
  assert.equal(await periodo("2026-09-30","2026-08-31",1,true,"mensal","2026-10-01",1),"[2026-08-31,2026-10-01)");
  assert.equal(await periodo("2026-10-01","2026-08-31",1,true,"mensal","2026-10-01",1),"[2026-10-01,2026-11-01)");
  assert.equal(await periodo("2026-09-26","2026-08-15",15,false,"mensal","2026-09-27",1),"[2026-08-15,2026-09-27)");
  assert.equal(await periodo("2026-09-27","2026-08-15",15,false,"mensal","2026-09-27",1),"[2026-09-27,2026-10-15)");
  const cap=(await db.query("select plano_codigo,limite_animais from public.oricse_planos_limites order by plano_codigo")).rows;
  assert.deepEqual(cap.map(x=>x.limite_animais),[200,null,1000,20]);
  const novo=(id,clinica=c)=>db.query("insert into public.oricse_animais values($1,$2,'2000-01-01')",[id,clinica]);
  const legados=(ids)=>db.query("update public.oricse_dados_modulos set dados=jsonb_build_object('oricse-animais-v1',to_jsonb($1::text)) where clinica_id=$2",
    [JSON.stringify(ids.map(id=>({id,criadoEm:"1999-01-01T00:00:00Z",nome:"Editado"}))),c]);
  // SQL + JSON somam 19; uma sincronização do mesmo animal não gasta outra vaga.
  await novo(j);
  await novo(livre);
  await assert.rejects(novo("00000000-0000-4000-8000-000000000204"),/Limite de 20 novos animais por mês/);
  await db.query("insert into public.oricse_animais values($1,$2,'2026-01-01') on conflict(id) do update set created_at=excluded.created_at",[a,c]);
  await legados([j]); // Editar dados antigos continua permitido.
  await assert.rejects(legados([j,"novo-json"]),/Limite de 20/);
  await db.query("delete from public.oricse_animais where id=$1",[livre]);
  await assert.rejects(novo("00000000-0000-4000-8000-000000000205"),/Limite de 20/);
  await novo(livre); // Restauração do mesmo ID não gasta outra vaga.
  // O Drive pode reenviar um PUT de animal antigo sem data, mesmo com cota cheia.
  const driveHistorico={
    clinica_id:c,novos:["drive-antigo","drive-sem-data"],
    existentes:[{id:"drive-antigo",criadoEm:"2026-06-01T10:00:00Z"},{id:"drive-sem-data",criadoEm:""}],
  };
  await db.exec("set role service_role");
  await db.query("select public.oricse_reservar_cota_animais_drive($1)",[JSON.stringify([driveHistorico])]);
  await assert.rejects(db.query("select public.oricse_reservar_cota_animais_drive($1)",[
    JSON.stringify([{clinica_id:c,novos:["drive-antigo","drive-realmente-novo"],existentes:driveHistorico.existentes}]),
  ]),/Limite de 20/);
  await db.exec("reset role");
  const driveAntigos=await db.query("select animal_id, registrado_em::text from oricse_cota_privada.cadastros where clinica_id=$1 and animal_id like 'drive-%' order by animal_id",[c]);
  assert.deepEqual(driveAntigos.rows,[
    {animal_id:"drive-antigo",registrado_em:"2026-06-01 10:00:00+00"},
    {animal_id:"drive-sem-data",registrado_em:"-infinity"},
  ]);
  // Brasília: este minuto ainda está na janela anterior.
  await db.query("select set_config('teste.agora',$1,false)",["2026-12-15T02:59:59Z"]);
  await assert.rejects(novo("00000000-0000-4000-8000-000000000206"),/Limite de 20/);
  await db.query("select set_config('teste.agora',$1,false)",["2026-12-15T03:00:00Z"]);
  await novo("00000000-0000-4000-8000-000000000206");
  const drive={clinica_id:c,novos:["novo-drive","novo-drive"],existentes:[]};
  await db.exec("set role service_role");
  await db.query("select public.oricse_reservar_cota_animais_drive($1)",[JSON.stringify([drive])]);
  await db.query("select public.oricse_reservar_cota_animais_drive($1)",[JSON.stringify([drive])]);
  await db.exec("reset role");
  const driveContado=await db.query("select count(*)::int n from oricse_cota_privada.cadastros where clinica_id=$1 and animal_id='novo-drive'",[c]);
  assert.equal(driveContado.rows[0].n,1);
  const permitido=await db.query("select has_function_privilege('authenticated','public.oricse_reservar_cota_animais_drive(jsonb)','execute') p");
  assert.equal(permitido.rows[0].p,false);
  await db.query("insert into public.oricse_animais select gen_random_uuid(),$1,'2000-01-01' from generate_series(1,21)",[b]);

  // Primeiro vencimento em 27/09: dia 26/09 ainda usa o histórico desde 15/08,
  // inclusive os cadastros que o corte fixo de 35 dias deixava de fora.
  await db.query("select set_config('teste.agora',$1,false)",["2026-09-26T15:00:00Z"]);
  const acessoInicio=await db.query("select has_function_privilege('authenticated','public.oricse_inicio_cota_animais_drive(uuid[])','execute') p");
  assert.equal(acessoInicio.rows[0].p,false);
  await db.exec("set role service_role");
  const inicios=await db.query("select clinica_id,inicio_em::text from public.oricse_inicio_cota_animais_drive($1)",[[longa]]);
  assert.deepEqual(inicios.rows,[{clinica_id:longa,inicio_em:"2026-08-15 03:00:00+00"}]);
  const animaisDrive=Array.from({length:20},(_,i)=>({id:`antigo-${i}`,clinica_id:longa,criadoEm:"2026-08-15T03:00:00Z"}));
  animaisDrive.push({id:"antes-do-ciclo",clinica_id:longa,criadoEm:"2026-08-15T02:59:59Z"},
    {id:"outra-clinica",clinica_id:c,criadoEm:"2026-08-15T03:00:00Z"},
    {id:"editado",clinica_id:longa,criadoEm:""});
  const loteLongo={...inicios.rows[0],novos:["editado","novo"],existentes:filtrarHistoricoCotaAnimaisDrive(
    animaisDrive,longa,["editado","novo"],inicios.rows[0].inicio_em)};
  assert.equal(loteLongo.existentes.length,21);
  assert.equal(loteLongo.existentes.at(-1).id,"editado");
  await assert.rejects(db.query("select public.oricse_reservar_cota_animais_drive($1)",[JSON.stringify([loteLongo])]),
    /Limite de 20/);
  await assert.rejects(db.query("select public.oricse_reservar_cota_animais_drive($1)",[
    JSON.stringify([{...loteLongo,inicio_em:"2026-08-23T03:00:00Z"}]),
  ]),/O período do plano mudou/);
  await db.exec("reset role");
});
