-- Registro persistente, separado de contatos, para não perder o bloqueio ao remover ou reimportar.
begin;
-- A validade de links novos não depende de conexão, senha, token ou configuração do Gmail.
create table public.oricse_crm_descadastro_chave (
  principal boolean primary key default true check(principal),
  chave text not null check(chave ~ '^[A-Za-z0-9_-]{43}$')
);
insert into public.oricse_crm_descadastro_chave (chave)
  values(translate(rtrim(encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'base64'),'='),'+/','-_'));
alter table public.oricse_crm_descadastro_chave enable row level security;
alter table public.oricse_crm_descadastro_chave force row level security;
revoke all on public.oricse_crm_descadastro_chave from public,anon,authenticated,service_role;
grant select on public.oricse_crm_descadastro_chave to service_role;

create table public.oricse_crm_descadastros_email (
  hash_email bytea primary key check (octet_length(hash_email)=32),
  email text check (email is null or octet_length(email)<=254 and sha256(convert_to(email,'UTF8'))=hash_email),
  motivo text check (motivo is null or motivo in ('nao_interessa','frequencia','conteudo','nao_solicitei','ja_uso_outro','nao_uso_mais','destinatario_errado','momento','preco','preferencia_canal','outros')),
  detalhe text check (detalhe is null or (motivo='outros' and char_length(detalhe) between 1 and 300)),
  campanha_id uuid not null,
  descadastrado_em timestamptz not null default clock_timestamp(),
  reativado_em timestamptz,
  reativado_por uuid
);
create index oricse_crm_descadastros_ordem on public.oricse_crm_descadastros_email(descadastrado_em desc,hash_email);
alter table public.oricse_crm_descadastros_email enable row level security;
alter table public.oricse_crm_descadastros_email force row level security;
revoke all on public.oricse_crm_descadastros_email from public,anon,authenticated,service_role;

create table public.oricse_crm_descadastros_historico (
  id uuid primary key default gen_random_uuid(),
  hash_email bytea not null check(octet_length(hash_email)=32),
  evento text not null check(evento in ('descadastro','recadastro')),
  instante timestamptz not null default clock_timestamp(),
  campanha_id uuid,
  responsavel uuid,
  motivo text,
  detalhe text
);
alter table public.oricse_crm_descadastros_historico enable row level security;
alter table public.oricse_crm_descadastros_historico force row level security;
revoke all on public.oricse_crm_descadastros_historico from public,anon,authenticated,service_role;

create function public.oricse_crm_email_ja_descadastrado(p_email text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.oricse_crm_descadastros_email d
   where d.hash_email=sha256(convert_to(p_email,'UTF8')) and d.reativado_em is null);
$$;

create function public.oricse_crm_campanha_descadastro_contexto(p_campanha uuid,p_contato uuid)
returns table(email text)
language sql stable security definer set search_path='' as $$
 select coalesce(c.email,b.email)
 from public.oricse_crm_campanhas_destinos d
 left join public.oricse_crm_comercial_contatos c on c.id=d.contato_id
   and sha256(convert_to(c.email,'UTF8'))=d.hash_email
 left join public.oricse_crm_descadastros_email b on b.hash_email=d.hash_email
 where d.campanha_id=p_campanha and d.contato_id=p_contato;
$$;

create function public.oricse_crm_campanha_descadastrar_v2(
 p_campanha uuid,p_contato uuid,p_motivo text,p_detalhe text
) returns boolean language plpgsql security definer set search_path='' as $$
declare
  v_hash bytea;
  v_primeiro boolean;
  v_email text;
  v_motivo text:=nullif(btrim(p_motivo),'');
  v_detalhe text:=case when v_motivo='outros' then nullif(btrim(left(p_detalhe,300)),'') else null end;
begin
  if v_motivo is not null and v_motivo not in
   ('nao_interessa','frequencia','conteudo','nao_solicitei','ja_uso_outro','nao_uso_mais','destinatario_errado','momento','preco','preferencia_canal','outros') then
    v_motivo:=null;
    v_detalhe:=null;
  end if;
  select d.hash_email into v_hash from public.oricse_crm_campanhas_destinos d
   where d.campanha_id=p_campanha and d.contato_id=p_contato;
  if not found then return false; end if;
  -- Serializa com a barreira do disparo; o serviço revalida o bloqueio de cada destinatário.
  perform 1 from public.oricse_crm_campanhas_portao p where p.principal for update;
  select c.email into v_email from public.oricse_crm_comercial_contatos c
  where sha256(convert_to(c.email,'UTF8'))=v_hash and c.id=p_contato for update;
  select not exists(select 1 from public.oricse_crm_descadastros_email b where b.hash_email=v_hash and b.reativado_em is null)
    into v_primeiro;
  insert into public.oricse_crm_descadastros_email as b (hash_email,email,motivo,detalhe,campanha_id)
    values(v_hash,v_email,v_motivo,v_detalhe,p_campanha) on conflict (hash_email) do update
    set email=coalesce(b.email,excluded.email),
      motivo=case when b.reativado_em is not null then excluded.motivo else coalesce(b.motivo,excluded.motivo) end,
      detalhe=case when b.reativado_em is not null or b.motivo is null then excluded.detalhe else b.detalhe end,
      campanha_id=case when b.reativado_em is not null then excluded.campanha_id else b.campanha_id end,
      descadastrado_em=case when b.reativado_em is not null then excluded.descadastrado_em else b.descadastrado_em end,
      reativado_em=null,reativado_por=null;
  if v_primeiro then
    insert into public.oricse_crm_descadastros_historico(hash_email,evento,campanha_id,motivo,detalhe)
      values(v_hash,'descadastro',p_campanha,v_motivo,v_detalhe);
  end if;
  return true;
