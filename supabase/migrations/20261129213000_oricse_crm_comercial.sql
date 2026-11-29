begin;

create table public.oricse_crm_comercial_contatos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(btrim(nome)) between 1 and 254),
  cidade text check (char_length(btrim(cidade)) between 1 and 120),
  uf text check (uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  email text not null unique check (char_length(email) <= 254 and email = lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  whatsapp text unique check (whatsapp ~ '^55[1-9][0-9]{9,10}$'),
  status text not null default 'novo' check (status in ('novo','em_contato','demonstracao','proposta','cliente','encerrado')),
  status_email text not null default 'nao_enviado' check (status_email in ('nao_enviado','enviado','nao_respondido','respondido')),
  nao_contatar boolean not null default false,
  observacao text not null default '' check (char_length(observacao) <= 1500),
  criado_em timestamptz not null default now(),
  criado_por uuid not null default auth.uid(),
  atualizado_em timestamptz not null default now()
);

alter table public.oricse_crm_comercial_contatos enable row level security;
revoke all on public.oricse_crm_comercial_contatos from public, anon, authenticated;
grant select on public.oricse_crm_comercial_contatos to authenticated;
grant insert (nome, cidade, uf, email, whatsapp) on public.oricse_crm_comercial_contatos to authenticated;
grant update (status, status_email, nao_contatar, observacao) on public.oricse_crm_comercial_contatos to authenticated;

create policy oricse_crm_comercial_leitura on public.oricse_crm_comercial_contatos
for select to authenticated using ((select public.oricse_is_platform_admin()) is true);
create policy oricse_crm_comercial_inclusao on public.oricse_crm_comercial_contatos
for insert to authenticated with check ((select public.oricse_is_platform_admin()) is true);
create policy oricse_crm_comercial_atualizacao on public.oricse_crm_comercial_contatos
for update to authenticated using ((select public.oricse_is_platform_admin()) is true)
with check ((select public.oricse_is_platform_admin()) is true);
create index oricse_crm_comercial_ordem on public.oricse_crm_comercial_contatos (criado_em desc, id desc);

create index oricse_crm_comercial_email_ordem on public.oricse_crm_comercial_contatos
  (status_email, criado_em desc, id desc);

create function public.oricse_crm_comercial_tocar()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.atualizado_em := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.oricse_crm_comercial_tocar() from public, anon, authenticated;
create trigger oricse_crm_comercial_atualizacao
before update on public.oricse_crm_comercial_contatos
for each row execute function public.oricse_crm_comercial_tocar();

create function public.oricse_crm_comercial_importar(p_linhas jsonb)
returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare quantidade integer;
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or octet_length(p_linhas::text) > 1500000 then
    raise exception 'Planilha inválida ou grande demais.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) not between 1 and 1500 then
    raise exception 'Importe de 1 a 1.500 contatos por vez.' using errcode = '22023';
  end if;
  insert into public.oricse_crm_comercial_contatos (nome, cidade, uf, email, whatsapp)
  select coalesce(nullif(btrim(nome), ''), lower(btrim(email))),
         nullif(btrim(cidade), ''), nullif(upper(btrim(uf)), ''), lower(btrim(email)), nullif(btrim(whatsapp), '')
  from jsonb_to_recordset(p_linhas)
    as linha(nome text, cidade text, uf text, email text, whatsapp text)
  on conflict do nothing;
  get diagnostics quantidade = row_count;
  return quantidade;
end;
$$;

revoke all on function public.oricse_crm_comercial_importar(jsonb) from public, anon;
grant execute on function public.oricse_crm_comercial_importar(jsonb) to authenticated;
commit;
