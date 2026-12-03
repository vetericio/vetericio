begin;

-- O tamanho da seleção é independente do tamanho do lote enviado ao Sender.
create or replace function public.oricse_crm_campanha_publico_valido(p_publico jsonb)
returns boolean language plpgsql immutable security definer set search_path='' as $$
declare v_modo text;
begin
  if jsonb_typeof(p_publico) is distinct from 'object' or octet_length(p_publico::text)>700000 then return false; end if;
  v_modo:=p_publico->>'modo';
  if v_modo='todos' then
    return (p_publico-'modo')='{}'::jsonb;
  elsif v_modo='individuais' then
    if (p_publico-array['modo','emails'])<>'{}'::jsonb
      or jsonb_typeof(p_publico->'emails') is distinct from 'array' then return false; end if;
    if jsonb_array_length(p_publico->'emails') not between 1 and 2500 then return false; end if;
    return (
      select count(distinct e.item)=count(*) and bool_and(jsonb_typeof(e.item)='string' and public.oricse_crm_campanha_email_valido(e.item#>>'{}'))
      from jsonb_array_elements(p_publico->'emails') e(item)
    );
  elsif v_modo='segmento' then
    return (p_publico-array['modo','cidade','uf','status','status_email','assinatura','resposta','status_whatsapp'])='{}'::jsonb
      and p_publico ?| array['cidade','uf','status','status_email','assinatura','resposta','status_whatsapp']
      and (not (p_publico ? 'cidade') or (
        jsonb_typeof(p_publico->'cidade')='string' and char_length(p_publico->>'cidade')<=120
        and public.oricse_crm_campanha_normalizar_cidade(p_publico->>'cidade')<>''
        and (p_publico->>'cidade') !~ '[[:cntrl:]]'))
      and (not (p_publico ? 'uf') or coalesce(p_publico->>'uf' in
        ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'),false))
      and (not (p_publico ? 'status') or coalesce(p_publico->>'status' in
        ('novo','em_contato','demonstracao','proposta','cliente','encerrado'),false))
      and (not (p_publico ? 'status_email') or coalesce(p_publico->>'status_email' in
        ('nao_enviado','enviado','nao_respondido','respondido'),false))
      and (not (p_publico ? 'assinatura') or coalesce(p_publico->>'assinatura' in
        ('ja_assinou','ativa','cancelada','suspensa','nunca_assinou'),false))
      and (not (p_publico ? 'resposta') or coalesce(p_publico->>'resposta'='sem_resposta',false))
      and (not (p_publico ? 'status_whatsapp') or coalesce(p_publico->>'status_whatsapp' in ('nao_enviado','enviado'),false));
  end if;
  return false;
end;
$$;

alter table public.oricse_crm_campanhas_rascunhos add column lote_origem_id uuid references public.oricse_crm_campanhas_rascunhos(id);
alter table public.oricse_crm_campanhas_agendadas
  add column lote_origem_id uuid references public.oricse_crm_campanhas_rascunhos(id),
  add column lote_revisao text,
  add column numero_lote integer,
  add column total_lotes integer;
create unique index oricse_crm_sender_lote_origem_numero
  on public.oricse_crm_campanhas_agendadas(lote_origem_id,numero_lote)
  where lote_origem_id is not null;

-- A operação inteira é uma transação: se um lote não puder ser agendado,
-- nenhum dos demais lotes fica na fila.
create function public.oricse_crm_campanha_agendar_sender_lotes(
  p_rascunho uuid,p_assinatura_revisao text,p_total integer
) returns uuid language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  r public.oricse_crm_campanhas_rascunhos%rowtype;
  v_revisao record;
  v_emails text[];
  v_lotes integer;
  v_lote integer;
  v_rascunho uuid;
  v_campanha uuid;
  v_primeira uuid;
  v_existente record;
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_total is null or p_total not between 1 and 2500
    or p_assinatura_revisao is null or p_assinatura_revisao !~ '^[0-9a-f]{64}$' then
    raise exception 'Revise a campanha e o público antes de agendar.' using errcode='22023';
  end if;
  select * into r from public.oricse_crm_campanhas_rascunhos d
    where d.id=p_rascunho and d.autor_id=(select auth.uid()) and d.lote_origem_id is null for update;
  if not found then raise exception 'Rascunho não encontrado.' using errcode='22023'; end if;
  if p_total<=500 then
    return public.oricse_crm_campanha_agendar_sender(p_rascunho,p_assinatura_revisao,p_total);
  end if;
  select c.id,c.lote_revisao into v_existente from public.oricse_crm_campanhas_agendadas c
    where c.lote_origem_id=p_rascunho order by c.numero_lote limit 1;
  if found then
    if v_existente.lote_revisao=p_assinatura_revisao then return v_existente.id; end if;
    raise exception 'Este rascunho já foi agendado.' using errcode='22023';
  end if;
  select * into v_revisao from public.oricse_crm_campanha_revisar_publico(p_rascunho);
  if v_revisao.total is distinct from p_total or v_revisao.assinatura_revisao is distinct from p_assinatura_revisao then
    raise exception 'O público ou o rascunho mudou. Revise novamente.' using errcode='22023';
  end if;
  select array_agg(a.email order by a.email) into v_emails
    from public.oricse_crm_campanha_publico_com_novos(r.publico,clock_timestamp()) a;
  if cardinality(v_emails) is distinct from p_total then
    raise exception 'O público mudou. Revise novamente.' using errcode='22023';
  end if;
  v_lotes:=(p_total+499)/500;
  for v_lote in 1..v_lotes loop
    insert into public.oricse_crm_campanhas_rascunhos
      (autor_id,assunto,mensagem,assinatura,anexos,horario_desejado,publico,lote_origem_id)
    values ((select auth.uid()),r.assunto,r.mensagem,r.assinatura,r.anexos,r.horario_desejado,
      jsonb_build_object('modo','individuais','emails',to_jsonb(v_emails[(v_lote-1)*500+1:least(v_lote*500,p_total)])),p_rascunho)
    returning id into v_rascunho;
    select * into v_revisao from public.oricse_crm_campanha_revisar_publico(v_rascunho);
    if v_revisao.assinatura_revisao is null or v_revisao.total is distinct from
      least(500,p_total-(v_lote-1)*500) then
      raise exception 'Um lote mudou. Revise novamente.' using errcode='22023';
    end if;
    v_campanha:=public.oricse_crm_campanha_agendar_sender(v_rascunho,v_revisao.assinatura_revisao,v_revisao.total);
    update public.oricse_crm_campanhas_agendadas c set
      lote_origem_id=p_rascunho,lote_revisao=p_assinatura_revisao,
      numero_lote=v_lote,total_lotes=v_lotes
      where c.id=v_campanha;
    if v_lote=1 then v_primeira:=v_campanha; end if;
  end loop;
  return v_primeira;
end;
$$;
revoke all on function public.oricse_crm_campanha_agendar_sender_lotes(uuid,text,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_agendar_sender_lotes(uuid,text,integer) to authenticated;

create function public.oricse_crm_campanha_cancelar_lotes(p_campanha uuid)
returns table(cancelada boolean,em_envio boolean)
language plpgsql security definer set search_path='' as $$
declare v_origem uuid; v_id uuid; v_resultado record; v_cancelada boolean:=false; v_em_envio boolean:=false;
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  select c.lote_origem_id into v_origem from public.oricse_crm_campanhas_agendadas c
    where c.id=p_campanha and c.autor_id=(select auth.uid());
  if not found then return query select false,false; return; end if;
  if v_origem is null then
    return query select x.cancelada,x.em_envio from public.oricse_crm_campanha_cancelar(p_campanha) x;
    return;
  end if;
  for v_id in select c.id from public.oricse_crm_campanhas_agendadas c
    where c.lote_origem_id=v_origem and c.autor_id=(select auth.uid()) order by c.numero_lote loop
    select * into v_resultado from public.oricse_crm_campanha_cancelar(v_id);
    v_cancelada:=v_cancelada or coalesce(v_resultado.cancelada,false);
    v_em_envio:=v_em_envio or coalesce(v_resultado.em_envio,false);
  end loop;
  return query select v_cancelada,v_em_envio;
end;
$$;
revoke all on function public.oricse_crm_campanha_cancelar_lotes(uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_cancelar_lotes(uuid) to authenticated;

create or replace function public.oricse_crm_campanha_listar()
returns table(campanha_id uuid,assunto text,horario timestamptz,estado text,total integer,enviados integer,
  pendentes integer,excluidos integer,cancelados integer,recusados integer,incertos integer,
  marcados integer,marcacao_falhou integer,bloqueio_global text,provedor text,sender_estado text)
language plpgsql security definer set search_path='' as $$
declare v_autor uuid:=(select auth.uid());
begin
  if v_autor is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  return query select c.id,
    case when c.numero_lote is null then c.assunto
      else c.assunto||' · lote '||c.numero_lote||'/'||c.total_lotes end,
    c.horario,c.estado,c.total,v.enviados,v.pendentes,v.excluidos,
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

commit;
