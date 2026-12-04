begin;

-- Uma conversa privada por usuário e clínica; o outro lado é o Admin Geral.
create table public.oricse_mensagens_conversas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  ultima_mensagem_id bigint,
  atualizada_em timestamptz not null default clock_timestamp(),
  lida_usuario_ate bigint not null default 0,
  lida_oricse_ate bigint not null default 0,
  unique (clinica_id, usuario_id)
);
create table public.oricse_mensagens_itens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references public.oricse_mensagens_conversas(id) on delete cascade,
  autor_id uuid references auth.users(id) on delete set null,
  chave uuid not null,
  lado text not null check (lado in ('usuario','oricse')),
  texto text not null check (char_length(btrim(texto)) between 1 and 4000),
  criada_em timestamptz not null default clock_timestamp(),
  unique (conversa_id, autor_id, chave)
);
create index oricse_mensagens_conversas_recentes on public.oricse_mensagens_conversas(atualizada_em desc, id desc)
  where ultima_mensagem_id is not null;
create index oricse_mensagens_itens_pagina on public.oricse_mensagens_itens(conversa_id,id desc);
create index oricse_mensagens_itens_cota on public.oricse_mensagens_itens(conversa_id,autor_id,criada_em desc);

alter table public.oricse_mensagens_conversas enable row level security;
alter table public.oricse_mensagens_conversas force row level security;
alter table public.oricse_mensagens_itens enable row level security;
alter table public.oricse_mensagens_itens force row level security;
revoke all on public.oricse_mensagens_conversas, public.oricse_mensagens_itens from public, anon, authenticated, service_role;
revoke all on sequence public.oricse_mensagens_itens_id_seq from public, anon, authenticated, service_role;

-- Não permite que a conta compartilhada de demonstração faça contato real.
create function oricse_private.mensagens_membro_valido(p_clinica uuid,p_usuario uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from public.clinica_usuarios v
    join public.clinicas c on c.id=v.clinica_id
    join auth.users u on u.id=v.user_id
    where v.clinica_id=p_clinica and v.user_id=p_usuario and v.ativo
      and c.status='ativa' and c.excluido_em is null
      and coalesce(lower(u.email),'')<>'alvorada@vetericio.local'
      and coalesce(u.raw_app_meta_data->>'oricse_demo_clinica','')<>'alvorada'
  );
$$;

create function oricse_private.mensagens_acesso(p_conversa uuid,p_admin boolean)
returns public.oricse_mensagens_conversas language plpgsql stable set search_path='' as $$
declare
  ator uuid:=auth.uid();
  v public.oricse_mensagens_conversas%rowtype;
begin
  if ator is not null then
    select c.* into v from public.oricse_mensagens_conversas c where c.id=p_conversa
      and ((p_admin is true and public.oricse_is_platform_admin())
        or (p_admin is false and c.usuario_id=ator))
      and oricse_private.mensagens_membro_valido(c.clinica_id,c.usuario_id);
    if found then return v; end if;
  end if;
  raise exception using errcode='42501',message='Conversa indisponível para esta conta.';
end;
$$;

