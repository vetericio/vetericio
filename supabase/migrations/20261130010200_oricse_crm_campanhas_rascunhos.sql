-- Primeiro estágio: rascunhos e autorização de marketing, sem envio nem agendamento ativo.
begin;

alter table public.oricse_crm_comercial_contatos
  add column autorizacao_email_em timestamptz,
  add column autorizacao_email_fonte text,
  add constraint oricse_crm_autorizacao_email_pareada check (
    (autorizacao_email_em is null and autorizacao_email_fonte is null)
    or (autorizacao_email_em is not null and autorizacao_email_fonte is not null
      and char_length(btrim(autorizacao_email_fonte)) between 3 and 300)
  );
grant update (autorizacao_email_em, autorizacao_email_fonte) on public.oricse_crm_comercial_contatos to authenticated;
create index oricse_crm_autorizados_email on public.oricse_crm_comercial_contatos (id)
  where autorizacao_email_em is not null and nao_contatar is false and excluido_em is null and email is not null and email <> '';

create table public.oricse_crm_campanhas_rascunhos (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid not null default auth.uid() references auth.users(id),
  assunto text not null check (char_length(btrim(assunto)) between 1 and 160 and assunto !~ E'[\r\n]'),
  mensagem text not null check (char_length(btrim(mensagem)) between 1 and 30000),
  assinatura text not null default '' check (char_length(assinatura) <= 2000),
  anexos jsonb not null default '[]'::jsonb check (
    jsonb_typeof(anexos) = 'array' and jsonb_array_length(anexos) <= 5
    and octet_length(anexos::text) <= 2797500
  ),
  horario_desejado timestamptz,
  criado_em timestamptz not null default now()
);
create index oricse_crm_campanhas_rascunhos_autor_ordem on public.oricse_crm_campanhas_rascunhos (autor_id, criado_em desc, id desc);
alter table public.oricse_crm_campanhas_rascunhos enable row level security;
alter table public.oricse_crm_campanhas_rascunhos force row level security;
revoke all on table public.oricse_crm_campanhas_rascunhos from public, anon, authenticated;
grant select, delete on table public.oricse_crm_campanhas_rascunhos to authenticated;
grant insert (assunto, mensagem, assinatura, anexos, horario_desejado), update (assunto, mensagem, assinatura, anexos, horario_desejado) on public.oricse_crm_campanhas_rascunhos to authenticated;
create policy oricse_crm_campanhas_rascunhos_leitura on public.oricse_crm_campanhas_rascunhos
  for select to authenticated using (autor_id = (select auth.uid()) and (select public.oricse_is_platform_admin()));
create policy oricse_crm_campanhas_rascunhos_gravar on public.oricse_crm_campanhas_rascunhos
  for insert to authenticated with check (autor_id = (select auth.uid()) and (select public.oricse_is_platform_admin()));
create policy oricse_crm_campanhas_rascunhos_editar on public.oricse_crm_campanhas_rascunhos
  for update to authenticated using (autor_id = (select auth.uid()) and (select public.oricse_is_platform_admin()))
  with check (autor_id = (select auth.uid()) and (select public.oricse_is_platform_admin()));
create policy oricse_crm_campanhas_rascunhos_excluir on public.oricse_crm_campanhas_rascunhos
  for delete to authenticated using (autor_id = (select auth.uid()) and (select public.oricse_is_platform_admin()));
commit;
