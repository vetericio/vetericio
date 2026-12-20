begin;

-- Trilha operacional privada. Não altera a fila, o prontuário ou o portal.
create table oricse_private.fila_jornada_eventos (
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  item_id uuid not null,
  ordem integer not null check (ordem > 0),
  chamado_em timestamptz not null,
  evento text not null check (evento in ('alterado','encerrado','voltou')),
  setor text check (setor in ('recepcao','triagem','consultorio','exames','internacao','procedimento','alta')),
  responsavel_id uuid,
  responsavel_nome text,
  proximo_passo text check (proximo_passo in ('triagem','avaliacao','exame','resultado','procedimento','monitoramento','orientacoes','liberacao')),
  autor_id uuid not null,
  autor_nome text not null,
  registrado_em timestamptz not null default clock_timestamp(),
  primary key (clinica_id, item_id, ordem),
  check (evento <> 'alterado' or (setor is not null and proximo_passo is not null and responsavel_id is not null))
);

alter table oricse_private.fila_jornada_eventos enable row level security;
revoke all on oricse_private.fila_jornada_eventos from public, anon, authenticated, service_role;

create function oricse_private.fila_jornada_validar(p_clinica uuid)
returns void language plpgsql stable set search_path='' as $$
begin
  if auth.uid() is null or p_clinica is null
    or public.oricse_clinica_ativa_obter() is distinct from p_clinica
    or not (
      coalesce(public.oricse_usuario_pode_permissao(p_clinica,'recepcao.agenda'),false)
      or coalesce(public.oricse_usuario_pode_permissao(p_clinica,'consultorio.atendimentos'),false)
    ) then
    raise exception using errcode='42501', message='A jornada é restrita à equipe da clínica ativa.';
  end if;
end;
$$;

create function public.oricse_fila_jornada_tela(p_clinica uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform oricse_private.fila_jornada_validar(p_clinica);
  return jsonb_build_object(
    'equipe', (
      select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'nome',coalesce(nullif(btrim(u.username),''),'Usuário da clínica'))
        order by u.username,m.user_id),'[]'::jsonb)
      from public.clinica_usuarios m join public.app_users u on u.user_id=m.user_id
      where m.clinica_id=p_clinica and m.ativo and coalesce(u.role,'') <> 'admin'
    ),
    'pacientes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',q.id,'animalId',q.animal_id,'animalNome',coalesce(a.nome,'Paciente'),
        'especie',a.especie,'chegadaEm',q.chegada_em,'chamadoEm',q.chamado_em,
        'revisao',coalesce(e.ordem,0),
        'evento',case when e.chamado_em=q.chamado_em and e.evento <> 'voltou' then e.evento end,
        'setor',case when e.chamado_em=q.chamado_em and e.evento='alterado' then e.setor end,
        'responsavelId',case when e.chamado_em=q.chamado_em and e.evento='alterado' then e.responsavel_id end,
        'responsavelNome',case when e.chamado_em=q.chamado_em and e.evento='alterado' then e.responsavel_nome end,
        'proximoPasso',case when e.chamado_em=q.chamado_em and e.evento='alterado' then e.proximo_passo end,
        'atualizadoEm',case when e.chamado_em=q.chamado_em and e.evento <> 'voltou' then e.registrado_em end
      ) order by q.chamado_em desc,q.id),'[]'::jsonb)
      from public.oricse_fila_espera q
      left join public.oricse_animais a on a.clinica_id=q.clinica_id and a.id=q.animal_id
      left join lateral (
        select s.* from oricse_private.fila_jornada_eventos s
        where s.clinica_id=q.clinica_id and s.item_id=q.id order by s.ordem desc limit 1
      ) e on true
      where q.clinica_id=p_clinica and q.chamado_em is not null
        and lower(q.status) not in ('aguardando','waiting')
        and not coalesce(e.chamado_em=q.chamado_em and e.evento='voltou',false)
    )
  );
end;
$$;

create function public.oricse_fila_jornada_historico(p_clinica uuid,p_item uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform oricse_private.fila_jornada_validar(p_clinica);
  if not exists(select 1 from public.oricse_fila_espera q where q.clinica_id=p_clinica and q.id=p_item)
    and not exists(select 1 from oricse_private.fila_jornada_eventos e where e.clinica_id=p_clinica and e.item_id=p_item) then
    raise exception using errcode='22023', message='Registro da fila indisponível.';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'revisao',e.ordem,'evento',e.evento,'chamadoEm',e.chamado_em,'setor',e.setor,'responsavelNome',e.responsavel_nome,
      'proximoPasso',e.proximo_passo,'autorNome',e.autor_nome,'atualizadoEm',e.registrado_em
    ) order by e.ordem desc),'[]'::jsonb)
    from oricse_private.fila_jornada_eventos e where e.clinica_id=p_clinica and e.item_id=p_item
  );
