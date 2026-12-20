-- Consultório só lê a referência do Serviço para o atendimento já vinculado;
-- não recebe acesso à agenda nem a valores, observações ou dados do tutor.
create or replace function public.oricse_atendimento_servico_agendado(
  p_clinica uuid, p_agendamento uuid, p_animal uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  agendamento_dados jsonb;
begin
  if (select auth.uid()) is null
    or public.oricse_clinica_ativa_obter() is distinct from p_clinica
    or public.oricse_usuario_pode_permissao(p_clinica, 'consultorio.atendimentos') is not true
    or not exists (
      select 1 from public.clinicas c
      where c.id = p_clinica and c.status = 'ativa' and c.excluido_em is null
    )
  then
    raise exception 'Sem acesso ao serviço deste atendimento.' using errcode = '42501';
  end if;
  select a.dados into agendamento_dados
  from public.oricse_agendamentos_online a
  join public.oricse_animais pet
    on pet.clinica_id = a.clinica_id and pet.id = a.animal_id and pet.tutor_id = a.tutor_id
  where a.clinica_id = p_clinica and a.id = p_agendamento and a.animal_id = p_animal
    and a.estado = 'confirmado';
  if not found then
    raise exception 'Agendamento indisponível para este atendimento.' using errcode = 'P0002';
  end if;
  if nullif(agendamento_dados->>'servico_catalogo_id', '') is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', agendamento_dados->>'servico_catalogo_id',
    'nome', agendamento_dados->>'servico_catalogo_nome'
  );
end;
$$;
revoke all on function public.oricse_atendimento_servico_agendado(uuid,uuid,uuid)
from public, anon, authenticated, service_role;
grant execute on function public.oricse_atendimento_servico_agendado(uuid,uuid,uuid) to authenticated;
