begin;

-- A caixa Gmail permanece a única fonte de respostas. Somente cabeçalhos são consultados.
create table public.oricse_crm_sender_gmail_cursor (
  principal boolean primary key default true check (principal),
  conta text not null,
  history_id text not null check (history_id ~ '^[0-9]{1,30}$'),
  atualizado_em timestamptz not null default clock_timestamp()
);
create table public.oricse_crm_sender_respostas_pendentes (
  mensagem_id text primary key check (mensagem_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  campanha_id uuid not null references public.oricse_crm_campanhas_agendadas(id),
  contato_id uuid not null,
  recebida_em timestamptz not null,
  criada_em timestamptz not null default clock_timestamp()
);
create index oricse_crm_sender_respostas_aplicar on public.oricse_crm_sender_respostas_pendentes(campanha_id,contato_id,recebida_em);
alter table public.oricse_crm_sender_gmail_cursor enable row level security;
alter table public.oricse_crm_sender_respostas_pendentes enable row level security;
alter table public.oricse_crm_sender_gmail_cursor force row level security;
alter table public.oricse_crm_sender_respostas_pendentes force row level security;
revoke all on public.oricse_crm_sender_gmail_cursor,public.oricse_crm_sender_respostas_pendentes from public,anon,authenticated,service_role;
grant select,insert,update on public.oricse_crm_sender_gmail_cursor to service_role;

create function public.oricse_crm_sender_registrar_resposta(
  p_campanha uuid,p_email text,p_assunto text,p_mensagem_id text,p_recebida_em timestamptz
) returns boolean language plpgsql security definer set search_path='' as $$
declare v_contato uuid;
begin
  if p_mensagem_id is null or p_mensagem_id !~ '^[A-Za-z0-9_-]{1,128}$'
    or p_email is null or length(p_email)>320 or p_assunto is null or length(p_assunto)>260
    or p_recebida_em is null or p_recebida_em>clock_timestamp()+interval '1 minute' then return false; end if;
  select d.contato_id into v_contato
  from public.oricse_crm_campanhas_agendadas a
  join public.oricse_crm_campanhas_destinos d on d.campanha_id=a.id
  join public.oricse_crm_comercial_contatos c on c.id=d.contato_id
  where a.id=p_campanha and a.provedor='sender' and a.sender_campanha_id is not null
    and a.sender_despachado_em is not null and a.sender_despachado_em<=p_recebida_em
    and p_assunto=a.assunto||' [OC:'||a.id::text||']'
    and d.estado in ('pendente','enviado') and lower(c.email)=lower(p_email)
    and sha256(convert_to(c.email,'UTF8'))=d.hash_email;
  if not found then return false; end if;
  insert into public.oricse_crm_sender_respostas_pendentes(mensagem_id,campanha_id,contato_id,recebida_em)
    values(p_mensagem_id,p_campanha,v_contato,p_recebida_em) on conflict (mensagem_id) do nothing;
  return true;
end $$;
revoke all on function public.oricse_crm_sender_registrar_resposta(uuid,text,text,text,timestamptz)
  from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_registrar_resposta(uuid,text,text,text,timestamptz) to service_role;

create function public.oricse_crm_sender_aplicar_respostas()
returns integer language plpgsql security definer set search_path='' as $$
declare v_total integer;
begin
  with primeiras as (
    select p.campanha_id,p.contato_id,min(p.recebida_em) recebida_em
    from public.oricse_crm_sender_respostas_pendentes p
    group by p.campanha_id,p.contato_id
  ), alteradas as (
    update public.oricse_crm_campanhas_destinos d set
      resposta_detectada_em=coalesce(d.resposta_detectada_em,p.recebida_em),
      resposta_conferida_em=clock_timestamp()
    from primeiras p where d.campanha_id=p.campanha_id and d.contato_id=p.contato_id
      and d.estado='enviado' and d.sender_recipient_id is not null
      and d.resposta_detectada_em is null
    returning d.campanha_id,d.contato_id
  ) select count(*)::integer into v_total from alteradas;
  return v_total;
end $$;
revoke all on function public.oricse_crm_sender_aplicar_respostas() from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_aplicar_respostas() to service_role;

commit;
