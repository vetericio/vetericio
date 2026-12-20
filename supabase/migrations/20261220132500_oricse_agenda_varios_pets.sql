-- Recepção: cria os atendimentos independentes de um tutor em uma só transação.
-- A RPC já usada pela agenda valida RLS, vínculo, grade e concorrência com o Portal.
create or replace function public.oricse_agenda_salvar_varios_pets(
  p_clinica uuid, p_agenda uuid, p_tutor uuid, p_data date, p_horarios jsonb
)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  horario record;
  animais uuid[] := '{}'::uuid[];
  quantidade integer := 0;
begin
  if auth.uid() is null or public.oricse_usuario_pode_permissao(p_clinica, 'recepcao.agenda') is not true then
    raise exception 'Sem acesso à agenda desta clínica.' using errcode = '42501';
  end if;
  if p_tutor is null or p_agenda is null or p_data is null
    or jsonb_typeof(p_horarios) is distinct from 'array' then
    raise exception 'Selecione o tutor, a agenda, a data e os pets.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_horarios) not between 2 and 6 then
    raise exception 'Selecione de 2 a 6 pets do mesmo tutor.' using errcode = '22023';
  end if;

  -- Ordem fixa por faixa horária também evita ordem invertida de inserção entre lotes.
  for horario in
    select * from jsonb_to_recordset(p_horarios) as h(
      animal uuid, hora time, duracao integer, tipo text, pagamento text, obs text, servico uuid
    ) order by hora, animal
  loop
    if horario.animal is null or horario.animal = any(animais) then
      raise exception 'Selecione um pet diferente em cada atendimento.' using errcode = '22023';
    end if;
    if horario.tipo is null or horario.tipo not in ('Consulta','Retorno','Cirurgia','Vacina','Procedimento') then
      raise exception 'Selecione um tipo de atendimento clínico para cada pet.' using errcode = '22023';
    end if;
    animais := array_append(animais, horario.animal);
    quantidade := quantidade + public.oricse_agenda_salvar_horarios_catalogo(
      p_clinica, p_agenda, p_data, horario.hora, horario.duracao, horario.tipo,
      p_tutor, horario.animal, horario.pagamento, horario.obs,
      p_servico => horario.servico, p_alterar_servico => horario.servico is not null
    );
  end loop;

  if quantidade <> jsonb_array_length(p_horarios) then
    raise exception 'Não foi possível criar todos os horários.';
  end if;
  return quantidade;
end $$;

revoke all on function public.oricse_agenda_salvar_varios_pets(uuid,uuid,uuid,date,jsonb) from public,anon;
grant execute on function public.oricse_agenda_salvar_varios_pets(uuid,uuid,uuid,date,jsonb) to authenticated;
