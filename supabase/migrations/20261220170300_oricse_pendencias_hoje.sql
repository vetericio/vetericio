begin;

-- Não amplia acesso às tabelas: o atalho só devolve contagens e o período;
-- null significa sem permissão para abrir o destino, e não zero.
create function public.oricse_inicio_pendencias_hoje(p_clinica uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  fuso text;
  hoje date;
  inicio timestamptz;
  fim timestamptz;
  fila bigint;
  comandas bigint;
  retornos bigint;
begin
  if (select auth.uid()) is null
    or p_clinica is null
    or public.oricse_clinica_ativa_obter() is distinct from p_clinica
    or not exists (
      select 1 from public.clinicas c
      where c.id = p_clinica and c.status = 'ativa' and c.excluido_em is null
    )
  then
    raise exception using errcode='42501', message='Sem acesso às pendências desta clínica.';
  end if;

  -- Não há fuso na tabela de clínicas. Use a configuração operacional quando
  -- todas as agendas com fuso informado concordam; em falta/conflito, Brasília.
  select case when count(distinct nullif(btrim(a.timezone),'')) = 1
    then min(nullif(btrim(a.timezone),'')) end into fuso
  from public.oricse_agendas_online a where a.clinica_id = p_clinica;
  if fuso is null or not exists (select 1 from pg_catalog.pg_timezone_names f where f.name = fuso) then
    fuso := 'America/Sao_Paulo';
  end if;
  hoje := (statement_timestamp() at time zone fuso)::date;
  inicio := hoje::timestamp at time zone fuso;
  fim := (hoje + 1)::timestamp at time zone fuso;

  if public.oricse_usuario_pode_permissao(p_clinica, 'recepcao.agenda') is true
    or public.oricse_usuario_pode_permissao(p_clinica, 'consultorio.atendimentos') is true
  then
    -- Mesmo recorte da Jornada publicada: só o último evento conta, e só
    -- quando pertence à chamada atual (uma chamada nova não herda responsável).
    select count(*) into fila
    from public.oricse_fila_espera q
    left join lateral (
      select e.chamado_em, e.evento
      from oricse_private.fila_jornada_eventos e
      where e.clinica_id = q.clinica_id and e.item_id = q.id
      order by e.ordem desc limit 1
    ) ultimo on true
    where q.clinica_id = p_clinica
      and q.chamado_em >= inicio and q.chamado_em < fim
      and lower(q.status) not in ('aguardando', 'waiting')
      and (ultimo.chamado_em is distinct from q.chamado_em or ultimo.evento is null);
  end if;

  if public.oricse_usuario_pode_permissao(p_clinica, 'caixa.comandas') is true then
    -- É a chave gravada na finalização atômica do atendimento, não o texto da
    -- origem. Pago, cortesia quitada, cancelado e orçamento não entram.
    select count(*) into comandas
    from public.oricse_portal_comandas c
    where c.clinica_id = p_clinica
      and c.atendimento_registro_id is not null and c.orcamento_portal_id is null
      and c.aberta_em >= inicio and c.aberta_em < fim and c.status = 'Aberta' and c.saldo > 0;
  end if;

  -- O CRM autoriza essas três permissões na rota e no endpoint de leitura.
  -- Consultório/Recepção isolados podem ter outra operação clínica, mas não
  -- recebem um link/contagem para a área de CRM sem acesso à rota existente.
  if public.oricse_usuario_pode_permissao(p_clinica, 'crm.visualizar') is true
    or public.oricse_usuario_pode_permissao(p_clinica, 'crm.enviar') is true
    or public.oricse_usuario_pode_permissao(p_clinica, 'crm.gerenciar') is true
  then
    select count(*) into retornos
    from public.oricse_crm_retornos r
    join public.oricse_animais a on a.id = r.animal_id
      and a.clinica_id = r.clinica_id and a.tutor_id = r.tutor_id
    join public.tutores t on t.id = r.tutor_id and t.clinica_id = r.clinica_id
    where r.clinica_id = p_clinica and r.data_prevista = hoje and r.status = 'a_confirmar';
  end if;
  return jsonb_build_object(
    'dia', hoje, 'inicio', inicio, 'fim', fim,
    'fila', fila, 'comandas', comandas, 'retornos', retornos
  );
end;
$$;
revoke all on function public.oricse_inicio_pendencias_hoje(uuid) from public, anon, authenticated, service_role;
grant execute on function public.oricse_inicio_pendencias_hoje(uuid) to authenticated;

commit;
