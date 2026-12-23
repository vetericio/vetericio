-- Piloto de leitura homologado: somente ambiente 2, acesso nominal revogável; não provisiona clínica nem nota.
-- Nenhuma clínica, autorização, nota ou credencial é provisionada por este script.
begin;
create schema if not exists oricse_fiscal_priv;
revoke all on schema oricse_fiscal_priv from public, anon, authenticated;
grant usage on schema oricse_fiscal_priv to authenticated, service_role;

create table oricse_fiscal_priv.pilotos (
  clinica_id uuid primary key references public.clinicas(id),
  contratacao_id uuid not null references public.oricse_contratacoes(id),
  aprovado_por uuid not null references auth.users(id),
  referencia_aceite text not null check (length(btrim(referencia_aceite)) between 8 and 200),
  aprovado_em timestamptz not null,
  expira_em timestamptz not null,
  revogado_em timestamptz,
  check (expira_em > aprovado_em and expira_em <= aprovado_em + interval '30 days')
);
create table oricse_fiscal_priv.membros (
  clinica_id uuid not null references oricse_fiscal_priv.pilotos(clinica_id),
  usuario_id uuid not null references auth.users(id),
  concedido_em timestamptz not null default now(),
  revogado_em timestamptz,
  primary key(clinica_id,usuario_id)
);
-- Somente fixtures específicas em ambiente 2. Nenhum uso de venda, prontuário, tutor ou dado real.
create table oricse_fiscal_priv.intencoes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references oricse_fiscal_priv.pilotos(clinica_id),
  origem_ref text not null check (origem_ref ~ '^fixture:[a-z0-9-]{1,80}$'),
  modelo text not null default 'NFSE' check (modelo='NFSE'),
  ambiente smallint not null default 2 check (ambiente=2),
  competencia date not null,
  valor_centavos bigint not null check (valor_centavos > 0 and valor_centavos <= 10000),
  idempotencia uuid not null default gen_random_uuid() unique,
  criado_em timestamptz not null default now(),
  unique (clinica_id,origem_ref,modelo,ambiente)
);
create table oricse_fiscal_priv.eventos (
  id bigint generated always as identity primary key,
  intencao_id uuid not null references oricse_fiscal_priv.intencoes(id),
  estado text not null check (estado in ('preparada','enviando','conferencia','autorizada','rejeitada','cancelada')),
  fonte text not null default 'bancada' check (fonte in ('bancada','importacao_homologacao')),
  numero text check (numero is null or numero ~ '^[0-9]{1,20}$'),
  leiaute text check (leiaute is null or leiaute in ('1.01','1.02')),
  chave_sha256 text check (chave_sha256 is null or chave_sha256 ~ '^[0-9a-f]{64}$'),
  documento_sha256 text check (documento_sha256 is null or documento_sha256 ~ '^[0-9a-f]{64}$'),
  registrado_em timestamptz not null default now(),
  check (
    (estado in ('autorizada','cancelada') and numero is not null and leiaute is not null and chave_sha256 is not null and documento_sha256 is not null)
    or (estado not in ('autorizada','cancelada') and numero is null and leiaute is null and chave_sha256 is null and documento_sha256 is null)
  )
);
create index eventos_intencao_ordem on oricse_fiscal_priv.eventos(intencao_id,id desc);
-- Uma mesma chave de documento oficial não pode contar como autorização de duas intenções.
create unique index eventos_chave_autorizacao_unica on oricse_fiscal_priv.eventos(chave_sha256) where estado='autorizada';

alter table oricse_fiscal_priv.pilotos enable row level security;
alter table oricse_fiscal_priv.membros enable row level security;
alter table oricse_fiscal_priv.intencoes enable row level security;
alter table oricse_fiscal_priv.eventos enable row level security;
revoke all on all tables in schema oricse_fiscal_priv from public, anon, authenticated, service_role;
revoke all on all sequences in schema oricse_fiscal_priv from public, anon, authenticated, service_role;
grant select,insert,update on oricse_fiscal_priv.pilotos,oricse_fiscal_priv.membros to service_role;
grant select,insert on oricse_fiscal_priv.intencoes,oricse_fiscal_priv.eventos to service_role;
grant usage,select on all sequences in schema oricse_fiscal_priv to service_role;
create policy pilotos_servico on oricse_fiscal_priv.pilotos for all to service_role using(true) with check(true);
create policy membros_servico on oricse_fiscal_priv.membros for all to service_role using(true) with check(true);
create policy intencoes_servico_leitura on oricse_fiscal_priv.intencoes for select to service_role using(true);
create policy intencoes_servico_inclusao on oricse_fiscal_priv.intencoes for insert to service_role with check(true);
create policy eventos_servico_leitura on oricse_fiscal_priv.eventos for select to service_role using(true);
create policy eventos_servico_inclusao on oricse_fiscal_priv.eventos for insert to service_role with check(true);

