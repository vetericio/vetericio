begin;

create table public.oricse_crm_whatsapp_campanhas (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid not null references auth.users(id),
  titulo text not null check (char_length(titulo) between 1 and 120),
  mensagem text not null check (char_length(mensagem) between 1 and 800),
  publico jsonb not null check (coalesce(public.oricse_crm_campanha_publico_valido(publico),false)),
  estado text not null default 'ativa' check (estado in ('ativa','concluida','encerrada')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.oricse_crm_whatsapp_campanhas_destinos (
  campanha_id uuid not null references public.oricse_crm_whatsapp_campanhas(id) on delete cascade,
  contato_id uuid not null references public.oricse_crm_comercial_contatos(id),
  ja_enviado boolean not null default false,
  enviado_em timestamptz,
  enviado_por uuid references auth.users(id),
  primary key (campanha_id,contato_id),
  check ((enviado_em is null) = (enviado_por is null))
);
create index on public.oricse_crm_whatsapp_campanhas_destinos(campanha_id,enviado_em,contato_id);
create index on public.oricse_crm_whatsapp_campanhas(autor_id,estado,criado_em desc);

-- A aplicação acessa estas tabelas somente pelas funções abaixo.
revoke all on public.oricse_crm_whatsapp_campanhas,public.oricse_crm_whatsapp_campanhas_destinos from public,anon,authenticated;
alter table public.oricse_crm_whatsapp_campanhas enable row level security;
alter table public.oricse_crm_whatsapp_campanhas_destinos enable row level security;

create function public.oricse_crm_whatsapp_criar(p_titulo text,p_mensagem text,p_publico jsonb,p_total integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_total integer;
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral' using errcode='42501'; end if;
  if p_titulo is null or char_length(btrim(p_titulo)) not between 1 and 120
    or p_mensagem is null or char_length(btrim(p_mensagem)) not between 1 and 800
    or public.oricse_crm_campanha_publico_valido(p_publico) is not true
    or p_total is null or p_total not between 1 and 100000 then
    raise exception 'Confira o título, a mensagem e o público' using errcode='22023'; end if;
  insert into public.oricse_crm_whatsapp_campanhas(autor_id,titulo,mensagem,publico)
    values ((select auth.uid()),btrim(p_titulo),btrim(p_mensagem),p_publico) returning id into v_id;
  insert into public.oricse_crm_whatsapp_campanhas_destinos(campanha_id,contato_id,ja_enviado)
    select v_id,r.contato_id,r.status_whatsapp='enviado'
    from public.oricse_crm_campanha_resolver_publico(p_publico,clock_timestamp(),'whatsapp') r;
  get diagnostics v_total=row_count;
  if v_total<>p_total or v_total=0 or v_total>100000 then
    raise exception 'O público mudou. Consulte novamente antes de salvar' using errcode='22023'; end if;
  if not exists(select 1 from public.oricse_crm_whatsapp_campanhas_destinos
    where campanha_id=v_id and ja_enviado is false) then
    update public.oricse_crm_whatsapp_campanhas set estado='concluida' where id=v_id;
  end if;
  return v_id;
end $$;

create function public.oricse_crm_whatsapp_listar()
returns table(id uuid,titulo text,mensagem text,estado text,criado_em timestamptz,total bigint,enviados bigint)
language sql stable security definer set search_path='' as $$
  select c.id,c.titulo,c.mensagem,c.estado,c.criado_em,count(d.contato_id),
    count(d.contato_id) filter (where d.enviado_em is not null or d.ja_enviado)
  from public.oricse_crm_whatsapp_campanhas c
  join public.oricse_crm_whatsapp_campanhas_destinos d on d.campanha_id=c.id
  where (select auth.uid()) is not null and (select public.oricse_is_platform_admin()) is true
  group by c.id order by (c.estado='ativa') desc,c.criado_em desc
  limit 100
$$;

create function public.oricse_crm_whatsapp_pagina(p_campanha uuid,p_pagina integer default 0)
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
    select jsonb_agg(to_jsonb(p) order by p.contato_id) from (
      select contato_id id,nome,cidade,uf,whatsapp,status_whatsapp,nao_contatar
      from base order by contato_id offset p_pagina*50 limit 50
    ) p),'[]'::jsonb);
end $$;

create function public.oricse_crm_whatsapp_marcar(p_campanha uuid,p_contato uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_marcou integer;
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral' using errcode='42501'; end if;
  update public.oricse_crm_whatsapp_campanhas_destinos d
  set enviado_em=clock_timestamp(),enviado_por=(select auth.uid())
  from public.oricse_crm_whatsapp_campanhas k,public.oricse_crm_comercial_contatos c
  where d.campanha_id=p_campanha and d.contato_id=p_contato and d.enviado_em is null and d.ja_enviado is false
    and k.id=d.campanha_id and k.autor_id=(select auth.uid()) and k.estado='ativa'
    and c.id=d.contato_id and c.nao_contatar is false and c.excluido_em is null
    and c.autorizacao_email_em is not null and c.autorizacao_email_fonte is not null
    and c.whatsapp ~ '^55[1-9][0-9]{9,10}$';
  get diagnostics v_marcou=row_count;
  if v_marcou<>1 then raise exception 'Contato indisponível ou já registrado' using errcode='22023'; end if;
  update public.oricse_crm_comercial_contatos set status_whatsapp='enviado' where id=p_contato;
  update public.oricse_crm_whatsapp_campanhas set atualizado_em=clock_timestamp(),
    estado=case when not exists (select 1 from public.oricse_crm_whatsapp_campanhas_destinos
      where campanha_id=p_campanha and enviado_em is null and ja_enviado is false) then 'concluida' else 'ativa' end
    where id=p_campanha;
  return true;
end $$;

create function public.oricse_crm_whatsapp_encerrar(p_campanha uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral' using errcode='42501'; end if;
  update public.oricse_crm_whatsapp_campanhas set estado='encerrada',atualizado_em=clock_timestamp()
    where id=p_campanha and autor_id=(select auth.uid()) and estado='ativa';
  return found;
end $$;

revoke all on function public.oricse_crm_whatsapp_criar(text,text,jsonb,integer),
  public.oricse_crm_whatsapp_listar(),public.oricse_crm_whatsapp_pagina(uuid,integer),
  public.oricse_crm_whatsapp_marcar(uuid,uuid),public.oricse_crm_whatsapp_encerrar(uuid) from public,anon,authenticated;
grant execute on function public.oricse_crm_whatsapp_criar(text,text,jsonb,integer),
  public.oricse_crm_whatsapp_listar(),public.oricse_crm_whatsapp_pagina(uuid,integer),
  public.oricse_crm_whatsapp_marcar(uuid,uuid),public.oricse_crm_whatsapp_encerrar(uuid) to authenticated;
commit;
