begin;

-- Surveys are platform communications, not part of any clinic's clinical records.
create table public.oricse_pesquisas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 1 and 180),
  descricao text not null default '' check (char_length(descricao) <= 5000),
  perguntas jsonb not null default '[]'::jsonb check (jsonb_typeof(perguntas)='array' and jsonb_array_length(perguntas)<=100),
  estado text not null default 'rascunho' check (estado in ('rascunho','publicada')),
  criado_por uuid references auth.users(id) on delete set null,
  criada_em timestamptz not null default clock_timestamp(),
  atualizada_em timestamptz not null default clock_timestamp(),
  publicada_em timestamptz,
  check ((estado='publicada') = (publicada_em is not null))
);
create table public.oricse_pesquisa_destinatarios (
  pesquisa_id uuid not null references public.oricse_pesquisas(id) on delete cascade,
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  enviada_em timestamptz not null default clock_timestamp(),
  respondida_em timestamptz,
  respostas jsonb,
  primary key(pesquisa_id,clinica_id),
  check ((respondida_em is null) = (respostas is null)),
  check (respostas is null or jsonb_typeof(respostas)='object')
);
create index oricse_pesquisa_destinatarios_inbox_idx
  on public.oricse_pesquisa_destinatarios(usuario_id,clinica_id,enviada_em desc,pesquisa_id);
create index oricse_pesquisa_destinatarios_respostas_idx
  on public.oricse_pesquisa_destinatarios(pesquisa_id,respondida_em desc,clinica_id) where respondida_em is not null;
create table public.oricse_pesquisa_anexos (
  id uuid primary key default gen_random_uuid(),
  pesquisa_id uuid not null,
  clinica_id uuid not null,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  pergunta_id uuid not null,
  drive_id text not null unique check (drive_id ~ '^[A-Za-z0-9_-]{10,128}$'),
  nome text not null check (char_length(nome) between 1 and 200),
  mime text not null check (mime in ('application/pdf','image/jpeg','image/png','image/webp')),
  tamanho integer not null check (tamanho between 1 and 10485760),
  criado_em timestamptz not null default clock_timestamp(),
  foreign key(pesquisa_id,clinica_id) references public.oricse_pesquisa_destinatarios(pesquisa_id,clinica_id) on delete cascade
);
create index oricse_pesquisa_anexos_convite_idx
  on public.oricse_pesquisa_anexos(pesquisa_id,clinica_id,pergunta_id);

alter table public.oricse_pesquisas enable row level security;
alter table public.oricse_pesquisas force row level security;
alter table public.oricse_pesquisa_destinatarios enable row level security;
alter table public.oricse_pesquisa_destinatarios force row level security;
alter table public.oricse_pesquisa_anexos enable row level security;
alter table public.oricse_pesquisa_anexos force row level security;
revoke all on public.oricse_pesquisas,public.oricse_pesquisa_destinatarios,public.oricse_pesquisa_anexos from public,anon,authenticated,service_role;

create function public.oricse_pesquisa_publico_interno()
returns table(clinica_id uuid,usuario_id uuid)
language sql stable set search_path='' as $$
  select distinct on (s.clinica_id) s.clinica_id,p.user_id
  from public.oricse_assinaturas s
  join public.clinicas c on c.id=s.clinica_id and c.status='ativa' and c.excluido_em is null
  join public.clinica_usuarios p on p.clinica_id=s.clinica_id and p.ativo and p.papel in ('responsavel','rt')
  join auth.users u on u.id=p.user_id
  left join public.app_users a on a.user_id=p.user_id
  where s.status='ativa' and s.bloqueado_em is null and coalesce(a.role,'')<>'admin'
    and coalesce(lower(u.email),'')<>'alvorada@vetericio.local'
    and coalesce(u.raw_app_meta_data->>'oricse_demo_clinica','')<>'alvorada'
  order by s.clinica_id,case p.papel when 'responsavel' then 0 else 1 end,p.created_at,p.user_id;
$$;

create function public.oricse_pesquisa_membro_interno(p_clinica_id uuid,p_usuario_id uuid)
returns boolean
language sql stable set search_path='' as $$
  select exists(
    select 1 from public.clinica_usuarios u
    join public.clinicas c on c.id=u.clinica_id and c.status='ativa' and c.excluido_em is null
    join public.oricse_assinaturas s on s.clinica_id=u.clinica_id and s.status='ativa' and s.bloqueado_em is null
    where u.clinica_id=p_clinica_id and u.user_id=p_usuario_id and u.ativo
      and u.papel in ('responsavel','rt')
  );
