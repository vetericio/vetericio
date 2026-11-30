-- Fila transacional do CRM comercial. Nenhum gatilho, cron ou envio nesta migração.
begin;

create table public.oricse_crm_campanhas_agendadas (
  id uuid primary key default gen_random_uuid(),
  rascunho_id uuid not null unique,
  autor_id uuid not null references auth.users(id),
  caixa_email text not null,
  revisao text not null check (revisao ~ '^[0-9a-f]{64}$'),
  assunto text not null,
  mensagem text not null,
  assinatura text not null,
  anexos jsonb not null,
  horario timestamptz not null,
  criada_em timestamptz not null default clock_timestamp(),
  total integer not null check (total between 1 and 5000),
  estado text not null default 'agendada' check (estado in ('agendada','pausada','concluida','cancelada'))
);
create index oricse_crm_campanhas_agendadas_autor on public.oricse_crm_campanhas_agendadas(autor_id,criada_em desc,id);
create index oricse_crm_campanhas_agendadas_horario on public.oricse_crm_campanhas_agendadas(horario,id) where estado='agendada';

create table public.oricse_crm_campanhas_destinos (
  campanha_id uuid not null references public.oricse_crm_campanhas_agendadas(id),
  contato_id uuid not null, -- Mantém a prova de deduplicação, sem impedir expurgo do contato.
  hash_email bytea not null,
  autorizacao_email_em timestamptz not null,
  hash_fonte bytea not null,
  estado text not null default 'pendente' check (estado in
    ('pendente','reservado','em_envio','enviado','excluido','cancelado','recusado','incerto')),
  apto_em timestamptz not null,
  reserva_id uuid unique,
  reserva_ate timestamptz,
  tentativas integer not null default 0 check (tentativas between 0 and 3),
  mensagem_id text,
  conversa_id text,
  marcador_estado text check (marcador_estado in ('pendente','reservado','marcado','falhou')),
  marcador_tentativas integer not null default 0 check (marcador_tentativas between 0 and 5),
  marcador_apto_em timestamptz,
  primary key(campanha_id,contato_id),
  check ((estado in ('reservado','em_envio')) = (reserva_ate is not null)),
  check (estado not in ('reservado','em_envio','enviado','incerto','recusado') or reserva_id is not null),
  check ((estado='enviado') = (mensagem_id is not null and conversa_id is not null and marcador_estado is not null))
);
create index oricse_crm_campanhas_fila_aptos on public.oricse_crm_campanhas_destinos(campanha_id,apto_em,contato_id) where estado='pendente';
create index oricse_crm_campanhas_fila_reserva on public.oricse_crm_campanhas_destinos(reserva_ate) where estado in ('reservado','em_envio');
create index oricse_crm_campanhas_marcador_aptos on public.oricse_crm_campanhas_destinos(marcador_apto_em) where estado='enviado' and marcador_estado in ('pendente','reservado');

-- Há uma única caixa comercial. Bloqueio transacional comum a todas as campanhas.
create table public.oricse_crm_campanhas_portao (
  principal boolean primary key default true check (principal),
  aguardar_ate timestamptz not null default '-infinity',
  motivo_bloqueio text check (motivo_bloqueio in ('recusado','incerto'))
);
insert into public.oricse_crm_campanhas_portao(principal) values(true);

-- Apenas tentativas que atravessaram a última barreira contam contra o limite.
create table public.oricse_crm_campanhas_tentativas (
  reserva_id uuid primary key,
  iniciada_em timestamptz not null
);
create index oricse_crm_campanhas_tentativas_tempo on public.oricse_crm_campanhas_tentativas(iniciada_em);

