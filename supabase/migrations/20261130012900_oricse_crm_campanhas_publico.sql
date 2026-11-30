-- Seletor explícito: rascunhos sem seleção não podem virar campanhas para a base inteira.
begin;

create function public.oricse_crm_campanha_normalizar_cidade(p_cidade text)
returns text language sql immutable strict set search_path='' as $$
  select translate(lower(btrim(regexp_replace(normalize(p_cidade,NFC),'[[:space:]]+',' ','g'))),
    'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ','aaaaaaeeeeiiiiooooouuuucnyy')
$$;

create function public.oricse_crm_campanha_email_valido(p_email text)
returns boolean language sql immutable strict set search_path='' as $fn$
  select p_email=lower(btrim(p_email)) and char_length(p_email)<=254
    and char_length(split_part(p_email,'@',1))<=64
    and p_email ~ $regex$^[a-z0-9!#$%&'*+/=?^_`{|}~-]+([.][a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$$regex$
$fn$;

create function public.oricse_crm_campanha_publico_valido(p_publico jsonb)
returns boolean language plpgsql immutable security definer set search_path='' as $$
declare v_modo text;
begin
  if jsonb_typeof(p_publico) is distinct from 'object' or octet_length(p_publico::text)>132000 then return false; end if;
  v_modo:=p_publico->>'modo';
  if v_modo='todos' then
    return (p_publico-'modo')='{}'::jsonb;
  elsif v_modo='individuais' then
    if (p_publico-array['modo','emails'])<>'{}'::jsonb
      or jsonb_typeof(p_publico->'emails') is distinct from 'array' then return false; end if;
    if jsonb_array_length(p_publico->'emails') not between 1 and 500 then return false; end if;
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
        ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PE','PI','PR','RJ','RN','RS','RO','RR','SC','SP','SE','TO'),false))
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

alter table public.oricse_crm_campanhas_rascunhos add column publico jsonb
  check (publico is null or coalesce(public.oricse_crm_campanha_publico_valido(publico),false));
grant insert(publico),update(publico) on public.oricse_crm_campanhas_rascunhos to authenticated;

alter table public.oricse_crm_campanhas_agendadas add column publico jsonb
  check (publico is null or coalesce(public.oricse_crm_campanha_publico_valido(publico),false));
-- Conserva históricos e recibos. Uma campanha legada ainda ativa precisa ser revisada explicitamente.
update public.oricse_crm_campanhas_agendadas set estado='pausada' where estado='agendada' and publico is null;
alter table public.oricse_crm_campanhas_agendadas add constraint oricse_crm_campanha_agendada_publico_explicito
  check (estado<>'agendada' or publico is not null);

create index if not exists oricse_crm_campanha_contratacao_clinica_email
  on public.oricse_contratacoes(lower(btrim(clinica_email))) where clinica_email is not null;
create index if not exists oricse_crm_campanha_contratacao_responsavel_email
  on public.oricse_contratacoes(lower(btrim(responsavel_email))) where responsavel_email is not null;

create function public.oricse_crm_campanha_resolver_publico(p_publico jsonb,p_instante timestamptz,p_canal text default 'email')
returns table(contato_id uuid, hash_email bytea, autorizacao_email_em timestamptz, hash_fonte bytea,
  nome text,email text,cidade text,uf text,status text,status_email text,whatsapp text,status_whatsapp text)
language sql stable set search_path='' as $$
  with filtro as materialized (
    select case when public.oricse_crm_campanha_publico_valido(p_publico) is true then p_publico else null end dados
  ), opcoes as materialized (
    select dados->>'modo' modo,
      case when dados->>'modo'='individuais' then array(select jsonb_array_elements_text(dados->'emails')) end emails,
      public.oricse_crm_campanha_normalizar_cidade(dados->>'cidade') cidade,
      dados->>'uf' uf,dados->>'status' etapa,dados->>'status_email' email_etapa,
      dados->>'assinatura' assinatura,dados->>'resposta' resposta,dados->>'status_whatsapp' whatsapp_etapa
    from filtro where dados is not null
  )
  select c.id,sha256(convert_to(c.email,'UTF8')),c.autorizacao_email_em,sha256(convert_to(c.autorizacao_email_fonte,'UTF8')),
     c.nome,c.email,c.cidade,c.uf,c.status,c.status_email,c.whatsapp,c.status_whatsapp
  from public.oricse_crm_comercial_contatos c cross join opcoes o
  left join lateral (
    -- Só cruza um contato já autorizado no CRM. As assinaturas nunca criam destinatários.
    select case when bool_or(s.status='ativa') then 'ativa'
                when bool_or(s.status='suspensa') then 'suspensa'
                when bool_or(s.status='cancelada') then 'cancelada'
                else 'nunca_assinou' end situacao
    from public.oricse_contratacoes t
    join public.oricse_assinaturas s on s.contratacao_id=t.id
    where o.assinatura is not null and (
      (t.clinica_email is not null and lower(btrim(t.clinica_email))=c.email)
      or (t.responsavel_email is not null and lower(btrim(t.responsavel_email))=c.email))
  ) a on o.assinatura is not null
  where c.excluido_em is null and c.nao_contatar is false
    and c.autorizacao_email_em<=p_instante and c.autorizacao_email_fonte is not null
    and ((p_canal='email' and public.oricse_crm_campanha_email_valido(c.email))
      or (p_canal='whatsapp' and c.whatsapp ~ '^55[1-9][0-9]{9,10}$'))
    and (o.modo='todos'
      or (o.modo='individuais' and c.email=any(o.emails))
      or (o.modo='segmento'
        and (o.cidade is null or public.oricse_crm_campanha_normalizar_cidade(c.cidade)=o.cidade)
        and (o.uf is null or c.uf=o.uf)
        and (o.etapa is null or c.status=o.etapa)
        and (o.email_etapa is null or c.status_email=o.email_etapa)
        and (o.resposta is null or c.status_email in ('enviado','nao_respondido'))
        and (o.whatsapp_etapa is null or c.status_whatsapp=o.whatsapp_etapa)
        and (o.assinatura is null or o.assinatura=a.situacao
          or (o.assinatura='ja_assinou' and a.situacao<>'nunca_assinou'))))
$$;

create function public.oricse_crm_campanha_prever_publico(p_publico jsonb)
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
  return query with a as materialized (select * from public.oricse_crm_campanha_resolver_publico(p_publico,clock_timestamp()))
   select (select count(*)::integer from a), coalesce((
     select jsonb_agg(to_jsonb(x) order by x.email) from (
       select a.nome,a.email,a.cidade,a.uf,a.status,a.status_email from a order by a.email limit 50
     ) x
   ),'[]'::jsonb);
end;
$$;

create function public.oricse_crm_campanha_prever_whatsapp(p_publico jsonb,p_pagina integer default 0)
returns table(total integer,amostra jsonb)
language plpgsql security definer set search_path='' set timezone='UTC' as $$
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_publico is null then return query select 0,'[]'::jsonb; return; end if;
  if public.oricse_crm_campanha_publico_valido(p_publico) is not true
    or p_pagina is null or p_pagina not between 0 and 2000 then
    raise exception 'Escolha um público e uma página válidos.' using errcode='22023';
  end if;
  return query with a as materialized (select * from public.oricse_crm_campanha_resolver_publico(p_publico,clock_timestamp(),'whatsapp'))
   select (select count(*)::integer from a), coalesce((
     select jsonb_agg(to_jsonb(x) order by x.email,x.id) from (
       select a.contato_id id,a.nome,a.email,a.cidade,a.uf,a.status,a.status_email,
         a.whatsapp,a.status_whatsapp,false nao_contatar
       from a order by a.email,a.contato_id offset (p_pagina * 50) limit 50
     ) x
   ),'[]'::jsonb);
end;
$$;

create or replace function public.oricse_crm_campanha_fingerprint(
  p_rascunho public.oricse_crm_campanhas_rascunhos,p_publico jsonb
) returns text language sql immutable set search_path='' set timezone='UTC' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    p_rascunho.id,p_rascunho.autor_id,p_rascunho.assunto,p_rascunho.mensagem,p_rascunho.assinatura,
    p_rascunho.anexos,p_rascunho.horario_desejado,p_rascunho.publico,p_publico
  )::text,'UTF8')),'hex')
