begin;

create table public.oricse_mensagens_diretas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  usuario_a uuid not null references auth.users(id) on delete cascade,
  usuario_b uuid not null references auth.users(id) on delete cascade,
  ultima_mensagem_id bigint,
  atualizada_em timestamptz not null default clock_timestamp(),
  lida_a_ate bigint not null default 0,
  lida_b_ate bigint not null default 0,
  constraint oricse_mensagens_diretas_ordem check(usuario_a<usuario_b),
  unique(clinica_id,usuario_a,usuario_b)
);
create table public.oricse_mensagens_diretas_itens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references public.oricse_mensagens_diretas(id) on delete cascade,
  autor_id uuid not null references auth.users(id),
  chave uuid not null,
  texto text not null check(char_length(texto)<=4000),
  criada_em timestamptz not null default clock_timestamp(),
  unique(conversa_id,autor_id,chave)
);
create index oricse_mensagens_diretas_recentes_a on public.oricse_mensagens_diretas(usuario_a,clinica_id,atualizada_em desc);
create index oricse_mensagens_diretas_recentes_b on public.oricse_mensagens_diretas(usuario_b,clinica_id,atualizada_em desc);
create index oricse_mensagens_diretas_itens_pagina on public.oricse_mensagens_diretas_itens(conversa_id,id desc);
alter table public.oricse_mensagens_diretas enable row level security;
alter table public.oricse_mensagens_diretas force row level security;
alter table public.oricse_mensagens_diretas_itens enable row level security;
alter table public.oricse_mensagens_diretas_itens force row level security;
revoke all on public.oricse_mensagens_diretas, public.oricse_mensagens_diretas_itens from public,anon,authenticated,service_role;
revoke all on sequence public.oricse_mensagens_diretas_itens_id_seq from public,anon,authenticated,service_role;

create function oricse_private.mensagens_diretas_acesso(p_conversa uuid)
returns public.oricse_mensagens_diretas language plpgsql stable set search_path='' as $$
declare v public.oricse_mensagens_diretas%rowtype; ator uuid:=auth.uid();
begin
  select c.* into v from public.oricse_mensagens_diretas c where c.id=p_conversa
    and ator in(c.usuario_a,c.usuario_b)
    and oricse_private.mensagens_membro_valido(c.clinica_id,c.usuario_a)
    and oricse_private.mensagens_membro_valido(c.clinica_id,c.usuario_b);
  if found then return v; end if;
  raise exception 'Conversa indisponível para esta conta.' using errcode='42501';
end $$;

create function public.oricse_mensagens_diretas_colegas(p_clinica uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not oricse_private.mensagens_membro_valido(p_clinica,auth.uid())
    then raise exception 'Clínica indisponível.' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('clinica_id',p_clinica,'clinica_nome',c.nome,
    'usuario_id',v.user_id,'usuario_nome',coalesce(nullif(btrim(a.username),''),'Perfil da clínica'))
    order by coalesce(a.username,''),v.user_id),'[]'::jsonb)
    from public.clinica_usuarios v join public.clinicas c on c.id=v.clinica_id
    left join public.app_users a on a.user_id=v.user_id
    where v.clinica_id=p_clinica and v.user_id<>auth.uid()
      and oricse_private.mensagens_membro_valido(p_clinica,v.user_id));
end $$;

create function public.oricse_mensagens_diretas_abrir(p_clinica uuid,p_alvo uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare ator uuid:=auth.uid(); conversa uuid;
begin
  if ator is null or p_alvo is null or ator=p_alvo
    or not oricse_private.mensagens_membro_valido(p_clinica,ator)
    or not oricse_private.mensagens_membro_valido(p_clinica,p_alvo)
    then raise exception 'Perfil indisponível nesta clínica.' using errcode='42501'; end if;
  insert into public.oricse_mensagens_diretas(clinica_id,usuario_a,usuario_b)
    values(p_clinica,least(ator,p_alvo),greatest(ator,p_alvo))
    on conflict(clinica_id,usuario_a,usuario_b) do nothing;
  select c.id into conversa from public.oricse_mensagens_diretas c
    where c.clinica_id=p_clinica and c.usuario_a=least(ator,p_alvo) and c.usuario_b=greatest(ator,p_alvo);
  return conversa;
end $$;

create function public.oricse_mensagens_diretas_conversas(p_clinica uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ator uuid:=auth.uid();
begin
  if not oricse_private.mensagens_membro_valido(p_clinica,ator)
    then raise exception 'Clínica indisponível.' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.atualizada_em desc,q.id desc),'[]'::jsonb)
    from (select c.id,c.clinica_id,cl.nome as clinica_nome,
      case when c.usuario_a=ator then c.usuario_b else c.usuario_a end as usuario_id,
      coalesce(nullif(btrim(a.username),''),'Perfil da clínica') as usuario_nome,
      c.atualizada_em,coalesce(nullif(left(i.texto,120),''),'📎 Anexo') as previa,
      (select count(*)::integer from (select 1 from public.oricse_mensagens_diretas_itens m
        where m.conversa_id=c.id and m.autor_id<>ator and m.id>
          case when c.usuario_a=ator then c.lida_a_ate else c.lida_b_ate end limit 100) recentes) as nao_lidas
      from public.oricse_mensagens_diretas c join public.clinicas cl on cl.id=c.clinica_id
      join public.oricse_mensagens_diretas_itens i on i.id=c.ultima_mensagem_id and i.conversa_id=c.id
      left join public.app_users a on a.user_id=case when c.usuario_a=ator then c.usuario_b else c.usuario_a end
      where c.clinica_id=p_clinica and ator in(c.usuario_a,c.usuario_b)
        and oricse_private.mensagens_membro_valido(p_clinica,c.usuario_a)
        and oricse_private.mensagens_membro_valido(p_clinica,c.usuario_b)
      order by c.atualizada_em desc limit 200) q);