alter table public.oricse_crm_campanhas_agendadas enable row level security;
alter table public.oricse_crm_campanhas_destinos enable row level security;
alter table public.oricse_crm_campanhas_portao enable row level security;
alter table public.oricse_crm_campanhas_tentativas enable row level security;
alter table public.oricse_crm_campanhas_agendadas force row level security;
alter table public.oricse_crm_campanhas_destinos force row level security;
alter table public.oricse_crm_campanhas_portao force row level security;
alter table public.oricse_crm_campanhas_tentativas force row level security;
revoke all on table public.oricse_crm_campanhas_agendadas,public.oricse_crm_campanhas_destinos,
  public.oricse_crm_campanhas_portao,public.oricse_crm_campanhas_tentativas from public,anon,authenticated,service_role;

create function public.oricse_crm_campanha_audiencia(p_instante timestamptz)
returns table(contato_id uuid, hash_email bytea, autorizacao_email_em timestamptz, hash_fonte bytea)
language sql stable set search_path='' as $$
  select c.id, sha256(convert_to(c.email,'UTF8')), c.autorizacao_email_em,
    sha256(convert_to(c.autorizacao_email_fonte,'UTF8'))
  from public.oricse_crm_comercial_contatos c
  where c.excluido_em is null and c.nao_contatar is false
    and c.autorizacao_email_em <= p_instante and c.autorizacao_email_fonte is not null and c.email <> ''
  order by c.id limit 5001
$$;

create function public.oricse_crm_campanha_fingerprint(
  p_rascunho public.oricse_crm_campanhas_rascunhos,p_publico jsonb
) returns text language sql immutable set search_path='' set timezone='UTC' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    p_rascunho.id,p_rascunho.autor_id,p_rascunho.assunto,p_rascunho.mensagem,p_rascunho.assinatura,
    p_rascunho.anexos,p_rascunho.horario_desejado,p_publico
  )::text,'UTF8')),'hex')
$$;

create function public.oricse_crm_campanha_revisar(p_rascunho uuid)
returns table(assinatura_revisao text,total integer)
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare r public.oricse_crm_campanhas_rascunhos%rowtype;
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  select * into r from public.oricse_crm_campanhas_rascunhos d
    where d.id=p_rascunho and d.autor_id=(select auth.uid());
  if not found then raise exception 'Rascunho não encontrado.' using errcode='22023'; end if;
  return query
    select public.oricse_crm_campanha_fingerprint(r,coalesce(jsonb_agg(to_jsonb(a) order by a.contato_id),'[]')),
      count(*)::integer from public.oricse_crm_campanha_audiencia(clock_timestamp()) a;
end;
$$;

create function public.oricse_crm_campanha_agendar(p_rascunho uuid,p_assinatura_revisao text,p_total integer)
returns uuid language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  r public.oricse_crm_campanhas_rascunhos%rowtype;
  v_registro public.oricse_crm_campanhas_agendadas%rowtype;
  v_nova uuid;
  v_autor uuid:=(select auth.uid());
  v_agora timestamptz:=clock_timestamp();
  v_total_fila integer;
  v_caixa text;
