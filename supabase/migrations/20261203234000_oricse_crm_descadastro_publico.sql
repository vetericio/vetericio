begin;

-- Public requests are handled by the Worker. Store only digests, never tokens or client IPs.
create table public.oricse_crm_descadastro_pedidos (
  token_hash bytea primary key check(octet_length(token_hash)=32),
  email_hash bytea not null check(octet_length(email_hash)=32),
  origem_hash bytea not null check(octet_length(origem_hash)=32),
  campanha_id uuid not null,
  contato_id uuid not null,
  criado_em timestamptz not null default clock_timestamp(),
  consumido_em timestamptz
);
create index oricse_crm_descadastro_pedidos_hora on public.oricse_crm_descadastro_pedidos(criado_em);
alter table public.oricse_crm_descadastro_pedidos enable row level security;
alter table public.oricse_crm_descadastro_pedidos force row level security;
revoke all on public.oricse_crm_descadastro_pedidos from public,anon,authenticated,service_role;

create function public.oricse_crm_descadastro_solicitar(p_email text,p_token_hash text,p_origem_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  destino record;
  v_email bytea;
  v_origem bytea;
  v_agora timestamptz;
begin
  if public.oricse_crm_campanha_email_valido(p_email) is not true
    or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_origem_hash is null or p_origem_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  v_email := sha256(convert_to(p_email,'UTF8'));
  v_origem := decode(p_origem_hash,'hex');
  if public.oricse_crm_email_ja_descadastrado(p_email) then return false; end if;
  -- Only mailboxes previously targeted by an Oricse email can trigger mail here.
  select d.campanha_id,d.contato_id into destino
  from public.oricse_crm_campanhas_destinos d
  join public.oricse_crm_comercial_contatos c on c.id=d.contato_id and c.email=p_email
  join public.oricse_crm_campanhas_agendadas a on a.id=d.campanha_id
  where d.hash_email=v_email and d.estado='enviado'
  order by a.horario desc,d.campanha_id limit 1;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(1728863301,340);
  v_agora := clock_timestamp();
  delete from public.oricse_crm_descadastro_pedidos where criado_em<v_agora-interval '24 hours';
  if exists (select 1 from public.oricse_crm_descadastro_pedidos where email_hash=v_email and criado_em>v_agora-interval '30 minutes')
    or (select count(*) from public.oricse_crm_descadastro_pedidos where criado_em>v_agora-interval '1 hour')>=25
    or (select count(*) from public.oricse_crm_descadastro_pedidos where origem_hash=v_origem and criado_em>v_agora-interval '1 hour')>=5
    then return false; end if;
  insert into public.oricse_crm_descadastro_pedidos(token_hash,email_hash,origem_hash,campanha_id,contato_id)
    values(decode(p_token_hash,'hex'),v_email,v_origem,destino.campanha_id,destino.contato_id);
  return true;
end;
$$;

create function public.oricse_crm_descadastro_confirmar(p_token_hash text,p_motivo text,p_detalhe text)
returns boolean language plpgsql security definer set search_path='' as $$
declare pedido record;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  update public.oricse_crm_descadastro_pedidos p set consumido_em=clock_timestamp()
  where p.token_hash=decode(p_token_hash,'hex') and p.consumido_em is null
    and p.criado_em>clock_timestamp()-interval '30 minutes'
    and exists (select 1 from public.oricse_crm_campanhas_destinos d
      where d.campanha_id=p.campanha_id and d.contato_id=p.contato_id and d.hash_email=p.email_hash)
  returning p.campanha_id,p.contato_id into pedido;
  if not found then return false; end if;
  return public.oricse_crm_campanha_descadastrar_v2(pedido.campanha_id,pedido.contato_id,p_motivo,p_detalhe);
end;
$$;

revoke all on function public.oricse_crm_descadastro_solicitar(text,text,text),public.oricse_crm_descadastro_confirmar(text,text,text)
from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_descadastro_solicitar(text,text,text),public.oricse_crm_descadastro_confirmar(text,text,text)
to service_role;

commit;
