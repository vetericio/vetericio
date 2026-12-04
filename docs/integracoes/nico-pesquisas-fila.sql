-- Protótipo de contrato. Não promover para migrations antes de integrar e testar a autenticação do MCP.
-- A sessão ORICSE usa auth.uid() autenticado; o MCP usa uma identidade exclusiva do recurso.
-- Nunca repassar ao ChatGPT um JWT que autorize APIs gerais do ORICSE/Supabase.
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
  where p.id=p_id and c.titular=auth.uid() and public.oricse_is_platform_admin()
    and c.revogada_em is null and c.expira_em>now() and p.expira_em>now()
$$;

-- Não exponha estes RPCs ao navegador: somente a ponte autenticada chama.
create function public.oricse_nico_pesquisa_ler(p_conexao uuid,p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'pedido',p.pedido)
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
commit;