begin
  if v_autor is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_assinatura_revisao is null or p_assinatura_revisao !~ '^[0-9a-f]{64}$'
    or p_total is null or p_total not between 1 and 5000 then
    raise exception 'Revise a campanha e o público antes de agendar.' using errcode='22023';
  end if;
  select * into r from public.oricse_crm_campanhas_rascunhos d
    where d.id=p_rascunho and d.autor_id=v_autor for update;
  if not found then raise exception 'Rascunho não encontrado.' using errcode='22023'; end if;
  select * into v_registro from public.oricse_crm_campanhas_agendadas c where c.rascunho_id=r.id;
  if found then
    if v_registro.revisao=p_assinatura_revisao and v_registro.total=p_total then return v_registro.id; end if;
    raise exception 'Este rascunho já foi agendado; crie outro para uma nova campanha.' using errcode='22023';
  end if;
  if r.horario_desejado is null or r.horario_desejado<=v_agora or r.horario_desejado>v_agora+interval '1 year' then
    raise exception 'Escolha um horário futuro, nos próximos 12 meses.' using errcode='22023';
  end if;
  select g.conta into v_caixa from public.oricse_crm_gmail_conexao g where g.principal
    and g.modo in ('campanhas','campanhas_agenda');
  if v_caixa is null then raise exception 'Autorize o Gmail comercial para campanhas.' using errcode='22023'; end if;
  with publico as materialized (select * from public.oricse_crm_campanha_audiencia(v_agora)),
  validacao as (
    select count(*)::integer total,
      public.oricse_crm_campanha_fingerprint(r,coalesce(jsonb_agg(to_jsonb(a) order by a.contato_id),'[]')) revisao
    from publico a
  ), criada as (
    insert into public.oricse_crm_campanhas_agendadas
      (rascunho_id,autor_id,caixa_email,revisao,assunto,mensagem,assinatura,anexos,horario,total)
    select r.id,v_autor,v_caixa,x.revisao,r.assunto,r.mensagem,r.assinatura,r.anexos,r.horario_desejado,x.total
    from validacao x where x.revisao=p_assinatura_revisao and x.total=p_total
    returning id
  ), destinos as (
    insert into public.oricse_crm_campanhas_destinos
      (campanha_id,contato_id,hash_email,autorizacao_email_em,hash_fonte,apto_em)
    select c.id,a.contato_id,a.hash_email,a.autorizacao_email_em,a.hash_fonte,r.horario_desejado
    from criada c cross join publico a returning campanha_id
  )
  select c.id,(select count(*)::integer from destinos) into v_nova,v_total_fila from criada c;
  if v_nova is null or v_total_fila is distinct from p_total then
    raise exception 'O público ou o rascunho mudou. Revise de novo antes de agendar.' using errcode='22023';
  end if;
  return v_nova;
end;
$$;

create function public.oricse_crm_campanha_finalizar(p_campanha uuid)
returns void language sql set search_path='' as $$
  update public.oricse_crm_campanhas_agendadas c set estado='concluida'
  where c.id=p_campanha and c.estado='agendada'
    and not exists (select 1 from public.oricse_crm_campanhas_destinos d where d.campanha_id=c.id
      and d.estado in ('pendente','reservado','em_envio'));
$$;

create function public.oricse_crm_campanha_contato_apto(p_destino public.oricse_crm_campanhas_destinos)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from public.oricse_crm_comercial_contatos c
    where c.id=p_destino.contato_id and c.excluido_em is null and c.nao_contatar is false
      and c.autorizacao_email_em=p_destino.autorizacao_email_em
      and sha256(convert_to(c.email,'UTF8'))=p_destino.hash_email
      and sha256(convert_to(c.autorizacao_email_fonte,'UTF8'))=p_destino.hash_fonte
  )
$$;

create function public.oricse_crm_campanha_cancelar(p_campanha uuid)
returns table(cancelada boolean, em_envio boolean) language plpgsql security definer set search_path='' as $$
declare v_autor uuid:=(select auth.uid());
begin
  if v_autor is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  perform 1 from public.oricse_crm_campanhas_portao where principal for update;
  update public.oricse_crm_campanhas_agendadas c set estado='cancelada'
    where c.id=p_campanha and c.autor_id=v_autor and c.estado in ('agendada','pausada','cancelada');
  if not found then return query select false,false; return; end if;
  update public.oricse_crm_campanhas_destinos d set estado='cancelado',reserva_ate=null,reserva_id=null
    where d.campanha_id=p_campanha and d.estado in ('pendente','reservado');
  return query select true,exists(select 1 from public.oricse_crm_campanhas_destinos d
    where d.campanha_id=p_campanha and d.estado='em_envio');
end;
$$;

create function public.oricse_crm_campanha_listar()
returns table(campanha_id uuid,assunto text,horario timestamptz,estado text,total integer,enviados integer,
  pendentes integer,excluidos integer,cancelados integer,recusados integer,incertos integer,
  marcados integer,marcacao_falhou integer,bloqueio_global text)
