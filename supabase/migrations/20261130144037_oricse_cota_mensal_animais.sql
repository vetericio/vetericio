-- Cota coletiva de cadastros novos no período mensal de cada plano (Brasília).
-- O mesmo ID na mesma clínica consome a cota uma única vez, mesmo na sincronização
-- entre PostgreSQL e a origem legada. Excluir/restaurar não altera o mês consumido.
-- A migração é transacional; evita lacuna entre inventário e ativação dos triggers.
set local lock_timeout='2s';
lock table public.oricse_animais, public.oricse_dados_modulos in share row exclusive mode;
create schema if not exists oricse_cota_privada;
revoke all on schema oricse_cota_privada from public, anon, authenticated, service_role;

create table oricse_cota_privada.cadastros (
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  animal_id text not null,
  registrado_em timestamptz not null,
  primary key (clinica_id, animal_id)
);
alter table oricse_cota_privada.cadastros enable row level security;
revoke all on table oricse_cota_privada.cadastros from public, anon, authenticated, service_role;
create index oricse_cota_animais_mes_idx on oricse_cota_privada.cadastros (clinica_id, registrado_em);

create function oricse_cota_privada.lista_legada(p_estado jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare lista jsonb;
begin
  lista := p_estado->'oricse-animais-v1';
  if jsonb_typeof(lista) = 'string' then
    lista := (p_estado->>'oricse-animais-v1')::jsonb;
  end if;
  if lista is null or lista = 'null'::jsonb then return '[]'::jsonb; end if;
  if jsonb_typeof(lista) <> 'array' then raise exception 'Lista de animais inválida.'; end if;
  return lista;
exception when invalid_text_representation then
  raise exception 'Lista de animais inválida.';
end;
$$;

create function oricse_cota_privada.data_historica(p_data text)
returns timestamptz language plpgsql stable set search_path='' as $$
begin
  -- Datas legadas só são usadas no inventário inicial, não nas gravações novas.
  if p_data is null or p_data !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
  then return '-infinity'::timestamptz; end if;
  return least(p_data::timestamptz,statement_timestamp());
exception when invalid_datetime_format or datetime_field_overflow then
  return '-infinity'::timestamptz;
end;
$$;

-- O catálogo clínico permanece intacto. Se faltar uma data confiável em um
-- histórico legado, reconhece-se o ID como preexistente sem cobrar este mês.
insert into oricse_cota_privada.cadastros(clinica_id,animal_id,registrado_em)
select a.clinica_id,a.id::text,least(a.created_at,statement_timestamp())
from public.oricse_animais a
on conflict do nothing;

-- Não deixe um pacote legado antigo e inválido impedir a migração de clínicas válidas.
do $$
declare modulo record; lista jsonb;
begin
  for modulo in select clinica_id,dados from public.oricse_dados_modulos where chave='estado_sistema' and dados ? 'oricse-animais-v1' loop
    begin lista := oricse_cota_privada.lista_legada(modulo.dados);
    exception when raise_exception then continue; end;
    insert into oricse_cota_privada.cadastros(clinica_id,animal_id,registrado_em)
    select modulo.clinica_id,btrim(item->>'id'),
      coalesce(min(d.instante) filter (where isfinite(d.instante)),'-infinity'::timestamptz)
    from jsonb_array_elements(lista) item
    cross join lateral (select oricse_cota_privada.data_historica(coalesce(item->>'criadoEm',item->>'created_at')) instante) d
    where jsonb_typeof(item)='object' and nullif(btrim(item->>'id'),'') is not null
    group by btrim(item->>'id')
    on conflict (clinica_id,animal_id) do update set registrado_em=least(oricse_cota_privada.cadastros.registrado_em,excluded.registrado_em)
      where isfinite(excluded.registrado_em);
  end loop;
end $$;

-- Retorna [início, próximo vencimento). Planos com cobrança antecipada de
-- vários meses continuam tendo cotas mensais, não uma cota por cobrança.
create function oricse_cota_privada.periodo(p_hoje date,p_inicio date,p_ancora integer,
  p_primeiro boolean,p_ciclo text,p_vencimento date,p_ciclos_cobrados integer)
returns daterange language plpgsql immutable set search_path='' as $$
declare
  primeira date;
  ref_mes date;
  aniversario date;
  datas date[];
  inicio_janela date;
  fim_janela date;
begin
  p_inicio:=least(p_inicio,p_hoje);
  p_ancora:=case when p_primeiro then 1 else coalesce(p_ancora,extract(day from p_inicio)::integer) end;
  primeira:=case
    when p_ciclo='mensal' and p_ciclos_cobrados=1 and p_vencimento>p_inicio then p_vencimento
    when p_primeiro then (date_trunc('month',p_inicio::timestamp)+interval '2 months')::date
    else (p_inicio+interval '1 month')::date end;
  if p_hoje<primeira then return daterange(p_inicio,primeira,'[)'); end if;

  -- O vencimento conhecido da mensal é a melhor fonte no mês a que se refere.
  -- Para os outros meses, calcule a partir da âncora original, sem herdar
  -- o encurtamento de fevereiro (31/01 -> 28/02 -> 31/03).
  datas:=array[primeira];
  for deslocamento in -2..2 loop
    ref_mes:=(date_trunc('month',p_hoje::timestamp)+make_interval(months=>deslocamento))::date;
    aniversario:=least(ref_mes+(p_ancora-1),(ref_mes+interval '1 month')::date-1);
    if p_ciclo='mensal' and p_vencimento>=ref_mes and p_vencimento<(ref_mes+interval '1 month')::date then
      aniversario:=p_vencimento;
    end if;
    if aniversario>primeira then datas:=array_append(datas,aniversario); end if;
  end loop;
  select max(d.data) filter(where d.data<=p_hoje),min(d.data) filter(where d.data>p_hoje)
    into inicio_janela,fim_janela from unnest(datas) d(data);
  return daterange(inicio_janela,fim_janela,'[)');
end;
$$;

-- Consulta única para as duas entradas: histórico do Drive e gravação.
create function oricse_cota_privada.janela_da_clinica(p_clinica uuid,p_instante timestamptz)
returns daterange language sql stable set search_path='' as $$
  select oricse_cota_privada.periodo(
    (p_instante at time zone 'America/Sao_Paulo')::date,
    coalesce(a.inicio_em,(c.created_at at time zone 'America/Sao_Paulo')::date,
      (p_instante at time zone 'America/Sao_Paulo')::date),
    a.dia_ancora,coalesce(a.dia_primeiro_permanente,false),a.ciclo,
    a.proximo_vencimento_em,a.ciclos_cobrados)
  from public.clinicas c left join public.oricse_assinaturas a on a.clinica_id=c.id
  where c.id=p_clinica;
$$;

create function oricse_cota_privada.registrar(p_clinica uuid,p_novos text[],
  p_drive jsonb default '[]'::jsonb,p_inicio_drive timestamptz default null)
returns void language plpgsql set search_path='' as $$
declare
  plano_atual text;
  capacidade integer;
  quantidade bigint;
  candidatos text[];
  instante timestamptz;
  janela daterange;
  inicio_mes timestamptz;
  fim_mes timestamptz;
begin
  if coalesce(cardinality(p_novos),0)=0 then return; end if;
  -- A mesma trava serializa SQL, JSON legado e reservas feitas para o Drive.
  -- NO KEY UPDATE é compatível com o KEY SHARE das fks da clínica.
  select c.plano into plano_atual from public.clinicas c
    where c.id=p_clinica for no key update;
  if not found then raise exception 'Clínica não encontrada para o cadastro do animal'; end if;

  instante:=clock_timestamp();
  janela:=oricse_cota_privada.janela_da_clinica(p_clinica,instante);
  inicio_mes:=lower(janela)::timestamp at time zone 'America/Sao_Paulo';
  fim_mes:=upper(janela)::timestamp at time zone 'America/Sao_Paulo';
  -- Um ajuste retroativo concomitante pode exigir dados mais antigos do Drive.
  -- Não prossegue com inventário incompleto; o cliente pode tentar de novo.
  if p_inicio_drive>inicio_mes then
    raise exception 'O período do plano mudou durante o cadastro. Tente novamente.'
      using errcode='P0001';
  end if;

  select p.limite_animais into capacidade from public.oricse_planos_limites p
    where p.plano_codigo=plano_atual or p.plano_nome=plano_atual
    order by (p.plano_codigo=plano_atual) desc limit 1;

  -- Apenas registros já persistidos no Drive, verificados pelo servidor,
  -- são usados para trazer a ocupação mensal anterior à implantação.
  -- Se um PUT tocar um animal preexistente antigo ou sem data confiável,
  -- preservamos o ID sem tratá-lo como cadastro novo.
  insert into oricse_cota_privada.cadastros(clinica_id,animal_id,registrado_em)
  select p_clinica,btrim(item->>'id'),coalesce(min(d.historico) filter(where d.historico<=instante),'-infinity'::timestamptz)
    from jsonb_array_elements(p_drive) item
    cross join lateral (select oricse_cota_privada.data_historica(item->>'criadoEm') historico) d
    where nullif(btrim(item->>'id'),'') is not null
    group by btrim(item->>'id')
    on conflict do nothing;

  select array_agg(distinct btrim(n.id)) into candidatos from unnest(p_novos) n(id)
    where nullif(btrim(n.id),'') is not null
      and not exists(select 1 from oricse_cota_privada.cadastros a
        where a.clinica_id=p_clinica and a.animal_id=btrim(n.id));
  if coalesce(cardinality(candidatos),0)=0 then return; end if;

  if capacidade is not null then
    select count(*) into quantidade from oricse_cota_privada.cadastros a
      where a.clinica_id=p_clinica and a.registrado_em>=inicio_mes and a.registrado_em<fim_mes;
    if quantidade+cardinality(candidatos)>capacidade then
      raise exception 'Limite de % novos animais por mês atingido para esta clínica. Novos cadastros ficam disponíveis no próximo período da assinatura ou com a ampliação do plano.', capacidade
        using errcode='P0001';
    end if;
  end if;

  insert into oricse_cota_privada.cadastros(clinica_id,animal_id,registrado_em)
    select p_clinica,n.id,instante from unnest(candidatos) n(id);
end;
$$;

create or replace function public.oricse_conferir_cota_animais()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and new.clinica_id is not distinct from old.clinica_id then return new; end if;
  perform oricse_cota_privada.registrar(new.clinica_id,array[new.id::text]);
  return new;
end;
$$;
revoke all on function public.oricse_conferir_cota_animais() from public, anon, authenticated;
drop trigger oricse_limite_animais_por_plano on public.oricse_animais;
-- AFTER INSERT não cobra o ramo INSERT de um UPSERT que na realidade só edita.
create trigger oricse_limite_animais_por_plano
after insert or update of clinica_id on public.oricse_animais
for each row execute function public.oricse_conferir_cota_animais();

create function oricse_cota_privada.validar_estado()
returns trigger language plpgsql security definer set search_path='' as $$
declare novos text[]; novos_json jsonb; anteriores jsonb:='[]'::jsonb;
begin
  if new.chave<>'estado_sistema' or new.dados->'oricse-animais-v1' is null then return new; end if;
  if tg_op='UPDATE' and new.clinica_id is not distinct from old.clinica_id and new.chave=old.chave then
    if new.dados->'oricse-animais-v1' is not distinct from old.dados->'oricse-animais-v1' then return new; end if;
    begin anteriores:=oricse_cota_privada.lista_legada(old.dados);
    exception when raise_exception then anteriores:='[]'::jsonb; end;
  end if;
  novos_json:=oricse_cota_privada.lista_legada(new.dados);
  select array_agg(n.id) into novos from
    (select btrim(x->>'id') id from jsonb_array_elements(novos_json) x
     except select btrim(x->>'id') id from jsonb_array_elements(anteriores) x) n;
  perform oricse_cota_privada.registrar(new.clinica_id,novos);
  return new;
end;
$$;
revoke all on function oricse_cota_privada.validar_estado() from public, anon, authenticated, service_role;
create trigger oricse_cota_animais_legados_mensal
after insert or update of dados,clinica_id,chave on public.oricse_dados_modulos
for each row execute function oricse_cota_privada.validar_estado();

-- Somente o cliente service role, após autenticação/escopo do fluxo Drive,
-- consulta o início real das clínicas afetadas, sem expor dados de assinatura.
create function public.oricse_inicio_cota_animais_drive(p_clinicas uuid[])
returns table(clinica_id uuid,inicio_em timestamptz)
language sql stable security definer set search_path='' as $$
  select distinct c.id, lower(oricse_cota_privada.janela_da_clinica(c.id,statement_timestamp()))::timestamp
    at time zone 'America/Sao_Paulo'
  from unnest(p_clinicas) entradas(id) join public.clinicas c on c.id=entradas.id;
$$;
revoke all on function public.oricse_inicio_cota_animais_drive(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.oricse_inicio_cota_animais_drive(uuid[]) to service_role;

-- Reserva os eventos antes de gravar um journal em um sistema externo.
create function public.oricse_reservar_cota_animais_drive(p_lotes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare lote jsonb;
begin
  if jsonb_typeof(p_lotes) is distinct from 'array' then raise exception 'Lote de animais inválido.'; end if;
  for lote in select value from jsonb_array_elements(p_lotes) order by value->>'clinica_id' loop
    perform oricse_cota_privada.registrar((lote->>'clinica_id')::uuid,
      array(select jsonb_array_elements_text(lote->'novos')),coalesce(lote->'existentes','[]'::jsonb),
      (lote->>'inicio_em')::timestamptz);
  end loop;
end;
$$;
revoke all on function public.oricse_reservar_cota_animais_drive(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.oricse_reservar_cota_animais_drive(jsonb) to service_role;

update public.oricse_planos_limites set limite_animais=20,atualizado_em=now() where plano_codigo='solo-2026';

comment on table public.oricse_planos_limites is
  'Cotas coletivas de novos cadastros de animais por período mensal da assinatura, no horário de Brasília. NULL = ilimitado; não restringe acesso a cadastros anteriores.';
