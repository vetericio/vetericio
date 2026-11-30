alter table public.oricse_crm_campanhas_destinos
  add column resposta_conferida_em timestamptz,
  add column resposta_detectada_em timestamptz;
create index oricse_crm_descadastros_historico_campanha_hash
  on public.oricse_crm_descadastros_historico(campanha_id,hash_email,instante) where evento='descadastro';

create function public.oricse_crm_campanha_destinatarios(p_campanha uuid,p_filtro text default 'todos',p_pagina integer default 0)
returns table(total bigint, itens jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral' using errcode='42501';
  end if;
  if p_filtro is null or p_filtro not in ('todos','respondido','descadastrado') or p_pagina is null or p_pagina not between 0 and 2000 then
    raise exception 'Filtro inválido' using errcode='22023';
  end if;
  return query
  with descadastros_da_campanha as materialized (
    select h.hash_email,max(h.instante) instante
    from public.oricse_crm_descadastros_historico h where h.campanha_id=p_campanha and h.evento='descadastro'
    group by h.hash_email
  ), base as materialized (
    select d.contato_id,coalesce(c.email,b.email) email,c.nome,
      d.resposta_conferida_em,d.resposta_detectada_em,
      (b.hash_email is not null and b.reativado_em is null) descadastrado,
      b.descadastrado_em,b.reativado_em,
      coalesce(h.instante,case when b.campanha_id=p_campanha then b.descadastrado_em end) descadastro_nesta_campanha_em
    from public.oricse_crm_campanhas_destinos d
    join public.oricse_crm_campanhas_agendadas a on a.id=d.campanha_id and a.autor_id=(select auth.uid())
    left join descadastros_da_campanha h on h.hash_email=d.hash_email
    left join public.oricse_crm_comercial_contatos c on c.id=d.contato_id and sha256(convert_to(c.email,'UTF8'))=d.hash_email
    left join public.oricse_crm_descadastros_email b on b.hash_email=d.hash_email
    where d.campanha_id=p_campanha and d.estado='enviado'
      and (p_filtro<>'respondido' or d.resposta_detectada_em is not null)
      and (p_filtro<>'descadastrado' or h.instante is not null or b.campanha_id=p_campanha or (b.hash_email is not null and b.reativado_em is null))
  ), pagina as (
    select * from base order by contato_id limit 40 offset p_pagina*40
  )
  select (select count(*) from base),coalesce((select jsonb_agg(to_jsonb(p) order by p.contato_id) from pagina p),'[]'::jsonb);
end $$;

create function public.oricse_crm_campanha_conversas(p_campanha uuid,p_autor uuid,p_depois uuid default null)
returns table(contato_id uuid,email text,caixa text,mensagem_id text,conversa_id text)
language sql stable security definer set search_path='' as $$
  select d.contato_id,k.email,c.caixa_email,d.mensagem_id,d.conversa_id
  from public.oricse_crm_campanhas_destinos d
  join public.oricse_crm_campanhas_agendadas c on c.id=d.campanha_id
  join public.oricse_crm_comercial_contatos k on k.id=d.contato_id and sha256(convert_to(k.email,'UTF8'))=d.hash_email
  where c.id=p_campanha and c.autor_id=p_autor and d.estado='enviado' and d.mensagem_id is not null and d.conversa_id is not null
    and (p_depois is null or d.contato_id>p_depois)
  order by d.contato_id limit 15
$$;

create function public.oricse_crm_campanha_gravar_respostas(p_campanha uuid,p_autor uuid,p_dados jsonb)
returns integer
language plpgsql security definer set search_path='' as $$
declare v_n integer;
begin
  if jsonb_typeof(p_dados) is distinct from 'array' or jsonb_array_length(p_dados)>15 then
    raise exception 'Lote inválido' using errcode='22023'; end if;
  update public.oricse_crm_campanhas_destinos d set
    resposta_conferida_em=clock_timestamp(),
    resposta_detectada_em=case when x.respondido then coalesce(d.resposta_detectada_em,clock_timestamp()) else d.resposta_detectada_em end
  from jsonb_to_recordset(p_dados) x(contato_id uuid,mensagem_id text,conversa_id text,respondido boolean)
  where d.campanha_id=p_campanha and exists(select 1 from public.oricse_crm_campanhas_agendadas a where a.id=p_campanha and a.autor_id=p_autor)
    and d.estado='enviado' and d.contato_id=x.contato_id
    and d.mensagem_id=x.mensagem_id and d.conversa_id=x.conversa_id and x.respondido is not null;
  get diagnostics v_n=row_count;
  return v_n;
end $$;

revoke all on function public.oricse_crm_campanha_destinatarios(uuid,text,integer),
  public.oricse_crm_campanha_conversas(uuid,uuid,uuid),public.oricse_crm_campanha_gravar_respostas(uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_destinatarios(uuid,text,integer) to authenticated;
grant execute on function public.oricse_crm_campanha_conversas(uuid,uuid,uuid),
  public.oricse_crm_campanha_gravar_respostas(uuid,uuid,jsonb) to service_role;