end $$;

create table public.oricse_mensagens_diretas_anexos (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.oricse_mensagens_diretas(id) on delete cascade,
  autor_id uuid not null references auth.users(id),
  mensagem_id bigint references public.oricse_mensagens_diretas_itens(id) on delete cascade,
  nome text not null check(char_length(nome) between 1 and 160),
  mime text not null check(mime in (
    'application/pdf','image/jpeg','image/png','image/webp','text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')),
  tamanho integer not null check(tamanho between 1 and 10485760),
  criado_em timestamptz not null default clock_timestamp()
);
create index oricse_mensagens_diretas_anexos_mensagem on public.oricse_mensagens_diretas_anexos(mensagem_id);
alter table public.oricse_mensagens_diretas_anexos enable row level security;
alter table public.oricse_mensagens_diretas_anexos force row level security;
revoke all on public.oricse_mensagens_diretas_anexos from public,anon,authenticated,service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
select 'oricse-mensagens-internas','oricse-mensagens-internas',false,10485760,allowed_mime_types
  from storage.buckets where id='oricse-mensagens'
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

create function public.oricse_mensagens_diretas_storage(p_nome text,p_acao text)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  return auth.uid() is not null and exists (
    select 1 from public.oricse_mensagens_diretas_anexos a
    join public.oricse_mensagens_diretas c on c.id=a.conversa_id
    where p_nome=c.id::text||'/'||a.id::text
      and auth.uid() in(c.usuario_a,c.usuario_b)
      and oricse_private.mensagens_membro_valido(c.clinica_id,c.usuario_a)
      and oricse_private.mensagens_membro_valido(c.clinica_id,c.usuario_b)
      and case p_acao
        when 'inserir' then a.autor_id=auth.uid() and a.mensagem_id is null
          and a.criado_em>clock_timestamp()-interval '30 minutes'
        when 'ler' then a.mensagem_id is not null or
          (a.autor_id=auth.uid() and a.criado_em>clock_timestamp()-interval '30 minutes')
        when 'cancelar' then a.autor_id=auth.uid() and a.mensagem_id is null
        else false end);
end $$;
create policy oricse_mensagens_internas_inserir on storage.objects for insert to authenticated
  with check(bucket_id='oricse-mensagens-internas' and public.oricse_mensagens_diretas_storage(name,'inserir'));
create policy oricse_mensagens_internas_ler on storage.objects for select to authenticated
  using(bucket_id='oricse-mensagens-internas' and public.oricse_mensagens_diretas_storage(name,'ler'));
create policy oricse_mensagens_internas_cancelar on storage.objects for delete to authenticated
  using(bucket_id='oricse-mensagens-internas' and public.oricse_mensagens_diretas_storage(name,'cancelar'));

