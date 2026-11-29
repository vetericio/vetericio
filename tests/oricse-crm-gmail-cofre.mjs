import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const db=new PGlite();
try {
 await db.exec("create role anon; create role authenticated; create role service_role bypassrls; alter default privileges in schema public grant all on tables to anon, authenticated, service_role");
 await db.exec(await readFile(new URL("../supabase/migrations/20261129222000_oricse_crm_gmail_cofre.sql",import.meta.url),"utf8"));
 for(const role of ["anon","authenticated"]){
   await db.exec("set role "+role);
   await assert.rejects(db.query("select * from public.oricse_crm_gmail_conexao"),{code:"42501"});
   await assert.rejects(db.query("select * from public.oricse_crm_gmail_desafios"),{code:"42501"});
   await db.exec("reset role");
 }
 await db.exec("set role service_role");
 const h="A".repeat(43), enc="v1."+"a".repeat(50), actor="11111111-0000-4000-8000-000000001111";
 await db.query("insert into public.oricse_crm_gmail_desafios values ($1,$2, now()+interval '10 minutes',$3)",[h,actor,enc]);
 const query="delete from public.oricse_crm_gmail_desafios where hash=$1 returning hash, admin_id";
 assert.deepEqual((await db.query(query,[h])).rows,[{hash:h,admin_id:actor}]);
 assert.equal((await db.query(query,[h])).rows.length,0);
 await assert.rejects(db.query("insert into public.oricse_crm_gmail_conexao (conta,autorizado_por,refresh_cifrado) values ($1,$2,$3)", ["conta@example.test",actor,"valor-nao-cifrado"]), {code:"23514"});
 await db.query("insert into public.oricse_crm_gmail_conexao (conta,autorizado_por,refresh_cifrado) values ($1,$2,$3)", ["conta@example.test",actor,enc]);
 assert.equal((await db.query("select conta from public.oricse_crm_gmail_conexao")).rows[0].conta,"conta@example.test");
 console.log("Cofre local privado, com consumo único e conexão restrita ao serviço.");
 await db.exec("reset role");
 await db.exec(`create schema auth; create function auth.uid() returns uuid language sql as
   'select ''11111111-0000-4000-8000-000000001111''::uuid';
   create function public.oricse_is_platform_admin() returns boolean language sql as 'select true';`);
 await db.exec(await readFile(new URL("../supabase/migrations/20261129213000_oricse_crm_comercial.sql",import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../supabase/migrations/20261129223000_oricse_crm_comercial_whatsapp_lixeira.sql",import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../supabase/migrations/20261129225500_oricse_crm_gmail_status.sql",import.meta.url),"utf8"));
 await db.exec(`insert into public.oricse_crm_comercial_contatos(nome,email,status_email,nao_contatar,excluido_em,excluido_por)
   values ('A','a@example.test','nao_enviado',false,null,null),('B','b@example.test','nao_respondido',false,null,null),
   ('C','c@example.test','respondido',false,null,null),('D','d@example.test','nao_enviado',false,null,null)`);
 await db.exec("update public.oricse_crm_comercial_contatos set nao_contatar = true where nome = 'D'");
 await db.exec(`insert into public.oricse_crm_comercial_contatos(nome,email,excluido_em,excluido_por)
   values ('E','e@example.test',now(),'11111111-0000-4000-8000-000000001111')`);
 const linha=(c,status)=>({email:c+"@example.test",status});
 const call="select public.oricse_crm_gmail_aplicar_status($1::jsonb) as quantidade";
 const lote=JSON.stringify([linha("a","enviado"),linha("b","enviado"),linha("b","respondido"),
   linha("c","enviado"),linha("d","respondido"),linha("e","respondido"),linha("f","respondido")]);
 for(const role of ["anon","authenticated"]){
   await db.exec("set role "+role);
   await assert.rejects(db.query(call,[lote]),{code:"42501"});
   await db.exec("reset role");
 }
 await db.exec("set role service_role");
 assert.equal((await db.query(call,[lote])).rows[0].quantidade,2);
 assert.equal((await db.query(call,[lote])).rows[0].quantidade,0);
 await db.exec("reset role");
 assert.deepEqual((await db.query("select status_email from public.oricse_crm_comercial_contatos order by nome")).rows.map(r=>r.status_email),
  ["enviado","respondido","respondido","nao_enviado","nao_enviado"]);
 console.log("Sincronização restrita ao serviço, idempotente e sem alterar descartados ou bloqueados.");
} finally {await db.close();}