create function public.oricse_mensagens_abrir(p_clinica uuid,p_alvo uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  ator uuid:=auth.uid();
  v_usuario uuid:=coalesce(p_alvo,ator);
  v uuid;
begin
  if ator is null
    or (p_alvo is not null and not public.oricse_is_platform_admin())
    or not oricse_private.mensagens_membro_valido(p_clinica,v_usuario)
    or (p_alvo is not null and exists(select 1 from public.app_users a where a.user_id=p_alvo and a.role='admin'))
    then raise exception using errcode='42501',message='Conversa indisponível para esta conta.'; end if;
  insert into public.oricse_mensagens_conversas (clinica_id,usuario_id)
    values(p_clinica,v_usuario) on conflict(clinica_id,usuario_id) do nothing;
  select c.id into v from public.oricse_mensagens_conversas c where c.clinica_id=p_clinica and c.usuario_id=v_usuario;
  return v;
end;
$$;

create function public.oricse_mensagens_destinatarios(p_busca text default '',p_pagina integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  busca text:=lower(btrim(left(coalesce(p_busca,''),120)));
  pagina integer:=least(greatest(coalesce(p_pagina,0),0),3000);
begin
  if auth.uid() is null or not public.oricse_is_platform_admin()
    then raise exception using errcode='42501',message='Acesso reservado ao Admin Geral.'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.clinica_nome,x.usuario_nome,x.clinica_id,x.usuario_id),'[]'::jsonb)
    from (
      select c.id as clinica_id,c.nome as clinica_nome,a.user_id as usuario_id,
        coalesce(nullif(btrim(a.username),''),'Usuário da clínica') as usuario_nome
      from public.clinica_usuarios v
      join public.clinicas c on c.id=v.clinica_id
      join public.app_users a on a.user_id=v.user_id
      where a.role<>'admin' and oricse_private.mensagens_membro_valido(c.id,a.user_id)
        and (busca='' or strpos(lower(c.nome),busca)>0 or strpos(lower(coalesce(a.username,'')),busca)>0)
      order by 2,4,1,3 offset pagina*30 limit 31
    ) x
  );
end;
$$;

create function public.oricse_mensagens_conversas_listar(p_busca text default '',p_pagina integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  busca text:=lower(btrim(left(coalesce(p_busca,''),120)));
  pagina integer:=least(greatest(coalesce(p_pagina,0),0),3000);
begin
  if auth.uid() is null or not public.oricse_is_platform_admin()
    then raise exception using errcode='42501',message='Acesso reservado ao Admin Geral.'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.atualizada_em desc,x.id desc),'[]'::jsonb)
    from (
      select q.id,q.clinica_id,c.nome as clinica_nome,q.usuario_id,
        coalesce(nullif(btrim(a.username),''),'Usuário da clínica') as usuario_nome,
        q.atualizada_em,left(m.texto,120) as previa,
        (select count(*)::integer from (
          select 1 from public.oricse_mensagens_itens n
          where n.conversa_id=q.id and n.lado='usuario' and n.id>q.lida_oricse_ate limit 100
        ) recentes) as nao_lidas
      from public.oricse_mensagens_conversas q
      join public.clinicas c on c.id=q.clinica_id
      left join public.app_users a on a.user_id=q.usuario_id
      join public.oricse_mensagens_itens m on m.id=q.ultima_mensagem_id and m.conversa_id=q.id
      where q.ultima_mensagem_id is not null
        and oricse_private.mensagens_membro_valido(c.id,q.usuario_id)
        and (busca='' or strpos(lower(c.nome),busca)>0 or strpos(lower(coalesce(a.username,'')),busca)>0)
      order by q.atualizada_em desc,q.id desc offset pagina*30 limit 31
    ) x
  );
end;
$$;

create function public.oricse_mensagens_listar(p_conversa uuid,p_admin boolean default false,p_antes bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v public.oricse_mensagens_conversas%rowtype;
begin
  v:=oricse_private.mensagens_acesso(p_conversa,p_admin);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',t.id::text,'lado',t.lado,'texto',t.texto,'criada_em',t.criada_em,
      'lida',case t.lado when 'usuario' then t.id<=v.lida_oricse_ate else t.id<=v.lida_usuario_ate end
    ) order by t.id desc),'[]'::jsonb)
    from (
      select i.id,i.lado,i.texto,i.criada_em from public.oricse_mensagens_itens i
      where i.conversa_id=v.id and (p_antes is null or i.id<p_antes)
      order by i.id desc limit 51
    ) t
  );
end;
$$;

create function public.oricse_mensagens_marcar_lida(p_conversa uuid,p_admin boolean,p_ate bigint)
returns void language plpgsql security definer set search_path='' as $$
declare v public.oricse_mensagens_conversas%rowtype;
begin
  v:=oricse_private.mensagens_acesso(p_conversa,p_admin);
  if p_ate is null or not exists(select 1 from public.oricse_mensagens_itens i where i.conversa_id=v.id and i.id=p_ate)
    then return; end if;
  if p_admin then
    update public.oricse_mensagens_conversas c set lida_oricse_ate=p_ate where c.id=v.id and c.lida_oricse_ate<p_ate;
  else
    update public.oricse_mensagens_conversas c set lida_usuario_ate=p_ate where c.id=v.id and c.lida_usuario_ate<p_ate;
  end if;
