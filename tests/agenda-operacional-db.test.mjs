import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const entry = process.env.ORICSE_PGLITE_ENTRY;
const c = "00000000-0000-4000-8000-000000000001",
  outra = "00000000-0000-4000-8000-000000000002";
const agenda = "00000000-0000-4000-8000-000000000003",
  tutor = "00000000-0000-4000-8000-000000000004";
const animal = "00000000-0000-4000-8000-000000000005",
  servico = "00000000-0000-4000-8000-000000000006";
const irmao="00000000-0000-4000-8000-000000000070";
const outroTutor="00000000-0000-4000-8000-000000000071";
const intruso="00000000-0000-4000-8000-000000000072";
const uidEquipe="00000000-0000-4000-8000-000000000012";
const uidTutor="00000000-0000-4000-8000-000000000073";
const uidOutro="00000000-0000-4000-8000-000000000074";

const clinicoAtivo="00000000-0000-4000-8000-000000000007";
const clinicoInativo="00000000-0000-4000-8000-000000000008";
const banhoCatalogo="00000000-0000-4000-8000-000000000009";
const produto="00000000-0000-4000-8000-000000000010";
const servicoOutra="00000000-0000-4000-8000-000000000011";
const data = "2099-11-27";
const dbDate = (dias) => new Date(Date.UTC(2099, 10, 27 + dias)).toISOString().slice(0, 10);