$$;

create function public.oricse_pesquisa_perguntas_validas(p_perguntas jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare
  q jsonb;
  opcao jsonb;
  ids text[]:=array[]::text[];
  opcoes text[];
  id_norm text;
  tipo text;
  texto text;
  escala_min integer;
  escala_max integer;
begin
  if jsonb_typeof(p_perguntas) is distinct from 'array' or octet_length(p_perguntas::text)>131072 then return false; end if;
  if jsonb_array_length(p_perguntas)>100 then return false; end if;
  for q in select value from jsonb_array_elements(p_perguntas) loop
    if jsonb_typeof(q) is distinct from 'object'
      or (q - array['id','tipo','titulo','obrigatoria','opcoes','min','max']) <> '{}'::jsonb
      or jsonb_typeof(q->'id') is distinct from 'string'
      or coalesce(q->>'id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(q->'titulo') is distinct from 'string'
      or char_length(btrim(q->>'titulo')) not between 1 and 300
      or jsonb_typeof(q->'obrigatoria') is distinct from 'boolean' then return false; end if;
    id_norm:=q->>'id';
    if id_norm=any(ids) then return false; end if;
    ids:=array_append(ids,id_norm);
    tipo:=q->>'tipo';
    if tipo is null or tipo not in ('curto','paragrafo','unica','multipla','lista','escala','data','horario','anexo')
      then return false; end if;
    if tipo in ('unica','multipla','lista') then
      if jsonb_typeof(q->'opcoes') is distinct from 'array' then return false; end if;
      if jsonb_array_length(q->'opcoes') not between 2 and 50 then return false; end if;
      opcoes:=array[]::text[];
      for opcao in select value from jsonb_array_elements(q->'opcoes') loop
        if jsonb_typeof(opcao) is distinct from 'string' then return false; end if;
        texto:=opcao #>> '{}';
        if char_length(texto) not between 1 and 200 or texto<>btrim(texto) or texto=any(opcoes) then return false; end if;
        opcoes:=array_append(opcoes,texto);
      end loop;
    end if;
    if tipo='escala' then
      if coalesce(q->>'min','1') !~ '^[01]$' or coalesce(q->>'max','5') !~ '^([2-9]|10)$'
        or (q ? 'min' and jsonb_typeof(q->'min') is distinct from 'number')
        or (q ? 'max' and jsonb_typeof(q->'max') is distinct from 'number') then return false; end if;
      escala_min:=coalesce((q->>'min')::integer,1);
      escala_max:=coalesce((q->>'max')::integer,5);
      if escala_max<escala_min+1 then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;

-- Enable only once the private Drive gateway has been deployed and checked.
create function public.oricse_pesquisa_anexos_config_interno()
returns boolean language sql stable set search_path='' as $$
  select coalesce((select valor->'ativo'='true'::jsonb
    from public.oricse_config where chave='pesquisas_anexos_privados_v1'),false);
$$;

create function public.oricse_pesquisa_anexos_habilitados()
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not public.oricse_is_platform_admin() then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  return public.oricse_pesquisa_anexos_config_interno();
end;
$$;

create function public.oricse_pesquisa_publico_total()
returns integer language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not public.oricse_is_platform_admin() then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  return (select count(*)::integer from public.oricse_pesquisa_publico_interno());
end;
$$;

create function public.oricse_pesquisas_admin_listar()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not public.oricse_is_platform_admin() then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.atualizada_em desc,t.id),'[]'::jsonb)
    from (
      select p.id,p.titulo,p.descricao,p.estado,p.perguntas,p.publicada_em,p.atualizada_em,
        (select count(*)::integer from public.oricse_pesquisa_destinatarios d where d.pesquisa_id=p.id) total_destinatarios,
        (select count(*)::integer from public.oricse_pesquisa_destinatarios d where d.pesquisa_id=p.id and d.respondida_em is not null) total_respostas
      from public.oricse_pesquisas p order by p.atualizada_em desc,p.id limit 200
    ) t);
end;
$$;

