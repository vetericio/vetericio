begin;
-- Agenda secundária por caixa, nunca vinculada a calendários já existentes.
create table public.oricse_crm_campanhas_google_agendas (
  conta text primary key,
  estado text not null check (estado in ('criando','pronta','falhou')),
  calendario_id text,
  check ((estado='pronta')=(calendario_id is not null))
);
alter table public.oricse_crm_campanhas_google_agendas enable row level security;
alter table public.oricse_crm_campanhas_google_agendas force row level security;
revoke all on table public.oricse_crm_campanhas_google_agendas from public,anon,authenticated,service_role;
grant select,insert,update on table public.oricse_crm_campanhas_google_agendas to service_role;

alter table public.oricse_crm_campanhas_agendadas
  add column google_evento_id text,
  add column google_estado text not null default 'pendente'
    check (google_estado in ('pendente','reservado','espelhado','removido','falhou')),
  add column google_reserva_ate timestamptz,
  add column google_reserva uuid;
grant select(id,horario,estado,caixa_email,google_evento_id,google_estado,google_reserva,google_reserva_ate),
  update(google_evento_id,google_estado,google_reserva,google_reserva_ate)
  on public.oricse_crm_campanhas_agendadas to service_role;

create function public.oricse_crm_campanha_trabalho()
returns table(envio boolean,marcador boolean,agenda boolean)
language sql security definer set search_path='' as $$
  select
    exists(select 1 from public.oricse_crm_campanhas_agendadas c
      where c.estado='agendada' and c.horario<=now())
      or exists(select 1 from public.oricse_crm_campanhas_destinos d where d.estado in ('reservado','em_envio') and d.reserva_ate<=now()),
    exists(select 1 from public.oricse_crm_campanhas_destinos d where d.estado='enviado'
      and d.marcador_estado in ('pendente','reservado') and d.marcador_apto_em<=now()),
    exists(select 1 from public.oricse_crm_campanhas_agendadas c
      where (c.estado<>'cancelada' and (c.google_estado='pendente' or (c.google_estado='reservado' and c.google_reserva_ate<=now())))
         or (c.estado='cancelada' and c.google_estado in ('espelhado','reservado')))
$$;
revoke all on function public.oricse_crm_campanha_trabalho() from public,anon,authenticated;
grant execute on function public.oricse_crm_campanha_trabalho() to service_role;

create function public.oricse_crm_campanha_reservar_agenda(p_conta text)
returns table(id uuid,horario timestamptz,cancelar boolean,reserva uuid)
language sql security definer set search_path='' as $$
  with candidata as (
    select c.id
    from public.oricse_crm_campanhas_agendadas c
    where c.caixa_email=p_conta and (
      (c.estado<>'cancelada' and c.google_estado in ('pendente','reservado') and coalesce(c.google_reserva_ate,'-infinity')<=now())
      or (c.estado='cancelada' and c.google_estado in ('espelhado','reservado') and coalesce(c.google_reserva_ate,'-infinity')<=now())
    )
    order by (c.estado='cancelada') desc,c.horario,c.id
    limit 1 for update skip locked
  ), reservada as (
    update public.oricse_crm_campanhas_agendadas c set google_estado='reservado',google_reserva=gen_random_uuid(),
      google_reserva_ate=now()+interval '2 minutes'
    from candidata x where c.id=x.id returning c.id,c.horario,c.estado,c.google_reserva
  )
  select r.id,r.horario,r.estado='cancelada',r.google_reserva from reservada r;
$$;
revoke all on function public.oricse_crm_campanha_reservar_agenda(text) from public,anon,authenticated;
grant execute on function public.oricse_crm_campanha_reservar_agenda(text) to service_role;

create function public.oricse_crm_campanha_espelhos()
returns table(campanha_id uuid,google_estado text)
language sql security definer set search_path='' as $$
  select c.id,c.google_estado from public.oricse_crm_campanhas_agendadas c
  where c.autor_id=(select auth.uid()) and (select public.oricse_is_platform_admin())
  order by c.criada_em desc limit 50
$$;
revoke all on function public.oricse_crm_campanha_espelhos() from public,anon;
grant execute on function public.oricse_crm_campanha_espelhos() to authenticated;
commit;
