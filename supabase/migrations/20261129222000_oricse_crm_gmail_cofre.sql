-- Estruturas de servidor. Nenhum token acessível ao navegador ou às contas de clínica.
begin;
create table public.oricse_crm_gmail_desafios (
  hash text primary key check (hash ~ '^[A-Za-z0-9_-]{43}$'),
  admin_id uuid not null unique,
  expira_em timestamptz not null,
  verifier_cifrado text not null check (char_length(verifier_cifrado) between 36 and 4800 and verifier_cifrado like 'v1.%')
);
create index oricse_crm_gmail_desafios_expiracao on public.oricse_crm_gmail_desafios (expira_em);
create table public.oricse_crm_gmail_conexao (
  principal boolean primary key default true check (principal),
  conta text not null check (conta = lower(btrim(conta)) and char_length(conta) between 3 and 254),
  autorizado_por uuid not null,
  refresh_cifrado text not null check (char_length(refresh_cifrado) between 36 and 4800 and refresh_cifrado like 'v1.%'),
  autorizado_em timestamptz not null default now()
);
alter table public.oricse_crm_gmail_desafios enable row level security;
alter table public.oricse_crm_gmail_conexao enable row level security;
alter table public.oricse_crm_gmail_desafios force row level security;
alter table public.oricse_crm_gmail_conexao force row level security;
revoke all on public.oricse_crm_gmail_desafios, public.oricse_crm_gmail_conexao from public, anon, authenticated, service_role;
grant select,insert,update,delete on public.oricse_crm_gmail_desafios to service_role;
grant select,insert,update,delete on public.oricse_crm_gmail_conexao to service_role;
commit;
