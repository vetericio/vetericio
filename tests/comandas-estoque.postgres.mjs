// Execute com PGLITE_IMPORT apontando para o módulo instalado de @electric-sql/pglite.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const modulo = process.env.PGLITE_IMPORT;
const readMigration = (name) =>
  readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8");
const id = (n) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const clinic = id(1);
const otherClinic = id(2);
const operator = id(3);
const product = id(4);
const service = id(5);
const foreignProduct = id(6);
const scarceProduct = id(7);
const historicalComanda = id(8);
const activeComanda = id(9);
const historicalLine = id(10);
const productLine = id(11);
const serviceLine = id(12);
const manualLine = id(13);
const canonicalComanda = id(14);
const canonicalProductLine = id(15);
const canonicalRecord = id(16);
const mirrorComanda = id(17);
const archivedProduct = id(18);
const archivedLine = id(19);
const quoteComanda = id(20),
  quote = id(21),
  quoteLine = id(22);
const patient = id(30),
  guardian = id(31),
  appointment = id(32),
  clinicalLine = id(33),
  clinicalRecord = id(34),
  failedClinicalRecord = id(35);
const key = "oricse-comandas-v1";
const line = (id, tipo, quantidade, catalogoItemId) => ({
  id,
  tipo,
  quantidade,
  ...(catalogoItemId ? { catalogoItemId } : {}),
  descricao: "Item fictício",
  valorUnitario: 2,
  criadoEm: "2026-12-10T10:00:00Z",
  criadoPor: "Operador",
});
const command = (id, itens, status = "Aberta") => ({
  id,
  status,
  itens,
  pagamentos: [],
  tutorId: id,
  animalId: id,
  numero: 2,
  origem: "Recepção",
  abertaEm: "2026-12-10T10:00:00Z",
  abertaPor: "Operador",
  abertaPorId: operator,
});
test(
  "Comandas movimentam estoque junto com seus lançamentos de forma idempotente",
  { skip: !modulo },
  async (t) => {
    const { PGlite } = await import(modulo);
    const db = new PGlite();
    const q = (...args) => db.query(...args);
    async function stock(item) {
      const { rows } = await q(
        "select estoque_atual from public.oricse_catalogo_itens where id=$1",
        [item],
      );
      return rows[0].estoque_atual === null ? null : Number(rows[0].estoque_atual);
    }
    async function historyCount(item, type) {
      const { rows } = await q(
        "select count(*)::int as n from public.oricse_historico_estoque where item_id=$1 and tipo=$2",
        [item, type],
      );
      return rows[0].n;
    }
    async function state() {
      const { rows } = await q(
        "select dados->>$1 as estado from public.oricse_dados_modulos where clinica_id=$2 and chave='estado_sistema'",
        [key, clinic],
      );
      return rows[0].estado;
    }
    async function writeState(expected, commands) {
      await q("select public.oricse_alterar_estado_atomicamente($1,$2,$3::jsonb)", [
        clinic,
        operator,
        JSON.stringify([{ chave: key, esperado: expected, valor: JSON.stringify(commands) }]),
      ]);
    }
    async function insertCanonical(id, items, record = null, quoteId = null) {
      await q(
        "insert into public.oricse_portal_comandas (id,clinica_id,itens,atendimento_registro_id,orcamento_portal_id) values ($1,$2,$3::jsonb,$4,$5)",
        [id, clinic, JSON.stringify(items), record, quoteId],
      );
    }
    const scenario = (name, run) => t.test(name, run);

    try {
      await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role;
    create schema auth;
    create schema if not exists private;
    create schema if not exists oricse_private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'authenticated')$$;
    create table public.clinicas (id uuid primary key, status text default 'ativa', excluido_em timestamptz, slug text);
    create table public.oricse_catalogo_itens (
      id uuid primary key, clinica_id uuid not null references public.clinicas,
      tipo text not null, ativo boolean not null, estoque_atual numeric(12,3),
      venda_por_peso boolean default false, updated_at timestamptz default now(), nome text not null,
      unique(clinica_id,id), check(estoque_atual is null or estoque_atual>=0)
    );
    create table public.oricse_dados_modulos (
      clinica_id uuid not null references public.clinicas, chave text not null, dados jsonb not null,
      atualizado_por uuid, atualizado_em timestamptz not null, primary key (clinica_id,chave)
    );
    create table public.oricse_portal_comandas (
      id uuid primary key, clinica_id uuid not null references public.clinicas, itens jsonb not null,
      atendimento_registro_id uuid, orcamento_portal_id uuid, status text default 'Aberta',
      origem text default 'Consultório', pagamentos jsonb default '[]', updated_at timestamptz default now(),
      animal_id uuid, tutor_id uuid, numero bigint, aberta_em timestamptz, finalizada_em timestamptz,
      total numeric, total_pago numeric, saldo numeric, visivel_tutor boolean, agendamento_id uuid
    );
    create table public.oricse_agendamentos_online (
      id uuid primary key, clinica_id uuid, animal_id uuid, tutor_id uuid, estado text,
      pagamento_id uuid, pagamento_confirmado_em timestamptz, updated_at timestamptz, dados jsonb
    );
    create table public.oricse_animais (id uuid primary key, clinica_id uuid, tutor_id uuid, peso_kg numeric);
    create table public.oricse_pagamentos (id uuid primary key, clinica_id uuid, status text, bruto_centavos int);
    create table public.oricse_caixa_lancamentos (id uuid primary key, clinica_id uuid, origem_tipo text, origem_id uuid, forma_pagamento text);
    create table public.oricse_caixa_estornos (id uuid primary key, lancamento_id uuid, valor_centavos int, status text);
    create table public.oricse_pessoas (user_id uuid primary key, nome_completo text, crmv text, crmv_uf text);
    create table public.app_users (user_id uuid primary key, username text, email text);
    create table public.oricse_animal_registros_extra (
      id uuid primary key, clinica_id uuid, animal_id uuid, tipo text, titulo text, detalhe text, data date, dados_atendimento jsonb
    );
    create table public.oricse_animal_pesos (clinica_id uuid, animal_id uuid, peso numeric, data date);
    create function public.oricse_usuario_pode_permissao(p_clinica uuid,p_codigo text) returns boolean language sql stable as
    $$select p_clinica='${clinic}'::uuid and auth.uid()='${operator}'::uuid and p_codigo=any(array['caixa.comandas','consultorio.atendimentos'])$$;
    create function public.oricse_caixa_pode_operar(p_clinica uuid) returns boolean language sql stable as
    $$select public.oricse_usuario_pode_permissao(p_clinica,'caixa.comandas')$$;
    grant usage on schema auth to authenticated,service_role;
    grant select,insert,update,delete on all tables in schema public to service_role;
    insert into public.clinicas(id,slug) values ('${clinic}','teste'),('${otherClinic}','outra');
    insert into public.oricse_animais(id,clinica_id,tutor_id) values ('${patient}','${clinic}','${guardian}');
    insert into public.oricse_agendamentos_online(id,clinica_id,animal_id,tutor_id,estado) values ('${appointment}','${clinic}','${patient}','${guardian}','confirmado');
    insert into public.app_users(user_id,username) values ('${operator}','operador');
    insert into public.oricse_catalogo_itens(id,clinica_id,tipo,ativo,estoque_atual,venda_por_peso,nome) values
       ('${product}','${clinic}','produto',true,12,false,'Produto fictício'),
       ('${service}','${clinic}','servico',true,null,false,'Serviço fictício'),
       ('${foreignProduct}','${otherClinic}','produto',true,20,false,'Outra clínica'),
       ('${scarceProduct}','${clinic}','produto',true,1,false,'Produto limitado'),
       ('${archivedProduct}','${clinic}','produto',true,3,false,'Produto arquivável');
  `);
      const baseGuard = await readMigration("20261112230000_venda_expressa_pdv.sql");
      const guardDefinition = baseGuard.match(
        /create or replace function public\.oricse_guardar_movimentacao_estoque\(\)[\s\S]*?end \$trigger_venda\$;/,
      )?.[0];
      assert(guardDefinition, "Could not find the real stock guard");
      await db.exec(
        guardDefinition +
          `
    create trigger oricse_catalogo_guardar_estoque_trg before insert or update of estoque_atual on public.oricse_catalogo_itens
    for each row execute function public.oricse_guardar_movimentacao_estoque();
  `,
      );
      await db.exec(await readMigration("20261113010000_historico_estoque_auditoria.sql"));
      const baseCas = await readMigration("20261128262000_oricse_integridade_plantao_clinico.sql");
      await db.exec(
        baseCas.slice(0, baseCas.indexOf("alter table public.oricse_painel_plantao_eventos")),
      );
      const oldItems = [line(historicalLine, "produto", 3, product)];
      const oldCommands = [command(historicalComanda, oldItems), command(activeComanda, [])];
      await writeState(null, oldCommands);
      await insertCanonical(historicalComanda, oldItems, id(99));
      await db.exec(await readMigration("20261210132234_oricse_comandas_baixa_estoque.sql"));

      await scenario("migração não debita comandas existentes", async () => {
        assert.equal(await stock(product), 12);
        assert.equal(await historyCount(product, "saida"), 0);
      });

      const purchased = line(productLine, "produto", 2.125, product);
      const consult = line(serviceLine, "servico", 1, service);
      const manual = line(manualLine, "avulso", 1);
      const newItems = [purchased, consult, manual];
      const newCommands = [oldCommands[0], command(activeComanda, newItems)];
      const previously = await state();
      await scenario(
        "comanda legada baixa quantidade fracionária de produto comum e ignora serviço/avulso",
        async () => {
          await writeState(previously, newCommands);
          assert.equal(await stock(product), 9.875);
          assert.equal(await stock(service), null);
          assert.equal(await historyCount(product, "saida"), 1);
        },
      );
      await scenario("retry da mesma mutação é idempotente", async () => {
        await writeState(previously, newCommands);
        assert.equal(await stock(product), 9.875);
        assert.equal(await historyCount(product, "saida"), 1);
      });
      await scenario("CAS desatualizado é rejeitado e a baixa mantém autoria", async () => {
        const newer = await state();
        await assert.rejects(
          writeState(previously, [oldCommands[0], command(activeComanda, [consult, manual])]),
          { code: "40001" },
        );
        assert.equal(await state(), newer);
        assert.equal(await stock(product), 9.875);
        const { rows } = await q(
          "select usuario_id,quantidade from public.oricse_historico_estoque where item_id=$1 and tipo='saida'",
          [product],
        );
        assert.equal(rows[0].usuario_id, operator);
        assert.equal(Number(rows[0].quantidade), 2.125);
      });
      await scenario(
        "produto de outra clínica e lote sem saldo não alteram estoque/estado",
        async () => {
          const previous = await state();
          const invalid = line(id(24), "produto", 1, foreignProduct);
          await assert.rejects(
            writeState(previous, [oldCommands[0], command(activeComanda, [...newItems, invalid])]),
          );
          assert.equal(await stock(foreignProduct), 20);
          assert.equal(await state(), previous);
          const excessive = line(id(25), "produto", 5, scarceProduct);
          const valid = line(id(26), "produto", 1, product);
          await assert.rejects(
            writeState(previous, [
              oldCommands[0],
              command(activeComanda, [...newItems, valid, excessive]),
            ]),
          );
          assert.equal(await stock(product), 9.875);
          assert.equal(await stock(scarceProduct), 1);
          assert.equal(await state(), previous);
        },
      );
      await scenario(
        "remoção histórica não gera reposição e remoção vinculada repõe uma vez",
        async () => {
          await writeState(await state(), [command(historicalComanda, []), newCommands[1]]);
          assert.equal(await stock(product), 9.875);
          assert.equal(await historyCount(product, "entrada"), 0);
          const beforeRemoval = await state();
          const afterRemoval = [
            command(historicalComanda, []),
            command(activeComanda, [consult, manual]),
          ];
          await writeState(beforeRemoval, afterRemoval);
          await writeState(beforeRemoval, afterRemoval);
          assert.equal(await stock(product), 12);
          assert.equal(await historyCount(product, "entrada"), 1);
        },
      );
      await scenario("reversão de linha vinculada permite produto arquivado", async () => {
        const base = [command(historicalComanda, []), command(activeComanda, [consult, manual])];
        await writeState(await state(), [
          base[0],
          command(activeComanda, [
            consult,
            manual,
            line(archivedLine, "produto", 1, archivedProduct),
          ]),
        ]);
        assert.equal(await stock(archivedProduct), 2);
        await assert.rejects(
          q("delete from public.oricse_catalogo_itens where id=$1", [archivedProduct]),
          { code: "23503" },
        );
        await q("update public.oricse_catalogo_itens set ativo=false where id=$1", [
          archivedProduct,
        ]);
        await writeState(await state(), base);
        assert.equal(await stock(archivedProduct), 3);
      });
      await scenario(
        "fluxos canônicos baixam, espelho legado e alterações de pagamento não duplicam",
        async () => {
          await q("select set_config('request.jwt.claim.sub',$1,false)", [operator]);
          await assert.rejects(
            q("update public.oricse_catalogo_itens set estoque_atual=estoque_atual-1 where id=$1", [
              product,
            ]),
            { code: "42501" },
          );
          const items = [line(canonicalProductLine, "produto", 2, product), consult];
          await insertCanonical(canonicalComanda, items, canonicalRecord);
          assert.equal(await stock(product), 10);
          await insertCanonical(mirrorComanda, items);
          assert.equal(await stock(product), 10);
          await q(
            "update public.oricse_portal_comandas set pagamentos='[{ \"id\": \"pagamento\" }]',status='Finalizada' where id=$1",
            [canonicalComanda],
          );
          assert.equal(await stock(product), 10);
          await q("update public.oricse_portal_comandas set status='Aberta' where id=$1", [
            canonicalComanda,
          ]);
          assert.equal(await stock(product), 10);
          await insertCanonical(
            quoteComanda,
            [line(quoteLine, "produto", 1, product)],
            null,
            quote,
          );
          assert.equal(await stock(product), 9);
        },
      );
      await scenario(
        "conclusão clínica fracionada confirma prontuário, comanda e estoque na mesma transação",
        async () => {
          const finish = (record, items, scheduled = null) =>
            q(
              "select public.oricse_finalizar_atendimento($1,$2,$3,$4,'2026-12-10'::date,'Registro fictício','{}'::jsonb,null,$5::jsonb) as resultado",
              [clinic, patient, scheduled, record, JSON.stringify(items)],
            );
          const consultItems = [
            line(clinicalLine, "produto", 1.375, product),
            line("automatico-consulta", "servico", 1, service),
          ];
          const { rows: first } = await finish(clinicalRecord, consultItems, appointment);
          const { rows: second } = await finish(clinicalRecord, consultItems, appointment);
          assert.equal(first[0].resultado.comandaId, second[0].resultado.comandaId);
          assert.equal(await stock(product), 7.625);
          const { rows: successful } = await q(
            "select count(*)::int n from public.oricse_animal_registros_extra where id=$1",
            [clinicalRecord],
          );
          assert.equal(successful[0].n, 1);
          await assert.rejects(
            finish(failedClinicalRecord, [line(clinicalLine, "produto", 25, product)]),
          );
          const { rows: rolledBack } = await q(
            "select count(*)::int n from public.oricse_animal_registros_extra where id=$1",
            [failedClinicalRecord],
          );
          assert.equal(rolledBack[0].n, 0);
          assert.equal(await stock(product), 7.625);
        },
      );
    } finally {
      await db.close();
    }
  },
);
