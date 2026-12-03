begin;
-- Sender is a separate marketing provider. Gmail queues and existing receipts remain intact.
alter table public.oricse_crm_campanhas_agendadas
  add column provedor text not null default 'gmail' check (provedor in ('gmail','sender')),
  add column sender_estado text check (sender_estado in ('pendente','preparando','pronta','despachando','reconciliando','concluida','incerta','falhou')),
  add column sender_grupo_id text,
  add column sender_campanha_id text,
  add column sender_despachado_em timestamptz,
  add column sender_concluido_em timestamptz,
  add column sender_ultimo_sync timestamptz,
  add column sender_reserva uuid,
  add column sender_reserva_ate timestamptz,
  add constraint sender_estado_coerente check ((provedor='gmail' and sender_estado is null) or (provedor='sender' and sender_estado is not null));
alter table public.oricse_crm_campanhas_destinos add column sender_recipient_id text;
create index oricse_crm_sender_pendentes on public.oricse_crm_campanhas_agendadas(horario,id)
  where provedor='sender' and estado='agendada' and sender_estado in ('pendente','preparando','pronta','despachando','reconciliando');
-- A linha Sender só pode ser marcada como enviada depois da consulta de destinatários do provedor.
do $$ declare n text; begin
  select conname into n from pg_constraint where conrelid='public.oricse_crm_campanhas_destinos'::regclass
    and contype='c' and pg_get_constraintdef(oid) like '%mensagem_id%'
    and pg_get_constraintdef(oid) like '%conversa_id%' and pg_get_constraintdef(oid) like '%marcador_estado%';
  if n is null then raise exception 'Recibo anterior não identificado'; end if;
  execute format('alter table public.oricse_crm_campanhas_destinos drop constraint %I',n);
end $$;
-- Conservar recibos Gmail; para Sender, identificador de destinatário é a prova da reconciliação.
alter table public.oricse_crm_campanhas_destinos add constraint oricse_crm_destinos_recibo_provedor check (
  (estado<>'enviado' and mensagem_id is null and conversa_id is null and sender_recipient_id is null)
  or (estado='enviado' and ((mensagem_id is not null and conversa_id is not null and marcador_estado is not null and sender_recipient_id is null)
    or (sender_recipient_id is not null and mensagem_id is null and conversa_id is null and marcador_estado is null)))
);
grant select(id,provedor,sender_estado,sender_grupo_id,sender_campanha_id,sender_despachado_em,sender_ultimo_sync,sender_reserva,sender_reserva_ate,
  estado,horario,assunto,mensagem,assinatura,anexos,total,caixa_email,autor_id),
  update(sender_estado,sender_grupo_id,sender_campanha_id,sender_despachado_em,sender_concluido_em,sender_ultimo_sync,sender_reserva,sender_reserva_ate,estado)
  on public.oricse_crm_campanhas_agendadas to service_role;
grant select(campanha_id,contato_id,estado,hash_email,autorizacao_email_em,hash_fonte,sender_recipient_id),
  update(estado,sender_recipient_id) on public.oricse_crm_campanhas_destinos to service_role;

create function public.oricse_crm_campanha_agendar_sender(p_rascunho uuid,p_assinatura_revisao text,p_total integer)
returns uuid language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  r public.oricse_crm_campanhas_rascunhos%rowtype;
  v_registro public.oricse_crm_campanhas_agendadas%rowtype;
  v_nova uuid;
  v_autor uuid:=(select auth.uid());
  v_agora timestamptz:=clock_timestamp();
  v_total_fila integer;
  v_caixa text;
  v_novos text[];
  v_inseridos integer;
  v_revisao text;
  v_total_revisado integer;
