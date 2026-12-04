-- Ponte OAuth separada da sessão do ORICSE. Acesso somente a pedidos e rascunhos.
begin;

create table oricse_private.nico_pesquisa_conexoes (
  id uuid primary key default gen_random_uuid(),
  titular uuid not null references auth.users(id) on delete cascade,
  ativada_em timestamptz not null default now(),
  revogada_em timestamptz,
  expira_em timestamptz not null
);
create unique index nico_pesquisa_conexao_ativa on oricse_private.nico_pesquisa_conexoes(titular)
  where revogada_em is null;

create table oricse_private.nico_pesquisa_pedidos (
  id uuid primary key,
  conexao uuid not null references oricse_private.nico_pesquisa_conexoes(id) on delete cascade,
  pedido text not null check (char_length(pedido) between 10 and 1800),
  resposta jsonb,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default (now()+interval '7 days'),
  concluido_em timestamptz,
  check ((resposta is null) = (concluido_em is null))
);
create index nico_pesquisa_pedidos_conexao on oricse_private.nico_pesquisa_pedidos(conexao, criado_em desc);
alter table oricse_private.nico_pesquisa_conexoes enable row level security;
alter table oricse_private.nico_pesquisa_conexoes force row level security;
alter table oricse_private.nico_pesquisa_pedidos enable row level security;
alter table oricse_private.nico_pesquisa_pedidos force row level security;
revoke all on table oricse_private.nico_pesquisa_conexoes, oricse_private.nico_pesquisa_pedidos
  from public, anon, authenticated, service_role;