$$;

create function public.oricse_crm_campanha_revisar_publico(p_rascunho uuid)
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
  return query with a as materialized (select * from public.oricse_crm_campanha_resolver_publico(r.publico,clock_timestamp())),
  n as (select count(*)::integer quantidade from a)
   select case when n.quantidade between 1 and 5000 and
       (r.publico->>'modo'<>'individuais' or n.quantidade=jsonb_array_length(r.publico->'emails'))
     then public.oricse_crm_campanha_fingerprint(r,(
       select jsonb_agg(jsonb_build_array(a.contato_id,a.hash_email,a.autorizacao_email_em,a.hash_fonte) order by a.contato_id) from a
     )) end,
     n.quantidade, coalesce((
       select jsonb_agg(to_jsonb(x) order by x.email) from (
         select a.nome,a.email,a.cidade,a.uf,a.status,a.status_email from a order by a.email limit 50
       ) x
     ),'[]'::jsonb)
   from n;
end;
$$;

-- Compatibilidade: o RPC antigo também exige seleção explícita e devolve só a contagem/assinatura.
create or replace function public.oricse_crm_campanha_revisar(p_rascunho uuid)
returns table(assinatura_revisao text,total integer)
language sql security definer set search_path='' set timezone='UTC' as $$
  select r.assinatura_revisao,r.total from public.oricse_crm_campanha_revisar_publico(p_rascunho) r