begin
  if v_autor is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_assinatura_revisao is null or p_assinatura_revisao !~ '^[0-9a-f]{64}$'
    or p_total is null or p_total not between 1 and 2500 then
    raise exception 'Revise a campanha e o público antes de agendar.' using errcode='22023';
  end if;
  if p_total>500 then raise exception 'Divida a campanha Sender em lotes de até 500 destinatários.' using errcode='22023'; end if;
  select * into r from public.oricse_crm_campanhas_rascunhos d
    where d.id=p_rascunho and d.autor_id=v_autor for update;
  if not found then raise exception 'Rascunho não encontrado.' using errcode='22023'; end if;
  select * into v_registro from public.oricse_crm_campanhas_agendadas c where c.rascunho_id=r.id;
  if found then
    if v_registro.provedor='sender' and v_registro.revisao=p_assinatura_revisao and v_registro.total=p_total then return v_registro.id; end if;
    raise exception 'Este rascunho já foi agendado; crie outro para uma nova campanha.' using errcode='22023';
  end if;
  if public.oricse_crm_campanha_publico_valido(r.publico) is not true then
    raise exception 'Selecione e revise o público antes de agendar.' using errcode='22023';
  end if;
  if r.publico->>'modo'='individuais' and p_total<>jsonb_array_length(r.publico->'emails') then
    raise exception 'Há e-mails selecionados que não são destinatários elegíveis.' using errcode='22023';
  end if;
  if r.horario_desejado is null or r.horario_desejado<=v_agora or r.horario_desejado>v_agora+interval '1 year' then
    raise exception 'Escolha um horário futuro, nos próximos 12 meses.' using errcode='22023';
  end if;
  if r.anexos <> '[]'::jsonb then raise exception 'O Sender não aceita anexos em campanhas.' using errcode='22023'; end if;
  -- Serializa a contagem de contatos únicos entre duas campanhas agendadas ao mesmo tempo.
  perform 1 from public.oricse_crm_campanhas_portao p where p.principal for update;
  if exists (
    select 1 from (
      select distinct d.hash_email from public.oricse_crm_campanhas_destinos d
      join public.oricse_crm_campanhas_agendadas c on c.id=d.campanha_id
      where c.provedor='sender' and (c.estado<>'cancelada' or d.estado='enviado') and
        date_trunc('month',c.horario)=date_trunc('month',r.horario_desejado)
      union
      select hash_email from public.oricse_crm_campanha_publico_com_novos(r.publico,v_agora)
    ) x
    offset 2500
  ) then raise exception 'Limite mensal de 2.500 contatos únicos do Sender atingido.' using errcode='22023'; end if;
  v_caixa := 'atendimento@oricse.com.br';
  -- O mesmo retrato apresentado na revisão: contato existente ou endereço ainda sem registro.
  with a as materialized (select * from public.oricse_crm_campanha_publico_com_novos(r.publico,v_agora) limit 2501)
  select count(*)::integer, public.oricse_crm_campanha_fingerprint(r,
      jsonb_agg(jsonb_build_array(a.contato_id,a.hash_email,a.autorizacao_email_em,a.hash_fonte) order by a.contato_id,a.email)),
    array_agg(a.email order by a.email) filter(where a.contato_id is null)
    into v_total_revisado,v_revisao,v_novos from a;
  if v_total_revisado is distinct from p_total or v_revisao is distinct from p_assinatura_revisao then
    raise exception 'O público ou o rascunho mudou. Revise de novo antes de agendar.' using errcode='22023';
  end if;
  if coalesce(cardinality(v_novos),0)>0 then
    insert into public.oricse_crm_comercial_contatos(nome,email,criado_por,autorizacao_email_em,autorizacao_email_fonte)
      select e,e,v_autor,v_agora,'Endereço informado pelo responsável em campanha do CRM.'
      from unnest(v_novos) e on conflict (email) do nothing;
    get diagnostics v_inseridos=row_count;
    if v_inseridos<>cardinality(v_novos) then
      raise exception 'Um cadastro mudou. Revise o público novamente.' using errcode='22023';
    end if;
  end if;
  with publico as materialized (select * from public.oricse_crm_campanha_resolver_publico(r.publico,v_agora) limit 2501),
  validacao as (
    select count(*)::integer total,
      public.oricse_crm_campanha_fingerprint(r,jsonb_agg(jsonb_build_array(
          case when coalesce(a.email=any(v_novos),false) then null else a.contato_id end,
          a.hash_email,
          case when coalesce(a.email=any(v_novos),false) then null else a.autorizacao_email_em end,
          case when coalesce(a.email=any(v_novos),false) then null else a.hash_fonte end
        ) order by case when coalesce(a.email=any(v_novos),false) then null else a.contato_id end,a.email)) revisao
     from publico a
  ), criada as (
    insert into public.oricse_crm_campanhas_agendadas
      (rascunho_id,autor_id,caixa_email,revisao,assunto,mensagem,assinatura,anexos,horario,total,publico,provedor,sender_estado)
    select r.id,v_autor,v_caixa,x.revisao,r.assunto,r.mensagem,r.assinatura,r.anexos,r.horario_desejado,x.total,r.publico,'sender','pendente'
    from validacao x where x.revisao=p_assinatura_revisao and x.total=p_total returning id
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
create or replace function public.oricse_crm_campanha_cancelar(p_campanha uuid)
returns table(cancelada boolean, em_envio boolean) language plpgsql security definer set search_path='' as $$
declare v_autor uuid:=(select auth.uid());
begin
  if v_autor is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  perform 1 from public.oricse_crm_campanhas_portao where principal for update;
  update public.oricse_crm_campanhas_agendadas c set estado='cancelada'
    where c.id=p_campanha and c.autor_id=v_autor and c.estado in ('agendada','pausada','cancelada')
      and (c.provedor='gmail' or c.sender_estado in ('pendente','preparando','pronta','falhou'));
  if not found then return query select false,false; return; end if;
  update public.oricse_crm_campanhas_destinos d set estado='cancelado',reserva_ate=null,reserva_id=null
    where d.campanha_id=p_campanha and d.estado in ('pendente','reservado');
  return query select true,exists(select 1 from public.oricse_crm_campanhas_destinos d
    where d.campanha_id=p_campanha and d.estado='em_envio');
end;
$$;

create or replace function public.oricse_crm_campanha_reservar()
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
      join public.oricse_crm_gmail_conexao g on g.principal and g.conta=c.caixa_email and g.modo in ('campanhas','campanhas_agenda') and c.provedor='gmail'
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
create or replace function public.oricse_crm_campanha_confirmar_reserva(p_reserva uuid)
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
    join public.oricse_crm_gmail_conexao g on g.principal and g.conta=c.caixa_email and g.modo in ('campanhas','campanhas_agenda') and c.provedor='gmail'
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
create or replace function public.oricse_crm_campanha_reservar_marcacao()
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
    join public.oricse_crm_gmail_conexao g on g.principal and g.conta=c.caixa_email and g.modo in ('campanhas','campanhas_agenda') and c.provedor='gmail'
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
create or replace function public.oricse_crm_campanha_reservar_agenda(p_conta text)
returns table(id uuid,horario timestamptz,cancelar boolean,reserva uuid)
language sql security definer set search_path='' as $$
  with candidata as (
    select c.id
    from public.oricse_crm_campanhas_agendadas c
    where c.caixa_email=p_conta and c.provedor='gmail' and (
      (c.estado<>'cancelada' and c.google_estado in ('pendente','reservado') and coalesce(c.google_reserva_ate,'-infinity')<=now())
      or (c.estado='cancelada' and c.google_estado in ('espelhado','reservado') and coalesce(c.google_reserva_ate,'-infinity')<=now())
    )
    order by (c.estado='cancelada') desc,c.horario,c.id
    limit 1 for update skip locked
  ), reservada as (
    update public.oricse_crm_campanhas_agendadas c set google_estado='reservado',google_reserva=gen_random_uuid(),
      google_reserva_ate=now()+interval '2 minutes'
    from candidata x where c.id=x.id returning c.id,c.horario,c.estado,c.google_reserva
  )
  select r.id,r.horario,r.estado='cancelada',r.google_reserva from reservada r;
$$;

-- A conta Sender tem somente acesso ao público que o Admin Geral aprovou.
revoke all on function public.oricse_crm_campanha_agendar_sender(uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_agendar_sender(uuid,text,integer) to authenticated;
drop function public.oricse_crm_campanha_listar();
create function public.oricse_crm_campanha_listar()
returns table(campanha_id uuid,assunto text,horario timestamptz,estado text,total integer,enviados integer,
  pendentes integer,excluidos integer,cancelados integer,recusados integer,incertos integer,
  marcados integer,marcacao_falhou integer,bloqueio_global text,provedor text,sender_estado text)
language plpgsql security definer set search_path='' as $$
declare v_autor uuid:=(select auth.uid());
begin
  if v_autor is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  return query select c.id,c.assunto,c.horario,c.estado,c.total,v.enviados,v.pendentes,v.excluidos,
    v.cancelados,v.recusados,v.incertos,v.marcados,v.marcacao_falhou,
    case when c.provedor='gmail' then p.motivo_bloqueio else null end,c.provedor,c.sender_estado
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
revoke all on function public.oricse_crm_campanha_listar() from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_listar() to authenticated;

-- O Worker só recebe e-mails ainda autorizados, ligados ao mesmo snapshot da campanha.
create function public.oricse_crm_sender_audiencia(p_campanha uuid)
returns table(contato_id uuid,email text,hash_email bytea)
language sql stable security definer set search_path='' as $$
  select d.contato_id,c.email,d.hash_email
  from public.oricse_crm_campanhas_destinos d
  join public.oricse_crm_campanhas_agendadas a on a.id=d.campanha_id
  join public.oricse_crm_comercial_contatos c on c.id=d.contato_id
  where a.id=p_campanha and a.provedor='sender' and a.estado='agendada'
    and exists (select 1 from public.app_users u where u.user_id=a.autor_id and u.role='admin')
    and d.estado='pendente' and public.oricse_crm_campanha_contato_apto(d)
  order by d.contato_id limit 2501
$$;
revoke all on function public.oricse_crm_sender_audiencia(uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_audiencia(uuid) to service_role;

create function public.oricse_crm_sender_revalidar(p_campanha uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  update public.oricse_crm_campanhas_destinos d set estado='excluido'
  where d.campanha_id=p_campanha and d.estado='pendente'
    and exists (select 1 from public.oricse_crm_campanhas_agendadas c
      where c.id=p_campanha and c.provedor='sender' and c.estado='agendada'
        and c.sender_estado in ('pendente','preparando','pronta'))
    and not public.oricse_crm_campanha_contato_apto(d);
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function public.oricse_crm_sender_revalidar(uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_revalidar(uuid) to service_role;

create index oricse_crm_sender_despacho_cota on public.oricse_crm_campanhas_agendadas(sender_concluido_em)
  where provedor='sender' and sender_despachado_em is not null;

create function public.oricse_crm_sender_iniciar(p_campanha uuid,p_reserva uuid)
returns text language plpgsql security definer set search_path='' as $$
declare v_agora timestamptz; v_total integer; v_hora bigint; v_dia bigint; v_hora_brasilia time;
begin
  -- O mesmo portão serializa a cota com novos agendamentos e descadastros no CRM.
  perform 1 from public.oricse_crm_campanhas_portao p where p.principal for update;
  if not found then return 'bloqueada'; end if;
  v_agora:=clock_timestamp();
  select c.total into v_total from public.oricse_crm_campanhas_agendadas c
    join public.app_users u on u.user_id=c.autor_id and u.role='admin'
    where c.id=p_campanha and c.provedor='sender' and c.estado='agendada'
      and c.sender_estado='pronta' and c.sender_reserva=p_reserva
      and c.sender_reserva_ate>v_agora and c.sender_campanha_id is not null for update of c;
  if not found or v_total not between 1 and 500 then return 'bloqueada'; end if;
  v_hora_brasilia:=(v_agora at time zone 'America/Sao_Paulo')::time;
  if v_hora_brasilia<time '08:00' or v_hora_brasilia>=time '21:00' then
    return 'aguardar_horario';
  end if;
  -- Só um lote no provedor por vez. Um POST incerto também retém a espera.
  if exists(select 1 from public.oricse_crm_campanhas_agendadas c
    where c.provedor='sender' and c.sender_despachado_em is not null and c.sender_concluido_em is null)
  then return 'aguardar_limite'; end if;
  -- Conta conservadoramente o lote todo desde a confirmação de fim pelo provedor.
  select coalesce(sum(c.total) filter (where c.sender_concluido_em>v_agora-interval '1 hour'),0), coalesce(sum(c.total),0)
    into v_hora,v_dia from public.oricse_crm_campanhas_agendadas c
    where c.provedor='sender' and c.sender_despachado_em is not null
      and c.sender_concluido_em>v_agora-interval '24 hours';
  if v_hora+v_total>500 or v_dia+v_total>1500 then return 'aguardar_limite'; end if;
  if exists (select 1 from (
    select distinct d.hash_email from public.oricse_crm_campanhas_destinos d
    join public.oricse_crm_campanhas_agendadas c on c.id=d.campanha_id
    where c.provedor='sender' and (c.id=p_campanha or
      ((c.estado<>'cancelada' or d.estado='enviado') and
        (date_trunc('month',c.horario)=date_trunc('month',v_agora) or
         date_trunc('month',c.sender_despachado_em)=date_trunc('month',v_agora))))
      and (d.estado in ('pendente','enviado') or c.id=p_campanha)
  ) x offset 2500) then return 'bloqueada'; end if;
  update public.oricse_crm_campanhas_agendadas c set sender_estado='despachando',sender_despachado_em=v_agora
    where c.id=p_campanha and c.sender_reserva=p_reserva and c.sender_estado='pronta' and c.estado='agendada';
  if found then return 'iniciada'; end if;
  return 'bloqueada';
end $$;
revoke all on function public.oricse_crm_sender_iniciar(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_iniciar(uuid,uuid) to service_role;

create function public.oricse_crm_sender_destinos(p_campanha uuid)
returns table(email text,estado text)
language sql stable security definer set search_path='' as $$
  select k.email,d.estado from public.oricse_crm_campanhas_destinos d
  join public.oricse_crm_campanhas_agendadas a on a.id=d.campanha_id
  join public.oricse_crm_comercial_contatos k on k.id=d.contato_id
    and sha256(convert_to(k.email,'UTF8'))=d.hash_email
  where a.id=p_campanha and a.provedor='sender'
  order by d.contato_id limit 2501
$$;
revoke all on function public.oricse_crm_sender_destinos(uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_destinos(uuid) to service_role;

create function public.oricse_crm_sender_gravar_envios(p_campanha uuid,p_dados jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if jsonb_typeof(p_dados) is distinct from 'array' or jsonb_array_length(p_dados)>2500 then
    raise exception 'Recibos Sender inválidos.' using errcode='22023';
  end if;
  update public.oricse_crm_campanhas_destinos d set
    estado='enviado',reserva_id=gen_random_uuid(),sender_recipient_id=x.recipient_id
  from jsonb_to_recordset(p_dados) x(email text,recipient_id text)
  join public.oricse_crm_comercial_contatos k on k.email=x.email
  where d.campanha_id=p_campanha and d.contato_id=k.id and d.estado='pendente'
    and sha256(convert_to(k.email,'UTF8'))=d.hash_email
    and x.recipient_id ~ '^[A-Za-z0-9_-]{1,128}$'
    and exists (select 1 from public.oricse_crm_campanhas_agendadas a
      where a.id=p_campanha and a.provedor='sender' and a.sender_estado='reconciliando');
  get diagnostics n=row_count;
  update public.oricse_crm_comercial_contatos c set status_email='enviado'
  where c.status_email='nao_enviado' and exists (
    select 1 from public.oricse_crm_campanhas_destinos d
    where d.campanha_id=p_campanha and d.contato_id=c.id and d.estado='enviado'
      and d.sender_recipient_id is not null and public.oricse_crm_campanha_contato_apto(d));
  return n;
end $$;
revoke all on function public.oricse_crm_sender_gravar_envios(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_gravar_envios(uuid,jsonb) to service_role;

create function public.oricse_crm_sender_importar_descadastros(p_campanha uuid,p_emails jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item record; n integer:=0;
begin
  if jsonb_typeof(p_emails) is distinct from 'array' or jsonb_array_length(p_emails)>2500
    or not exists (select 1 from public.oricse_crm_campanhas_agendadas a
      where a.id=p_campanha and a.provedor='sender' and a.sender_campanha_id is not null) then
    raise exception 'Descadastros Sender inválidos.' using errcode='22023';
  end if;
  for item in
    select d.contato_id from jsonb_array_elements_text(p_emails) e(email)
    join public.oricse_crm_comercial_contatos k on lower(k.email)=lower(e.email)
    join public.oricse_crm_campanhas_destinos d on d.campanha_id=p_campanha and d.contato_id=k.id
      and sha256(convert_to(k.email,'UTF8'))=d.hash_email
  loop
    if public.oricse_crm_campanha_descadastrar_v2(p_campanha,item.contato_id,null,null) then n:=n+1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.oricse_crm_sender_importar_descadastros(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_sender_importar_descadastros(uuid,jsonb) to service_role;
commit;
