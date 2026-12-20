import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const entry = process.env.ORICSE_PGLITE_ENTRY;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [clinica, outra, pet, outroPet, tutor, agenda, agendaSemServico, agendaCancelada, agendaTutorIncorreto, servico] =
  Array.from({length:10}, (_, i) => uuid(i + 1));

test("referência do serviço: somente consultório da clínica ativa e do pet do horário", { skip: !entry }, async () => {
  const { PGlite } = await import(entry);
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select case current_setting('app.perfil', true) when 'sem_login' then null else '${uuid(20)}'::uuid end
      $$;
      create function public.oricse_usuario_pode_permissao(uuid,text) returns boolean language sql stable as $$
        select current_setting('app.perfil', true) = 'vet'
          and $2 = 'consultorio.atendimentos' and $1 in ('${clinica}', '${outra}')
      $$;
      create function public.oricse_clinica_ativa_obter() returns uuid language sql stable as $$
        select '${clinica}'::uuid
      $$;
      create table public.clinicas(id uuid primary key, status text, excluido_em timestamptz);
      create table public.oricse_animais(id uuid primary key, clinica_id uuid, tutor_id uuid);
      create table public.oricse_agendamentos_online(id uuid primary key, clinica_id uuid, animal_id uuid,
        tutor_id uuid, estado text, dados jsonb);
      insert into public.clinicas values ('${clinica}','ativa',null),('${outra}','ativa',null);
      insert into public.oricse_animais values ('${pet}','${clinica}','${tutor}'),
        ('${outroPet}','${clinica}','${tutor}');
      insert into public.oricse_agendamentos_online values
        ('${agenda}','${clinica}','${pet}','${tutor}','confirmado',
          '{"servico_catalogo_id":"${servico}","servico_catalogo_nome":"Vacina teste","status_clinico":"Em atendimento","nao_expor":"fictício"}'),
        ('${agendaSemServico}','${clinica}','${pet}','${tutor}','confirmado','{}'),
        ('${agendaCancelada}','${clinica}','${pet}','${tutor}','cancelado','{}'),
        ('${agendaTutorIncorreto}','${clinica}','${pet}','${uuid(21)}','confirmado','{}');
    `);
    const migration = await readFile(new URL(
      "../supabase/migrations/20261220132600_oricse_atendimento_servico_agendado.sql", import.meta.url
    ), "utf8");
    await db.exec(migration);
    await db.exec("set role authenticated; set app.perfil='vet'");
    const buscar = (c, a, p) => db.query(
      "select public.oricse_atendimento_servico_agendado($1,$2,$3) as item", [c, a, p],
    );
    assert.deepEqual((await buscar(clinica, agenda, pet)).rows, [{ item: { id:servico, nome:"Vacina teste" } }]);
    assert.deepEqual((await buscar(clinica, agendaSemServico, pet)).rows, [{ item:null }]);
    await assert.rejects(buscar(clinica, agenda, outroPet), { code:"P0002" });
    await assert.rejects(buscar(clinica, agendaCancelada, pet), { code:"P0002" });
    await assert.rejects(buscar(clinica, agendaTutorIncorreto, pet), { code:"P0002" });
    await assert.rejects(buscar(outra, agenda, pet), { code:"42501" });
    await assert.rejects(db.exec("select dados from public.oricse_agendamentos_online"), { code:"42501" });
    await db.exec("set app.perfil='recepcao'");
    await assert.rejects(buscar(clinica, agenda, pet), { code:"42501" });
    await db.exec("set app.perfil='sem_login'");
    await assert.rejects(buscar(clinica, agenda, pet), { code:"42501" });
    await db.exec("reset role; set role anon; set app.perfil='vet'");
    await assert.rejects(buscar(clinica, agenda, pet), { code:"42501" });
    await db.exec("reset role; set role service_role");
    await assert.rejects(buscar(clinica, agenda, pet), { code:"42501" });
    await db.exec("reset role; update public.clinicas set status='inativa'; set role authenticated");
    await assert.rejects(buscar(clinica, agenda, pet), { code:"42501" });
  } finally {
    await db.close();
  }
});