test(
  "migrações em PostgreSQL: série clínica e banho atômicas, exceções, histórico e bloqueio financeiro",
  { skip: !entry },
  async () => {
    const { PGlite } = await import(entry);
    const db = new PGlite();
    try {
      await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; grant usage on schema auth to authenticated,service_role;
      create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),'${uidEquipe}')::uuid $$;
      create function public.oricse_usuario_pode_permissao(uuid,text) returns boolean language sql stable as $$
        select case when $1='${c}' and auth.uid()='${uidEquipe}' then $2 in ('recepcao.agenda','hotelzinho.operar') else null end
      $$;
      create function public.oricse_clinica_ativa_obter() returns uuid language sql stable as $$
        select '${c}'::uuid
      $$;
      create table clinicas(id uuid primary key);
      create table oricse_catalogo_itens(id uuid primary key,clinica_id uuid,nome text,tipo text,categoria text,ativo bool,valor numeric);
      insert into oricse_catalogo_itens values
        ('${clinicoAtivo}','${c}','Coleta fictícia','servico','Exames laboratoriais',true,95),
        ('${clinicoInativo}','${c}','Serviço inativo','servico','Cirurgias',false,100),
        ('${banhoCatalogo}','${c}','Banho e tosa fictício','servico','Banho e Tosa',true,50),
        ('${produto}','${c}','Produto fictício','produto','Higiene',true,20),
        ('${servicoOutra}','${outra}','Não mostrar','servico','Cirurgias',true,80);
      create table tutores(id uuid primary key,clinica_id uuid,nome text,codigo_publico text,telefone text);
      create table oricse_animais(id uuid primary key,clinica_id uuid,tutor_id uuid,nome text,especie text);
      create table oricse_agendas_online (id uuid primary key,clinica_id uuid,tipo text,timezone text,
        inicio time,fim time,dias_semana int[],intervalo_min int);
      create table oricse_agendamentos_online (
        id uuid primary key default gen_random_uuid(),clinica_id uuid,agenda_id uuid, tutor_id uuid,animal_id uuid,
        tutor_auth_id uuid,animal_referencia text,inicio timestamptz,fim timestamptz,estado text,origem text,tipo text,
        dados jsonb default '{}',observacoes text,pagamento_expira_em timestamptz,pagamento_confirmado_em timestamptz,
        updated_at timestamptz default now()
      );
      create table oricse_banho_tosa_agendamentos (
        id uuid primary key default gen_random_uuid(),clinica_id uuid,animal_id uuid,tutor_id uuid,
        servico_id uuid,servico_nome text,inicio timestamptz,fim timestamptz,profissional text,observacoes text,
        valor_centavos int,pago bool default false,status text default 'agendado',atualizado_em timestamptz default now(),
        pacote_id uuid
      );
      create table oricse_banho_tosa_servicos(id uuid primary key,clinica_id uuid,nome text,ativo bool,duracao_min int,preco_centavos int);
      create table oricse_banho_tosa_pagamentos(clinica_id uuid,agendamento_id uuid);
      create table oricse_caixa_lancamentos(clinica_id uuid,agendamento_banho_tosa_id uuid,tipo text,status text);
      insert into clinicas values ('${c}'),('${outra}');
      insert into tutores values ('${tutor}','${c}','João Teste','DEMO01','31999901234');
      insert into tutores values ('${outroTutor}','${c}','Outro tutor','DEMO02',null);
      insert into oricse_animais values
        ('${animal}','${c}','${tutor}','Pistache','Cão'),
        ('${irmao}','${c}','${tutor}','Amora','Gato'),
        ('${intruso}','${c}','${outroTutor}','Maçã','Gato');
      insert into oricse_agendas_online values ('${agenda}','${c}','Consultório','America/Sao_Paulo','08:00','20:00',array[0,1,2,3,4,5,6],30);
      insert into oricse_banho_tosa_servicos values ('${servico}','${c}','Banho teste',true,30,9900);
      grant select on tutores,oricse_animais,oricse_agendas_online,oricse_banho_tosa_servicos,oricse_banho_tosa_agendamentos to authenticated;
      grant select,insert,update on oricse_agendamentos_online to authenticated;
      grant select on tutores,oricse_animais,oricse_agendas_online to service_role;
      grant select,insert,update on oricse_agendamentos_online to service_role;
    `);
      for (const migration of [
        "20261128210000_oricse_agenda_operacional.sql",
        "20261128212000_oricse_banho_agenda_series.sql",
        "20261210182345_agenda_servicos_clinicos.sql",
        "20261220132500_oricse_agenda_varios_pets.sql",
        "20261220170200_oricse_agenda_antecipacao.sql",
      ]) {
        if(migration==="20261210182345_agenda_servicos_clinicos.sql"){
          // Reproduz a ACL da assinatura antiga em produção, sem privilégios-padrão nos objetos novos.
          await db.exec("grant execute on function public.oricse_agenda_salvar_horarios(uuid,uuid,date,time,integer,text,uuid,uuid,text,text,integer,integer,uuid,timestamptz,boolean) to service_role");
        }
        await db.exec(
          await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"),
        );
      }
      await db.exec("set role authenticated");
      await assert.rejects(
        db.query("select oricse_banho_salvar_serie($1,$2,'09:00','Ana','',p_repeticoes=>3)", [
          outra,
          data,
        ]),
        { code: "42501" },
      );
      await assert.rejects(
        db.query("select oricse_agenda_salvar_horarios($1,$2,$3,'09:00',30,'Bloqueio de agenda')", [
          outra,
          agenda,
          data,
        ]),
        { code: "42501" },
      );

      const search = await db.query("select * from oricse_agenda_buscar_pacientes($1,'JOAO')", [c]);
      assert.deepEqual(search.rows.map(r=>r.pet_nome), ["Amora", "Pistache"]);
      assert.equal(
        (await db.query("select * from oricse_agenda_buscar_pacientes($1,'JOAO')", [outra])).rows
          .length,
        0,
      );
      const clinico = (dia, hora, repeticoes = 1) =>
        db.query(
          "select oricse_agenda_salvar_horarios($1,$2,$3,$4,30,'Consulta',$5,$6,p_repeticoes=>$7) as n",
          [c, agenda, dia, hora, tutor, animal, repeticoes],
        );
      assert.equal((await clinico(dbDate(7), "09:00")).rows[0].n, 1);
      await assert.rejects(clinico(data, "09:00", 3), { code: "23P01" });
      assert.equal(
        (await db.query("select count(*)::int n from oricse_agendamentos_online")).rows[0].n,
        1,
      );
      assert.equal((await clinico(data, "13:00", 3)).rows[0].n, 3);
      const edit = (alvo, dia, hora, serie) =>
        db.query(
          "select oricse_agenda_salvar_horarios($1,$2,$3,$4,30,'Consulta',$5,$6,p_editar=>$7,p_inicio_anterior=>$8,p_toda_serie=>$9) as n",
          [c, agenda, dia, hora, tutor, animal, alvo.id, alvo.inicio, serie],
        );
      const fromSerie = () =>
        db
          .query(
            "select * from oricse_agendamentos_online where serie_id is not null order by inicio",
          )
          .then((r) => r.rows);
      const [primeiro, segundo, terceiro] = await fromSerie();
      assert.equal((await edit(segundo, dbDate(8), "14:00", false)).rows[0].n, 1);
      assert.equal((await edit(primeiro, data, "15:00", true)).rows[0].n, 2);
      const serie = await fromSerie();
      assert.equal(serie.find((x) => x.id === segundo.id).serie_excecao, true);
      assert.equal(
        serie
          .find((x) => x.id === terceiro.id)
          .inicio.toISOString()
          .slice(11, 16),
        "18:00",
      );
      await db.query("select oricse_agenda_status_recepcao($1,$2,'Chegou',$3)", [
        c,
        primeiro.id,
        serie[0].inicio,
      ]);
      const eventos = await db.query(
        "select acao,estado_novo from oricse_agenda_historico where agendamento_id=$1",
        [primeiro.id],
      );
      assert.deepEqual(
        new Set(eventos.rows.map((r) => r.acao)),
        new Set(["criacao", "reagendamento", "status"]),
      );
      assert.ok(eventos.rows.some((r) => r.estado_novo === "Chegou"));
      const ontem = (
        await db.query(
          "insert into oricse_agendamentos_online(clinica_id,agenda_id,inicio,fim,estado,origem,tipo) values($1,$2,now()-interval '1 day',now()-interval '23 hours','confirmado','recepcao','Consulta') returning id,inicio",
          [c, agenda],
        )
      ).rows[0];
      await db.query("select oricse_agenda_status_recepcao($1,$2,'Não compareceu',$3)", [
        c,
        ontem.id,
        ontem.inicio,
      ]);
      const falta = (
        await db.query("select estado,dados from oricse_agendamentos_online where id=$1", [
          ontem.id,
        ])
      ).rows[0];
      assert.equal(falta.estado, "cancelado");
      assert.equal(falta.dados.status_clinico, "Não compareceu");
      assert.ok(falta.dados.falta_em);
      await assert.rejects(
        db.query(
          "insert into oricse_agenda_historico(clinica_id,agendamento_id,acao) values($1,$2,'criacao')",
          [c, primeiro.id],
        ),
        { code: "42501" },
      );

      const opcoesCatalogo=await db.query("select * from oricse_agenda_listar_servicos_clinicos($1)",[c]);
      assert.deepEqual(opcoesCatalogo.rows,[{id:clinicoAtivo,nome:"Coleta fictícia"}]);
      assert.deepEqual((await db.query("select * from oricse_agenda_listar_servicos_clinicos($1)",[outra])).rows,[]);
      await assert.rejects(db.query("select nome from oricse_catalogo_itens"),{code:"42501"});
      const agendarComServico=(id,tipo="Procedimento",repeticoes=1)=>
        db.query("select oricse_agenda_salvar_horarios_catalogo($1,$2,$3,'16:30',30,$4,$5,$6,p_repeticoes=>$7,p_servico=>$8,p_alterar_servico=>true) as n",
          [c,agenda,data,tipo,tutor,animal,repeticoes,id]);
      for(const indisponivel of [clinicoInativo,banhoCatalogo,produto,servicoOutra])
        await assert.rejects(agendarComServico(indisponivel), /não está mais disponível/);
      await assert.rejects(agendarComServico(clinicoAtivo,"Banho e Tosa"), /Não é possível vincular/);
      assert.equal((await agendarComServico(clinicoAtivo,"Procedimento",2)).rows[0].n,2);
      const horariosComServico=()=>db.query("select * from oricse_agendamentos_online where dados->>'servico_catalogo_id'=$1 order by inicio",[clinicoAtivo]).then(r=>r.rows);
      const servicosSalvos=await horariosComServico();
      assert.equal(servicosSalvos.length,2);
      assert.ok(servicosSalvos.every(r=>r.tipo==="Procedimento"&&r.dados.servico_catalogo_nome==="Coleta fictícia"&&r.dados.pagamento==="Pendente"));
      await db.exec("reset role");
      await db.query("update oricse_catalogo_itens set ativo=false,nome='Coleta renomeada' where id=$1",[clinicoAtivo]);
      await db.exec("set role authenticated");
      const editCatalogo=(alvo,novoInicio,serie)=>db.query(
        "select oricse_agenda_salvar_horarios($1,$2,$3,$4,30,'Procedimento',$5,$6,p_editar=>$7,p_inicio_anterior=>$8,p_toda_serie=>$9) as n",
        [c,agenda,data,novoInicio,tutor,animal,alvo.id,alvo.inicio,serie]);
      assert.equal((await editCatalogo(servicosSalvos[0],"17:00",true)).rows[0].n,2);
      const editados=await horariosComServico();
      assert.ok(editados.every(r=>r.dados.servico_catalogo_nome==="Coleta fictícia"));
      assert.equal((await editCatalogo(editados[0],"17:30",false)).rows[0].n,1);
      assert.ok((await horariosComServico()).every(r=>r.dados.servico_catalogo_nome==="Coleta fictícia"));
      assert.equal((await db.query("select count(*)::int n from oricse_agendamentos_online where tipo='Consulta' and dados ? 'servico_catalogo_id'")).rows[0].n,0);
      await db.exec("reset role; set role service_role");
      assert.equal((await db.query("select oricse_agenda_salvar_horarios($1,$2,$3,'19:00',30,'Consulta',$4,$5) as n",
        [c,agenda,data,tutor,animal])).rows[0].n,1);
      await db.exec("reset role; set role anon");
      await assert.rejects(db.query("select * from oricse_agenda_listar_servicos_clinicos($1)",[c]),{code:"42501"});
      await assert.rejects(db.query("select oricse_agenda_salvar_horarios_catalogo($1,$2,$3,'19:30',30,'Consulta',$4,$5)",[c,agenda,data,tutor,animal]),{code:"42501"});
      await db.exec("reset role; set role authenticated");

      const banho = (dia, hora, n = 3) =>
        db.query("select oricse_banho_salvar_serie($1,$2,$3,'Ana','',$4,$5,$6) n", [
          c,
          dia,
          hora,
          animal,
          servico,
          n,
        ]);
      assert.equal((await banho(data, "09:00")).rows[0].n, 3);
      await assert.rejects(banho(dbDate(-7), "09:00"), { code: "23P01" });
      const lista = (await db.query("select * from oricse_banho_tosa_agendamentos order by inicio"))
        .rows;
      assert.equal(lista.length, 3);
      assert.ok(lista.every((a) => a.valor_centavos === 9900 && !a.pago && a.pacote_id === null));
      await db.exec("reset role");
      assert.equal(
        (await db.query("select count(*)::int n from oricse_caixa_lancamentos")).rows[0].n,
        0,
      );
      await db.query("insert into oricse_caixa_lancamentos values($1,$2,'entrada','pago')", [
        c,
        lista[1].id,
      ]);
      await db.exec("set role authenticated");
      const editarBanho = (alvo, dia, hora, serie) =>
        db.query(
          "select oricse_banho_salvar_serie($1,$2,$3,'Ana','',p_editar=>$4,p_inicio_anterior=>$5,p_toda_serie=>$6) n",
          [c, dia, hora, alvo.id, alvo.inicio, serie],
        );
      await assert.rejects(editarBanho(lista[1], dbDate(7), "10:00", false), /pago ou vinculado/);
      assert.equal((await editarBanho(lista[0], data, "11:00", true)).rows[0].n, 2);
      assert.equal(
        (
          await db.query("select inicio from oricse_banho_tosa_agendamentos where id=$1", [
            lista[1].id,
          ])
        ).rows[0].inicio.toISOString(),
        lista[1].inicio.toISOString(),
      );
      // Recepção: um envio para dois pets, duas fichas/horários independentes.
      const dataPets = dbDate(50);
      await db.exec("reset role");
      await db.query("update oricse_catalogo_itens set ativo=true where id=$1",[clinicoAtivo]);
      await db.exec("set role authenticated");
      const item = (pet, hora, tipo="Consulta", duracao=30, obs="") =>
        ({animal:pet,hora,tipo,duracao,pagamento:"Pendente",obs});
      const casal = [item(animal,"09:00"),{...item(irmao,"09:30","Vacina",15,"Agendamento de teste"),servico:clinicoAtivo}];
      const multipet = (horarios, clinica=c) => db.query(
        "select oricse_agenda_salvar_varios_pets($1,$2,$3,$4,$5::jsonb) n",
        [clinica,agenda,tutor,dataPets,JSON.stringify(horarios)]);
      const horariosPets = () => db.query(
        "select id,animal_id,serie_id,tipo,estado,inicio,observacoes,dados from oricse_agendamentos_online where (inicio at time zone 'America/Sao_Paulo')::date=$1 order by inicio",
        [dataPets]).then(v=>v.rows);
      await assert.rejects(multipet(casal,outra),{code:"42501"});
      await assert.rejects(multipet([casal[0],item(intruso,"09:30")]),/tutor e um animal vinculados/);
      await assert.rejects(multipet([casal[0],item(animal,"09:30")]),/pet diferente/);
      await assert.rejects(multipet([casal[0],item(irmao,"09:15")]),{code:"23P01"});
      await assert.rejects(multipet([casal[0],item(irmao,"19:55","Consulta")]),/caber na grade/);
      await assert.rejects(multipet([casal[0],{...casal[1],servico:servicoOutra}]),/não está mais disponível/);
      assert.equal((await horariosPets()).length,0);
      await clinico(dataPets,"09:30");
      await assert.rejects(multipet(casal),{code:"23P01"});
      const ocupante=(await horariosPets())[0];
      assert.equal((await horariosPets()).length,1);
      await db.query("update oricse_agendamentos_online set estado='cancelado' where id=$1",[ocupante.id]);
      assert.equal((await multipet(casal)).rows[0].n,2);
      await assert.rejects(multipet(casal),{code:"23P01"}); // Reenvio não duplica.
      const [a,b]=(await horariosPets()).filter(r=>r.estado==="confirmado");
      assert.notEqual(a.id,b.id);
      assert.deepEqual([a.animal_id,b.animal_id],[animal,irmao]);
      assert.deepEqual([a.serie_id,b.serie_id],[null,null]);
      assert.deepEqual([a.tipo,b.tipo],["Consulta","Vacina"]);
      assert.equal(b.observacoes,"Agendamento de teste");
      assert.equal(a.dados.servico_catalogo_id,undefined);
      assert.equal(b.dados.servico_catalogo_id,clinicoAtivo);
      assert.equal(b.dados.servico_catalogo_nome,"Coleta renomeada");
      assert.equal((await edit(a,dataPets,"10:30",false)).rows[0].n,1);
      await db.query("update oricse_agendamentos_online set estado='cancelado' where id=$1",[a.id]);
      assert.equal((await horariosPets()).find(r=>r.id===b.id).estado,"confirmado");

      // Portal: aplica a política real sobre a fixture; a UI já lê os próprios horários por tutor.
      await db.exec(`
        reset role;
        create table oricse_portal_tutores (auth_user_id uuid,tutor_id uuid,clinica_id uuid,ativo boolean);
        insert into oricse_portal_tutores values
          ('${uidTutor}','${tutor}','${c}',true),('${uidOutro}','${outroTutor}','${c}',true);
        grant select on oricse_portal_tutores to authenticated;
        create function public.oricse_portal_pode_acessar_clinica(uuid) returns boolean language sql stable as $$
          select exists(select 1 from public.oricse_portal_tutores where auth_user_id=auth.uid() and clinica_id=$1 and ativo)
        $$;
        alter table oricse_agendamentos_online enable row level security;
        create policy equipo_agenda_fixture on oricse_agendamentos_online
          to authenticated using (public.oricse_usuario_pode_permissao(clinica_id,'recepcao.agenda'))
          with check (public.oricse_usuario_pode_permissao(clinica_id,'recepcao.agenda'));
      `);
      await db.exec(await readFile(new URL("../supabase/migrations/20261105012355_portal_agenda_tutor_rls.sql",import.meta.url),"utf8"));
      await db.exec(`set role authenticated; set request.jwt.claim.sub = '${uidTutor}'`);
      assert.deepEqual((await horariosPets()).filter(r=>[a.id,b.id].includes(r.id)).map(r=>r.animal_id),[irmao,animal]);
      await assert.rejects(multipet(casal),{code:"42501"});
      await db.exec(`set request.jwt.claim.sub = '${uidOutro}'`);
      assert.equal((await horariosPets()).length,0);
      await assert.rejects(multipet(casal),{code:"42501"});
      await db.exec("reset role; set role anon");
      await assert.rejects(multipet(casal),{code:"42501"});
      const agendaOutra="00000000-0000-4000-8000-000000000075";
      await db.exec(`reset role; reset request.jwt.claim.sub;
        insert into oricse_agendas_online values ('${agendaOutra}','${c}','Consultório','America/Sao_Paulo','08:00','20:00',array[0,1,2,3,4,5,6],30);
        set role authenticated;
      `);
      const agendarEspera=async (dia,hora,tempo,paciente=animal,agendaAlvo=agenda,pagamento="Pendente",catalogo=null) => {
        await db.query(`select public.oricse_agenda_salvar_horarios_catalogo($1,$2,$3,$4,$5,'Consulta',$6,$7,
          p_pagamento=>$8,p_servico=>$9,p_alterar_servico=>$10)`,[c,agendaAlvo,dia,hora,tempo,tutor,paciente,pagamento,catalogo,!!catalogo]);
        return (await db.query("select * from oricse_agendamentos_online where agenda_id=$1 and animal_id=$2 order by inicio desc limit 1",[agendaAlvo,paciente])).rows[0];
      };
      const preferencia=(row,valor=null,clinica=c)=>db.query("select public.oricse_agenda_antecipacao_preferencia($1,$2,$3) marcado",[clinica,row.id,valor]).then(r=>r.rows[0].marcado);
      const fila=(vaga,clinica=c)=>db.query("select * from public.oricse_agenda_antecipacao_candidatos($1,$2)",[clinica,vaga.id]).then(r=>r.rows);
      const antecipar=(vaga,alvo,clinica=c)=>db.query("select public.oricse_agenda_antecipacao_confirmar($1,$2,$3,$4) n",[clinica,vaga.id,alvo.id,alvo.inicio]);
      const atualizarVaga=(v,estado,dados)=>db.query("update oricse_agendamentos_online set estado=$2,dados=$3 where id=$1",[v.id,estado,dados]);
      const ver=(row)=>db.query("select * from oricse_agendamentos_online where id=$1",[row.id]).then(r=>r.rows[0]);
      await db.query("select oricse_agenda_salvar_horarios($1,$2,$3,'09:15',30,'Consulta',$4,$5,p_repeticoes=>2)",[c,agenda,dbDate(100),tutor,animal]);
      const [vaga,outraOcorrencia]=await db.query(
        "select * from oricse_agendamentos_online where animal_id=$1 and agenda_id=$2 and (inicio at time zone 'America/Sao_Paulo')::date in ($3,$4) order by inicio",
        [animal,agenda,dbDate(100),dbDate(107)]).then(r=>r.rows);
      assert.equal(vaga.serie_id,outraOcorrencia.serie_id);
      await assert.rejects(preferencia(outraOcorrencia,true),{code:"22023"});
      const apto=await agendarEspera(dbDate(101),"11:00",20,irmao,agenda,"Pendente",clinicoAtivo);
      const longo=await agendarEspera(dbDate(102),"14:30",35,irmao);
      const semAceite=await agendarEspera(dbDate(103),"11:00",20,irmao);
      const pagoEspera=await agendarEspera(dbDate(104),"13:00",20,irmao,agenda,"Pago");
      const outroProf=await agendarEspera(dbDate(105),"13:30",15,irmao,agendaOutra);
      assert.equal(await preferencia(apto),false);
      assert.equal(await preferencia(apto,true),true);
      assert.equal(await preferencia(apto),true);
      assert.equal(await preferencia(longo,true),true);
      assert.equal(await preferencia(outroProf,true),true);
      await assert.rejects(preferencia(pagoEspera,true),{code:"22023"});
      await assert.rejects(preferencia(apto,true,outra),{code:"42501"});
      assert.deepEqual(await fila(vaga),[]); // Reserva não foi cancelada ainda.
      await atualizarVaga(vaga,"cancelado",{status_clinico:"Cancelado",pagamento_requer_estorno:true});
      assert.deepEqual(await fila(vaga),[]); // Estorno pendente preservado.
      await atualizarVaga(vaga,"cancelado",{status_clinico:"Cancelado"});
      assert.deepEqual((await fila(vaga)).map(v=>[v.agendamento_id,v.pet,v.duracao]),[[apto.id,"Amora",20]]);
      assert.equal((await ver(apto)).inicio.toISOString(),apto.inicio.toISOString()); // Listar não move.
      assert.equal(await preferencia(apto,false),false);
      assert.deepEqual(await fila(vaga),[]);
      await assert.rejects(antecipar(vaga,apto),/não está mais disponível/);
      assert.equal(await preferencia(apto,true),true);
      await db.exec(`set request.jwt.claim.sub = '${uidTutor}'`);
      await assert.rejects(fila(vaga),{code:"42501"});
      await assert.rejects(preferencia(apto,true),{code:"42501"});
      await assert.rejects(antecipar(vaga,apto),{code:"42501"});
      assert.equal((await db.query("select count(*)::int n from oricse_agenda_interno.antecipacoes")).rows[0].n,0);
      const dadosPortal = (await db.query("select dados from oricse_agendamentos_online where id=$1",[apto.id])).rows[0].dados;
      assert.ok(!JSON.stringify(dadosPortal).includes("antecip"));
      await db.exec("reset request.jwt.claim.sub");
      const ocupado=await db.query("insert into oricse_agendamentos_online(clinica_id,agenda_id,tutor_id,animal_id,animal_referencia,inicio,fim,estado,tipo,origem,dados) values($1,$2,$3,$4,'Pistache',$5,$5::timestamptz+interval '15 minute','confirmado','Consulta','recepcao','{}') returning id",[c,agenda,tutor,animal,vaga.inicio]).then(r=>r.rows[0]);
      assert.deepEqual(await fila(vaga),[]);
      await assert.rejects(antecipar(vaga,apto),/não está mais disponível/);
      await atualizarVaga(ocupado,"cancelado",{status_clinico:"Cancelado"});
      const conflitoOutroProf=await db.query("insert into oricse_agendamentos_online(clinica_id,agenda_id,tutor_id,animal_id,animal_referencia,inicio,fim,estado,tipo,origem,dados) values($1,$2,$3,$4,'Amora',$5,$5::timestamptz+interval '15 minute','confirmado','Consulta','recepcao','{}') returning id",[c,agendaOutra,tutor,irmao,vaga.inicio]).then(r=>r.rows[0]);
      assert.deepEqual(await fila(vaga),[]);
      await assert.rejects(antecipar(vaga,apto),/não está mais disponível/);
      await atualizarVaga(conflitoOutroProf,"cancelado",{status_clinico:"Cancelado"});
      assert.equal((await antecipar(vaga,apto)).rows[0].n,1);
      const movido=await ver(apto);
      assert.equal(movido.inicio.toISOString(),vaga.inicio.toISOString());
      assert.equal(movido.animal_id,irmao);
      assert.equal(movido.dados.servico_catalogo_id,clinicoAtivo);
      assert.equal(movido.dados.pagamento,"Pendente");
      assert.equal((await ver(vaga)).estado,"cancelado");
      assert.equal((await ver(outraOcorrencia)).estado,"confirmado");
      assert.equal((await ver(outraOcorrencia)).inicio.toISOString(),outraOcorrencia.inicio.toISOString());
      assert.equal((await ver(semAceite)).inicio.toISOString(),semAceite.inicio.toISOString());
      assert.equal(await preferencia(movido),false);
      await assert.rejects(antecipar(vaga,apto),/agendamento mudou/);
      assert.deepEqual(await fila(vaga),[]);
      await db.exec("reset role; set role anon");
      await assert.rejects(fila(vaga),{code:"42501"});
    } finally {
      await db.close();
    }
  },
);