create function public.oricse_nico_pesquisa_criar(p_id uuid,p_pedido text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_conexao uuid; v_existing oricse_private.nico_pesquisa_pedidos%rowtype;
begin
  if auth.uid() is null or not public.oricse_is_platform_admin() then
    raise exception using errcode='42501',message='Somente o Admin Geral.';
  end if;
  if p_id is null or coalesce(char_length(btrim(p_pedido)),0) not between 10 and 1800 then
    raise exception using errcode='22023',message='Pedido inválido.';
  end if;

  select c.id into v_conexao from oricse_private.nico_pesquisa_conexoes c
  where c.titular=auth.uid() and c.revogada_em is null and c.expira_em>now() for update;
  if v_conexao is null then raise exception using errcode='42501',message='Conecte o Nico primeiro.'; end if;

  select * into v_existing from oricse_private.nico_pesquisa_pedidos p where p.id=p_id and p.conexao=v_conexao;
  if found then
    if v_existing.pedido=btrim(p_pedido) and v_existing.expira_em>now() then return v_existing.id; end if;
    raise exception using errcode='22023',message='Pedido inválido.';
  end if;
  if (select count(*) from oricse_private.nico_pesquisa_pedidos p where p.conexao=v_conexao and p.criado_em>now()-interval '1 hour')>=6 then
    raise exception using errcode='22023',message='Limite de pedidos atingido.';
  end if;
  insert into oricse_private.nico_pesquisa_pedidos(id,conexao,pedido) values(p_id,v_conexao,btrim(p_pedido))
    on conflict(id) do nothing;
  if not found then raise exception using errcode='22023',message='Pedido inválido.'; end if;
  return p_id;
end;
$$;

create function public.oricse_nico_pesquisa_status(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'estado',case when p.resposta is null then 'aguardando' else 'pronto' end,'rascunho',p.resposta)
  from oricse_private.nico_pesquisa_pedidos p join oricse_private.nico_pesquisa_conexoes c on c.id=p.conexao
  where (p_id is null or p.id=p_id) and c.titular=auth.uid() and public.oricse_is_platform_admin()
    and c.revogada_em is null and c.expira_em>now() and p.expira_em>now()
  order by p.criado_em desc limit 1
$$;

-- Não exponha estes RPCs ao navegador: somente a ponte autenticada chama.
create function public.oricse_nico_pesquisa_ler(p_conexao uuid,p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'pedido',p.pedido,'criado_em',p.criado_em)
  from oricse_private.nico_pesquisa_pedidos p join oricse_private.nico_pesquisa_conexoes c on c.id=p.conexao
  join public.app_users a on a.user_id=c.titular and a.role='admin'
  where p.id=p_id and c.id=p_conexao and c.revogada_em is null and c.expira_em>now()
    and p.expira_em>now() and p.resposta is null
$$;

create function public.oricse_nico_pesquisa_retorno(p_conexao uuid,p_id uuid,p_rascunho jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if jsonb_typeof(p_rascunho) is distinct from 'object' or octet_length(p_rascunho::text)>24000
    or (p_rascunho - array['titulo','descricao','perguntas'])<>'{}'::jsonb
    or jsonb_typeof(p_rascunho->'titulo') is distinct from 'string'
    or char_length(btrim(p_rascunho->>'titulo')) not between 1 and 160
    or jsonb_typeof(p_rascunho->'descricao') is distinct from 'string'
    or char_length(p_rascunho->>'descricao')>3000
    or jsonb_typeof(p_rascunho->'perguntas') is distinct from 'array'
  then raise exception using errcode='22023',message='Rascunho inválido.'; end if;
  if jsonb_array_length(p_rascunho->'perguntas') not between 1 and 20 then
    raise exception using errcode='22023',message='Rascunho inválido.';
  end if;
  -- Validar cada pergunta no servidor com lerRascunhoNico antes de chamar este RPC.
  update oricse_private.nico_pesquisa_pedidos p set resposta=p_rascunho,concluido_em=now()
  from oricse_private.nico_pesquisa_conexoes c, public.app_users a
  where p.id=p_id and c.id=p.conexao and c.id=p_conexao and c.titular=a.user_id and a.role='admin'
    and c.revogada_em is null and c.expira_em>now() and p.expira_em>now() and p.resposta is null returning p.id into v_id;
  return v_id is not null or exists(
    select 1 from oricse_private.nico_pesquisa_pedidos p
    join oricse_private.nico_pesquisa_conexoes c on c.id=p.conexao
    join public.app_users a on a.user_id=c.titular and a.role='admin'
    where p.id=p_id and p.conexao=p_conexao and c.revogada_em is null and c.expira_em>now()
      and p.expira_em>now() and p.resposta=p_rascunho
  );
end;
$$;

revoke all on function public.oricse_nico_pesquisa_criar(uuid,text),public.oricse_nico_pesquisa_status(uuid),
  public.oricse_nico_pesquisa_ler(uuid,uuid),public.oricse_nico_pesquisa_retorno(uuid,uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.oricse_nico_pesquisa_criar(uuid,text),public.oricse_nico_pesquisa_status(uuid) to authenticated;
grant execute on function public.oricse_nico_pesquisa_ler(uuid,uuid),public.oricse_nico_pesquisa_retorno(uuid,uuid,jsonb) to service_role;

create table oricse_private.nico_oauth_codigos (
  hash text primary key,
  conexao uuid not null references oricse_private.nico_pesquisa_conexoes(id) on delete cascade,
  pkce text not null,
  expira timestamptz not null default now()+interval '2 minutes'
);
create table oricse_private.nico_oauth_tokens (
  hash text primary key,
  conexao uuid not null references oricse_private.nico_pesquisa_conexoes(id) on delete cascade,
  expira timestamptz not null,
  tipo text not null check(tipo in ('access','refresh'))
);
alter table oricse_private.nico_oauth_codigos enable row level security;
alter table oricse_private.nico_oauth_codigos force row level security;
alter table oricse_private.nico_oauth_tokens enable row level security;
alter table oricse_private.nico_oauth_tokens force row level security;
revoke all on table oricse_private.nico_oauth_codigos,oricse_private.nico_oauth_tokens from public,anon,authenticated,service_role;

create function public.oricse_nico_oauth_consentir(p_titular uuid,p_codigo text,p_pkce text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_conexao uuid;
begin
 if p_codigo !~ '^[A-Za-z0-9_-]{43}$' or p_pkce !~ '^[A-Za-z0-9_-]{43}$'
 or not exists(select 1 from public.app_users a where a.role='admin' and a.user_id=p_titular) then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended('nico-oauth:'||p_titular::text,0));
 update oricse_private.nico_pesquisa_conexoes set revogada_em=now()
 where titular=p_titular and revogada_em is null and expira_em<=now();
 insert into oricse_private.nico_pesquisa_conexoes(titular,expira_em)
 values(p_titular,now()+interval '30 days')
 on conflict(titular) where revogada_em is null do update set expira_em=excluded.expira_em
 returning id into v_conexao;
 delete from oricse_private.nico_oauth_codigos where conexao=v_conexao and expira<=now();
 insert into oricse_private.nico_oauth_codigos(hash,conexao,pkce) values(p_codigo,v_conexao,p_pkce);
 return true;
end;
$$;

create function public.oricse_nico_oauth_emitir(p_anterior text,p_pkce text,p_token text,p_refresh text,p_tipo text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_conexao uuid; v_expira timestamptz;
begin
 if p_token !~ '^[A-Za-z0-9_-]{43}$' or p_refresh !~ '^[A-Za-z0-9_-]{43}$' then return false; end if;
 if p_tipo='authorization_code' then
   delete from oricse_private.nico_oauth_codigos where hash=p_anterior and pkce=p_pkce and expira>now()
     returning conexao into v_conexao;
 elsif p_tipo='refresh_token' then
   delete from oricse_private.nico_oauth_tokens where hash=p_anterior and tipo='refresh' and expira>now()
     returning conexao into v_conexao;
 else return false; end if;
 select c.expira_em into v_expira from oricse_private.nico_pesquisa_conexoes c
 join public.app_users a on a.user_id=c.titular and a.role='admin'
 where c.id=v_conexao and c.revogada_em is null and c.expira_em>now();
 if v_expira is null then return false; end if;
 delete from oricse_private.nico_oauth_tokens where conexao=v_conexao and expira<=now();
 insert into oricse_private.nico_oauth_tokens(hash,conexao,expira,tipo) values
 (p_token,v_conexao,least(v_expira,now()+interval '15 minutes'),'access'),
 (p_refresh,v_conexao,v_expira,'refresh');
 return true;
end;
$$;

create function public.oricse_nico_oauth_identidade(p_hash text)
returns uuid language sql stable security definer set search_path='' as $$
 select c.id from oricse_private.nico_oauth_tokens t
 join oricse_private.nico_pesquisa_conexoes c on c.id=t.conexao
 join public.app_users a on a.user_id=c.titular and a.role='admin'
 where t.hash=p_hash and t.tipo='access' and t.expira>now() and c.revogada_em is null and c.expira_em>now()
$$;

revoke all on function public.oricse_nico_oauth_consentir(uuid,text,text),
 public.oricse_nico_oauth_emitir(text,text,text,text,text),public.oricse_nico_oauth_identidade(text) from public,anon,authenticated,service_role;
grant execute on function public.oricse_nico_oauth_consentir(uuid,text,text),
 public.oricse_nico_oauth_emitir(text,text,text,text,text),public.oricse_nico_oauth_identidade(text) to service_role;
create table oricse_private.nico_pesquisa_assinaturas (
  conexao uuid primary key references oricse_private.nico_pesquisa_conexoes(id) on delete cascade,
  id uuid not null unique,
  url text not null,
  chave_cifrada text not null,
  expira timestamptz not null
);
alter table oricse_private.nico_pesquisa_assinaturas enable row level security;
alter table oricse_private.nico_pesquisa_assinaturas force row level security;
revoke all on table oricse_private.nico_pesquisa_assinaturas from public,anon,authenticated,service_role;
create function public.oricse_nico_assinar(p_conexao uuid,p_id uuid,p_url text,p_cifrado text,p_expira timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 insert into oricse_private.nico_pesquisa_assinaturas(conexao,id,url,chave_cifrada,expira)
 select c.id,p_id,p_url,p_cifrado,least(p_expira,c.expira_em) from oricse_private.nico_pesquisa_conexoes c
 where c.id=p_conexao and c.revogada_em is null and c.expira_em>now()
 on conflict(conexao) do update set chave_cifrada=excluded.chave_cifrada,expira=excluded.expira
 where oricse_private.nico_pesquisa_assinaturas.url=excluded.url and oricse_private.nico_pesquisa_assinaturas.id=excluded.id;
 return found;
end;
$$;
create function public.oricse_nico_desassinar(p_conexao uuid,p_url text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from oricse_private.nico_pesquisa_assinaturas where conexao=p_conexao and url=p_url;
 return true;
end;
$$;
create function public.oricse_nico_assinatura_ativa(p_titular uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'conexao',c.id,'url',s.url,'cifrado',s.chave_cifrada)
 from oricse_private.nico_pesquisa_assinaturas s join oricse_private.nico_pesquisa_conexoes c on c.id=s.conexao
 join public.app_users a on a.user_id=c.titular and a.role='admin'
 where c.titular=p_titular and c.revogada_em is null and c.expira_em>now() and s.expira>now()
$$;
revoke all on function public.oricse_nico_assinar(uuid,uuid,text,text,timestamptz),
 public.oricse_nico_desassinar(uuid,text),public.oricse_nico_assinatura_ativa(uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_nico_assinar(uuid,uuid,text,text,timestamptz),
 public.oricse_nico_desassinar(uuid,text),public.oricse_nico_assinatura_ativa(uuid) to service_role;
create table oricse_private.nico_pesquisa_limites(
 conexao uuid not null references oricse_private.nico_pesquisa_conexoes(id) on delete cascade,
 acao text not null,
 janela timestamptz not null,
 total integer not null,
 primary key(conexao,acao,janela)
);
alter table oricse_private.nico_pesquisa_limites enable row level security;
alter table oricse_private.nico_pesquisa_limites force row level security;
revoke all on table oricse_private.nico_pesquisa_limites from public,anon,authenticated,service_role;
create function public.oricse_nico_limitar(p_conexao uuid,p_acao text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_janela timestamptz; v_total integer;
begin
 if p_acao not in ('assinar','entregar') then return false; end if;
 v_janela:=to_timestamp(floor(extract(epoch from clock_timestamp())/600)*600);
 delete from oricse_private.nico_pesquisa_limites where conexao=p_conexao and janela<v_janela-interval '20 minutes';
 insert into oricse_private.nico_pesquisa_limites(conexao,acao,janela,total)
 values(p_conexao,p_acao,v_janela,1)
 on conflict(conexao,acao,janela) do update set total=oricse_private.nico_pesquisa_limites.total+1
 where oricse_private.nico_pesquisa_limites.total < case when p_acao='assinar' then 6 else 10 end
 returning total into v_total;
 return v_total is not null;
end;
$$;
revoke all on function public.oricse_nico_limitar(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.oricse_nico_limitar(uuid,text) to service_role;
commit;
