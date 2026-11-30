-- A medição guarda apenas contagens agregadas. Nenhum IP, identificador de
-- visitante, cookie, URL, caminho privado ou valor bruto de referência é salvo.
create schema if not exists private;

create table private.oricse_visualizacoes_site_hora (
  hora timestamptz not null,
  fonte text not null check (fonte in (
    'Sem origem identificada','Google','Bing','Instagram','Facebook','WhatsApp',
    'E-mail','LinkedIn','TikTok','YouTube','Campanha (outras)','Outros sites'
  )),
  cidade text not null check (char_length(cidade) between 1 and 90),
  primeira_em timestamptz not null,
  total bigint not null check (total > 0),
  primary key (hora, fonte, cidade)
);

alter table private.oricse_visualizacoes_site_hora enable row level security;
revoke all on table private.oricse_visualizacoes_site_hora from public, anon, authenticated;

create function public.oricse_registrar_visualizacao_site(p_fonte text, p_cidade text)
returns void language sql security definer set search_path = '' as $$
  insert into private.oricse_visualizacoes_site_hora as v (hora, fonte, cidade, primeira_em, total)
    values (date_trunc('hour', statement_timestamp(), 'UTC'), p_fonte, p_cidade, statement_timestamp(), 1)
    on conflict (hora, fonte, cidade) do update set total = v.total + 1,
      primeira_em = least(v.primeira_em, excluded.primeira_em);
$$;

create function public.oricse_relatorio_visualizacoes_site(
  p_intervalo text default 'dia', p_deslocamento integer default 0, p_data date default null
)
returns jsonb language sql stable security definer set search_path = '' as $$
  with config as (
    select statement_timestamp() as agora,
      statement_timestamp() at time zone 'America/Sao_Paulo' as local,
      greatest(0, least(p_deslocamento, 2000)) as saltar
  ), base as materialized (
    select hora at time zone 'America/Sao_Paulo' as local, fonte, cidade, primeira_em, total
    from private.oricse_visualizacoes_site_hora
    where hora <= statement_timestamp()
  ), resumo as (
    select min(primeira_em) as inicio, coalesce(sum(total),0) as total,
      coalesce(sum(total) filter (where b.local >= date_trunc('month', c.local)),0) as mes,
      coalesce(sum(total) filter (where b.local >= date_trunc('week', c.local)),0) as semana,
      coalesce(sum(total) filter (where b.local >= date_trunc('day', c.local)),0) as hoje,
      coalesce(sum(total) filter (where b.local >= date_trunc('hour', c.local)),0) as hora
    from base b cross join config c
  ), metadados as (
    select c.*, r.*, (r.inicio at time zone 'America/Sao_Paulo')::date as primeiro_dia,
      c.local::date as hoje_local,
      least(coalesce(p_data,c.local::date),c.local::date) as data_escolhida
    from config c cross join resumo r
  ), dias_com_movimento as (
    select local::date as dia, sum(total) as total from base group by 1
  ), dias_completos as (
    select d::date as dia, coalesce(s.total,0) as total
    from metadados m
    cross join lateral generate_series(m.primeiro_dia + 1, m.hoje_local - 1, interval '1 day') d
    left join dias_com_movimento s on s.dia = d::date
  ), melhor as (
    select dia, total, count(*) over(partition by total) as empates
    from dias_completos order by total desc, dia limit 1
  ), pior as (
    select dia, total, count(*) over(partition by total) as empates
    from dias_completos order by total asc, dia limit 1
  ), intervalo as (
    select case p_intervalo when 'mes' then 'month' when 'semana' then 'week' when 'hora' then 'hour' else 'day' end as unidade,
      case p_intervalo when 'mes' then interval '1 month' when 'semana' then interval '1 week'
        when 'hora' then interval '1 hour' else interval '1 day' end as passo
  ), serie_limites as (
    select i.*, m.*,
      case when i.unidade = 'hour' then greatest(date_trunc('hour',m.inicio at time zone 'America/Sao_Paulo'),m.data_escolhida::timestamp)
        else date_trunc(i.unidade,m.inicio at time zone 'America/Sao_Paulo') end as primeiro,
      case when i.unidade = 'hour' then least(date_trunc('hour',m.local),m.data_escolhida::timestamp + interval '23 hours')
        else date_trunc(i.unidade,m.local)-m.saltar*i.passo end as ultimo
    from intervalo i cross join metadados m
  ), medidas_serie as (
    select date_trunc(l.unidade,b.local) as periodo, sum(b.total) as total
    from base b cross join serie_limites l
    where b.local >= case when l.unidade = 'hour' then l.primeiro else greatest(l.primeiro,l.ultimo-14*l.passo) end
      and b.local < l.ultimo + l.passo
    group by 1
  ), serie as (
    select d as periodo, coalesce(s.total,0) as total
    from serie_limites l
    cross join lateral generate_series(l.ultimo,
      case when l.unidade = 'hour' then l.primeiro else greatest(l.primeiro,l.ultimo-14*l.passo) end,
      -l.passo) d
    left join medidas_serie s on s.periodo = d
    -- GREATEST ignora NULL. Não produzir zeros antes da primeira observação.
    where l.inicio is not null
  ), origens as (
    select fonte as nome, sum(total) as total from base group by fonte
  ), cidades as (
    select cidade as nome, sum(total) as total from base group by cidade order by total desc,nome limit 30
  )
  select jsonb_build_object(
    'inicio',l.inicio,'atualizado',l.agora,'dataRelatorio',l.data_escolhida,
    'total',l.total,'mes',l.mes,'semana',l.semana,'hoje',l.hoje,'hora',l.hora,
    'melhorDia',(select jsonb_build_object('periodo',dia,'total',total,'empates',empates) from melhor),
    'piorDia',(select jsonb_build_object('periodo',dia,'total',total,'empates',empates) from pior),
    'origem',coalesce((select jsonb_agg(jsonb_build_object('nome',nome,'total',total) order by total desc,nome) from origens),'[]'::jsonb),
    'cidades',coalesce((select jsonb_agg(jsonb_build_object('nome',nome,'total',total) order by total desc,nome) from cidades),'[]'::jsonb),
    'serie',coalesce((select jsonb_agg(jsonb_build_object('periodo',periodo,'total',total) order by periodo desc) from serie),'[]'::jsonb),
    'temAnteriores',coalesce(l.unidade <> 'hour' and l.ultimo-14*l.passo > l.primeiro,false)
  ) from serie_limites l;
$$;

revoke all on function public.oricse_registrar_visualizacao_site(text, text) from public, anon, authenticated;
revoke all on function public.oricse_relatorio_visualizacoes_site(text,integer,date) from public, anon, authenticated;
grant execute on function public.oricse_registrar_visualizacao_site(text,text) to service_role;
grant execute on function public.oricse_relatorio_visualizacoes_site(text,integer,date) to service_role;
