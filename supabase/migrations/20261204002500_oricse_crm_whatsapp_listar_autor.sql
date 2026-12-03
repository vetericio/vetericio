create or replace function public.oricse_crm_whatsapp_listar()
returns table(id uuid,titulo text,mensagem text,estado text,criado_em timestamptz,total bigint,enviados bigint)
language sql stable security definer set search_path='' as $$
  select c.id,c.titulo,c.mensagem,c.estado,c.criado_em,count(d.contato_id),
    count(d.contato_id) filter (where d.enviado_em is not null or d.ja_enviado)
  from public.oricse_crm_whatsapp_campanhas c
  join public.oricse_crm_whatsapp_campanhas_destinos d on d.campanha_id=c.id
  where c.autor_id=(select auth.uid()) and (select public.oricse_is_platform_admin()) is true
  group by c.id order by (c.estado='ativa') desc,c.criado_em desc
  limit 100
$$;
