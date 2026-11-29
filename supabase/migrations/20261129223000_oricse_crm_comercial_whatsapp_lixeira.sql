begin;
alter table public.oricse_crm_comercial_contatos
  add column status_whatsapp text not null default 'nao_enviado'
    check (status_whatsapp in ('nao_enviado','enviado')),
  add column excluido_em timestamptz,
  add column excluido_por uuid,
  add constraint oricse_crm_comercial_lixeira_autor
    check ((excluido_em is null) = (excluido_por is null));

create function public.oricse_crm_comercial_marcar_lixeira()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.excluido_em is null then
    new.excluido_por := null;
  elsif old.excluido_em is null then
    new.excluido_em := clock_timestamp();
    new.excluido_por := (select auth.uid());
  else
    new.excluido_em := old.excluido_em;
    new.excluido_por := old.excluido_por;
  end if;
  return new;
end;
$$;
revoke all on function public.oricse_crm_comercial_marcar_lixeira() from public, anon, authenticated;
create trigger oricse_crm_comercial_lixeira_autor
before update of excluido_em on public.oricse_crm_comercial_contatos
for each row execute function public.oricse_crm_comercial_marcar_lixeira();

grant update (status_whatsapp, excluido_em) on public.oricse_crm_comercial_contatos to authenticated;
commit;
