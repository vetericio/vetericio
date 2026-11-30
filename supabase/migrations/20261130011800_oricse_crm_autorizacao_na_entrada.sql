begin;
-- O administrador confirmou a autorização para os canais do CRM ao cadastrar/importar.
-- Não mexer em lixeira, bloqueios ou autorizações registradas por outra fonte.
alter table public.oricse_crm_comercial_contatos
  alter column autorizacao_email_em set default now(),
  alter column autorizacao_email_fonte set default 'Autorização confirmada pelo responsável ao cadastrar no CRM.';
update public.oricse_crm_comercial_contatos
  set autorizacao_email_em='2026-11-30T01:18:25Z'::timestamptz,
      autorizacao_email_fonte='Autorização de e-mail confirmada pelo responsável pelo CRM em 29/11/2026.'
  where excluido_em is null and not nao_contatar
    and criado_em <= '2026-11-30T01:18:25Z'::timestamptz
    and (autorizacao_email_em is null or (
      autorizacao_email_em='2026-11-30T01:14:36Z'::timestamptz
      and autorizacao_email_fonte='Confirmação em lote de Fabrício Gonçalves em 29/11/2026, às 22h14 de Brasília.'
    ));
commit;
