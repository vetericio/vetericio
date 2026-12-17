begin;
create schema metricas_calculadoras;
revoke all on schema metricas_calculadoras from public, anon, authenticated, service_role;

-- Aggregate counts have no visitor, IP, timestamp per opening or clinic.
create table metricas_calculadoras.diario (
  dia date not null,
  pagina text not null check (pagina in ('vitrine','fluidos','transfusao','norepinefrina')),
  aberturas bigint not null default 1 check (aberturas > 0),
  primary key(dia,pagina)
);
create table metricas_calculadoras.navegadores (
  id uuid primary key default gen_random_uuid(),
  aceito_em timestamptz not null,
  expira_em timestamptz not null,
  check (expira_em = aceito_em + interval '720 hours')
);
create index calc_metricas_expira_idx on metricas_calculadoras.navegadores(expira_em);
create table metricas_calculadoras.aberturas (
  id uuid primary key default gen_random_uuid(),
  navegador_id uuid not null references metricas_calculadoras.navegadores(id) on delete cascade,
  abriu_em timestamptz not null,
  pagina text not null check (pagina in ('vitrine','fluidos','transfusao','norepinefrina')),
  cidade text check (char_length(cidade) <= 70),
  regiao text check (char_length(regiao) <= 4),
  pais text check (char_length(pais) = 2),
  rede inet check (
    (family(rede)=4 and masklen(rede)=24 or family(rede)=6 and masklen(rede)=48)
    and rede=network(rede)::inet
  ),
  ativo_s integer not null default 0 check (ativo_s between 0 and 7200),
  ultimo_ping timestamptz not null
);
create index calc_metricas_abriu_idx on metricas_calculadoras.aberturas(abriu_em desc);
create index calc_metricas_navegador_idx on metricas_calculadoras.aberturas(navegador_id,abriu_em desc);
create table metricas_calculadoras.acoes (
  id bigint generated always as identity primary key,
  abertura_id uuid not null references metricas_calculadoras.aberturas(id) on delete cascade,
  ocorreu_em timestamptz not null,
  acao text not null check (acao in ('calcular','limpar','conhecer')),
  unique(abertura_id,ocorreu_em)
);
alter table metricas_calculadoras.diario enable row level security;
alter table metricas_calculadoras.navegadores enable row level security;
alter table metricas_calculadoras.aberturas enable row level security;
alter table metricas_calculadoras.acoes enable row level security;
revoke all on all tables in schema metricas_calculadoras from public, anon, authenticated, service_role;