end;
$$;

create function public.oricse_mensagens_nao_lidas(p_clinica uuid)
returns integer language plpgsql stable security definer set search_path='' as $$
declare ator uuid:=auth.uid();
begin
  if ator is null or not oricse_private.mensagens_membro_valido(p_clinica,ator)
    then return 0; end if;
  return (
    select count(*)::integer from (
      select 1 from public.oricse_mensagens_conversas c
      join public.oricse_mensagens_itens i on i.conversa_id=c.id and i.id>c.lida_usuario_ate
      where c.clinica_id=p_clinica and c.usuario_id=ator and i.lado='oricse' limit 100
    ) x
  );
end;
$$;

create function public.oricse_mensagens_enviar(p_conversa uuid,p_admin boolean,p_texto text,p_chave uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ator uuid:=auth.uid();
  v public.oricse_mensagens_conversas%rowtype;
  item public.oricse_mensagens_itens%rowtype;
  corpo text:=btrim(coalesce(p_texto,''));
  direcao text:=case when p_admin is true then 'oricse' else 'usuario' end;
begin
  v:=oricse_private.mensagens_acesso(p_conversa,p_admin);
  if p_chave is null or char_length(corpo)>4000 or char_length(btrim(corpo,E' \t\n\r'))=0
    then raise exception using errcode='22023',message='Escreva uma mensagem de até 4.000 caracteres.'; end if;
  -- Serializa a ordenação e a verificação de envio repetido no mesmo histórico.
  perform 1 from public.oricse_mensagens_conversas c where c.id=v.id for update;
  select i.* into item from public.oricse_mensagens_itens i
    where i.conversa_id=v.id and i.autor_id=ator and i.chave=p_chave;
  if found then
    if item.texto<>corpo or item.lado<>direcao
      then raise exception using errcode='22023',message='Não foi possível reutilizar o mesmo envio.'; end if;
  else
    if (select count(*) from public.oricse_mensagens_itens i
      where i.conversa_id=v.id and i.autor_id=ator and i.criada_em>clock_timestamp()-interval '1 minute')>=30
      then raise exception using errcode='22023',message='Aguarde um pouco antes de enviar outra mensagem.'; end if;
    insert into public.oricse_mensagens_itens (conversa_id,autor_id,chave,lado,texto) values(v.id,ator,p_chave,direcao,corpo)
      returning * into item;
    update public.oricse_mensagens_conversas c set ultima_mensagem_id=item.id,atualizada_em=item.criada_em where c.id=v.id;
  end if;
  return jsonb_build_object('id',item.id::text,'lado',item.lado,'texto',item.texto,'criada_em',item.criada_em,
    'lida',case item.lado when 'usuario' then item.id<=v.lida_oricse_ate else item.id<=v.lida_usuario_ate end);
end;
$$;

revoke all on function oricse_private.mensagens_membro_valido(uuid,uuid), oricse_private.mensagens_acesso(uuid,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.oricse_mensagens_abrir(uuid,uuid),
  public.oricse_mensagens_destinatarios(text,integer),public.oricse_mensagens_conversas_listar(text,integer),
  public.oricse_mensagens_listar(uuid,boolean,bigint),public.oricse_mensagens_marcar_lida(uuid,boolean,bigint),
  public.oricse_mensagens_nao_lidas(uuid),public.oricse_mensagens_enviar(uuid,boolean,text,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.oricse_mensagens_abrir(uuid,uuid),
  public.oricse_mensagens_destinatarios(text,integer),public.oricse_mensagens_conversas_listar(text,integer),
  public.oricse_mensagens_listar(uuid,boolean,bigint),public.oricse_mensagens_marcar_lida(uuid,boolean,bigint),
  public.oricse_mensagens_nao_lidas(uuid),public.oricse_mensagens_enviar(uuid,boolean,text,uuid)
  to authenticated;

commit;
