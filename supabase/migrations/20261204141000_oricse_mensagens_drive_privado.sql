begin;

-- O servidor confirma o ID somente depois de receber o arquivo no Drive privado.
-- As tabelas não concedem escrita direta a authenticated/anon.
alter table public.oricse_mensagens_anexos add column if not exists drive_arquivo_id text;
alter table public.oricse_mensagens_diretas_anexos add column if not exists drive_arquivo_id text;
alter table public.oricse_mensagens_anexos add column if not exists drive_claim uuid;
alter table public.oricse_mensagens_anexos add column if not exists drive_claim_em timestamptz;
alter table public.oricse_mensagens_diretas_anexos add column if not exists drive_claim uuid;
alter table public.oricse_mensagens_diretas_anexos add column if not exists drive_claim_em timestamptz;
create unique index if not exists oricse_mensagens_anexos_drive_id on public.oricse_mensagens_anexos(drive_arquivo_id) where drive_arquivo_id is not null;
create unique index if not exists oricse_mensagens_diretas_anexos_drive_id on public.oricse_mensagens_diretas_anexos(drive_arquivo_id) where drive_arquivo_id is not null;
-- Somente o backend autenticado com a chave de serviço lê e confirma a reserva;
-- authenticated/anon continuam sem acesso direto a estas tabelas.
grant select, update on public.oricse_mensagens_anexos, public.oricse_mensagens_diretas_anexos to service_role;


create or replace function public.oricse_mensagens_enviar_com_anexos(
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
      left join storage.objects o on o.bucket_id='oricse-mensagens'
        and o.name=a.conversa_id::text||'/'||a.id::text
      where a.id=any(p_anexos) and a.conversa_id=v.id and a.autor_id=ator
        and a.mensagem_id is null and (a.drive_arquivo_id is not null or a.criado_em>clock_timestamp()-interval '30 minutes')
        and (a.drive_arquivo_id is not null or (o.metadata->>'size')::bigint=a.tamanho)) then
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

create or replace function public.oricse_mensagens_diretas_enviar(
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
      left join storage.objects o on o.bucket_id='oricse-mensagens-internas'
        and o.name=a.conversa_id::text||'/'||a.id::text
      where a.id=any(p_anexos) and a.conversa_id=v.id and a.autor_id=ator and a.mensagem_id is null
        and (a.drive_arquivo_id is not null or a.criado_em>clock_timestamp()-interval '30 minutes')
        and (a.drive_arquivo_id is not null or (o.metadata->>'size')::bigint=a.tamanho))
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

-- Anexos confirmados podem ser retomados mesmo depois da janela de reserva.
create or replace function public.oricse_mensagens_anexo_storage(p_nome text,p_acao text)
returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.oricse_mensagens_anexos a
    join public.oricse_mensagens_conversas c on c.id=a.conversa_id
    where p_nome=a.conversa_id::text||'/'||a.id::text
      and oricse_private.mensagens_membro_valido(c.clinica_id,c.usuario_id)
      and case p_acao
        when 'inserir' then a.autor_id=(select auth.uid()) and a.mensagem_id is null
          and (a.drive_arquivo_id is not null or a.criado_em>clock_timestamp()-interval '30 minutes')
        when 'ler' then (a.mensagem_id is not null or
          (a.autor_id=(select auth.uid()) and a.criado_em>clock_timestamp()-interval '30 minutes'))
          and (c.usuario_id=(select auth.uid()) or (select public.oricse_is_platform_admin()))
        when 'cancelar' then a.autor_id=(select auth.uid()) and a.mensagem_id is null
        else false end
  )
$$;

create or replace function public.oricse_mensagens_diretas_storage(p_nome text,p_acao text)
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
          and (a.drive_arquivo_id is not null or a.criado_em>clock_timestamp()-interval '30 minutes')
        when 'ler' then a.mensagem_id is not null or
          (a.autor_id=auth.uid() and a.criado_em>clock_timestamp()-interval '30 minutes')
        when 'cancelar' then a.autor_id=auth.uid() and a.mensagem_id is null
        else false end);
