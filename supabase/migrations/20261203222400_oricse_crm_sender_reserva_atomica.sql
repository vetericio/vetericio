begin;

-- Select and reserve in one transaction and keep image payloads out of the queue scan.
create function public.oricse_crm_sender_reservar_proxima()
returns table(id uuid,estado text,sender_estado text,sender_grupo_id text,sender_campanha_id text,
  reserva uuid,total integer,caixa_email text)
language sql security definer set search_path='' as $$
  with candidato as materialized (
    select c.id from public.oricse_crm_campanhas_agendadas c
      where c.provedor='sender' and c.estado='agendada' and c.horario<=statement_timestamp()
        and c.sender_estado in ('pendente','preparando','pronta','despachando','reconciliando')
        and (c.sender_reserva is null or c.sender_reserva_ate<=statement_timestamp())
      order by c.horario,c.id limit 1 for update skip locked
  ), tomada as (
    update public.oricse_crm_campanhas_agendadas c
      set sender_reserva=gen_random_uuid(),sender_reserva_ate=statement_timestamp()+interval '3 minutes'
    from candidato p where c.id=p.id
    returning c.id,c.estado,c.sender_estado,c.sender_grupo_id,c.sender_campanha_id,c.sender_reserva,c.total,c.caixa_email
  )
  select t.id,t.estado,t.sender_estado,t.sender_grupo_id,t.sender_campanha_id,t.sender_reserva,t.total,t.caixa_email from tomada t
$$;
revoke all on function public.oricse_crm_sender_reservar_proxima() from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_reservar_proxima() to service_role;

commit;
