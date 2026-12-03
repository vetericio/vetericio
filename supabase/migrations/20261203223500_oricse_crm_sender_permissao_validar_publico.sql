begin;
set local lock_timeout = '5s';
-- The queue's existing column-level UPDATE privileges require its audience CHECK
-- to execute the immutable JSON validator. Do not grant to browser roles.
grant execute on function public.oricse_crm_campanha_publico_valido(jsonb) to service_role;
commit;