end;
$$;

create or replace function public.oricse_crm_campanha_descadastrar(p_campanha uuid,p_contato uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.oricse_crm_campanha_descadastrar_v2(p_campanha,p_contato,null,null) then
    raise exception 'Link indisponível.' using errcode='22023';
  end if;
end;
$$;

create function public.oricse_crm_listar_descadastros(p_pagina integer default 0,p_busca text default '',p_motivo text default '')
returns table(total integer,registros jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_pagina is null or p_pagina not between 0 and 2000 then raise exception 'Página inválida.' using errcode='22023'; end if;
  return query with a as materialized (
    select b.hash_email,b.email,b.motivo,b.detalhe,b.descadastrado_em,b.reativado_em from public.oricse_crm_descadastros_email b
    where (coalesce(p_busca,'')='' or strpos(coalesce(b.email,''),lower(btrim(left(p_busca,254))))>0)
      and (coalesce(p_motivo,'')='' or b.motivo=p_motivo)
  )
  select (select count(*)::integer from a),coalesce((
    select jsonb_agg(to_jsonb(x) order by x.descadastrado_em desc,x.email) from (
      select a.email,a.motivo,a.detalhe,a.descadastrado_em,a.reativado_em from a
      order by a.descadastrado_em desc,a.hash_email offset (p_pagina*50) limit 50
    ) x
  ),'[]'::jsonb);
end;
$$;

create function public.oricse_crm_recadastrar_email(p_email text,p_confirmou boolean)
returns text language plpgsql security definer set search_path='' as $$
declare
  v_admin uuid:=(select auth.uid());
  v_hash bytea;
  v_bloqueio public.oricse_crm_descadastros_email%rowtype;
  v_contato public.oricse_crm_comercial_contatos%rowtype;
  v_agora timestamptz:=clock_timestamp();
begin
  if v_admin is null or (select public.oricse_is_platform_admin()) is not true then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_confirmou is not true or public.oricse_crm_campanha_email_valido(p_email) is not true then return 'invalido'; end if;
  v_hash:=sha256(convert_to(p_email,'UTF8'));
  perform 1 from public.oricse_crm_campanhas_portao p where p.principal for update;
  select * into v_bloqueio from public.oricse_crm_descadastros_email b where b.hash_email=v_hash for update;
  if not found or v_bloqueio.reativado_em is not null then return 'invalido'; end if;
  v_agora:=clock_timestamp();
  select * into v_contato from public.oricse_crm_comercial_contatos c where c.email=p_email for update;
  if found and (v_contato.nao_contatar or v_contato.excluido_em is not null) then return 'restricao_contato'; end if;
  if not found then
    insert into public.oricse_crm_comercial_contatos(nome,email,criado_por,autorizacao_email_em,autorizacao_email_fonte)
      values (p_email,p_email,v_admin,v_agora,'Nova autorização confirmada no recadastro do CRM.')
      on conflict (email) do nothing;
    if not found then return 'invalido'; end if;
  else
    update public.oricse_crm_comercial_contatos c
      set autorizacao_email_em=v_agora,autorizacao_email_fonte='Nova autorização confirmada no recadastro do CRM.'
      where c.id=v_contato.id;
  end if;
  update public.oricse_crm_descadastros_email b
    set email=coalesce(b.email,p_email),reativado_em=v_agora,reativado_por=v_admin where b.hash_email=v_hash;
  insert into public.oricse_crm_descadastros_historico(hash_email,evento,responsavel)
    values(v_hash,'recadastro',v_admin);
  return 'reativado';
end;
$$;
revoke all on function public.oricse_crm_recadastrar_email(text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_recadastrar_email(text,boolean) to authenticated;

revoke all on function public.oricse_crm_email_ja_descadastrado(text),
  public.oricse_crm_campanha_descadastro_contexto(uuid,uuid),
  public.oricse_crm_campanha_descadastrar_v2(uuid,uuid,text,text),
  public.oricse_crm_listar_descadastros(integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.oricse_crm_campanha_descadastro_contexto(uuid,uuid),
  public.oricse_crm_campanha_descadastrar_v2(uuid,uuid,text,text) to service_role;
grant execute on function public.oricse_crm_listar_descadastros(integer,text,text) to authenticated;
create or replace function public.oricse_crm_campanha_resolver_publico(p_publico jsonb,p_instante timestamptz,p_canal text default 'email')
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
    and ((p_canal='email' and public.oricse_crm_campanha_email_valido(c.email)
        and not public.oricse_crm_email_ja_descadastrado(c.email))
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
create or replace function public.oricse_crm_campanha_publico_com_novos(p_publico jsonb,p_instante timestamptz)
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
  where not public.oricse_crm_email_ja_descadastrado(e.email)
    and not exists(select 1 from public.oricse_crm_comercial_contatos c where c.email=e.email)
$$;
create or replace function public.oricse_crm_campanha_contato_apto(p_destino public.oricse_crm_campanhas_destinos)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from public.oricse_crm_comercial_contatos c
    where c.id=p_destino.contato_id and c.excluido_em is null and c.nao_contatar is false
      and not public.oricse_crm_email_ja_descadastrado(c.email)
      and c.autorizacao_email_em=p_destino.autorizacao_email_em
      and sha256(convert_to(c.email,'UTF8'))=p_destino.hash_email
      and sha256(convert_to(c.autorizacao_email_fonte,'UTF8'))=p_destino.hash_fonte
  )
$$;

commit;