-- Serializa eventos de cada intenção. Retorno incerto nunca permite nova emissão.
-- A aplicação deverá conferir o XML, autoridade, ambiente, valor e identidade antes da inserção.
create function oricse_fiscal_priv.verificar_evento()
returns trigger language plpgsql security definer set search_path='' as $$
declare anterior oricse_fiscal_priv.eventos;
begin
  perform 1 from oricse_fiscal_priv.intencoes i where i.id=new.intencao_id for update;
  if not found then raise exception 'Intenção fiscal inexistente' using errcode='23503'; end if;
  select * into anterior from oricse_fiscal_priv.eventos e where e.intencao_id=new.intencao_id order by e.id desc limit 1;
  if not found then
    if new.estado <> 'preparada' then raise exception 'Preparação obrigatória' using errcode='23514'; end if;
  elsif not ((anterior.estado='preparada' and new.estado='enviando')
      or (anterior.estado='enviando' and new.estado in ('conferencia','autorizada','rejeitada'))
      or (anterior.estado='conferencia' and new.estado in ('autorizada','rejeitada'))
      or (anterior.estado='autorizada' and new.estado='cancelada')) then
    raise exception 'Transição fiscal inválida; conferir antes de reenviar' using errcode='23514';
  end if;
  if new.estado='cancelada' and (new.numero is distinct from anterior.numero or new.chave_sha256 is distinct from anterior.chave_sha256) then
    raise exception 'Cancelamento não corresponde à nota' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function oricse_fiscal_priv.verificar_evento() from public, anon, authenticated, service_role;
create trigger eventos_ordenados before insert on oricse_fiscal_priv.eventos for each row execute function oricse_fiscal_priv.verificar_evento();

-- Revalida sessão, vínculo nominal, clínica ativa, plano/contrato e aceite revogável a cada leitura.
create function oricse_fiscal_priv.pode_consultar(p_clinica uuid)
returns boolean language sql stable security definer set search_path='' as $$
select coalesce(
  (select auth.uid()) is not null
  and coalesce(auth.jwt()->>'is_anonymous','false') <> 'true'
  and exists(select 1 from auth.sessions s where s.id::text=auth.jwt()->>'session_id' and s.user_id=(select auth.uid()) and (s.not_after is null or s.not_after>now()))
  and p_clinica is not null
  and public.oricse_clinica_ativa_obter()=p_clinica
  and public.oricse_acesso_administrativo_liberado(p_clinica)
  and (public.oricse_usuario_pode_permissao(p_clinica,'caixa.financeiro.visualizar') or public.oricse_usuario_pode_permissao(p_clinica,'caixa.financeiro.gerenciar'))
  and exists(
    select 1 from oricse_fiscal_priv.pilotos p
    join oricse_fiscal_priv.membros m on m.clinica_id=p.clinica_id and m.usuario_id=(select auth.uid()) and m.revogado_em is null and m.concedido_em<=now()
    join public.clinicas c on c.id=p.clinica_id and c.slug='vetericio' and c.status='ativa' and c.excluido_em is null
    join public.oricse_contratacoes ct on ct.id=p.contratacao_id and ct.clinica_criada_id=c.id and ct.status='ativada' and ct.excluido_em is null
    join public.clinica_usuarios cu on cu.clinica_id=c.id and cu.user_id=m.usuario_id and cu.ativo
    join public.app_users ap on ap.user_id=p.aprovado_por and ap.role='admin'
    where p.clinica_id=p_clinica and p.revogado_em is null and p.aprovado_em<=now() and p.expira_em>now()
  ),false);
$$;
revoke all on function oricse_fiscal_priv.pode_consultar(uuid) from public, anon, authenticated, service_role;
grant execute on function oricse_fiscal_priv.pode_consultar(uuid) to authenticated;