language plpgsql security definer set search_path='' as $$
declare v_autor uuid:=(select auth.uid());
begin
  if v_autor is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  return query select c.id,c.assunto,c.horario,c.estado,c.total,v.enviados,v.pendentes,v.excluidos,
    v.cancelados,v.recusados,v.incertos,v.marcados,v.marcacao_falhou,p.motivo_bloqueio
  from (select a.* from public.oricse_crm_campanhas_agendadas a
    where a.autor_id=v_autor order by a.criada_em desc,a.id limit 100) c
  cross join public.oricse_crm_campanhas_portao p
  cross join lateral (
    select
      (count(*) filter (where d.estado='enviado'))::integer enviados,
      (count(*) filter (where d.estado in ('pendente','reservado','em_envio')))::integer pendentes,
      (count(*) filter (where d.estado='excluido'))::integer excluidos,
      (count(*) filter (where d.estado='cancelado'))::integer cancelados,
      (count(*) filter (where d.estado='recusado'))::integer recusados,
      (count(*) filter (where d.estado='incerto'))::integer incertos,
      (count(*) filter (where d.marcador_estado='marcado'))::integer marcados,
      (count(*) filter (where d.marcador_estado='falhou'))::integer marcacao_falhou
    from public.oricse_crm_campanhas_destinos d where d.campanha_id=c.id
  ) v order by c.criada_em desc,c.id;
end;
$$;

create function public.oricse_crm_campanha_reservar()
returns table(campanha_id uuid,contato_id uuid,reserva_id uuid,reserva_expira_em timestamptz,
  remetente text,destinatario text,assunto text,mensagem text,assinatura text,anexos jsonb)
language plpgsql security definer set search_path='' as $$
declare
  p public.oricse_crm_campanhas_portao%rowtype;
  d public.oricse_crm_campanhas_destinos%rowtype;
  v_agora timestamptz;
begin
  select * into p from public.oricse_crm_campanhas_portao x where x.principal for update;
  v_agora:=clock_timestamp();
  for d in select q.* from public.oricse_crm_campanhas_destinos q
    where q.estado in ('reservado','em_envio') and q.reserva_ate<=v_agora loop
    if d.estado='em_envio' then
      update public.oricse_crm_campanhas_destinos q set estado='incerto',reserva_ate=null
        where q.campanha_id=d.campanha_id and q.contato_id=d.contato_id;
      update public.oricse_crm_campanhas_agendadas c set estado='pausada' where c.id=d.campanha_id and c.estado='agendada';
      update public.oricse_crm_campanhas_portao x set motivo_bloqueio='incerto' where x.principal;
      p.motivo_bloqueio:='incerto';
    else
      update public.oricse_crm_campanhas_destinos q set estado='pendente',reserva_id=null,reserva_ate=null
        where q.campanha_id=d.campanha_id and q.contato_id=d.contato_id;
    end if;
  end loop;
  if p.motivo_bloqueio is not null or p.aguardar_ate>v_agora
    or exists(select 1 from public.oricse_crm_campanhas_destinos q where q.estado in ('reservado','em_envio'))
    or (select count(*) from public.oricse_crm_campanhas_tentativas x where x.iniciada_em>v_agora-interval '1 hour')>=50
    or (select count(*) from public.oricse_crm_campanhas_tentativas x where x.iniciada_em>v_agora-interval '24 hours')>=300
  then return; end if;
  -- Elimina um número limitado de opt-outs/alterações por ciclo, sem travar o restante.
  for v_varredura in 1..50 loop
    select q.* into d
      from public.oricse_crm_campanhas_destinos q
      join public.oricse_crm_campanhas_agendadas c on c.id=q.campanha_id
      join public.oricse_crm_gmail_conexao g on g.principal and g.conta=c.caixa_email and g.modo in ('campanhas','campanhas_agenda')
      where c.estado='agendada' and c.horario<=v_agora and q.estado='pendente' and q.apto_em<=v_agora
        and exists(select 1 from public.app_users u where u.user_id=c.autor_id and u.role='admin')
      order by c.horario,c.id,q.apto_em,q.contato_id limit 1;
    if not found then return; end if;
    exit when public.oricse_crm_campanha_contato_apto(d);
    update public.oricse_crm_campanhas_destinos q set estado='excluido'
      where q.campanha_id=d.campanha_id and q.contato_id=d.contato_id;
    perform public.oricse_crm_campanha_finalizar(d.campanha_id);
    if v_varredura=50 then return; end if;
  end loop;
  return query
    with tomada as (
      update public.oricse_crm_campanhas_destinos q
      set estado='reservado',reserva_id=gen_random_uuid(),reserva_ate=v_agora+interval '90 seconds'
      where q.campanha_id=d.campanha_id and q.contato_id=d.contato_id
      returning q.campanha_id,q.contato_id,q.reserva_id,q.reserva_ate
    )
    select t.campanha_id,t.contato_id,t.reserva_id,t.reserva_ate,c.caixa_email,k.email,c.assunto,c.mensagem,c.assinatura,c.anexos
    from tomada t join public.oricse_crm_campanhas_agendadas c on c.id=t.campanha_id
    join public.oricse_crm_comercial_contatos k on k.id=t.contato_id and k.excluido_em is null and k.nao_contatar is false
      and k.autorizacao_email_em=d.autorizacao_email_em
      and sha256(convert_to(k.email,'UTF8'))=d.hash_email
      and sha256(convert_to(k.autorizacao_email_fonte,'UTF8'))=d.hash_fonte;
