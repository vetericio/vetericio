import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { userInfo } from 'node:os';

const port = Number(process.env.ORICSE_TEST_POSTGRES_PORT);
assert.ok(Number.isInteger(port) && port > 1024 && port <= 65535, 'Informe a porta de um Postgres local descartável.');
const db = postgres({ host: '127.0.0.1', port, user: userInfo().username,
  database: 'postgres', ssl: false, max: 4, connect_timeout: 3, onnotice: () => {} });
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const migrations = ['20261201232200_oricse_perfis_equipe_clinica', '20261202115600_oricse_admin_equipe_cota']
  .map((x) => read('supabase/migrations/' + x + '.sql')).join('\n');
const fixture = read('supabase/tests/oricse_perfis_equipe_clinica.sql.fixture').replace('-- MIGRACAO', () => migrations);
const id = (n) => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const c = id(21), rt = id(22), admin = id(23), novo = id(24), inativo = id(25);
const pessoa = { nome_completo: 'Pessoa Fictícia' };
const criarRt = (sql) => sql`select public.oricse_perfis_equipe_gravar(${c},${rt},${novo},'criar','veterinario','rt-novo','rt@example.test',${sql.json(pessoa)})`;
const reativarAdmin = (sql) => sql`select public.oricse_admin_equipe_gravar(${c},${admin},${inativo},null,true,null)`;

async function disputar(primeiro, segundo) {
  let release, ready;
  const liberar = new Promise((resolve) => { release = resolve; });
  const iniciado = new Promise((resolve) => { ready = resolve; });
  const vencedor = db.begin(async (tx) => { await primeiro(tx); ready(); await liberar; });
  await Promise.race([iniciado, vencedor]);
  let aguardava = true;
  const perdedor = Promise.resolve(segundo(db)).then(
    () => { aguardava = false; return 'gravou'; },
    (error) => { aguardava = false; return error.code; },
  );
  let bloqueioObservado = false;
  try {
    const timeout = Date.now() + 1500;
    while (Date.now() < timeout && aguardava) {
      const [{ esperando }] = await db`select exists (
        select 1 from pg_stat_activity
        where pid<>pg_backend_pid() and wait_event_type='Lock'
          and (query like 'select public.oricse_admin_equipe_gravar%' or query like 'select public.oricse_perfis_equipe_gravar%')
      ) as esperando`;
      if (esperando) { bloqueioObservado = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  } finally {
    release();
  }
  await vencedor;
  const erroPerdedor = await perdedor;
  assert.equal(bloqueioObservado, true, 'A segunda operação deve aguardar a clínica.');
  assert.equal(erroPerdedor, '23514', 'A segunda operação deve ser recusada por falta de vaga.');
  const [{ ativos }] = await db`select count(*)::int ativos from public.clinica_usuarios where clinica_id=${c} and ativo`;
  assert.equal(ativos, 2);
}

try {
  const [{ vazio }] = await db`select to_regclass('public.clinicas') is null as vazio`;
  assert.ok(vazio, 'Recusado: use um Postgres local novo e descartável.');
  await db.unsafe('create role anon; create role authenticated; create role service_role;');
  await db.unsafe(fixture);
  await db.unsafe(fixture.split('\ndo $$\ndeclare\n  ca constant')[0] + '\ncommit;');
  await db`insert into public.clinicas(id,status,limite) values (${c},'ativa',2)`;
  await db`insert into public.app_users(user_id,username,role) values
    (${rt},'rt','user'),(${admin},'admin','admin'),(${inativo},'inativo','user')`;
  await db`insert into public.clinica_usuarios values
    (${c},${rt},'rt',true),(${c},${inativo},'recepcao',false)`;
  await disputar(criarRt, reativarAdmin);
  await db`delete from public.clinica_usuarios where user_id=${novo}`;
  await db`delete from public.oricse_pessoas where user_id=${novo}`;
  await db`delete from public.app_users where user_id=${novo}`;
  await disputar(reativarAdmin, criarRt);
  // Reusa a função de pertencimento do projeto, com identidade fictícia fixa na sessão.
  const outraClinica = id(26);
  await db.unsafe(`
    alter table public.clinica_usuarios add created_at timestamptz not null default now();
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table public.historico_teste(clinica_id uuid primary key);
    alter table public.historico_teste enable row level security;
    grant select on public.historico_teste to authenticated;
  `);
  const isolamento = read('supabase/migrations/20261013195000_tenant_domains_access.sql')
    .split('create or replace function public.oricse_impedir_multiplas_clinicas')[0];
  await db.unsafe(isolamento);
  await db.unsafe('create policy historico_teste_clinica on public.historico_teste using (public.oricse_usuario_na_clinica(clinica_id))');
  await db`insert into public.historico_teste values (${c}),(${outraClinica})`;
  await db.begin(async (sessao) => {
    await sessao.unsafe('set local role authenticated');
    await sessao`select set_config('request.jwt.claim.sub',${inativo},true)`;
    assert.deepEqual(await sessao`select clinica_id from public.historico_teste`.then(rows => [...rows]), [{ clinica_id: c }]);
    await db`select public.oricse_perfis_equipe_gravar(${c},${rt},${inativo},'excluir',null,null,null,null)`;
    assert.equal((await sessao`select clinica_id from public.historico_teste`).length, 0, 'Uma sessão já aberta não pode ler após a revogação.');
  });
  assert.equal((await db`select clinica_id from public.historico_teste`).length, 2, 'Revogar o acesso não pode remover histórico.');
  console.log('OK: cotas e permissões; última vaga em ambas as ordens; sessão aberta perde acesso sem apagar histórico.');
} finally {
  await db.end({timeout: 3});
}