-- Interface de consulta mínima. Não retorna chaves, documentos, aprovações, usuários ou identificadores privados.
create function oricse_fiscal_priv.resumo(p_clinica uuid,p_mes date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
  if not oricse_fiscal_priv.pode_consultar(p_clinica) then raise exception 'Acesso fiscal indisponível' using errcode='42501'; end if;
  if p_mes is null or p_mes<>date_trunc('month',p_mes)::date or p_mes < date '2020-01-01' or p_mes>date_trunc('month',current_date)::date then raise exception 'Mês inválido' using errcode='22023'; end if;
  with dados as (
    select i.id,i.competencia,i.valor_centavos,coalesce(e.estado,'preparada') estado,e.numero,e.leiaute
    from oricse_fiscal_priv.intencoes i
    left join lateral (select v.estado,v.numero,v.leiaute from oricse_fiscal_priv.eventos v where v.intencao_id=i.id order by v.id desc limit 1) e on true
    where i.clinica_id=p_clinica and i.ambiente=2 and i.competencia>=p_mes and i.competencia<p_mes+interval '1 month'
  )
  select jsonb_build_object('ambiente',2,'mes',to_char(p_mes,'YYYY-MM'),'cobertura','somente_testes_registrados',
    'quantidade',count(*),
    'pendencias',count(*) filter(where estado in ('preparada','enviando','conferencia')),
    'totalOriginalCentavos',case when count(*)>0 then sum(valor_centavos) else null end,
    'totalConfirmadoCentavos',case when count(*)>0 and count(*) filter(where estado in ('preparada','enviando','conferencia'))=0 then coalesce(sum(valor_centavos) filter(where estado='autorizada'),0) else null end,
    'notas',coalesce(jsonb_agg(jsonb_build_object('competencia',competencia,'valorCentavos',valor_centavos,'estado',estado,'numero',numero,'leiaute',leiaute) order by competencia desc,id),'[]'::jsonb))
  into r from dados;
  return r;
end $$;
revoke all on function oricse_fiscal_priv.resumo(uuid,date) from public, anon, authenticated, service_role;
grant execute on function oricse_fiscal_priv.resumo(uuid,date) to authenticated;

create function public.oricse_fiscal_piloto_disponivel(p_clinica uuid)
returns boolean language sql stable security invoker set search_path='' as $$ select oricse_fiscal_priv.pode_consultar(p_clinica) $$;
create function public.oricse_fiscal_piloto_resumo(p_clinica uuid,p_mes date)
returns jsonb language sql stable security invoker set search_path='' as $$ select oricse_fiscal_priv.resumo(p_clinica,p_mes) $$;
revoke all on function public.oricse_fiscal_piloto_disponivel(uuid),public.oricse_fiscal_piloto_resumo(uuid,date) from public, anon, authenticated, service_role;
grant execute on function public.oricse_fiscal_piloto_disponivel(uuid),public.oricse_fiscal_piloto_resumo(uuid,date) to authenticated;
-- Recepção somente de evidência já cancelada na homologação. Não contém código para emitir nota.
-- O receptor HTTPS deverá validar HMAC, escopo e os hashes calculados pelo emissor local.
create function oricse_fiscal_priv.importar_teste_cancelado(p_clinica uuid,p_ref text,p_mes date,p_numero text,p_leiaute text,p_chave_sha text,p_xml_sha text,p_evento_sha text)
returns boolean language plpgsql security definer set search_path='' as $$
declare existente oricse_fiscal_priv.intencoes;
declare autorizacao oricse_fiscal_priv.eventos;
declare cancelamento oricse_fiscal_priv.eventos;
declare nova uuid;
begin
  if p_clinica is null or p_ref is null or p_ref !~ '^fixture:[a-z0-9-]{1,80}$' or p_mes is null or p_mes < date '2020-01-01' or p_mes>current_date
   or p_numero is null or p_numero !~ '^[0-9]{1,20}$' or p_leiaute is distinct from '1.02'
   or p_chave_sha is null or p_chave_sha !~ '^[0-9a-f]{64}$' or p_xml_sha is null or p_xml_sha !~ '^[0-9a-f]{64}$'
   or p_evento_sha is null or p_evento_sha !~ '^[0-9a-f]{64}$' or p_xml_sha=p_evento_sha then
    raise exception 'Evidência fiscal inválida' using errcode='22023';
  end if;
  -- Lock único por piloto: serializa recebimento e revogação da autorização da clínica.
  perform 1 from oricse_fiscal_priv.pilotos p
  join public.clinicas c on c.id=p.clinica_id and c.slug='vetericio' and c.status='ativa' and c.excluido_em is null
  join public.oricse_contratacoes ct on ct.id=p.contratacao_id and ct.clinica_criada_id=c.id and ct.status='ativada' and ct.excluido_em is null
  join public.app_users ap on ap.user_id=p.aprovado_por and ap.role='admin'
  where p.clinica_id=p_clinica and p.revogado_em is null and p.aprovado_em<=now() and p.expira_em>now()
    and public.oricse_acesso_administrativo_liberado(p_clinica)
    and exists(select 1 from oricse_fiscal_priv.membros m join public.clinica_usuarios cu on cu.clinica_id=m.clinica_id and cu.user_id=m.usuario_id and cu.ativo
      where m.clinica_id=p_clinica and m.revogado_em is null and m.concedido_em<=now())
  for update of p;
  if not found then raise exception 'Piloto não autorizado' using errcode='42501';end if;
  select * into existente from oricse_fiscal_priv.intencoes i where i.clinica_id=p_clinica and i.origem_ref=p_ref and i.modelo='NFSE' and i.ambiente=2;
  if found then
    select * into autorizacao from oricse_fiscal_priv.eventos e where e.intencao_id=existente.id and e.estado='autorizada';
    select * into cancelamento from oricse_fiscal_priv.eventos e where e.intencao_id=existente.id and e.estado='cancelada';
    if existente.competencia=p_mes and existente.valor_centavos=100
      and autorizacao.fonte='importacao_homologacao' and autorizacao.numero=p_numero and autorizacao.leiaute=p_leiaute and autorizacao.chave_sha256=p_chave_sha and autorizacao.documento_sha256=p_xml_sha
      and cancelamento.fonte='importacao_homologacao' and cancelamento.numero=p_numero and cancelamento.leiaute=p_leiaute and cancelamento.chave_sha256=p_chave_sha and cancelamento.documento_sha256=p_evento_sha then return false; end if;
    raise exception 'Evidências conflitantes; revisão necessária' using errcode='23505';
  end if;
  insert into oricse_fiscal_priv.intencoes(clinica_id,origem_ref,competencia,valor_centavos) values(p_clinica,p_ref,p_mes,100) returning id into nova;
  -- Histórico reconstruído de um teste já concluído, com fonte de importação explícita.
  insert into oricse_fiscal_priv.eventos(intencao_id,estado,fonte) values(nova,'preparada','importacao_homologacao');
  insert into oricse_fiscal_priv.eventos(intencao_id,estado,fonte) values(nova,'enviando','importacao_homologacao');
  insert into oricse_fiscal_priv.eventos(intencao_id,estado,fonte,numero,leiaute,chave_sha256,documento_sha256) values(nova,'autorizada','importacao_homologacao',p_numero,p_leiaute,p_chave_sha,p_xml_sha);
  insert into oricse_fiscal_priv.eventos(intencao_id,estado,fonte,numero,leiaute,chave_sha256,documento_sha256) values(nova,'cancelada','importacao_homologacao',p_numero,p_leiaute,p_chave_sha,p_evento_sha);
  return true;
end $$;
revoke all on function oricse_fiscal_priv.importar_teste_cancelado(uuid,text,date,text,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function oricse_fiscal_priv.importar_teste_cancelado(uuid,text,date,text,text,text,text,text) to service_role;
create function public.oricse_fiscal_piloto_importar_cancelada(p_clinica uuid,p_ref text,p_mes date,p_numero text,p_leiaute text,p_chave_sha text,p_xml_sha text,p_evento_sha text)
returns boolean language sql volatile security invoker set search_path='' as $$
select oricse_fiscal_priv.importar_teste_cancelado(p_clinica,p_ref,p_mes,p_numero,p_leiaute,p_chave_sha,p_xml_sha,p_evento_sha)
$$;
revoke all on function public.oricse_fiscal_piloto_importar_cancelada(uuid,text,date,text,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.oricse_fiscal_piloto_importar_cancelada(uuid,text,date,text,text,text,text,text) to service_role;
commit;
