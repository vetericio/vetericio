-- Recepção pode selecionar serviços clínicos da unidade ativa sem ler estoque ou preços.
-- A categoria de Banho e Tosa continua exclusiva de seu módulo.
create or replace function public.oricse_agenda_listar_servicos_clinicos(
  p_clinica uuid, p_servico uuid default null
)
returns table(id uuid, nome text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.nome
  from public.oricse_catalogo_itens i
  where auth.uid() is not null
    and public.oricse_usuario_pode_permissao(p_clinica,'recepcao.agenda') is true
    and public.oricse_clinica_ativa_obter() = p_clinica
    and i.clinica_id = p_clinica and i.tipo = 'servico' and i.ativo is true
    and coalesce(i.categoria,'') !~* '(^|[^[:alnum:]])(banho|tosa)([^[:alnum:]]|$)'
    and (p_servico is null or i.id = p_servico)
  order by i.nome, i.id
$$;
revoke all on function public.oricse_agenda_listar_servicos_clinicos(uuid,uuid) from public,anon,service_role;
grant execute on function public.oricse_agenda_listar_servicos_clinicos(uuid,uuid) to authenticated;

-- Mantém a validação, concorrência, série, histórico e pagamentos da agenda operacional.
-- O nome do catálogo é conferido no servidor e arquivado no horário junto do ID.
create or replace function public.oricse_agenda_salvar_horarios_catalogo(
  p_clinica uuid, p_agenda uuid, p_data date, p_hora time, p_duracao integer,
  p_tipo text, p_tutor uuid default null, p_animal uuid default null,
  p_pagamento text default 'Pendente', p_obs text default null,
  p_repeticoes integer default 1, p_passo_dias integer default 7,
  p_editar uuid default null, p_inicio_anterior timestamptz default null,
  p_toda_serie boolean default false,
  p_servico uuid default null, p_alterar_servico boolean default false
)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  agenda public.oricse_agendas_online%rowtype;
  item public.oricse_agendamentos_online%rowtype;
  item_serie public.oricse_agendamentos_online%rowtype;
  v_serie uuid;
  v_fuso text;
  v_nome text;
  v_especie text;
  v_data date;
  v_delta integer;
  v_inicio timestamptz;
  v_fim timestamptz;
  v_quantidade integer := 0;
  v_bloqueio boolean := p_tipo = 'Bloqueio de agenda';
  v_servico_nome text;
  v_servico_dados jsonb := '{}'::jsonb;
  i integer;
begin
  if auth.uid() is null or public.oricse_usuario_pode_permissao(p_clinica,'recepcao.agenda') is not true then
    raise exception 'Sem acesso à agenda desta clínica.' using errcode='42501';
  end if;
  if p_data is null or p_hora is null or p_duracao is null or p_duracao not between 5 and 720
    or p_repeticoes is null or p_repeticoes not between 1 and 24
    or p_passo_dias is null or p_passo_dias not in (7,14,28)
    or p_tipo is null or p_tipo not in ('Consulta','Retorno','Cirurgia','Banho e Tosa','Vacina','Procedimento','Bloqueio de agenda')
    or p_pagamento is null or p_pagamento not in ('Pendente','Presencial','Isento','Pago','Estornado')
    or length(coalesce(p_obs,'')) > 2000 then
    raise exception 'Confira os campos do horário.' using errcode='22023';
  end if;
  select a.* into agenda from public.oricse_agendas_online a where a.clinica_id=p_clinica and a.id=p_agenda;
  if not found or lower(agenda.tipo) ~ 'banho|tosa' then raise exception 'Agenda clínica não encontrada.'; end if;
  if p_alterar_servico is null or (not p_alterar_servico and p_servico is not null)
    or (p_alterar_servico and (p_toda_serie or p_tipo in ('Bloqueio de agenda','Banho e Tosa'))) then
    raise exception 'Não é possível vincular um serviço do catálogo a este horário.' using errcode='22023';
  end if;
  if p_alterar_servico and p_servico is not null then
    select s.nome into v_servico_nome from public.oricse_agenda_listar_servicos_clinicos(p_clinica,p_servico) s;
    if not found then
      raise exception 'Este serviço não está mais disponível para agendamento nesta clínica.' using errcode='22023';
    end if;
    v_servico_dados := jsonb_build_object('servico_catalogo_id',p_servico,'servico_catalogo_nome',v_servico_nome);
  end if;
  v_fuso := coalesce(nullif(agenda.timezone,''),'America/Sao_Paulo');
  if not v_bloqueio then
    select a.nome,a.especie into v_nome,v_especie from public.oricse_animais a
      where a.clinica_id=p_clinica and a.id=p_animal and a.tutor_id=p_tutor;
    if not found then raise exception 'Selecione um tutor e um animal vinculados nesta clínica.'; end if;
  else
    p_tutor := null;
    p_animal := null;
    p_pagamento := 'Isento';
    v_nome := 'Bloqueio de agenda';
  end if;

  if p_editar is not null then
    select a.* into item from public.oricse_agendamentos_online a where a.clinica_id=p_clinica
      and a.id=p_editar and a.agenda_id=p_agenda;
    if not found then raise exception 'Horário não encontrado nesta agenda.'; end if;
    if p_toda_serie and (item.serie_id is null or item.serie_excecao) then
      raise exception 'Este horário não pode alterar a série.';
    end if;
    if p_toda_serie then
      perform pg_advisory_xact_lock(hashtextextended(item.serie_id::text,0));
    end if;
    select a.* into item from public.oricse_agendamentos_online a where a.clinica_id=p_clinica
      and a.id=p_editar and a.agenda_id=p_agenda for update;
    if not found or item.inicio is distinct from p_inicio_anterior then
      raise exception 'O horário mudou. Atualize a agenda e tente novamente.';
    end if;
    if item.estado not in ('confirmado','solicitado')
      or coalesce(item.dados->>'status_clinico','Agendado') not in ('Agendado','Aguardando aprovação')
      or (item.origem='portal_tutor' and (item.pagamento_confirmado_em is not null
            or nullif(item.dados->>'pagamento_portal_id','') is not null)) then
      raise exception 'Este horário não pode ser alterado pelo editor.';
    end if;
    -- Um agendamento entre clínicas/pacientes não pode herdar a identidade
    -- de portal do tutor anterior ou converter uma reserva coletiva em bloqueio.
    if item.origem='portal_tutor' and (p_tutor is distinct from item.tutor_id or p_animal is distinct from item.animal_id) then
      raise exception 'Não é possível trocar o paciente de uma solicitação pelo Portal.';
    end if;
    if p_alterar_servico and item.origem is distinct from 'recepcao' then
      raise exception 'O serviço só pode ser alterado nos agendamentos da Recepção.' using errcode='22023';
    end if;
    v_delta := p_data - (item.inicio at time zone v_fuso)::date;
    if p_toda_serie and (item.serie_excecao or v_delta <> 0 or item.tipo <> p_tipo or item.tutor_id is distinct from p_tutor
          or item.animal_id is distinct from p_animal or item.inicio <= now()) then
      raise exception 'Na série, altere apenas hora, duração, pagamento e observações de horários futuros.';
    end if;

    for item_serie in
      select a.* from public.oricse_agendamentos_online a where a.clinica_id=p_clinica
        and a.agenda_id=p_agenda and (
          (not p_toda_serie and a.id=p_editar)
          or (p_toda_serie and a.serie_id=item.serie_id and not a.serie_excecao and a.inicio>now()
               and a.estado='confirmado' and a.origem='recepcao'
               and coalesce(a.dados->>'status_clinico','Agendado')='Agendado')
        ) order by a.inicio,a.id for update
    loop
      v_data := (item_serie.inicio at time zone v_fuso)::date + v_delta;
      v_inicio := (v_data + p_hora) at time zone v_fuso;
      v_fim := v_inicio + make_interval(mins=>p_duracao);
      if (v_inicio is distinct from item_serie.inicio and v_inicio <= now()) then
        raise exception 'Escolha um novo horário futuro.';
      end if;
      if not (extract(dow from v_data)::integer = any(agenda.dias_semana))
        or p_hora < agenda.inicio or (v_fim at time zone v_fuso)::date <> v_data
        or (v_fim at time zone v_fuso)::time > agenda.fim then
        raise exception 'O horário precisa caber na grade de %.', v_data;
      end if;
      update public.oricse_agendamentos_online a set
        inicio=v_inicio, fim=v_fim, tipo=p_tipo,tutor_id=p_tutor,animal_id=p_animal,
        tutor_auth_id=case when a.tutor_id is distinct from p_tutor then null else a.tutor_auth_id end,
        animal_referencia=v_nome, observacoes=nullif(btrim(p_obs),''),
        serie_excecao=case when not p_toda_serie and a.serie_id is not null then true else a.serie_excecao end,
        dados=(case when p_alterar_servico or p_tipo in ('Bloqueio de agenda','Banho e Tosa')
          then coalesce(a.dados,'{}'::jsonb) - 'servico_catalogo_id' - 'servico_catalogo_nome'
          else coalesce(a.dados,'{}'::jsonb) end)
          ||v_servico_dados||jsonb_build_object('pagamento',p_pagamento,'especie',v_especie)
          ||case when v_inicio<>a.inicio then jsonb_build_object('reagendado_em',now()) else '{}'::jsonb end,
        updated_at=now()
        where a.clinica_id=p_clinica and a.id=item_serie.id;
      v_quantidade := v_quantidade+1;
    end loop;
    if v_quantidade = 0 then raise exception 'Não há horários válidos para alterar.'; end if;
    return v_quantidade;
  end if;

  if p_toda_serie then raise exception 'Selecione um horário da série para editar.'; end if;
  if p_repeticoes > 1 then v_serie := gen_random_uuid(); end if;
  for i in 0 .. p_repeticoes-1 loop
    v_data := p_data+i*p_passo_dias;
    v_inicio := (v_data+p_hora) at time zone v_fuso;
    v_fim := v_inicio+make_interval(mins=>p_duracao);
    if p_repeticoes>1 and v_inicio<=now() then raise exception 'Séries devem iniciar no futuro.'; end if;
    if not (extract(dow from v_data)::integer = any(agenda.dias_semana)) or p_hora<agenda.inicio
      or (v_fim at time zone v_fuso)::date<>v_data or (v_fim at time zone v_fuso)::time>agenda.fim then
      raise exception 'O horário precisa caber na grade de %.',v_data;
    end if;
    insert into public.oricse_agendamentos_online
      (clinica_id,agenda_id,tutor_id,animal_id,animal_referencia,inicio,fim,tipo,estado,origem,dados,observacoes,serie_id)
      values(p_clinica,p_agenda,p_tutor,p_animal,v_nome,v_inicio,v_fim,p_tipo,'confirmado','recepcao',
        jsonb_build_object('status_clinico','Agendado','pagamento',p_pagamento,'especie',v_especie,'origem_recepcao',true)||v_servico_dados,
        nullif(btrim(p_obs),''),v_serie);
  end loop;
  return p_repeticoes;
exception when exclusion_violation then
  raise exception 'Conflito de horário em %. Nenhuma ocorrência foi alterada.',v_data using errcode='23P01';
end $$;
revoke all on function public.oricse_agenda_salvar_horarios_catalogo(uuid,uuid,date,time,integer,text,uuid,uuid,text,text,integer,integer,uuid,timestamptz,boolean,uuid,boolean) from public,anon;
grant execute on function public.oricse_agenda_salvar_horarios_catalogo(uuid,uuid,date,time,integer,text,uuid,uuid,text,text,integer,integer,uuid,timestamptz,boolean,uuid,boolean) to authenticated,service_role;

-- Compatibilidade com agendas e encaminhamentos já publicados.
create or replace function public.oricse_agenda_salvar_horarios(
  p_clinica uuid, p_agenda uuid, p_data date, p_hora time, p_duracao integer,
  p_tipo text, p_tutor uuid default null, p_animal uuid default null,
  p_pagamento text default 'Pendente', p_obs text default null,
  p_repeticoes integer default 1, p_passo_dias integer default 7,
  p_editar uuid default null, p_inicio_anterior timestamptz default null,
  p_toda_serie boolean default false
)
returns integer language sql security invoker set search_path = '' as $$
  select public.oricse_agenda_salvar_horarios_catalogo(
    p_clinica,p_agenda,p_data,p_hora,p_duracao,p_tipo,p_tutor,p_animal,p_pagamento,p_obs,
    p_repeticoes,p_passo_dias,p_editar,p_inicio_anterior,p_toda_serie,null,false
  )
$$;
revoke all on function public.oricse_agenda_salvar_horarios(uuid,uuid,date,time,integer,text,uuid,uuid,text,text,integer,integer,uuid,timestamptz,boolean) from public,anon;
grant execute on function public.oricse_agenda_salvar_horarios(uuid,uuid,date,time,integer,text,uuid,uuid,text,text,integer,integer,uuid,timestamptz,boolean) to authenticated;