end;
$$;

create function public.oricse_crm_campanha_confirmar_reserva(p_reserva uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  p public.oricse_crm_campanhas_portao%rowtype;
  d public.oricse_crm_campanhas_destinos%rowtype;
  v_agora timestamptz;
begin
  select * into p from public.oricse_crm_campanhas_portao x where x.principal for update;
  v_agora:=clock_timestamp();
  if p.motivo_bloqueio is not null or p.aguardar_ate>v_agora then return false; end if;
  select q.* into d from public.oricse_crm_campanhas_destinos q
    where q.reserva_id=p_reserva and q.estado='reservado' and q.reserva_ate>v_agora+interval '25 seconds';
  if not found then return false; end if;
  if not exists (
    select 1 from public.oricse_crm_campanhas_agendadas c
    join public.oricse_crm_gmail_conexao g on g.principal and g.conta=c.caixa_email and g.modo in ('campanhas','campanhas_agenda')
    join public.app_users u on u.user_id=c.autor_id and u.role='admin'
    where c.id=d.campanha_id and c.estado='agendada'
  ) then return false; end if;
  if not public.oricse_crm_campanha_contato_apto(d) then
    update public.oricse_crm_campanhas_destinos q set estado='excluido',reserva_ate=null,reserva_id=null
      where q.reserva_id=p_reserva;
    perform public.oricse_crm_campanha_finalizar(d.campanha_id);
    return false;
  end if;
  if (select count(*) from public.oricse_crm_campanhas_tentativas x where x.iniciada_em>v_agora-interval '1 hour')>=50
    or (select count(*) from public.oricse_crm_campanhas_tentativas x where x.iniciada_em>v_agora-interval '24 hours')>=300
  then return false; end if;
  insert into public.oricse_crm_campanhas_tentativas(reserva_id,iniciada_em) values(p_reserva,v_agora);
  update public.oricse_crm_campanhas_destinos q set estado='em_envio',tentativas=d.tentativas+1 where q.reserva_id=p_reserva;
  return true;
end;
$$;

create function public.oricse_crm_campanha_concluir(
  p_reserva uuid,p_resultado text,p_mensagem_id text default null,p_conversa_id text default null,p_tentar_em_segundos integer default null
) returns boolean language plpgsql security definer set search_path='' as $$
declare
  d public.oricse_crm_campanhas_destinos%rowtype;
  v_agora timestamptz;
  v_pausa timestamptz;
begin
  if p_resultado is null or p_resultado not in ('enviado','temporario','recusado','incerto')
    or (p_resultado='enviado' and (p_mensagem_id is null or p_mensagem_id !~ '^[a-zA-Z0-9_-]{1,128}$'
      or p_conversa_id is null or p_conversa_id !~ '^[a-zA-Z0-9_-]{1,128}$'))
  then raise exception 'Resultado de entrega inválido.' using errcode='22023'; end if;
  perform 1 from public.oricse_crm_campanhas_portao x where x.principal for update;
  v_agora:=clock_timestamp();
  select q.* into d from public.oricse_crm_campanhas_destinos q where q.reserva_id=p_reserva;
  if not found then return false; end if;
  if d.estado='enviado' then
    return p_resultado='enviado' and d.mensagem_id=p_mensagem_id and d.conversa_id=p_conversa_id;
  end if;
  if d.estado not in ('em_envio','incerto') or (d.estado='incerto' and p_resultado<>'enviado') then return false; end if;
  if p_resultado='enviado' then
    -- Um recibo posterior à expiração corrige o registro, mas nunca remove a pausa de incidente.
    update public.oricse_crm_campanhas_destinos q set estado='enviado',reserva_ate=null,
      mensagem_id=p_mensagem_id,conversa_id=p_conversa_id,marcador_estado='pendente',marcador_apto_em=v_agora
      where q.reserva_id=p_reserva;
    if public.oricse_crm_campanha_contato_apto(d) then
      update public.oricse_crm_comercial_contatos c set status_email='enviado'
      where c.id=d.contato_id and c.status_email='nao_enviado';
    end if;
    perform public.oricse_crm_campanha_finalizar(d.campanha_id);
    return true;
  end if;
  if d.reserva_ate<=v_agora then p_resultado:='incerto'; end if;
  if p_resultado='temporario' and p_tentar_em_segundos between 60 and 86400 and d.tentativas<3 then
    v_pausa:=v_agora+make_interval(secs=>greatest(p_tentar_em_segundos,d.tentativas*60));
    update public.oricse_crm_campanhas_portao x set aguardar_ate=greatest(x.aguardar_ate,v_pausa) where x.principal;
    update public.oricse_crm_campanhas_destinos q
    set estado=case when c.estado='cancelada' then 'cancelado' else 'pendente' end,
      apto_em=v_pausa,reserva_ate=null,reserva_id=null
    from public.oricse_crm_campanhas_agendadas c where q.reserva_id=p_reserva and c.id=q.campanha_id;
    return true;
  end if;
  if p_resultado='temporario' then p_resultado:='recusado'; end if;
  update public.oricse_crm_campanhas_destinos q set estado=p_resultado,reserva_ate=null where q.reserva_id=p_reserva;
  update public.oricse_crm_campanhas_agendadas c set estado='pausada'
    where c.id=d.campanha_id and c.estado='agendada';
  update public.oricse_crm_campanhas_portao x set motivo_bloqueio=p_resultado where x.principal;
  return true;
end;
$$;

create function public.oricse_crm_campanha_reservar_marcacao()
returns table(reserva_id uuid,mensagem_id text,reserva_expira_em timestamptz,remetente text)
language plpgsql security definer set search_path='' as $$
declare v_agora timestamptz;
begin
  perform 1 from public.oricse_crm_campanhas_portao x where x.principal for update;
  v_agora:=clock_timestamp();
  update public.oricse_crm_campanhas_destinos d set marcador_estado='falhou',marcador_apto_em=null
    where d.estado='enviado' and d.marcador_estado='reservado' and d.marcador_tentativas>=5
      and d.marcador_apto_em<=v_agora;
  return query with candidato as (
    select d.reserva_id from public.oricse_crm_campanhas_destinos d
    join public.oricse_crm_campanhas_agendadas c on c.id=d.campanha_id
    join public.oricse_crm_gmail_conexao g on g.principal and g.conta=c.caixa_email and g.modo in ('campanhas','campanhas_agenda')
    where d.estado='enviado' and d.marcador_estado in ('pendente','reservado') and d.marcador_tentativas<5
      and d.marcador_apto_em<=v_agora
    order by d.marcador_apto_em,d.reserva_id limit 1
  ), tomada as (
    update public.oricse_crm_campanhas_destinos d
    set marcador_estado='reservado',marcador_tentativas=d.marcador_tentativas+1,marcador_apto_em=v_agora+interval '90 seconds'
    from candidato x where d.reserva_id=x.reserva_id returning d.reserva_id,d.mensagem_id,d.marcador_apto_em,d.campanha_id
  )
  select t.reserva_id,t.mensagem_id,t.marcador_apto_em,c.caixa_email
  from tomada t join public.oricse_crm_campanhas_agendadas c on c.id=t.campanha_id;
end;
$$;

create function public.oricse_crm_campanha_marcar(p_reserva uuid,p_marcado boolean default true)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_marcado is null then return false; end if;
  perform 1 from public.oricse_crm_campanhas_portao x where x.principal for update;
  update public.oricse_crm_campanhas_destinos d
  set marcador_estado=case when p_marcado then 'marcado'
                           when d.marcador_tentativas>=5 then 'falhou' else 'pendente' end,
      marcador_apto_em=case when p_marcado or d.marcador_tentativas>=5 then null
        else clock_timestamp()+make_interval(mins=>5*greatest(d.marcador_tentativas,1)) end
  where d.reserva_id=p_reserva and d.estado='enviado'
    and (d.marcador_estado='reservado' or (p_marcado and d.marcador_estado in ('pendente','marcado','falhou')));
  return found;
end;
$$;

create function public.oricse_crm_campanha_descadastrar(p_campanha uuid,p_contato uuid)
returns void language sql security definer set search_path='' as $$
  update public.oricse_crm_comercial_contatos c
    set nao_contatar=true,autorizacao_email_em=null,autorizacao_email_fonte=null
  where c.id=p_contato and (c.nao_contatar is false or c.autorizacao_email_em is not null)
    and exists(select 1 from public.oricse_crm_campanhas_destinos d
      where d.campanha_id=p_campanha and d.contato_id=p_contato
        and sha256(convert_to(c.email,'UTF8'))=d.hash_email)
$$;

revoke all on function public.oricse_crm_campanha_audiencia(timestamptz),
  public.oricse_crm_campanha_fingerprint(public.oricse_crm_campanhas_rascunhos,jsonb),
  public.oricse_crm_campanha_finalizar(uuid),
  public.oricse_crm_campanha_contato_apto(public.oricse_crm_campanhas_destinos)
  from public,anon,authenticated,service_role;

revoke all on function public.oricse_crm_campanha_revisar(uuid),
  public.oricse_crm_campanha_agendar(uuid,text,integer),public.oricse_crm_campanha_cancelar(uuid),
  public.oricse_crm_campanha_listar() from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_revisar(uuid),
  public.oricse_crm_campanha_agendar(uuid,text,integer),public.oricse_crm_campanha_cancelar(uuid),
  public.oricse_crm_campanha_listar() to authenticated;

revoke all on function public.oricse_crm_campanha_reservar(),public.oricse_crm_campanha_confirmar_reserva(uuid),
  public.oricse_crm_campanha_concluir(uuid,text,text,text,integer),
  public.oricse_crm_campanha_reservar_marcacao(),public.oricse_crm_campanha_marcar(uuid,boolean),
  public.oricse_crm_campanha_descadastrar(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_reservar(),public.oricse_crm_campanha_confirmar_reserva(uuid),
  public.oricse_crm_campanha_concluir(uuid,text,text,text,integer),
  public.oricse_crm_campanha_reservar_marcacao(),public.oricse_crm_campanha_marcar(uuid,boolean),
  public.oricse_crm_campanha_descadastrar(uuid,uuid) to service_role;

commit;
