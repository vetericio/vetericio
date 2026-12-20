import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const entry = process.env.ORICSE_PGLITE_ENTRY;
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const a = uuid(1), b = uuid(2), user = uuid(3);

test("pendências do Início: RBAC por destino, clínica ativa, datas locais e somente contagens", { skip: !entry }, async () => {
  const { PGlite } = await import(entry);
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema oricse_private;
      create function auth.uid() returns uuid language sql stable as $$
        select case current_setting('app.perfil', true) when 'sem_login' then null else '${user}'::uuid end
      $$;
      create function public.oricse_clinica_ativa_obter() returns uuid language sql stable as $$
        select nullif(current_setting('app.clinica', true),'')::uuid
      $$;
      create function public.oricse_usuario_pode_permissao(uuid,text) returns boolean language sql stable as $$
        select case current_setting('app.perfil',true)
          when 'recepcao' then $2 in ('recepcao.agenda','caixa.comandas','crm.visualizar')
          when 'vet' then $2 = 'consultorio.atendimentos'
          when 'gestor_crm' then $2 = 'crm.gerenciar'
          when 'financeiro' then $2 = 'caixa.financeiro.gerenciar'
          else false end
      $$;
      create table public.clinicas(id uuid primary key, status text, excluido_em timestamptz);
      create table public.oricse_agendas_online(clinica_id uuid, timezone text);
      create table public.oricse_fila_espera(id uuid, clinica_id uuid, chamado_em timestamptz, status text);
      create table oricse_private.fila_jornada_eventos(clinica_id uuid, item_id uuid, ordem int, chamado_em timestamptz, evento text);
      create table public.oricse_portal_comandas(clinica_id uuid, atendimento_registro_id uuid,
        orcamento_portal_id uuid, aberta_em timestamptz, status text, saldo numeric);
      create table public.oricse_animais(id uuid, clinica_id uuid, tutor_id uuid);
      create table public.tutores(id uuid, clinica_id uuid);
      create table public.oricse_crm_retornos(clinica_id uuid, animal_id uuid, tutor_id uuid, status text, data_prevista date);
      insert into public.clinicas values ('${a}','ativa',null), ('${b}','ativa',null);
      insert into public.oricse_agendas_online values ('${a}', 'America/Manaus'), ('${a}', 'America/Manaus'), ('${b}', 'Invalido/Falso');
      create temporary table periodos as select
        (now() at time zone 'America/Manaus')::date as dia,
        (now() at time zone 'America/Manaus')::date::timestamp at time zone 'America/Manaus' as inicio,
        ((now() at time zone 'America/Manaus')::date+1)::timestamp at time zone 'America/Manaus' as fim;
      insert into public.oricse_fila_espera select '${uuid(10)}','${a}',inicio,'Chamado' from periodos; -- inclui
      insert into public.oricse_fila_espera select '${uuid(11)}','${a}',inicio-interval '1 sec','Chamado' from periodos;
      insert into public.oricse_fila_espera select '${uuid(12)}','${a}',inicio,'Chamado' from periodos; -- atribuído
      insert into public.oricse_fila_espera select '${uuid(13)}','${a}',inicio,'Chamado' from periodos; -- encerrado
      insert into public.oricse_fila_espera select '${uuid(14)}','${a}',inicio,'Aguardando' from periodos; -- voltou
      insert into public.oricse_fila_espera select '${uuid(15)}','${a}',fim,'Chamado' from periodos; -- amanhã
      insert into public.oricse_fila_espera select '${uuid(16)}','${a}',inicio,'Chamado' from periodos; -- nova chamada
      insert into public.oricse_fila_espera select '${uuid(17)}','${b}',inicio,'Chamado' from periodos;
      insert into oricse_private.fila_jornada_eventos select '${a}', '${uuid(12)}',1,inicio,'alterado' from periodos;
      insert into oricse_private.fila_jornada_eventos select '${a}', '${uuid(13)}',2,inicio,'encerrado' from periodos;
      insert into oricse_private.fila_jornada_eventos select '${a}', '${uuid(14)}',1,inicio,'voltou' from periodos;
      insert into oricse_private.fila_jornada_eventos select '${a}', '${uuid(16)}',1,inicio-interval '1 sec','alterado' from periodos;

      insert into public.oricse_portal_comandas select '${a}', '${uuid(20)}',null,inicio,'Aberta',45 from periodos;
      insert into public.oricse_portal_comandas select '${a}', null,null,inicio,'Aberta',45 from periodos; -- avulsa
      insert into public.oricse_portal_comandas select '${a}', null,'${uuid(22)}',inicio,'Aberta',45 from periodos; -- orçamento
      insert into public.oricse_portal_comandas select '${a}', '${uuid(23)}',null,inicio,'Finalizada',0 from periodos;
      insert into public.oricse_portal_comandas select '${a}', '${uuid(24)}',null,inicio,'Cancelada',45 from periodos;
      insert into public.oricse_portal_comandas select '${a}', '${uuid(25)}',null,inicio,'Aberta',0 from periodos;
      insert into public.oricse_portal_comandas select '${a}', '${uuid(26)}',null,inicio-interval '1 sec','Aberta',45 from periodos;
      insert into public.oricse_portal_comandas select '${b}', '${uuid(27)}',null,inicio,'Aberta',45 from periodos;
      insert into public.oricse_animais values ('${uuid(30)}','${a}','${uuid(31)}'), ('${uuid(32)}','${b}','${uuid(33)}');
      insert into public.tutores values ('${uuid(31)}','${a}'), ('${uuid(33)}','${b}');
      insert into public.oricse_crm_retornos select '${a}', '${uuid(30)}','${uuid(31)}','a_confirmar',dia from periodos;
      insert into public.oricse_crm_retornos select '${a}', '${uuid(30)}','${uuid(31)}',status,dia
        from periodos cross join unnest(array['confirmado','contatado','reagendar','realizado','cancelado']) status;
      insert into public.oricse_crm_retornos select '${a}', '${uuid(30)}','${uuid(31)}','a_confirmar',dia+1 from periodos;
      insert into public.oricse_crm_retornos select '${a}', '${uuid(30)}','${uuid(33)}','a_confirmar',dia from periodos; -- vínculo incoerente
      insert into public.oricse_crm_retornos select '${b}', '${uuid(32)}','${uuid(33)}','a_confirmar',dia from periodos;
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261220170300_oricse_pendencias_hoje.sql", import.meta.url), "utf8"));
    await db.exec(`set role authenticated; set app.clinica='${a}'; set app.perfil='recepcao'`);
    const consultar = async (id = a) => (
      await db.query("select public.oricse_inicio_pendencias_hoje($1) as resumo", [id])
    ).rows[0].resumo;
    const resumo = await consultar();
    const { fila, comandas, retornos } = resumo;
    assert.deepEqual({ fila, comandas, retornos }, { fila:2, comandas:1, retornos:1 });
    assert.deepEqual(Object.keys(resumo).sort(), ["comandas","dia","fila","fim","inicio","retornos"]);
    assert.match(new Date(resumo.inicio).toISOString(), /T04:00:00\.000Z$/);
    await assert.rejects(consultar(b), { code:"42501" });
    await db.exec("set app.perfil='vet'");
    assert.deepEqual(await consultar(), {...resumo, comandas:null, retornos:null});
    await db.exec("set app.perfil='gestor_crm'");
    assert.deepEqual(await consultar(), {...resumo, fila:null, comandas:null});
    for (const perfil of ["financeiro", "sem_permissao"]) {
      await db.exec(`set app.perfil='${perfil}'`);
      assert.deepEqual(await consultar(), {...resumo, fila:null, comandas:null, retornos:null});
    }
    await assert.rejects(db.exec("select * from public.oricse_crm_retornos"), { code:"42501" });
    await db.exec(`set app.perfil='recepcao'; set app.clinica='${b}'`);
    const outro = await consultar(b);
    assert.match(new Date(outro.inicio).toISOString(), /T03:00:00\.000Z$/);
    assert.equal(outro.fila, 1);
    await db.exec("set app.perfil='sem_login'");
    await assert.rejects(consultar(b), { code:"42501" });
    await db.exec("reset role; set role anon; set app.perfil='recepcao'");
    await assert.rejects(consultar(b), { code:"42501" });
    await db.exec("reset role; set role service_role");
    await assert.rejects(consultar(b), { code:"42501" });
    await db.exec(`reset role; update public.clinicas set status='bloqueada' where id='${b}'; set role authenticated`);
    await assert.rejects(consultar(b), { code:"42501" });
  } finally {
    await db.close();
  }
});