create function public.oricse_calc_registrar_acesso(
  p_acao text, p_pagina text, p_navegador uuid default null, p_abertura uuid default null,
  p_segundos integer default 0, p_cidade text default null, p_regiao text default null,
  p_pais text default null, p_rede inet default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_agora timestamptz := clock_timestamp();
  v_navegador uuid;
  v_abertura uuid;
  v_validade timestamptz;
  v_estado text := 'pendente';
begin
  if p_acao is null or p_acao not in ('abrir','aceitar','recusar','pulso','calcular','limpar','conhecer')
    or p_pagina is null or p_pagina not in ('vitrine','fluidos','transfusao','norepinefrina') then
    raise exception 'Evento inválido' using errcode='22023';
  end if;

  if p_acao='recusar' then
    delete from metricas_calculadoras.navegadores n where n.id=p_navegador;
    return jsonb_build_object('preferencia','recusada');
  end if;
  if p_acao='abrir' then
    insert into metricas_calculadoras.diario as d(dia,pagina) values ((v_agora at time zone 'America/Sao_Paulo')::date,p_pagina)
    on conflict (dia,pagina) do update set aberturas=d.aberturas+1;
  end if;

  if p_navegador is not null then
    select n.id,n.expira_em into v_navegador,v_validade from metricas_calculadoras.navegadores n
    where n.id=p_navegador and n.expira_em>v_agora for key share;
  end if;

  if p_acao='aceitar' and v_navegador is null then
    insert into metricas_calculadoras.navegadores(aceito_em,expira_em)
    values (v_agora,v_agora + interval '720 hours') returning id,expira_em into v_navegador,v_validade;
  end if;
  if v_navegador is null then return jsonb_build_object('preferencia',v_estado); end if;
  v_estado:='aceita';

  if p_acao in ('abrir','aceitar') then
    if p_abertura is not null then
      select a.id into v_abertura from metricas_calculadoras.aberturas a
      where a.id=p_abertura and a.navegador_id=v_navegador and a.pagina=p_pagina;
    end if;
    if v_abertura is null then
      insert into metricas_calculadoras.aberturas(navegador_id,abriu_em,pagina,cidade,regiao,pais,rede,ultimo_ping)
      values(v_navegador,v_agora,p_pagina,p_cidade,p_regiao,p_pais,p_rede,v_agora)
      returning id into v_abertura;
    end if;
  elsif p_acao='pulso' then
    update metricas_calculadoras.aberturas a
    set ativo_s=least(7200,a.ativo_s+least(30,greatest(0,coalesce(p_segundos,0)),
      greatest(0, floor(extract(epoch from v_agora-a.ultimo_ping))::integer))),
      ultimo_ping=v_agora
    where a.id=p_abertura and a.navegador_id=v_navegador and a.pagina=p_pagina and a.abriu_em>v_agora-interval '12 hours'
      and a.ultimo_ping<=v_agora;
  else
    -- Serialize bounded recording per page. No values, query string or application identifiers are accepted.
    perform 1 from metricas_calculadoras.aberturas a
    where a.id=p_abertura and a.navegador_id=v_navegador and a.pagina=p_pagina and a.abriu_em>v_agora-interval '12 hours' for update;
    if found and (select count(*) from metricas_calculadoras.acoes e where e.abertura_id=p_abertura)<30 then
      insert into metricas_calculadoras.acoes(abertura_id,ocorreu_em,acao) values(p_abertura,v_agora,p_acao) on conflict do nothing;
    end if;
  end if;
  return jsonb_build_object('preferencia',v_estado,'abertura',v_abertura,
    'cookie',case when p_acao='aceitar' then v_navegador end,
    'validade',case when p_acao='aceitar' then v_validade end);
end; $$;

create function public.oricse_calc_ler_acessos(p_dias integer default 7)
returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_desde date; v_detalhes timestamptz;
begin
  if p_dias is null or p_dias not in (1,7,30) then raise exception 'Período inválido' using errcode='22023'; end if;
  v_desde:=(now() at time zone 'America/Sao_Paulo')::date - (p_dias-1);
  v_detalhes:=greatest(
    v_desde::timestamp at time zone 'America/Sao_Paulo',
    now()-interval '720 hours'
  );
  return jsonb_build_object(
    'desde',v_desde,'atualizado',now(),
    'desdeTotal',(select min(d.dia) from metricas_calculadoras.diario d),
    'total',(select coalesce(sum(d.aberturas),0) from metricas_calculadoras.diario d where d.dia>=v_desde),
    'paginas',(select coalesce(jsonb_object_agg(s.pagina,s.total),'{}'::jsonb) from
      (select d.pagina,sum(d.aberturas) total from metricas_calculadoras.diario d where d.dia>=v_desde group by d.pagina) s),
    'navegadores',(select count(distinct a.navegador_id) from metricas_calculadoras.aberturas a where a.abriu_em>=v_detalhes),
    'retornos',(select count(*) from (
      select a.navegador_id from metricas_calculadoras.aberturas a where a.abriu_em>=v_detalhes group by a.navegador_id having count(*)>1) r),
    'tempoMedio',(select coalesce(round(avg(a.ativo_s) filter(where a.ativo_s>0)),0) from metricas_calculadoras.aberturas a where a.abriu_em>=v_detalhes),
    'lista',(select coalesce(jsonb_agg(to_jsonb(t) order by t.abriu_em desc,t.id),'[]'::jsonb) from (
      select a.id,a.abriu_em,a.pagina,a.cidade,a.regiao,a.pais,a.rede::text rede,a.ativo_s,
        (select count(*) from metricas_calculadoras.aberturas b where b.navegador_id=a.navegador_id and b.abriu_em>=v_detalhes) aberturas_navegador,
        (select coalesce(jsonb_agg(jsonb_build_object('em',e.ocorreu_em,'acao',e.acao) order by e.ocorreu_em),'[]'::jsonb)
           from metricas_calculadoras.acoes e where e.abertura_id=a.id) acoes
      from metricas_calculadoras.aberturas a where a.abriu_em>=v_detalhes order by a.abriu_em desc,a.id limit 100
    ) t)
  );
end; $$;
revoke all on function public.oricse_calc_registrar_acesso(text,text,uuid,uuid,integer,text,text,text,inet)
  from public, anon, authenticated, service_role;
grant execute on function public.oricse_calc_registrar_acesso(text,text,uuid,uuid,integer,text,text,text,inet) to service_role;
revoke all on function public.oricse_calc_ler_acessos(integer) from public, anon, authenticated, service_role;
grant execute on function public.oricse_calc_ler_acessos(integer) to service_role;

-- This project already provisions pg_cron. Hourly purge leaves no event-level history
-- older than the 30-day browser consent window (up to one hour for cleanup).
select cron.schedule('oricse_calc_purgar_consentimentos','17 * * * *',
  $job$delete from metricas_calculadoras.navegadores where expira_em <= now()$job$);
commit;