create function public.oricse_pesquisa_salvar(p_id uuid,p_titulo text,p_descricao text,p_perguntas jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_id uuid;
  ator uuid:=(select auth.uid());
  titulo_ok text:=btrim(coalesce(p_titulo,''));
  descricao_ok text:=btrim(coalesce(p_descricao,''));
begin
  if ator is null or not public.oricse_is_platform_admin() then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if char_length(titulo_ok) not between 1 and 180 or char_length(descricao_ok)>5000
    or not public.oricse_pesquisa_perguntas_validas(p_perguntas) then
    raise exception 'Revise o título, as perguntas e as opções.' using errcode='22023';
  end if;
  if p_id is null then
    insert into public.oricse_pesquisas(titulo,descricao,perguntas,criado_por)
      values(titulo_ok,descricao_ok,p_perguntas,ator) returning id into v_id;
  else
    update public.oricse_pesquisas p set titulo=titulo_ok,descricao=descricao_ok,perguntas=p_perguntas,atualizada_em=clock_timestamp()
      where p.id=p_id and p.estado='rascunho' returning p.id into v_id;
    if not found then raise exception 'Só é possível alterar uma pesquisa em rascunho.' using errcode='22023'; end if;
  end if;
  return v_id;
end;
$$;

create function public.oricse_pesquisa_publicar(p_id uuid,p_confirmar boolean,p_total_esperado integer default null)
returns integer language plpgsql security definer set search_path='' as $$
declare
  form public.oricse_pesquisas%rowtype;
  total integer;
begin
  if (select auth.uid()) is null or not public.oricse_is_platform_admin() then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  if p_confirmar is not true then raise exception 'Confirme o envio para a Caixa de mensagens.' using errcode='22023'; end if;
  select * into form from public.oricse_pesquisas p where p.id=p_id for update;
  if not found then raise exception 'Pesquisa não encontrada.' using errcode='22023'; end if;
  if form.estado='publicada' then
    return (select count(*)::integer from public.oricse_pesquisa_destinatarios d where d.pesquisa_id=p_id);
  end if;
  if jsonb_array_length(form.perguntas)=0 then
    raise exception 'Inclua pelo menos uma pergunta antes de publicar.' using errcode='22023';
  end if;
  if not public.oricse_pesquisa_anexos_config_interno()
    and exists(select 1 from jsonb_array_elements(form.perguntas) q where q->>'tipo'='anexo') then
    raise exception 'A área privada de anexos ainda não foi habilitada.' using errcode='22023';
  end if;
  -- Publishing only creates inbox invitations. No network/external-channel side effects.
  insert into public.oricse_pesquisa_destinatarios(pesquisa_id,clinica_id,usuario_id)
    select p_id,a.clinica_id,a.usuario_id from public.oricse_pesquisa_publico_interno() a;
  get diagnostics total=row_count;
  if total=0 then raise exception 'Nenhuma clínica assinante com responsável ativo.' using errcode='22023'; end if;
  if p_total_esperado is not null and p_total_esperado<>total then
    raise exception 'O número de destinatários mudou. Confira o público novamente.' using errcode='22023';
  end if;
  update public.oricse_pesquisas p set estado='publicada',publicada_em=clock_timestamp(),atualizada_em=clock_timestamp()
    where p.id=p_id;
  return total;
end;
$$;

create function public.oricse_pesquisas_minhas(p_clinica_id uuid,p_limite integer default 100,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ator uuid:=(select auth.uid());
begin
  if ator is null or not public.oricse_pesquisa_membro_interno(p_clinica_id,ator) then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.publicada_em desc,t.id),'[]'::jsonb) from (
    select p.id,p.titulo,p.descricao,p.estado,p.perguntas,p.publicada_em,d.respondida_em,d.clinica_id,d.respostas,
      (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'pergunta_id',a.pergunta_id,'nome',a.nome,'mime',a.mime,'tamanho',a.tamanho) order by a.criado_em,a.id),'[]'::jsonb)
       from public.oricse_pesquisa_anexos a where a.pesquisa_id=p.id and a.clinica_id=d.clinica_id and a.usuario_id=ator) anexos
    from public.oricse_pesquisa_destinatarios d
    join public.oricse_pesquisas p on p.id=d.pesquisa_id and p.estado='publicada'
    where d.clinica_id=p_clinica_id and d.usuario_id=ator
    order by p.publicada_em desc,p.id limit greatest(1,least(200,coalesce(p_limite,100)))
    offset greatest(0,least(50000,coalesce(p_offset,0)))
  ) t);