create function public.oricse_mensagens_diretas_reservar(p_conversa uuid,p_nome text,p_mime text,p_tamanho integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare v public.oricse_mensagens_diretas%rowtype; novo uuid;
begin
  v:=oricse_private.mensagens_diretas_acesso(p_conversa);
  if p_nome is null or char_length(btrim(p_nome)) not between 1 and 160 or p_nome ~ '[[:cntrl:]]'
    or position('/' in p_nome)>0 or position(chr(92) in p_nome)>0 or p_mime not in (
      'application/pdf','image/jpeg','image/png','image/webp','text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    or p_tamanho is null or p_tamanho not between 1 and 10485760
    then raise exception 'Arquivo inválido.' using errcode='22023'; end if;
  perform 1 from public.oricse_mensagens_diretas where id=v.id for update;
  if (select count(*) from public.oricse_mensagens_diretas_anexos a where a.conversa_id=v.id
    and a.autor_id=auth.uid() and a.mensagem_id is null
    and a.criado_em>clock_timestamp()-interval '30 minutes')>=3
    then raise exception 'Há anexos pendentes.' using errcode='22023'; end if;
  insert into public.oricse_mensagens_diretas_anexos(conversa_id,autor_id,nome,mime,tamanho)
    values(v.id,auth.uid(),btrim(p_nome),p_mime,p_tamanho) returning id into novo;
  return novo;
end $$;

create function public.oricse_mensagens_diretas_cancelar(p_conversa uuid,p_anexo uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform oricse_private.mensagens_diretas_acesso(p_conversa);
  delete from public.oricse_mensagens_diretas_anexos a where a.conversa_id=p_conversa and a.id=p_anexo
    and a.autor_id=auth.uid() and a.mensagem_id is null and not exists (
      select 1 from storage.objects o where o.bucket_id='oricse-mensagens-internas'
        and o.name=a.conversa_id::text||'/'||a.id::text);
  return found;
end $$;

create function public.oricse_mensagens_diretas_listar(p_conversa uuid,p_antes bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v public.oricse_mensagens_diretas%rowtype; ator uuid:=auth.uid(); leitura bigint;
begin
  v:=oricse_private.mensagens_diretas_acesso(p_conversa);
  leitura:=case when v.usuario_a=ator then v.lida_b_ate else v.lida_a_ate end;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id::text,
    'lado',case when t.autor_id=ator then 'usuario' else 'oricse' end,
    'texto',t.texto,'criada_em',t.criada_em,'lida',t.id<=leitura,
    'anexos',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nome',a.nome,
      'mime',a.mime,'tamanho',a.tamanho) order by a.id),'[]'::jsonb)
      from public.oricse_mensagens_diretas_anexos a where a.mensagem_id=t.id)
    ) order by t.id desc),'[]'::jsonb)
    from (select i.id,i.autor_id,i.texto,i.criada_em from public.oricse_mensagens_diretas_itens i
      where i.conversa_id=v.id and (p_antes is null or i.id<p_antes)
      order by i.id desc limit 51) t);
end $$;

create function public.oricse_mensagens_diretas_lida(p_conversa uuid,p_ate bigint)
returns void language plpgsql security definer set search_path='' as $$
declare v public.oricse_mensagens_diretas%rowtype;
begin
  v:=oricse_private.mensagens_diretas_acesso(p_conversa);
  if p_ate is null or not exists(select 1 from public.oricse_mensagens_diretas_itens i
    where i.conversa_id=v.id and i.id=p_ate) then return; end if;
  if v.usuario_a=auth.uid() then
    update public.oricse_mensagens_diretas set lida_a_ate=p_ate where id=v.id and lida_a_ate<p_ate;
  else
    update public.oricse_mensagens_diretas set lida_b_ate=p_ate where id=v.id and lida_b_ate<p_ate;
  end if;
end $$;