$$;

create or replace function public.oricse_crm_campanha_audiencia(p_instante timestamptz)
returns table(contato_id uuid,hash_email bytea,autorizacao_email_em timestamptz,hash_fonte bytea)
language sql stable set search_path='' as $$
  select null::uuid,null::bytea,null::timestamptz,null::bytea where false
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
  with publico as materialized (select * from public.oricse_crm_campanha_resolver_publico(r.publico,v_agora) limit 5001),
  validacao as (
    select count(*)::integer total,
      public.oricse_crm_campanha_fingerprint(r,jsonb_agg(jsonb_build_array(a.contato_id,a.hash_email,a.autorizacao_email_em,a.hash_fonte) order by a.contato_id)) revisao
    from publico a
  ), criada as (
    insert into public.oricse_crm_campanhas_agendadas
      (rascunho_id,autor_id,caixa_email,revisao,assunto,mensagem,assinatura,anexos,horario,total,publico)
    select r.id,v_autor,v_caixa,x.revisao,r.assunto,r.mensagem,r.assinatura,r.anexos,r.horario_desejado,x.total,r.publico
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

revoke all on function public.oricse_crm_campanha_normalizar_cidade(text),public.oricse_crm_campanha_email_valido(text),
  public.oricse_crm_campanha_resolver_publico(jsonb,timestamptz,text) from public,anon,authenticated,service_role;
revoke all on function public.oricse_crm_campanha_publico_valido(jsonb),
  public.oricse_crm_campanha_prever_publico(jsonb),public.oricse_crm_campanha_prever_whatsapp(jsonb,integer),
  public.oricse_crm_campanha_revisar_publico(uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_publico_valido(jsonb),
  public.oricse_crm_campanha_prever_publico(jsonb),public.oricse_crm_campanha_prever_whatsapp(jsonb,integer),
  public.oricse_crm_campanha_revisar_publico(uuid) to authenticated;

commit;