end;
$$;

create function public.oricse_fila_jornada_atualizar(
  p_clinica uuid,p_item uuid,p_chamado_em timestamptz,p_revisao integer,p_evento text,
  p_setor text default null,p_responsavel uuid default null,p_proximo_passo text default null
) returns integer language plpgsql security definer set search_path='' as $$
declare
  fila public.oricse_fila_espera%rowtype;
  anterior oricse_private.fila_jornada_eventos%rowtype;
  autor uuid:=auth.uid();
  autor_nome text;
  responsavel_nome text;
  revisao integer;
begin
  perform oricse_private.fila_jornada_validar(p_clinica);
  -- Serializa transições por atendimento e rejeita edição baseada em uma chamada antiga.
  select q.* into fila from public.oricse_fila_espera q
    where q.clinica_id=p_clinica and q.id=p_item for update;
  if not found or fila.chamado_em is null or fila.chamado_em is distinct from p_chamado_em
    or lower(fila.status) in ('aguardando','waiting') then
    raise exception using errcode='40001', message='A fila mudou. Abra o atendimento novamente.';
  end if;
  select e.* into anterior from oricse_private.fila_jornada_eventos e
    where e.clinica_id=p_clinica and e.item_id=p_item order by e.ordem desc limit 1;
  revisao:=coalesce(anterior.ordem,0);
  if revisao is distinct from p_revisao or (anterior.chamado_em=fila.chamado_em and anterior.evento in ('encerrado','voltou')) then
    raise exception using errcode='40001', message='A fila mudou. Abra o atendimento novamente.';
  end if;
  if p_evento is null or p_evento not in ('alterado','encerrado','voltou') then
    raise exception using errcode='22023', message='Ação inválida para a jornada.';
  end if;
  if p_evento='alterado' then
    if p_setor is null or p_setor not in ('recepcao','triagem','consultorio','exames','internacao','procedimento','alta')
      or p_proximo_passo is null or p_proximo_passo not in ('triagem','avaliacao','exame','resultado','procedimento','monitoramento','orientacoes','liberacao') then
      raise exception using errcode='22023', message='Selecione o setor e o próximo passo.';
    end if;
    select coalesce(nullif(btrim(u.username),''),'Usuário da clínica') into responsavel_nome
    from public.clinica_usuarios m join public.app_users u on u.user_id=m.user_id
    where m.clinica_id=p_clinica and m.user_id=p_responsavel and m.ativo and coalesce(u.role,'') <> 'admin';
    if not found then
      raise exception using errcode='22023', message='Selecione um responsável ativo da própria clínica.';
    end if;
  elsif p_evento='voltou' then
    perform public.oricse_fila_operar(p_clinica=>p_clinica,p_acao=>'voltar',p_item=>p_item);
  end if;
  select nullif(btrim(u.username),'') into autor_nome from public.app_users u where u.user_id=autor;
  insert into oricse_private.fila_jornada_eventos(
    clinica_id,item_id,ordem,chamado_em,evento,setor,responsavel_id,responsavel_nome,proximo_passo,autor_id,autor_nome
  ) values (p_clinica,p_item,revisao+1,fila.chamado_em,p_evento,
    case when p_evento='alterado' then p_setor end,
    case when p_evento='alterado' then p_responsavel end,responsavel_nome,
    case when p_evento='alterado' then p_proximo_passo end,autor,coalesce(autor_nome,'Equipe da clínica'));
  return revisao+1;
end;
$$;

revoke all on function oricse_private.fila_jornada_validar(uuid) from public, anon, authenticated, service_role;
revoke all on function public.oricse_fila_jornada_tela(uuid),
  public.oricse_fila_jornada_historico(uuid,uuid),
  public.oricse_fila_jornada_atualizar(uuid,uuid,timestamptz,integer,text,text,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function public.oricse_fila_jornada_tela(uuid),
  public.oricse_fila_jornada_historico(uuid,uuid),
  public.oricse_fila_jornada_atualizar(uuid,uuid,timestamptz,integer,text,text,uuid,text)
  to authenticated;
commit;
