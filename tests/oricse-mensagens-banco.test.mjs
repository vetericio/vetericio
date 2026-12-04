import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import test from "node:test";

const pglite = process.env.ORICSE_PGLITE_TEST_MODULE;
const clinicaA = "11111111-0000-4000-8000-000000000001";
const clinicaB = "11111111-0000-4000-8000-000000000002";
const usuarioA = "22222222-0000-4000-8000-000000000001";
const usuarioB = "22222222-0000-4000-8000-000000000002";
const suporte = "22222222-0000-4000-8000-000000000003";
const mesmoTenant = "22222222-0000-4000-8000-000000000004";
const demo = "22222222-0000-4000-8000-000000000005";
const chave = (n) => "33333333-0000-4000-8000-" + String(n).padStart(12, "0");

test("Caixa de mensagens preserva privacidade, idempotência e leitura offline", { skip: !pglite }, async () => {
  const { PGlite } = await import(pathToFileURL(pglite).href);
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role; create schema auth; create schema oricse_private;
      create table auth.users (id uuid primary key,email text,raw_app_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create table public.clinicas (id uuid primary key,nome text,status text,excluido_em timestamptz);
      create table public.app_users (user_id uuid primary key,username text,role text);
      create table public.clinica_usuarios (clinica_id uuid,user_id uuid,ativo boolean);
      create function public.oricse_is_platform_admin() returns boolean language sql stable security definer set search_path='' as $$
        select exists(select 1 from public.app_users a where a.user_id=auth.uid() and a.role='admin')
      $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${usuarioA}','a@example.invalid','{}'),('${usuarioB}','b@example.invalid','{}'),
        ('${suporte}','suporte@example.invalid','{}'),('${mesmoTenant}','outra@example.invalid','{}'),('${demo}','alvorada@vetericio.local','{}');
      insert into public.app_users values ('${usuarioA}','Conta A','user'),('${usuarioB}','Conta B','user'),
        ('${suporte}','Equipe ORICSE','admin'),('${mesmoTenant}','Outra conta A','user'),('${demo}','Alvorada','user');
      insert into public.clinicas values ('${clinicaA}','Clínica A','ativa',null),('${clinicaB}','Clínica B','ativa',null);
      insert into public.clinica_usuarios values ('${clinicaA}','${usuarioA}',true),('${clinicaB}','${usuarioB}',true),
        ('${clinicaA}','${mesmoTenant}',true),('${clinicaA}','${demo}',true);
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261204010000_oricse_caixa_mensagens.sql", import.meta.url), "utf8"));
    async function papel(uid, role = "authenticated") {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid ?? ""]);
      await db.exec("set role " + role);
    }
    const value = async (query, params = []) => (await db.query(query, params)).rows[0]?.valor;
    const abrir = (clinica, alvo = null) => value("select public.oricse_mensagens_abrir($1,$2) as valor", [clinica, alvo]);
    const ler = (conv, admin = false, antes = null) => value("select public.oricse_mensagens_listar($1,$2,$3) as valor", [conv, admin, antes]);
    const enviar = (conv, admin, corpo, n) => value("select public.oricse_mensagens_enviar($1,$2,$3,$4) as valor", [conv, admin, corpo, chave(n)]);
    const naoLidas = (clinica) => value("select public.oricse_mensagens_nao_lidas($1) as valor", [clinica]);
    const marcar = (conv, admin, id) => value("select public.oricse_mensagens_marcar_lida($1,$2,$3) as valor", [conv, admin, id]);
    const todas = () => value("select public.oricse_mensagens_conversas_listar() as valor");

    await papel(null, "anon");
    await assert.rejects(abrir(clinicaA), /permission denied/);
    await papel(demo);
    await assert.rejects(abrir(clinicaA), /indisponível/);
    await papel(usuarioA);
    await assert.rejects(abrir(clinicaB), /indisponível/);
    await assert.rejects(abrir(clinicaA, mesmoTenant), /indisponível/);
    const conversa = await abrir(clinicaA);
    assert.equal(await abrir(clinicaA), conversa);
    await assert.rejects(todas(), /Admin Geral/);
    await assert.rejects(ler(conversa, true), /indisponível/);
    await assert.rejects(db.query("select * from public.oricse_mensagens_itens"), /permission denied/);
    assert.deepEqual(await ler(conversa), []);
    await assert.rejects(enviar(conversa, false, "\n  \t", 4), /até 4.000/);
    const primeira = await enviar(conversa, false, "Olá pelo aplicativo", 1);
    assert.equal(primeira.lado, "usuario");
    assert.equal(primeira.lida, false);
    assert.equal((await enviar(conversa, false, "Olá pelo aplicativo", 1)).id, primeira.id);
    await assert.rejects(enviar(conversa, false, "Texto alterado", 1), /reutilizar/);
    await assert.rejects(enviar(conversa, true, "Tentando fingir ser o ORICSE", 2), /indisponível/);
    await papel(usuarioB);
    await assert.rejects(ler(conversa), /indisponível/);
    await papel(mesmoTenant);
    await assert.rejects(ler(conversa), /indisponível/);

    await papel(suporte);
    assert.equal(await abrir(clinicaA, usuarioA), conversa);
    assert.equal((await todas())[0].nao_lidas, 1);
    const diretoria = await value("select public.oricse_mensagens_destinatarios('Clínica A') as valor");
    assert.deepEqual(diretoria.map((x) => x.usuario_id).sort(), [usuarioA, mesmoTenant].sort());
    await marcar(conversa, true, primeira.id);
    assert.equal((await todas())[0].nao_lidas, 0);
    const resposta = await enviar(conversa, true, "Resposta que fica guardada no banco", 3);
    await papel(usuarioA);
    assert.equal(await naoLidas(clinicaA), 1);
    assert.deepEqual((await ler(conversa)).map((x) => [x.id, x.lida]), [[resposta.id, false], [primeira.id, true]]);
    assert.deepEqual((await ler(conversa, false, resposta.id)).map((x) => x.id), [primeira.id]);
    await marcar(conversa, false, "999");
    assert.equal(await naoLidas(clinicaA), 1);
    await marcar(conversa, false, resposta.id);
    assert.equal(await naoLidas(clinicaA), 0);

    await db.exec("reset role");
    await db.query("update public.clinica_usuarios set ativo=false where user_id=$1", [usuarioA]);
    await papel(usuarioA);
    assert.equal(await naoLidas(clinicaA), 0);
    await assert.rejects(ler(conversa), /indisponível/);
    await assert.rejects(enviar(conversa, false, "Conta removida", 6), /indisponível/);
  } finally {
    await db.close();
  }
});
