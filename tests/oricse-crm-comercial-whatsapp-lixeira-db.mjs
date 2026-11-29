import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
try {
  // Fixture mínima; a função de autorização reproduz a definição do projeto.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    create table public.app_users(user_id uuid primary key, role text not null);
    insert into public.app_users values
      ('11111111-0000-0000-0000-000000000000','admin'),
      ('22222222-0000-0000-0000-000000000000','rt');
    create function public.oricse_is_platform_admin()
      returns boolean language sql stable security definer set search_path = '' as $$
      select exists (select 1 from public.app_users au where au.user_id = (select auth.uid()) and au.role = 'admin')
    $$;
    revoke all on function public.oricse_is_platform_admin() from public, anon;
    grant execute on function public.oricse_is_platform_admin() to authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261129213000_oricse_crm_comercial.sql", import.meta.url), "utf8"));
  await db.exec("set role anon");
  await assert.rejects(db.query("select * from public.oricse_crm_comercial_contatos"), { code:"42501" });
  await assert.rejects(db.query("select public.oricse_crm_comercial_importar('[]')"), { code:"42501" });
  await db.exec("reset role; set role authenticated; set request.jwt.claim.sub = '11111111-0000-0000-0000-000000000000';");
  const importRows = async (rows) => (await db.query("select public.oricse_crm_comercial_importar($1::jsonb) as n", [JSON.stringify(rows)])).rows[0].n;
  const rows = [{nome:"Clínica Fictícia", cidade:"Belo Horizonte", uf:"mg", email:" TESTE@EXAMPLE.TEST ", whatsapp:"5531999991234"}];
  assert.equal(await importRows(rows), 1);
  assert.equal(await importRows(rows), 0);
  assert.equal(await importRows([{...rows[0], email:"outro@example.test"}]), 0);
  await assert.rejects(importRows([{...rows[0], email:"invalido", whatsapp:"5531999998888"}]), { code:"23514" });
  await assert.rejects(importRows([]), { code:"22023" });
  const old = (await db.query("select status, status_email, nao_contatar, nome, atualizado_em::text as versao from public.oricse_crm_comercial_contatos")).rows[0];
  assert.equal(old.status, "novo");
  assert.equal(old.status_email, "nao_enviado");
  assert.equal(old.nao_contatar, false);
  const changed = (await db.query("update public.oricse_crm_comercial_contatos set status='proposta', status_email='respondido', nao_contatar=true, observacao='Retorno solicitado' where atualizado_em=$1 returning atualizado_em::text as versao", [old.versao])).rows[0];
  assert.notEqual(old.versao, changed.versao);
  const stale = await db.query("update public.oricse_crm_comercial_contatos set status='encerrado' where atualizado_em=$1 returning status",[old.versao]);
  assert.equal(stale.rows.length, 0);
  assert.equal(await importRows(rows), 0);
  const saved = (await db.query("select status, status_email, nao_contatar, observacao from public.oricse_crm_comercial_contatos")).rows;
  assert.deepEqual(saved,[{status:"proposta",status_email:"respondido",nao_contatar:true,observacao:"Retorno solicitado"}]);
  assert.equal(await importRows([{email:"A@example.test"},{email:"b@example.test"}]), 2);
  const novos = (await db.query("select nome, whatsapp from public.oricse_crm_comercial_contatos where status_email = 'nao_enviado' order by email")).rows;
  assert.deepEqual(novos, [{nome:"a@example.test",whatsapp:null},{nome:"b@example.test",whatsapp:null}]);
  await assert.rejects(db.query("update public.oricse_crm_comercial_contatos set status_email='inexistente'"), { code:"23514" });
  // O primeiro contato e suas preferências já existiam antes das novas colunas.
  await db.exec("reset role");
  await db.exec(await readFile(new URL("../supabase/migrations/20261129223000_oricse_crm_comercial_whatsapp_lixeira.sql", import.meta.url), "utf8"));
  await db.exec("set role authenticated; set request.jwt.claim.sub = '11111111-0000-0000-0000-000000000000';");
  const email="teste@example.test";
  const anterior=(await db.query("select status_email, status_whatsapp, nao_contatar, excluido_em from public.oricse_crm_comercial_contatos where email=$1",[email])).rows[0];
  assert.deepEqual(anterior,{status_email:"respondido",status_whatsapp:"nao_enviado",nao_contatar:true,excluido_em:null});
  await assert.rejects(db.query("update public.oricse_crm_comercial_contatos set status_whatsapp='erro' where email=$1",[email]),{code:"23514"});
  await db.query("update public.oricse_crm_comercial_contatos set status_whatsapp='enviado' where email=$1",[email]);
  const alterado=(await db.query("update public.oricse_crm_comercial_contatos set excluido_em='2000-01-01' where email=$1 returning excluido_em::text as e, excluido_por",[email])).rows[0];
  assert.equal(alterado.excluido_por,"11111111-0000-0000-0000-000000000000");
  assert.ok(!alterado.e.startsWith("2000"));
  assert.equal((await db.query("select id from public.oricse_crm_comercial_contatos where email=$1 and excluido_em is null",[email])).rows.length,0);
  assert.equal(await importRows(rows),0);
  const restaurado=(await db.query("update public.oricse_crm_comercial_contatos set excluido_em=null where email=$1 returning excluido_em,excluido_por,status_whatsapp,status_email,nao_contatar",[email])).rows[0];
  assert.deepEqual(restaurado,{excluido_em:null,excluido_por:null,status_whatsapp:"enviado",status_email:"respondido",nao_contatar:true});
  await assert.rejects(db.query("delete from public.oricse_crm_comercial_contatos"), { code:"42501" });
  await db.exec("set request.jwt.claim.sub = '22222222-0000-0000-0000-000000000000';");
  assert.equal((await db.query("select * from public.oricse_crm_comercial_contatos")).rows.length,0);
  assert.equal((await db.query("update public.oricse_crm_comercial_contatos set status_whatsapp='enviado', excluido_em=now() returning id")).rows.length,0);
  await assert.rejects(importRows(rows), { code:"42501" });
  await assert.rejects(db.query("insert into public.oricse_crm_comercial_contatos (nome,cidade,uf,email,whatsapp) values ('Clínica', 'BH','MG','clinica@example.test','5531999999999')"), { code:"42501" });
  console.log("Admin Geral, perfil clínico e anônimo: isolamento, preservação de status, lixeira e restauração verificados no banco local.");
} finally {
  await db.close();
}
