-- Mantém a autorização existente como somente leitura. A troca só ocorre após consentimento Google.
begin;
alter table public.oricse_crm_gmail_desafios add column modo text not null default 'leitura'
  check (modo in ('leitura','campanhas','campanhas_agenda'));
alter table public.oricse_crm_gmail_conexao add column modo text not null default 'leitura'
  check (modo in ('leitura','campanhas','campanhas_agenda'));
commit;