create function public.oricse_mensagens_diretas_enviar(
  p_conversa uuid,p_texto text,p_chave uuid,p_anexos uuid[] default '{}'
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.oricse_mensagens_diretas%rowtype; item public.oricse_mensagens_diretas_itens%rowtype;
  ator uuid:=auth.uid(); corpo text:=btrim(coalesce(p_texto,'')); quantidade integer:=coalesce(array_length(p_anexos,1),0);
begin
  v:=oricse_private.mensagens_diretas_acesso(p_conversa);
  if p_chave is null or char_length(corpo)>4000 or quantidade>3 or (corpo='' and quantidade=0)
    or quantidade<>(select count(distinct x) from unnest(p_anexos) x)
    then raise exception 'Mensagem inválida.' using errcode='22023'; end if;
  perform 1 from public.oricse_mensagens_diretas where id=v.id for update;
  select i.* into item from public.oricse_mensagens_diretas_itens i
    where i.conversa_id=v.id and i.autor_id=ator and i.chave=p_chave;
  if found then
    if item.texto<>corpo or quantidade<>(select count(*) from public.oricse_mensagens_diretas_anexos a
      where a.mensagem_id=item.id and a.id=any(p_anexos))
      or quantidade<>(select count(*) from public.oricse_mensagens_diretas_anexos a where a.mensagem_id=item.id)
      then raise exception 'Envio já registrado com outro conteúdo.' using errcode='22023'; end if;
  else
    if (select count(*) from public.oricse_mensagens_diretas_itens i where i.conversa_id=v.id
      and i.autor_id=ator and i.criada_em>clock_timestamp()-interval '1 minute')>=30
      then raise exception 'Aguarde antes de enviar outra mensagem.' using errcode='22023'; end if;
    if quantidade<>(select count(*) from public.oricse_mensagens_diretas_anexos a
      join storage.objects o on o.bucket_id='oricse-mensagens-internas'
        and o.name=a.conversa_id::text||'/'||a.id::text
      where a.id=any(p_anexos) and a.conversa_id=v.id and a.autor_id=ator and a.mensagem_id is null
        and a.criado_em>clock_timestamp()-interval '30 minutes'
        and (o.metadata->>'size')::bigint=a.tamanho)
      then raise exception 'Arquivo indisponível.' using errcode='22023'; end if;
    insert into public.oricse_mensagens_diretas_itens(conversa_id,autor_id,chave,texto)
      values(v.id,ator,p_chave,corpo) returning * into item;
    update public.oricse_mensagens_diretas_anexos a set mensagem_id=item.id
      where a.id=any(p_anexos) and a.conversa_id=v.id and a.autor_id=ator and a.mensagem_id is null;
    update public.oricse_mensagens_diretas c set ultima_mensagem_id=item.id,atualizada_em=item.criada_em where c.id=v.id;
  end if;
  return jsonb_build_object('id',item.id::text,'lado','usuario','texto',item.texto,
    'criada_em',item.criada_em,'lida',item.id<=case when v.usuario_a=ator then v.lida_b_ate else v.lida_a_ate end,
    'anexos',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nome',a.nome,
      'mime',a.mime,'tamanho',a.tamanho) order by a.id),'[]'::jsonb)
      from public.oricse_mensagens_diretas_anexos a where a.mensagem_id=item.id));
end $$;

create or replace function public.oricse_mensagens_nao_lidas(p_clinica uuid)
returns integer language plpgsql stable security definer set search_path='' as $$
declare ator uuid:=auth.uid(); suporte integer; internas integer;
begin
  if ator is null or not oricse_private.mensagens_membro_valido(p_clinica,ator) then return 0; end if;
  select count(*)::integer into suporte from (select 1 from public.oricse_mensagens_conversas c
    join public.oricse_mensagens_itens i on i.conversa_id=c.id and i.id>c.lida_usuario_ate
    where c.clinica_id=p_clinica and c.usuario_id=ator and i.lado='oricse' limit 100) s;
  select count(*)::integer into internas from (select 1 from public.oricse_mensagens_diretas c
    join public.oricse_mensagens_diretas_itens i on i.conversa_id=c.id and i.autor_id<>ator
      and i.id>case when c.usuario_a=ator then c.lida_a_ate else c.lida_b_ate end
    where c.clinica_id=p_clinica and ator in(c.usuario_a,c.usuario_b)
      and oricse_private.mensagens_membro_valido(p_clinica,c.usuario_a)
      and oricse_private.mensagens_membro_valido(p_clinica,c.usuario_b) limit 100) s;
  return least(100,suporte+internas);
end $$;

revoke all on function oricse_private.mensagens_diretas_acesso(uuid) from public,anon,authenticated,service_role;
revoke all on function public.oricse_mensagens_diretas_colegas(uuid),
  public.oricse_mensagens_diretas_abrir(uuid,uuid),public.oricse_mensagens_diretas_conversas(uuid),
  public.oricse_mensagens_diretas_storage(text,text),public.oricse_mensagens_diretas_reservar(uuid,text,text,integer),
  public.oricse_mensagens_diretas_cancelar(uuid,uuid),public.oricse_mensagens_diretas_listar(uuid,bigint),
  public.oricse_mensagens_diretas_lida(uuid,bigint),public.oricse_mensagens_diretas_enviar(uuid,text,uuid,uuid[])
  from public,anon,authenticated,service_role;
grant execute on function public.oricse_mensagens_diretas_colegas(uuid),
  public.oricse_mensagens_diretas_abrir(uuid,uuid),public.oricse_mensagens_diretas_conversas(uuid),
  public.oricse_mensagens_diretas_storage(text,text),public.oricse_mensagens_diretas_reservar(uuid,text,text,integer),
  public.oricse_mensagens_diretas_cancelar(uuid,uuid),public.oricse_mensagens_diretas_listar(uuid,bigint),
  public.oricse_mensagens_diretas_lida(uuid,bigint),public.oricse_mensagens_diretas_enviar(uuid,text,uuid,uuid[])
  to authenticated;
commit;
