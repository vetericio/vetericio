-- Preferência interna da Recepção; não entra nos dados de agendamento lidos pelo Portal.
create schema if not exists oricse_agenda_interno;
revoke all on schema oricse_agenda_interno from public, anon;
grant usage on schema oricse_agenda_interno to authenticated;

create table if not exists oricse_agenda_interno.antecipacoes (
  agendamento_id uuid primary key references public.oricse_agendamentos_online(id) on delete cascade,
  clinica_id uuid not null,
  animal_id uuid not null,
  tutor_id uuid not null,
  inicio_original timestamptz not null,
  registrado_em timestamptz not null default now()
);
alter table oricse_agenda_interno.antecipacoes enable row level security;
revoke all on table oricse_agenda_interno.antecipacoes from public, anon, authenticated;
grant select, insert, update, delete on table oricse_agenda_interno.antecipacoes to authenticated;
create index if not exists agenda_antecipacoes_clinica_registro_idx
  on oricse_agenda_interno.antecipacoes(clinica_id, registrado_em, agendamento_id);
drop policy if exists antecipacoes_recepcao on oricse_agenda_interno.antecipacoes;
create policy antecipacoes_recepcao on oricse_agenda_interno.antecipacoes to authenticated
  using (
    public.oricse_clinica_ativa_obter() = clinica_id
    and public.oricse_usuario_pode_permissao(clinica_id,'recepcao.agenda')
  )
  with check (
    public.oricse_clinica_ativa_obter() = clinica_id
    and public.oricse_usuario_pode_permissao(clinica_id,'recepcao.agenda')
  );

-- Compartilha a avaliação exata entre a marcação, a consulta e o reagendamento.
create or replace function oricse_agenda_interno.pode_antecipar(p_item public.oricse_agendamentos_online)
returns boolean language sql stable security invoker set search_path = '' as $$
  select p_item.estado = 'confirmado' and p_item.inicio > now()
     and p_item.animal_id is not null and p_item.tutor_id is not null
     and p_item.serie_id is null
     and extract(epoch from (p_item.fim-p_item.inicio)) between 300 and 43200
     and mod(extract(epoch from (p_item.fim-p_item.inicio)),60)=0
     and p_item.tipo in ('Consulta','Retorno','Cirurgia','Vacina','Procedimento')
     and coalesce(p_item.dados->>'status_clinico','Agendado') = 'Agendado'
     and coalesce(p_item.dados->>'pagamento','Pendente') in ('Pendente','Presencial','Isento')
     and p_item.pagamento_confirmado_em is null
     and nullif(p_item.dados->>'pagamento_portal_id','') is null
     and nullif(p_item.dados->>'comanda_id','') is null
$$;
revoke all on function oricse_agenda_interno.pode_antecipar(public.oricse_agendamentos_online) from public, anon;
grant execute on function oricse_agenda_interno.pode_antecipar(public.oricse_agendamentos_online) to authenticated;

-- null consulta; true/false registram a decisão explícita da Recepção.
create or replace function public.oricse_agenda_antecipacao_preferencia(
  p_clinica uuid, p_agendamento uuid, p_habilitar boolean default null
)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare item public.oricse_agendamentos_online%rowtype;
begin
  if auth.uid() is null or public.oricse_clinica_ativa_obter() is distinct from p_clinica
    or public.oricse_usuario_pode_permissao(p_clinica,'recepcao.agenda') is not true then
    raise exception 'Sem acesso à agenda desta clínica.' using errcode='42501';
  end if;
  select a.* into item from public.oricse_agendamentos_online a
    where a.clinica_id=p_clinica and a.id=p_agendamento for update;
  if not found then raise exception 'Agendamento não encontrado nesta clínica.' using errcode='22023'; end if;

  if p_habilitar is false then
    delete from oricse_agenda_interno.antecipacoes where clinica_id=p_clinica and agendamento_id=p_agendamento;
    return false;
  end if;
  if oricse_agenda_interno.pode_antecipar(item) is not true then
    if p_habilitar is null then return false; end if;
    raise exception 'Só horários futuros confirmados, sem série ou vínculo financeiro, podem ser antecipados.' using errcode='22023';
  end if;
  if p_habilitar then
    insert into oricse_agenda_interno.antecipacoes as atual (agendamento_id,clinica_id,animal_id,tutor_id,inicio_original)
      values(item.id,item.clinica_id,item.animal_id,item.tutor_id,item.inicio)
      on conflict (agendamento_id) do update set
        animal_id=excluded.animal_id,tutor_id=excluded.tutor_id,inicio_original=excluded.inicio_original,registrado_em=now()
      where (atual.animal_id,atual.tutor_id,atual.inicio_original) is distinct from
        (excluded.animal_id,excluded.tutor_id,excluded.inicio_original);
    return true;
  end if;
  return exists (
    select 1 from oricse_agenda_interno.antecipacoes i where i.clinica_id=p_clinica
      and i.agendamento_id=item.id and i.animal_id=item.animal_id and i.tutor_id=item.tutor_id
      and i.inicio_original=item.inicio
  );
end $$;

