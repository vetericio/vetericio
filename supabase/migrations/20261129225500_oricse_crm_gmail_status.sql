begin;
create function public.oricse_crm_gmail_aplicar_status(p_linhas jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare quantidade integer;
begin
  if jsonb_typeof(p_linhas) is distinct from 'array' or octet_length(p_linhas::text) > 80000 then
    raise exception 'Lote de sincronização inválido.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) > 250 then
    raise exception 'Lote de sincronização muito grande.' using errcode = '22023';
  end if;
  update public.oricse_crm_comercial_contatos c
    set status_email = gmail.status
    from (
      select x.email, case when bool_or(x.status = 'respondido') then 'respondido' else 'enviado' end as status
      from jsonb_to_recordset(p_linhas) x(email text, status text)
      where x.status in ('enviado', 'respondido') and x.email = lower(btrim(x.email))
      group by x.email
    ) gmail
    where c.email=gmail.email and c.excluido_em is null and c.nao_contatar is false
      and (c.status_email = 'nao_enviado' or
           (gmail.status = 'respondido' and c.status_email in ('enviado','nao_respondido')));
  get diagnostics quantidade = row_count;
  return quantidade;
end;
$$;
revoke all on function public.oricse_crm_gmail_aplicar_status(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.oricse_crm_gmail_aplicar_status(jsonb) to service_role;
commit;
