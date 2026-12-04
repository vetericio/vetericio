begin;

-- Mensagens compostas apenas de arquivos mantêm o texto vazio.
alter table public.oricse_mensagens_itens drop constraint oricse_mensagens_itens_texto_check;
alter table public.oricse_mensagens_itens add constraint oricse_mensagens_itens_texto_check
  check (char_length(texto)<=4000);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('oricse-mensagens','oricse-mensagens',false,10485760,array[
  'application/pdf','image/jpeg','image/png','image/webp','text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]::text[])
on conflict(id) do update set public=false,file_size_limit=10485760,
  allowed_mime_types=excluded.allowed_mime_types;

create table public.oricse_mensagens_anexos (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.oricse_mensagens_conversas(id) on delete cascade,
  autor_id uuid not null references auth.users(id),
  mensagem_id bigint references public.oricse_mensagens_itens(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 160),
  mime text not null check (mime in (
    'application/pdf','image/jpeg','image/png','image/webp','text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')),
  tamanho integer not null check (tamanho between 1 and 10485760),
  criado_em timestamptz not null default clock_timestamp(),
  unique(mensagem_id,id)
);
create index oricse_mensagens_anexos_mensagem on public.oricse_mensagens_anexos(mensagem_id);
create index oricse_mensagens_anexos_pendentes on public.oricse_mensagens_anexos(autor_id,conversa_id,criado_em)
  where mensagem_id is null;
alter table public.oricse_mensagens_anexos enable row level security;
alter table public.oricse_mensagens_anexos force row level security;
revoke all on public.oricse_mensagens_anexos from public,anon,authenticated,service_role;

create function public.oricse_mensagens_anexo_storage(p_nome text,p_acao text)
returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.oricse_mensagens_anexos a
    join public.oricse_mensagens_conversas c on c.id=a.conversa_id
    where p_nome=a.conversa_id::text||'/'||a.id::text
      and oricse_private.mensagens_membro_valido(c.clinica_id,c.usuario_id)
      and case p_acao
        when 'inserir' then a.autor_id=(select auth.uid()) and a.mensagem_id is null
          and a.criado_em>clock_timestamp()-interval '30 minutes'
        when 'ler' then (a.mensagem_id is not null or
          (a.autor_id=(select auth.uid()) and a.criado_em>clock_timestamp()-interval '30 minutes'))
          and (c.usuario_id=(select auth.uid()) or (select public.oricse_is_platform_admin()))
        when 'cancelar' then a.autor_id=(select auth.uid()) and a.mensagem_id is null
        else false end
  )
$$;

create function public.oricse_mensagens_anexo_reservar(
  p_conversa uuid,p_admin boolean,p_nome text,p_mime text,p_tamanho integer
) returns uuid language plpgsql security definer set search_path='' as $$
declare v public.oricse_mensagens_conversas%rowtype; novo uuid;
begin
  v:=oricse_private.mensagens_acesso(p_conversa,p_admin);
  if p_nome is null or char_length(btrim(p_nome)) not between 1 and 160
    or p_nome ~ '[[:cntrl:]]' or position('/' in p_nome)>0 or position(chr(92) in p_nome)>0
    or p_mime not in (
      'application/pdf','image/jpeg','image/png','image/webp','text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    or p_tamanho is null or p_tamanho not between 1 and 10485760 then
    raise exception 'Arquivo inválido ou maior que 10 MB.' using errcode='22023'; end if;
  perform 1 from public.oricse_mensagens_conversas where id=v.id for update;
  if (select count(*) from public.oricse_mensagens_anexos a where a.conversa_id=v.id
    and a.autor_id=(select auth.uid()) and a.mensagem_id is null
    and a.criado_em>clock_timestamp()-interval '30 minutes')>=3 then
    raise exception 'Há anexos pendentes nesta conversa.' using errcode='22023'; end if;
  insert into public.oricse_mensagens_anexos(conversa_id,autor_id,nome,mime,tamanho)
    values(v.id,(select auth.uid()),btrim(p_nome),p_mime,p_tamanho) returning id into novo;
  return novo;
end $$;

create policy oricse_mensagens_arquivo_inserir on storage.objects for insert to authenticated
with check (bucket_id='oricse-mensagens' and public.oricse_mensagens_anexo_storage(name,'inserir'));
create policy oricse_mensagens_arquivo_ler on storage.objects for select to authenticated
using (bucket_id='oricse-mensagens' and public.oricse_mensagens_anexo_storage(name,'ler'));
create policy oricse_mensagens_arquivo_cancelar on storage.objects for delete to authenticated
using (bucket_id='oricse-mensagens' and public.oricse_mensagens_anexo_storage(name,'cancelar'));

create function public.oricse_mensagens_anexo_cancelar(p_conversa uuid,p_admin boolean,p_anexo uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform oricse_private.mensagens_acesso(p_conversa,p_admin);
  delete from public.oricse_mensagens_anexos a where a.id=p_anexo and a.conversa_id=p_conversa
    and a.autor_id=(select auth.uid()) and a.mensagem_id is null
    and not exists (select 1 from storage.objects o where o.bucket_id='oricse-mensagens'
      and o.name=a.conversa_id::text||'/'||a.id::text);
  return found;
end $$;

create function public.oricse_mensagens_enviar_com_anexos(
  p_conversa uuid,p_admin boolean,p_texto text,p_chave uuid,p_anexos uuid[]
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ator uuid:=auth.uid(); v public.oricse_mensagens_conversas%rowtype;
  item public.oricse_mensagens_itens%rowtype;
  corpo text:=btrim(coalesce(p_texto,''));
  direcao text:=case when p_admin is true then 'oricse' else 'usuario' end;
  quantidade integer;
begin
  v:=oricse_private.mensagens_acesso(p_conversa,p_admin);
  quantidade:=coalesce(array_length(p_anexos,1),0);
  if p_chave is null or char_length(corpo)>4000 or quantidade not between 1 and 3
    or quantidade<>(select count(distinct x) from unnest(p_anexos) x) then
    raise exception 'Mensagem ou anexos inválidos.' using errcode='22023'; end if;
  perform 1 from public.oricse_mensagens_conversas c where c.id=v.id for update;
  select i.* into item from public.oricse_mensagens_itens i
    where i.conversa_id=v.id and i.autor_id=ator and i.chave=p_chave;
  if found then
    if item.texto<>corpo or item.lado<>direcao or quantidade<>(
      select count(*) from public.oricse_mensagens_anexos a where a.mensagem_id=item.id and a.id=any(p_anexos))
      or quantidade<>(select count(*) from public.oricse_mensagens_anexos a where a.mensagem_id=item.id)
      then raise exception 'Envio já registrado com outro conteúdo.' using errcode='22023'; end if;
  else
    if (select count(*) from public.oricse_mensagens_itens i where i.conversa_id=v.id
      and i.autor_id=ator and i.criada_em>clock_timestamp()-interval '1 minute')>=30 then
      raise exception 'Aguarde antes de enviar outra mensagem.' using errcode='22023'; end if;
    if quantidade<>(select count(*) from public.oricse_mensagens_anexos a
      join storage.objects o on o.bucket_id='oricse-mensagens'
        and o.name=a.conversa_id::text||'/'||a.id::text
      where a.id=any(p_anexos) and a.conversa_id=v.id and a.autor_id=ator
        and a.mensagem_id is null and a.criado_em>clock_timestamp()-interval '30 minutes'
        and (o.metadata->>'size')::bigint=a.tamanho) then
      raise exception 'Arquivo indisponível ou incompleto.' using errcode='22023'; end if;
    insert into public.oricse_mensagens_itens(conversa_id,autor_id,chave,lado,texto)
      values(v.id,ator,p_chave,direcao,corpo) returning * into item;
    update public.oricse_mensagens_anexos a set mensagem_id=item.id
      where a.id=any(p_anexos) and a.conversa_id=v.id and a.autor_id=ator and a.mensagem_id is null;
    update public.oricse_mensagens_conversas c set ultima_mensagem_id=item.id,atualizada_em=item.criada_em where c.id=v.id;
  end if;
  return jsonb_build_object('id',item.id::text,'lado',item.lado,'texto',item.texto,'criada_em',item.criada_em,
    'lida',case item.lado when 'usuario' then item.id<=v.lida_oricse_ate else item.id<=v.lida_usuario_ate end,
    'anexos',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nome',a.nome,'mime',a.mime,'tamanho',a.tamanho)
      order by a.id),'[]'::jsonb) from public.oricse_mensagens_anexos a where a.mensagem_id=item.id));
end $$;

create or replace function public.oricse_mensagens_listar(p_conversa uuid,p_admin boolean default false,p_antes bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v public.oricse_mensagens_conversas%rowtype;
begin
  v:=oricse_private.mensagens_acesso(p_conversa,p_admin);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',t.id::text,'lado',t.lado,'texto',t.texto,'criada_em',t.criada_em,
      'lida',case t.lado when 'usuario' then t.id<=v.lida_oricse_ate else t.id<=v.lida_usuario_ate end,
      'anexos',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nome',a.nome,'mime',a.mime,'tamanho',a.tamanho)
        order by a.id),'[]'::jsonb) from public.oricse_mensagens_anexos a where a.mensagem_id=t.id)
    ) order by t.id desc),'[]'::jsonb)
    from (select i.id,i.lado,i.texto,i.criada_em from public.oricse_mensagens_itens i
      where i.conversa_id=v.id and (p_antes is null or i.id<p_antes)
      order by i.id desc limit 51) t
  );
end $$;

revoke all on function public.oricse_mensagens_anexo_storage(text,text),
  public.oricse_mensagens_anexo_reservar(uuid,boolean,text,text,integer),
  public.oricse_mensagens_anexo_cancelar(uuid,boolean,uuid),
  public.oricse_mensagens_enviar_com_anexos(uuid,boolean,text,uuid,uuid[])
  from public,anon,authenticated,service_role;
grant execute on function public.oricse_mensagens_anexo_storage(text,text),
  public.oricse_mensagens_anexo_reservar(uuid,boolean,text,text,integer),
  public.oricse_mensagens_anexo_cancelar(uuid,boolean,uuid),
  public.oricse_mensagens_enviar_com_anexos(uuid,boolean,text,uuid,uuid[]) to authenticated;
commit;
