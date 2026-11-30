-- Novos e-mails aparecem na revisão e entram no CRM apenas na confirmação da campanha.
begin;

create function public.oricse_crm_campanha_publico_com_novos(p_publico jsonb,p_instante timestamptz)
returns table(contato_id uuid, hash_email bytea, autorizacao_email_em timestamptz, hash_fonte bytea,
  nome text,email text,cidade text,uf text,status text,status_email text)
language sql stable set search_path='' as $$
  select a.contato_id,a.hash_email,a.autorizacao_email_em,a.hash_fonte,a.nome,a.email,a.cidade,a.uf,a.status,a.status_email
  from public.oricse_crm_campanha_resolver_publico(p_publico,p_instante) a
  union all
  select null::uuid,sha256(convert_to(e.email,'UTF8')),null::timestamptz,null::bytea,
    e.email,e.email,null::text,null::text,'novo'::text,'nao_enviado'::text
  from jsonb_array_elements_text(case when p_publico->>'modo'='individuais'
    and public.oricse_crm_campanha_publico_valido(p_publico) then p_publico->'emails' else '[]'::jsonb end) e(email)
  where not exists(select 1 from public.oricse_crm_comercial_contatos c where c.email=e.email)
$$;
revoke all on function public.oricse_crm_campanha_publico_com_novos(jsonb,timestamptz)
  from public,anon,authenticated,service_role;


create or replace function public.oricse_crm_campanha_prever_publico(p_publico jsonb)
returns table(total integer,amostra jsonb)
language plpgsql security definer set search_path='' set timezone='UTC' as $$
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_publico is null then return query select 0,'[]'::jsonb; return; end if;
  if public.oricse_crm_campanha_publico_valido(p_publico) is not true then
    raise exception 'Escolha um público válido.' using errcode='22023';
  end if;
  return query with a as materialized (select * from public.oricse_crm_campanha_publico_com_novos(p_publico,clock_timestamp()))
   select (select count(*)::integer from a), coalesce((
     select jsonb_agg(to_jsonb(x) order by x.email) from (
       select a.nome,a.email,a.cidade,a.uf,a.status,a.status_email,(a.contato_id is null) novo_cadastro from a order by a.email limit 50
     ) x
   ),'[]'::jsonb);
end;
$$;

create or replace function public.oricse_crm_campanha_revisar_publico(p_rascunho uuid)
returns table(assinatura_revisao text,total integer,amostra jsonb)
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare r public.oricse_crm_campanhas_rascunhos%rowtype;
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  select * into r from public.oricse_crm_campanhas_rascunhos d where d.id=p_rascunho and d.autor_id=(select auth.uid());
  if not found then raise exception 'Rascunho não encontrado.' using errcode='22023'; end if;
  if r.publico is null then return query select null::text,0,'[]'::jsonb; return; end if;
  return query with a as materialized (select * from public.oricse_crm_campanha_publico_com_novos(r.publico,clock_timestamp())),
  n as (select count(*)::integer quantidade from a)
   select case when n.quantidade between 1 and 5000 and
       (r.publico->>'modo'<>'individuais' or n.quantidade=jsonb_array_length(r.publico->'emails'))
     then public.oricse_crm_campanha_fingerprint(r,(
       select jsonb_agg(jsonb_build_array(a.contato_id,a.hash_email,a.autorizacao_email_em,a.hash_fonte) order by a.contato_id,a.email) from a
     )) end,
     n.quantidade, coalesce((
       select jsonb_agg(to_jsonb(x) order by x.email) from (
         select a.nome,a.email,a.cidade,a.uf,a.status,a.status_email,(a.contato_id is null) novo_cadastro from a order by a.email limit 50
       ) x
     ),'[]'::jsonb)
   from n;
end;
$$;

create or replace function public.oricse_crm_campanha_agendar(p_rascunho uuid,p_assinatura_revisao text,p_total integer)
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
  if public.oricse_crm_campanha_publico_valido(r.publico) is not true then
    raise exception 'Selecione e revise o público antes de agendar.' using errcode='22023';
  end if;
  if r.publico->>'modo'='individuais' and p_total<>jsonb_array_length(r.publico->'emails') then
    raise exception 'Há e-mails selecionados que não são destinatários elegíveis.' using errcode='22023';
  end if;
  if r.horario_desejado is null or r.horario_desejado<=v_agora or r.horario_desejado>v_agora+interval '1 year' then
    raise exception 'Escolha um horário futuro, nos próximos 12 meses.' using errcode='22023';
  end if;
  select g.conta into v_caixa from public.oricse_crm_gmail_conexao g where g.principal
    and g.modo in ('campanhas','campanhas_agenda');
  if v_caixa is null then raise exception 'Autorize o Gmail comercial para campanhas.' using errcode='22023'; end if;
  -- O mesmo retrato apresentado na revisão: contato existente ou endereço ainda sem registro.
  with a as materialized (select * from public.oricse_crm_campanha_publico_com_novos(r.publico,v_agora) limit 5001)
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
  with publico as materialized (select * from public.oricse_crm_campanha_resolver_publico(r.publico,v_agora) limit 5001),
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
      (rascunho_id,autor_id,caixa_email,revisao,assunto,mensagem,assinatura,anexos,horario,total,publico)
    select r.id,v_autor,v_caixa,x.revisao,r.assunto,r.mensagem,r.assinatura,r.anexos,r.horario_desejado,x.total,r.publico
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
