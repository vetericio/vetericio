begin;
create function public.oricse_crm_comercial_resumo_v2() returns jsonb
language sql stable security invoker set search_path='' as $$
  with contatos as materialized (
    select c.status,c.status_email from public.oricse_crm_comercial_contatos c
    where c.excluido_em is null and (select public.oricse_is_platform_admin())
  ), email as (
    select status_email,chaves.quantidade from (select status_email,count(*) quantidade from contatos group by status_email) chaves
  ), funil as (
    select status,count(*) quantidade from contatos group by status
  )
  select jsonb_build_object(
    'email',coalesce((select jsonb_object_agg(email.status_email,email.quantidade) from email),'{}'::jsonb),
    'funil',coalesce((select jsonb_object_agg(funil.status,funil.quantidade) from funil),'{}'::jsonb)
  )
$$;
revoke all on function public.oricse_crm_comercial_resumo_v2() from public,anon;
grant execute on function public.oricse_crm_comercial_resumo_v2() to authenticated;
commit;