create or replace function public.oricse_agenda_antecipacao_candidatos(
  p_clinica uuid, p_vaga uuid, p_selecionado uuid default null
)
returns table(agendamento_id uuid, inicio timestamptz, duracao integer, pet text, tutor text, tipo text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null or public.oricse_clinica_ativa_obter() is distinct from p_clinica
    or public.oricse_usuario_pode_permissao(p_clinica,'recepcao.agenda') is not true then
    raise exception 'Sem acesso à agenda desta clínica.' using errcode='42501';
  end if;
  return query
    select a.id,a.inicio,(extract(epoch from (a.fim-a.inicio))/60)::integer,
      coalesce(p.nome::text,nullif(a.animal_referencia,''),'Pet cadastrado'),
      coalesce(t.nome::text,'Tutor cadastrado'),a.tipo::text
    from public.oricse_agendamentos_online v
    join public.oricse_agendas_online g on g.id=v.agenda_id and g.clinica_id=v.clinica_id
    cross join lateral (select coalesce(nullif(g.timezone,''),'America/Sao_Paulo') fuso) z
    join oricse_agenda_interno.antecipacoes i on i.clinica_id=v.clinica_id
    join public.oricse_agendamentos_online a on a.id=i.agendamento_id and a.clinica_id=v.clinica_id
      and a.agenda_id=v.agenda_id and a.animal_id=i.animal_id and a.tutor_id=i.tutor_id
      and a.inicio=i.inicio_original
    left join public.oricse_animais p on p.id=a.animal_id and p.clinica_id=a.clinica_id
    left join public.tutores t on t.id=a.tutor_id and t.clinica_id=a.clinica_id
    where v.clinica_id=p_clinica and v.id=p_vaga and v.estado='cancelado' and v.inicio>now()
      and coalesce(v.dados->>'status_clinico','Cancelado')='Cancelado'
      and coalesce(v.dados->>'pagamento_requer_estorno','false')<>'true'
      and v.tipo not in ('Bloqueio de agenda','Banho e Tosa') and lower(g.tipo) !~ 'banho|tosa'
      and extract(dow from (v.inicio at time zone z.fuso))::integer = any(g.dias_semana)
      and (v.inicio at time zone z.fuso)::time >= g.inicio
      and a.id<>v.id and a.inicio>v.inicio and (p_selecionado is null or a.id=p_selecionado)
      and oricse_agenda_interno.pode_antecipar(a)
      and a.fim>a.inicio and a.fim-a.inicio<=v.fim-v.inicio
      and ((v.inicio+(a.fim-a.inicio)) at time zone z.fuso)::date = (v.inicio at time zone z.fuso)::date
      and ((v.inicio+(a.fim-a.inicio)) at time zone z.fuso)::time <= g.fim
      and not exists (
        select 1 from public.oricse_agendamentos_online o where o.clinica_id=v.clinica_id and (o.agenda_id=v.agenda_id or o.animal_id=a.animal_id) and o.id<>a.id
          and o.estado in ('confirmado','solicitado','reservado','pendente')
          and not (o.estado='reservado' and o.pagamento_expira_em is not null and o.pagamento_expira_em<=now())
          and o.inicio<v.inicio+(a.fim-a.inicio) and o.fim>v.inicio
      )
    order by i.registrado_em,a.inicio,a.id
    limit 12;
end $$;

-- Somente após confirmação humana do horário para o pet selecionado.
-- O reagendamento existente preserva nome de serviço, financeiro, histórico e prevenção de sobreposição.
create or replace function public.oricse_agenda_antecipacao_confirmar(
  p_clinica uuid, p_vaga uuid, p_agendamento uuid, p_inicio_esperado timestamptz
)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  item public.oricse_agendamentos_online%rowtype;
  vaga public.oricse_agendamentos_online%rowtype;
  fuso text;
  momento timestamp;
  n integer;
begin
  if auth.uid() is null or public.oricse_clinica_ativa_obter() is distinct from p_clinica
    or public.oricse_usuario_pode_permissao(p_clinica,'recepcao.agenda') is not true then
    raise exception 'Sem acesso à agenda desta clínica.' using errcode='42501';
  end if;
  select a.* into item from public.oricse_agendamentos_online a
    where a.clinica_id=p_clinica and a.id=p_agendamento for update;
  if not found or item.inicio is distinct from p_inicio_esperado then
    raise exception 'O agendamento mudou. Confira a agenda e a lista de espera.';
  end if;
  select a.* into vaga from public.oricse_agendamentos_online a
    where a.clinica_id=p_clinica and a.id=p_vaga and a.agenda_id=item.agenda_id;
  if not found or not exists (select 1 from public.oricse_agenda_antecipacao_candidatos(p_clinica,p_vaga,item.id)) then
    raise exception 'Este horário ou este pet não está mais disponível para antecipação. Confira a agenda.';
  end if;
  select coalesce(nullif(g.timezone,''),'America/Sao_Paulo') into fuso
    from public.oricse_agendas_online g where g.clinica_id=p_clinica and g.id=item.agenda_id;
  momento := vaga.inicio at time zone fuso;
  n := public.oricse_agenda_salvar_horarios(
    p_clinica,item.agenda_id,momento::date,momento::time,
    (extract(epoch from (item.fim-item.inicio))/60)::integer,item.tipo,item.tutor_id,item.animal_id,
    coalesce(item.dados->>'pagamento','Pendente'),item.observacoes,
    p_editar=>item.id,p_inicio_anterior=>p_inicio_esperado
  );
  delete from oricse_agenda_interno.antecipacoes where clinica_id=p_clinica and agendamento_id=item.id;
  return n;
end $$;

revoke all on function public.oricse_agenda_antecipacao_preferencia(uuid,uuid,boolean) from public, anon;
revoke all on function public.oricse_agenda_antecipacao_candidatos(uuid,uuid,uuid) from public, anon;
revoke all on function public.oricse_agenda_antecipacao_confirmar(uuid,uuid,uuid,timestamptz) from public, anon;
grant execute on function public.oricse_agenda_antecipacao_preferencia(uuid,uuid,boolean) to authenticated;
grant execute on function public.oricse_agenda_antecipacao_candidatos(uuid,uuid,uuid) to authenticated;
grant execute on function public.oricse_agenda_antecipacao_confirmar(uuid,uuid,uuid,timestamptz) to authenticated;