end $$;

-- Uma tentativa por anexo; bloqueia uploads simultâneos e permite retomar após falha.
create function public.oricse_mensagens_drive_claim(
  p_conversa uuid, p_anexo uuid, p_interno boolean, p_chave uuid
) returns text language plpgsql security definer set search_path='' as $$
declare atual text; chave uuid; inicio timestamptz; ator uuid:=auth.uid();
begin
  if p_conversa is null or p_anexo is null or p_chave is null or ator is null
    then raise exception 'Anexo inválido.' using errcode='22023'; end if;
  if p_interno then
    if not public.oricse_mensagens_diretas_storage(p_conversa::text||'/'||p_anexo::text,'inserir')
      then raise exception 'Sem acesso ao anexo.' using errcode='42501'; end if;
    select drive_arquivo_id,drive_claim,drive_claim_em into atual,chave,inicio
      from public.oricse_mensagens_diretas_anexos
      where id=p_anexo and conversa_id=p_conversa and autor_id=ator and mensagem_id is null for update;
    if not found then raise exception 'Anexo indisponível.' using errcode='42501'; end if;
    if atual is not null then return atual; end if;
    if chave is not null and inicio>clock_timestamp()-interval '5 minutes' and chave<>p_chave
      then raise exception 'Upload em andamento.' using errcode='55006'; end if;
    update public.oricse_mensagens_diretas_anexos set drive_claim=p_chave,drive_claim_em=clock_timestamp()
      where id=p_anexo;
  else
    if not public.oricse_mensagens_anexo_storage(p_conversa::text||'/'||p_anexo::text,'inserir')
      then raise exception 'Sem acesso ao anexo.' using errcode='42501'; end if;
    select drive_arquivo_id,drive_claim,drive_claim_em into atual,chave,inicio
      from public.oricse_mensagens_anexos
      where id=p_anexo and conversa_id=p_conversa and autor_id=ator and mensagem_id is null for update;
    if not found then raise exception 'Anexo indisponível.' using errcode='42501'; end if;
    if atual is not null then return atual; end if;
    if chave is not null and inicio>clock_timestamp()-interval '5 minutes' and chave<>p_chave
      then raise exception 'Upload em andamento.' using errcode='55006'; end if;
    update public.oricse_mensagens_anexos set drive_claim=p_chave,drive_claim_em=clock_timestamp()
      where id=p_anexo;
  end if;
  return '';
end $$;
revoke all on function public.oricse_mensagens_drive_claim(uuid,uuid,boolean,uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_mensagens_drive_claim(uuid,uuid,boolean,uuid) to authenticated;

-- O cliente antigo ainda pode cancelar um upload no Storage. Um arquivo já
-- confirmado no Drive nunca pode perder sua reserva por resposta de rede perdida.
create or replace function public.oricse_mensagens_anexo_cancelar(p_conversa uuid,p_admin boolean,p_anexo uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform oricse_private.mensagens_acesso(p_conversa,p_admin);
  delete from public.oricse_mensagens_anexos a where a.id=p_anexo and a.conversa_id=p_conversa
    and a.autor_id=auth.uid() and a.mensagem_id is null and a.drive_arquivo_id is null and a.drive_claim is null
    and not exists (select 1 from storage.objects o where o.bucket_id='oricse-mensagens'
      and o.name=a.conversa_id::text||'/'||a.id::text);
  return found;
end $$;
create or replace function public.oricse_mensagens_diretas_cancelar(p_conversa uuid,p_anexo uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform oricse_private.mensagens_diretas_acesso(p_conversa);
  delete from public.oricse_mensagens_diretas_anexos a where a.conversa_id=p_conversa and a.id=p_anexo
    and a.autor_id=auth.uid() and a.mensagem_id is null and a.drive_arquivo_id is null and a.drive_claim is null
    and not exists (select 1 from storage.objects o where o.bucket_id='oricse-mensagens-internas'
      and o.name=a.conversa_id::text||'/'||a.id::text);
  return found;
end $$;

commit;
