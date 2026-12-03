begin;

create or replace function public.oricse_crm_campanha_agendar_sender(p_rascunho uuid,p_assinatura_revisao text,p_total integer)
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
  if jsonb_array_length(r.anexos)>11 or exists(
    select 1 from jsonb_array_elements(r.anexos) a
    where a->>'tipo' is null or a->>'tipo' not in ('image/png','image/jpeg','image/gif','image/webp')
       or (a->'inline' is distinct from 'true'::jsonb and not coalesce(a->>'imagemCorpo' ~ '^[a-f0-9]{32}$',false))
       or (a->'inline'='true'::jsonb and a ? 'imagemCorpo')
       or length(a->>'base64')>3333336
  ) or (select coalesce(sum(length(a->>'base64')),0)>6666676 from jsonb_array_elements(r.anexos) a)
  then raise exception 'O Sender aceita somente imagens no corpo ou na assinatura, até 2,5 MB por imagem e 5 MB no total.' using errcode='22023'; end if;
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

commit;