end;
$$;

create function public.oricse_pesquisa_pode_enviar_anexo(p_id uuid,p_clinica_id uuid,p_pergunta_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.oricse_pesquisa_anexos_config_interno() and exists (
    select 1 from public.oricse_pesquisa_destinatarios d
    join public.oricse_pesquisas p on p.id=d.pesquisa_id and p.estado='publicada'
    cross join lateral jsonb_array_elements(p.perguntas) q
    where d.pesquisa_id=p_id and d.clinica_id=p_clinica_id and d.usuario_id=(select auth.uid()) and d.respondida_em is null
      and public.oricse_pesquisa_membro_interno(d.clinica_id,d.usuario_id)
      and q->>'id'=p_pergunta_id::text and q->>'tipo'='anexo'
      and (select count(*) from public.oricse_pesquisa_anexos a where a.pesquisa_id=p_id and a.clinica_id=p_clinica_id and a.pergunta_id=p_pergunta_id)<3
      and (select count(*) from public.oricse_pesquisa_anexos a where a.pesquisa_id=p_id and a.clinica_id=p_clinica_id)<10
  );
$$;

create function public.oricse_pesquisa_registrar_anexo(
  p_id uuid,p_clinica_id uuid,p_pergunta_id uuid,p_usuario_id uuid,p_drive_id text,p_nome text,p_mime text,p_tamanho integer
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  novo uuid;
  nome_ok text:=btrim(regexp_replace(coalesce(p_nome,''),'[[:cntrl:]]','','g'));
begin
  if p_drive_id is null or p_drive_id !~ '^[A-Za-z0-9_-]{10,128}$'
    or char_length(nome_ok) not between 1 and 200 or position('/' in nome_ok)>0 or position(chr(92) in nome_ok)>0
    or p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png','image/webp')
    or p_tamanho is null or p_tamanho not between 1 and 10485760 then
    raise exception 'Arquivo inválido. Envie um PDF ou uma imagem de até 10 MB.' using errcode='22023';
  end if;
  if not public.oricse_pesquisa_anexos_config_interno() then
    raise exception 'A área privada de anexos ainda não foi habilitada.' using errcode='42501';
  end if;
  -- Lock the invite across validation and insertion so concurrent uploads cannot exceed the caps
  -- and no file is registered after the response has been submitted.
  perform 1 from public.oricse_pesquisa_destinatarios d
    join public.oricse_pesquisas p on p.id=d.pesquisa_id and p.estado='publicada'
    where d.pesquisa_id=p_id and d.clinica_id=p_clinica_id and d.usuario_id=p_usuario_id and d.respondida_em is null
      and public.oricse_pesquisa_membro_interno(d.clinica_id,d.usuario_id)
      and exists(select 1 from jsonb_array_elements(p.perguntas) q where q->>'id'=p_pergunta_id::text and q->>'tipo'='anexo')
    for update of d;
  if not found then raise exception 'Pesquisa ou pergunta indisponível para anexar.' using errcode='42501'; end if;
  if (select count(*) from public.oricse_pesquisa_anexos a where a.pesquisa_id=p_id and a.clinica_id=p_clinica_id and a.pergunta_id=p_pergunta_id)>=3
    or (select count(*) from public.oricse_pesquisa_anexos a where a.pesquisa_id=p_id and a.clinica_id=p_clinica_id)>=10 then
    raise exception 'Limite de anexos atingido.' using errcode='22023';
  end if;
  insert into public.oricse_pesquisa_anexos(pesquisa_id,clinica_id,usuario_id,pergunta_id,drive_id,nome,mime,tamanho)
    values(p_id,p_clinica_id,p_usuario_id,p_pergunta_id,p_drive_id,nome_ok,p_mime,p_tamanho) returning id into novo;
  return novo;
end;
$$;

create function public.oricse_pesquisa_anexo_detalhe(p_anexo_id uuid,p_usuario_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('drive_id',a.drive_id,'nome',a.nome,'mime',a.mime,'tamanho',a.tamanho)
  from public.oricse_pesquisa_anexos a
  join public.oricse_pesquisa_destinatarios d on d.pesquisa_id=a.pesquisa_id and d.clinica_id=a.clinica_id
  where a.id=p_anexo_id and (
    (a.usuario_id=p_usuario_id and d.usuario_id=p_usuario_id and public.oricse_pesquisa_membro_interno(a.clinica_id,p_usuario_id))
    or (d.respondida_em is not null and coalesce((d.respostas->a.pergunta_id::text) ? a.id::text,false)
      and exists (select 1 from public.app_users u where u.user_id=p_usuario_id and u.role='admin'))
  );
$$;

create function public.oricse_pesquisa_responder(p_id uuid,p_clinica_id uuid,p_respostas jsonb)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare
  ator uuid:=(select auth.uid());
  form jsonb;
  recebida timestamptz;
  existente jsonb;
  resultado jsonb:='{}'::jsonb;
  q jsonb;
  chave text;
  tipo text;
  resposta jsonb;
  item jsonb;
  texto text;
  vistos text[];
  validos boolean;
  numero integer;
begin
  if ator is null or not public.oricse_pesquisa_membro_interno(p_clinica_id,ator) then
    raise exception 'Pesquisa indisponível para este usuário.' using errcode='42501';
  end if;
  if jsonb_typeof(p_respostas) is distinct from 'object' or octet_length(p_respostas::text)>131072 then
    raise exception 'Respostas inválidas.' using errcode='22023';
  end if;
  select p.perguntas,d.respondida_em,d.respostas into form,recebida,existente
  from public.oricse_pesquisa_destinatarios d
  join public.oricse_pesquisas p on p.id=d.pesquisa_id and p.estado='publicada'
  where d.pesquisa_id=p_id and d.clinica_id=p_clinica_id and d.usuario_id=ator for update of d;
  if not found then raise exception 'Pesquisa indisponível para este usuário.' using errcode='42501'; end if;
  if exists (select 1 from jsonb_object_keys(p_respostas) k
    where not exists (select 1 from jsonb_array_elements(form) a where a->>'id'=k))
    then raise exception 'Há respostas para perguntas que não existem.' using errcode='22023'; end if;
  for q in select value from jsonb_array_elements(form) loop
    chave:=q->>'id';
    tipo:=q->>'tipo';
    resposta:=p_respostas->chave;
    if resposta is null or resposta='null'::jsonb or resposta='[]'::jsonb
      or (jsonb_typeof(resposta)='string' and btrim(resposta #>> '{}')='') then
      if q->>'obrigatoria'='true' then
        raise exception 'Preencha todas as perguntas obrigatórias.' using errcode='22023';
      end if;
      continue;
    end if;
    validos:=false;
    if tipo in ('curto','paragrafo','unica','lista','data','horario') and jsonb_typeof(resposta)='string' then
      texto:=resposta #>> '{}';
      case tipo
        when 'curto' then validos:=char_length(texto)<=300;
        when 'paragrafo' then validos:=char_length(texto)<=5000;
        when 'unica' then validos:=coalesce((q->'opcoes') ? texto,false);
        when 'lista' then validos:=coalesce((q->'opcoes') ? texto,false);
        when 'data' then
          if texto ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and left(texto,4)<>'0000' then
            begin
              perform make_date(substr(texto,1,4)::integer,substr(texto,6,2)::integer,substr(texto,9,2)::integer);
              validos:=true;
            exception when datetime_field_overflow or invalid_datetime_format then
              validos:=false;
            end;
          end if;
        when 'horario' then validos:=texto ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';
      end case;
    elsif tipo='escala' and jsonb_typeof(resposta)='number' and (resposta #>> '{}') ~ '^([0-9]|10)$' then
      numero:=(resposta #>> '{}')::integer;
      validos:=numero between coalesce((q->>'min')::integer,1) and coalesce((q->>'max')::integer,5);
    elsif tipo in ('multipla','anexo') and jsonb_typeof(resposta)='array' then
      validos:=jsonb_array_length(resposta) between 1 and (case when tipo='anexo' then 3 else 50 end);
      vistos:=array[]::text[];
      if validos then
        for item in select value from jsonb_array_elements(resposta) loop
          texto:=item #>> '{}';
          if jsonb_typeof(item)<>'string' or texto=any(vistos) then
            validos:=false;
          elsif tipo='multipla' and not coalesce((q->'opcoes') ? texto,false) then
            validos:=false;
          elsif tipo='anexo' then
            if texto !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then validos:=false;
            elsif not exists (select 1 from public.oricse_pesquisa_anexos a
              where a.id=texto::uuid and a.pesquisa_id=p_id and a.clinica_id=p_clinica_id
                and a.usuario_id=ator and a.pergunta_id=chave::uuid) then validos:=false;
            end if;
          end if;
          if not validos then exit; end if;
          vistos:=array_append(vistos,texto);
        end loop;
      end if;
    end if;
    if not validos then raise exception 'Revise o formato das respostas.' using errcode='22023'; end if;
    resultado:=resultado||jsonb_build_object(chave,resposta);
  end loop;
  if recebida is not null then
    if existente=resultado then return recebida; end if;
    raise exception 'Você já enviou uma resposta para esta pesquisa.' using errcode='22023';
  end if;
  update public.oricse_pesquisa_destinatarios d set respondida_em=clock_timestamp(),respostas=resultado
    where d.pesquisa_id=p_id and d.clinica_id=p_clinica_id returning d.respondida_em into recebida;
  return recebida;
end;
$$;

create function public.oricse_pesquisa_respostas(p_id uuid,p_limite integer default 50,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not public.oricse_is_platform_admin() then
    raise exception 'Acesso restrito ao Admin Geral.' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.respondida_em desc,t.clinica_id),'[]'::jsonb) from (
    select d.clinica_id,c.nome clinica_nome,d.respostas,d.respondida_em,
      (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'pergunta_id',a.pergunta_id,'nome',a.nome,'mime',a.mime,'tamanho',a.tamanho) order by a.criado_em,a.id),'[]'::jsonb)
       from public.oricse_pesquisa_anexos a where a.pesquisa_id=p_id and a.clinica_id=d.clinica_id and a.usuario_id=d.usuario_id
         and coalesce((d.respostas->a.pergunta_id::text) ? a.id::text,false)) anexos
    from public.oricse_pesquisa_destinatarios d
    join public.clinicas c on c.id=d.clinica_id
    where d.pesquisa_id=p_id and d.respondida_em is not null
    order by d.respondida_em desc,d.clinica_id limit greatest(1,least(100,coalesce(p_limite,50)))
    offset greatest(0,least(50000,coalesce(p_offset,0)))
  ) t);
end;
$$;

revoke all on function public.oricse_pesquisa_publico_interno(),public.oricse_pesquisa_membro_interno(uuid,uuid),
  public.oricse_pesquisa_perguntas_validas(jsonb),public.oricse_pesquisa_publico_total(),public.oricse_pesquisas_admin_listar(),
  public.oricse_pesquisa_anexos_config_interno(),public.oricse_pesquisa_anexos_habilitados(),
  public.oricse_pesquisa_salvar(uuid,text,text,jsonb),public.oricse_pesquisa_publicar(uuid,boolean,integer),
  public.oricse_pesquisas_minhas(uuid,integer,integer),public.oricse_pesquisa_pode_enviar_anexo(uuid,uuid,uuid),
  public.oricse_pesquisa_registrar_anexo(uuid,uuid,uuid,uuid,text,text,text,integer),
  public.oricse_pesquisa_anexo_detalhe(uuid,uuid),public.oricse_pesquisa_responder(uuid,uuid,jsonb),
  public.oricse_pesquisa_respostas(uuid,integer,integer) from public,anon,authenticated,service_role;

grant execute on function public.oricse_pesquisa_publico_total(),public.oricse_pesquisas_admin_listar(),public.oricse_pesquisa_anexos_habilitados(),
  public.oricse_pesquisa_salvar(uuid,text,text,jsonb),public.oricse_pesquisa_publicar(uuid,boolean,integer),
  public.oricse_pesquisas_minhas(uuid,integer,integer),public.oricse_pesquisa_pode_enviar_anexo(uuid,uuid,uuid),
  public.oricse_pesquisa_responder(uuid,uuid,jsonb),public.oricse_pesquisa_respostas(uuid,integer,integer) to authenticated;
grant execute on function public.oricse_pesquisa_registrar_anexo(uuid,uuid,uuid,uuid,text,text,text,integer),
  public.oricse_pesquisa_anexo_detalhe(uuid,uuid) to service_role;

commit;
