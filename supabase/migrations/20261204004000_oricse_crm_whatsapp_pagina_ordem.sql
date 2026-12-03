create or replace function public.oricse_crm_whatsapp_pagina(p_campanha uuid,p_pagina integer default 0)
returns table(total integer,amostra jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral' using errcode='42501'; end if;
  if p_pagina is null or p_pagina not between 0 and 2000 or not exists (
    select 1 from public.oricse_crm_whatsapp_campanhas k
    where k.id=p_campanha and k.autor_id=(select auth.uid())) then
    raise exception 'Campanha ou página inválida' using errcode='22023'; end if;
  return query with base as materialized (
    select d.contato_id,c.nome,c.cidade,c.uf,c.whatsapp,
      case when d.enviado_em is not null or d.ja_enviado then 'enviado' else 'nao_enviado' end status_whatsapp,
      coalesce(c.nao_contatar,true) or c.excluido_em is not null
        or c.autorizacao_email_em is null or c.autorizacao_email_fonte is null nao_contatar
    from public.oricse_crm_whatsapp_campanhas_destinos d
    left join public.oricse_crm_comercial_contatos c on c.id=d.contato_id
    where d.campanha_id=p_campanha
  )
  select (select count(*)::integer from base),coalesce((
    select jsonb_agg(to_jsonb(p) order by p.id) from (
      select contato_id id,nome,cidade,uf,whatsapp,status_whatsapp,nao_contatar
      from base order by contato_id offset p_pagina*50 limit 50
    ) p),'[]'::jsonb);
end $$;
