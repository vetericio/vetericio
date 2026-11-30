-- Instalar a migração não anuncia a promoção. Habilite depois de publicar/testar o checkout.
-- Rollback comercial: desabilitar novas aceitações sem extinguir benefícios já contratados.
create schema if not exists private;

create table private.oricse_promocao_2026_controle (
  principal boolean primary key default true check(principal),
  habilitada boolean not null default false,
  inicio_em timestamptz,
  check(not habilitada or inicio_em is not null)
);
insert into private.oricse_promocao_2026_controle(principal) values(true);
revoke all on private.oricse_promocao_2026_controle from public,anon,authenticated,service_role;

create table private.oricse_promocao_2026_aceites (
  contratacao_id uuid primary key references public.oricse_contratacoes(id) on delete cascade,
  plano_codigo text not null check(plano_codigo in ('solo-2026','essencial-2026','profissional-2026','master-2026')),
  aceito_em timestamptz not null check(aceito_em < timestamptz '2027-01-01 03:00:00+00'),
  perfis_inclusos_base integer not null check(perfis_inclusos_base > 0),
  perfis_extras_cobrados integer not null check(perfis_extras_cobrados >= 0),
  quantidade_usuarios integer not null check(quantidade_usuarios between 1 and 10000),
  valor_total numeric(12,2) not null check(valor_total >= 0)
);
revoke all on private.oricse_promocao_2026_aceites from public,anon,authenticated,service_role;

create function private.oricse_promocao_2026_ativa_em(p_instante timestamptz)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from private.oricse_promocao_2026_controle c
    where c.principal and c.habilitada and c.inicio_em<=p_instante
      and p_instante<timestamptz '2027-01-01 03:00:00+00')
$$;
revoke all on function private.oricse_promocao_2026_ativa_em(timestamptz) from public,anon,authenticated,service_role;

create function public.oricse_promocao_contratacao_2026()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'ativa',private.oricse_promocao_2026_ativa_em(statement_timestamp()),
    'encerra_em','2026-12-31','perfil_extra',1,'master_ilimitado',true,'portal_tutor',true,'site',true)
$$;
revoke all on function public.oricse_promocao_contratacao_2026() from public,anon,authenticated,service_role;
grant execute on function public.oricse_promocao_contratacao_2026() to anon,authenticated;

create function private.oricse_promocao_2026_confere(p public.oricse_contratacoes, a private.oricse_promocao_2026_aceites)
returns boolean language sql stable set search_path='' as $$
  select coalesce(p.id=a.contratacao_id and p.plano_codigo=a.plano_codigo
    and p.quantidade_usuarios=a.quantidade_usuarios and p.perfis_inclusos=a.perfis_inclusos_base
    and p.perfis_extras=a.perfis_extras_cobrados and p.valor_total=a.valor_total and p.ciclo<>'teste',false)
$$;
revoke all on function private.oricse_promocao_2026_confere(public.oricse_contratacoes,private.oricse_promocao_2026_aceites) from public,anon,authenticated,service_role;

create function private.oricse_promocao_2026_financeiro(p public.oricse_contratacoes)
returns boolean language sql stable set search_path='' as $$
  select coalesce(
    (p.valor_total>0 and nullif(btrim(p.pagamento_id),'') is not null and p.pagamento_aprovado_em is not null)
    or (p.valor_total=0 and p.promo_codigo is not null and p.promo_valor_original>0
      and p.promo_desconto>=p.promo_valor_original and p.promo_valor_final=0),false)
$$;
revoke all on function private.oricse_promocao_2026_financeiro(public.oricse_contratacoes) from public,anon,authenticated,service_role;

create function private.oricse_promocao_2026_plano_clinica(p_clinica_id uuid)
returns text language sql stable security definer set search_path='' as $$
  -- Não reavalia a janela comercial na renovação. É o mesmo contrato em vigor.
  select a.plano_codigo
  from public.clinicas c
  join public.oricse_assinaturas s on s.clinica_id=c.id and s.status='ativa' and s.plano_codigo=c.plano
  join public.oricse_contratacoes p on p.id=s.contratacao_id and p.clinica_criada_id=c.id
  join private.oricse_promocao_2026_aceites a on a.contratacao_id=p.id and a.plano_codigo=s.plano_codigo
  where c.id=p_clinica_id and c.status='ativa' and c.excluido_em is null
    and p.status='ativada' and p.excluido_em is null
    and private.oricse_promocao_2026_confere(p,a) and private.oricse_promocao_2026_financeiro(p)
  limit 1
$$;
revoke all on function private.oricse_promocao_2026_plano_clinica(uuid) from public,anon,authenticated,service_role;

create function private.oricse_promocao_2026_validar_ativacao()
returns trigger language plpgsql security definer set search_path='' as $$
declare a private.oricse_promocao_2026_aceites;
begin
  if new.status <> 'ativada' or old.status is not distinct from new.status then return new; end if;
  select o.* into a from private.oricse_promocao_2026_aceites o where o.contratacao_id=new.id;
  if not found then return new; end if;
  if not private.oricse_promocao_2026_confere(new,a) or not private.oricse_promocao_2026_financeiro(new)
    or not exists (
      select 1 from public.oricse_assinaturas s join public.clinicas c on c.id=s.clinica_id
      where s.contratacao_id=new.id and c.id=new.clinica_criada_id and s.plano_codigo=a.plano_codigo
        and s.status='ativa' and c.plano=a.plano_codigo and c.status='ativa'
        and c.limite_usuarios=a.perfis_inclusos_base+a.perfis_extras_cobrados
    ) then
    raise exception 'A ativação diverge do pedido promocional confirmado. Confira a assinatura e o limite-base.'
      using errcode='22023';
  end if;
  return new;
end;
$$;
revoke all on function private.oricse_promocao_2026_validar_ativacao() from public,anon,authenticated,service_role;
create trigger oricse_promocao_2026_validar_ativacao before update of status on public.oricse_contratacoes
for each row execute function private.oricse_promocao_2026_validar_ativacao();

create function private.oricse_promocao_2026_cota_perfis(p_clinica_id uuid)
returns table(ilimitado boolean, limite integer, bonus_perfis integer)
language sql stable security definer set search_path='' as $$
  select coalesce(o.plano='master-2026',false),
    case when o.plano='master-2026' then null
      else c.limite_usuarios + (o.plano is not null)::integer end,
    (o.plano is not null and o.plano<>'master-2026')::integer
  from public.clinicas c
  cross join lateral (
    select case when public.oricse_acesso_administrativo_liberado(c.id)
      then private.oricse_promocao_2026_plano_clinica(c.id) end plano
  ) o
  where c.id=p_clinica_id and c.excluido_em is null
$$;
revoke all on function private.oricse_promocao_2026_cota_perfis(uuid) from public,anon,authenticated,service_role;

create function public.oricse_cota_perfis_clinica(p_clinica_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q record;
begin
  if coalesce(auth.role(),'')<>'service_role' and (
    auth.uid() is null or not (
      public.oricse_is_platform_admin() or public.oricse_usuario_na_clinica(p_clinica_id)
    )
  ) then raise exception 'Sem permissão para consultar os perfis desta clínica.' using errcode='42501'; end if;
  select * into q from private.oricse_promocao_2026_cota_perfis(p_clinica_id);
  if not found then raise exception 'Clínica não encontrada ou indisponível.' using errcode='23503'; end if;
  return jsonb_build_object('ilimitado',q.ilimitado,'limite',q.limite,'bonus_perfis',q.bonus_perfis);
end;
$$;
revoke all on function public.oricse_cota_perfis_clinica(uuid) from public,anon,authenticated,service_role;
grant execute on function public.oricse_cota_perfis_clinica(uuid) to authenticated,service_role;

create function private.oricse_promocao_2026_validar_perfis()
returns trigger language plpgsql security definer set search_path='' as $$
declare q record; ativos integer;
begin
  if not new.ativo then return new; end if;
  if tg_op='UPDATE' and old.ativo and old.clinica_id=new.clinica_id and old.user_id=new.user_id then return new; end if;
  -- Não reintroduz limitação via gatilho para contas legadas/fora da promoção.
  if not exists (
    select 1 from public.oricse_contratacoes c join private.oricse_promocao_2026_aceites a on a.contratacao_id=c.id
    where c.clinica_criada_id=new.clinica_id and c.status='ativada' and c.excluido_em is null
  ) then return new; end if;
  perform 1 from public.clinicas c where c.id=new.clinica_id for update;
  select * into q from private.oricse_promocao_2026_cota_perfis(new.clinica_id);
  if not found then raise exception 'Clínica não encontrada ou indisponível.' using errcode='23503'; end if;
  if q.ilimitado then return new; end if;
  select count(*) into ativos from public.clinica_usuarios cu
   where cu.clinica_id=new.clinica_id and cu.ativo and cu.user_id<>new.user_id;
  if ativos>=q.limite then raise exception 'Limite de usuários ativos do plano atingido (%).',q.limite using errcode='23514'; end if;
  return new;
end;
$$;
revoke all on function private.oricse_promocao_2026_validar_perfis() from public,anon,authenticated,service_role;
create trigger oricse_promocao_2026_validar_perfis before insert or update of clinica_id,user_id,ativo on public.clinica_usuarios
for each row execute function private.oricse_promocao_2026_validar_perfis();

CREATE OR REPLACE FUNCTION public.oricse_iniciar_contratacao(p_dados jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  novo public.oricse_contratacoes;
  plano public.oricse_planos;
  v_ciclo text := lower(coalesce(p_dados->>'ciclo',''));
  v_modo text := coalesce(p_dados->>'modo_renovacao','manual');
  v_meses integer;
  v_base numeric(12,2);
  v_total_bruto numeric(12,2);
  v_total numeric(12,2);
  v_usuarios integer;
  v_inclusos integer;
  v_extras integer;
  v_extra_mensal numeric(12,2) := 14.90;
  v_promo jsonb;
  v_documento text;
  v_agora timestamptz := statement_timestamp();
  v_oferta boolean;
  v_inclusos_efetivos integer;
  v_dados jsonb;
begin
  if jsonb_typeof(p_dados) is distinct from 'object'
    or p_dados->>'aceitou_termos' is distinct from 'true'
    or p_dados->>'aceitou_privacidade' is distinct from 'true' then
    raise exception 'Revise os dados e aceite os termos e a política de privacidade.' using errcode='22023';
  end if;
  v_dados := p_dados - array['promocao_2026','perfis_ilimitados','promocao_2026_esperada','promocao_2026_total_esperado_centavos'];
  if coalesce(btrim(p_dados->>'clinica_nome'),'')='' or coalesce(btrim(p_dados->>'responsavel_nome'),'')=''
    or coalesce(btrim(p_dados->>'responsavel_email'),'')='' then
    raise exception 'Informe o nome da clínica e os dados do responsável.' using errcode='22023';
  end if;
  if v_ciclo not in ('mensal','trimestral','semestral','anual','bienal') then
    raise exception 'Ciclo de contratação inválido.' using errcode='22023';
  end if;
  if v_modo not in ('automatica_cartao','manual') then
    raise exception 'Forma de renovação inválida.' using errcode='22023';
  end if;

  select * into plano from public.oricse_planos
  where codigo=nullif(btrim(p_dados->>'plano_codigo'),'') and ativo;
  if not found then raise exception 'O plano selecionado não está disponível.' using errcode='22023'; end if;

  v_meses := case v_ciclo when 'mensal' then 1 when 'trimestral' then 3 when 'semestral' then 6 when 'anual' then 12 else 24 end;
  v_base := public.oricse_valor_brl(
    case v_ciclo
      when 'mensal' then plano.preco_mensal
      when 'trimestral' then plano.preco_trimestral
      when 'semestral' then plano.preco_semestral
      when 'anual' then plano.preco_anual
      else plano.preco_bienal
    end
  );
  if v_base <= 0 then raise exception 'O preço deste período ainda não foi configurado.' using errcode='22023'; end if;

  v_usuarios := greatest(1,least(10000,coalesce(nullif(p_dados->>'quantidade_usuarios','')::integer,1)));
  v_inclusos := greatest(1,coalesce(plano.usuarios_inclusos,1));
  v_oferta := plano.codigo in ('solo-2026','essencial-2026','profissional-2026','master-2026')
    and private.oricse_promocao_2026_ativa_em(v_agora);
  -- O navegador confirma o orçamento mostrado; não concede o benefício.
  if (v_oferta or p_dados ? 'promocao_2026_esperada')
    and p_dados->'promocao_2026_esperada' is distinct from to_jsonb(v_oferta) then
    raise exception 'As condições da promoção mudaram. Atualize a página e confira os valores.' using errcode='22023';
  end if;
  if v_oferta and plano.codigo='master-2026' and p_dados->'aceitou_fidelidade_master' is distinct from 'true'::jsonb then
    raise exception 'Confirme a fidelidade do plano Master antes de continuar.' using errcode='22023';
  end if;
  v_inclusos_efetivos := v_inclusos + case when v_oferta and plano.codigo<>'master-2026' then 1 else 0 end;
  v_extras := case when v_oferta and plano.codigo='master-2026' then 0
                   else greatest(0,v_usuarios-v_inclusos_efetivos) end;
  v_total_bruto := round(v_base + v_extras*v_extra_mensal*v_meses,2);
  v_total := v_total_bruto;
  v_documento := regexp_replace(coalesce(nullif(p_dados->>'cnpj',''),p_dados->>'responsavel_cpf',''),'\D','','g');

  if coalesce(btrim(p_dados->>'promo_codigo'),'') <> '' then
    v_promo := public.oricse_validar_codigo_promocional(p_dados->>'promo_codigo',plano.codigo,v_documento,v_total_bruto,v_ciclo,v_modo);
    if coalesce((v_promo->>'valido')::boolean,false) is not true then
      raise exception '%',coalesce(v_promo->>'mensagem','Código promocional inválido.') using errcode='22023';
    end if;
    v_total := (v_promo->>'valor_final')::numeric;
  end if;

  if v_oferta then
    if jsonb_typeof(p_dados->'promocao_2026_total_esperado_centavos') is distinct from 'number'
      or coalesce(p_dados->>'promocao_2026_total_esperado_centavos','') !~ '^[0-9]{1,12}$'
      or (p_dados->>'promocao_2026_total_esperado_centavos')::numeric is distinct from round(v_total*100) then
      raise exception 'O total da contratação mudou. Confira os valores antes de continuar.' using errcode='22023';
    end if;
    -- O JSON é somente espelho para o administrativo. O direito deriva do aceite privado.
    v_dados := v_dados || jsonb_build_object(
      'promocao_2026',true,'perfis_inclusos',v_inclusos_efetivos,'perfis_extras',v_extras,
      'perfis_ilimitados',plano.codigo='master-2026','adicional_perfis_mensal',v_extras*v_extra_mensal,
      'adicional_perfis_ciclo',v_extras*v_extra_mensal*v_meses,'valor_base',v_base,'valor_total',v_total);
    if plano.codigo='master-2026' then
      v_dados := v_dados || jsonb_build_object('aceitou_fidelidade_master',true,'fidelidade_meses',12,'fidelidade_aceita_em',v_agora);
    end if;
  end if;

  insert into public.oricse_contratacoes (
    plano_codigo,plano_nome,ciclo,status,clinica_nome,razao_social,cnpj,clinica_telefone,clinica_email,
    clinica_cep,clinica_endereco,clinica_numero,clinica_complemento,clinica_bairro,clinica_cidade,clinica_uf,
    tipo_operacao,slug_desejado,dominio,quantidade_usuarios,perfis_inclusos,perfis_extras,
    adicional_perfis_mensal,adicional_perfis_ciclo,valor_base,valor_total,valor_exibido,
    responsavel_nome,responsavel_cpf,responsavel_crmv,responsavel_crmv_uf,responsavel_email,responsavel_telefone,
    responsavel_cep,responsavel_endereco,responsavel_numero,responsavel_complemento,responsavel_bairro,
    responsavel_cidade,responsavel_uf,observacoes,aceitou_termos,aceitou_privacidade,
    promo_codigo,promo_valor_original,promo_desconto,promo_valor_final,promo_duracao,
    modo_renovacao,renovacao_automatica,dados
  ) values (
    plano.codigo,plano.nome,v_ciclo,'aguardando_pagamento',btrim(p_dados->>'clinica_nome'),
    nullif(btrim(p_dados->>'razao_social'),''),nullif(regexp_replace(coalesce(p_dados->>'cnpj',''),'\D','','g'),''),
    nullif(btrim(p_dados->>'clinica_telefone'),''),nullif(btrim(p_dados->>'clinica_email'),''),nullif(btrim(p_dados->>'clinica_cep'),''),
    nullif(btrim(p_dados->>'clinica_endereco'),''),nullif(btrim(p_dados->>'clinica_numero'),''),nullif(btrim(p_dados->>'clinica_complemento'),''),
    nullif(btrim(p_dados->>'clinica_bairro'),''),nullif(btrim(p_dados->>'clinica_cidade'),''),nullif(btrim(p_dados->>'clinica_uf'),''),
    nullif(btrim(p_dados->>'tipo_operacao'),''),nullif(btrim(p_dados->>'slug_desejado'),''),nullif(btrim(p_dados->>'dominio'),''),
    v_usuarios,v_inclusos,v_extras,v_extras*v_extra_mensal,v_extras*v_extra_mensal*v_meses,
    v_base,v_total,'R$ '||replace(to_char(v_total,'FM999999999990.00'),'.',','),
    btrim(p_dados->>'responsavel_nome'),nullif(regexp_replace(coalesce(p_dados->>'responsavel_cpf',''),'\D','','g'),''),
    nullif(btrim(p_dados->>'responsavel_crmv'),''),nullif(btrim(p_dados->>'responsavel_crmv_uf'),''),
    lower(btrim(p_dados->>'responsavel_email')),nullif(btrim(p_dados->>'responsavel_telefone'),''),
    nullif(btrim(p_dados->>'responsavel_cep'),''),nullif(btrim(p_dados->>'responsavel_endereco'),''),
    nullif(btrim(p_dados->>'responsavel_numero'),''),nullif(btrim(p_dados->>'responsavel_complemento'),''),
    nullif(btrim(p_dados->>'responsavel_bairro'),''),nullif(btrim(p_dados->>'responsavel_cidade'),''),
    nullif(btrim(p_dados->>'responsavel_uf'),''),nullif(btrim(p_dados->>'observacoes'),''),true,true,
    nullif(btrim(p_dados->>'promo_codigo'),''),
    case when v_promo is null then null else (v_promo->>'valor_original')::numeric end,
    case when v_promo is null then null else (v_promo->>'desconto_aplicado')::numeric end,
    case when v_promo is null then null else (v_promo->>'valor_final')::numeric end,
    case when v_promo is null then null else nullif(v_promo->>'duracao','') end,
    v_modo,v_modo='automatica_cartao',v_dados
  ) returning * into novo;

  if v_promo is not null then
    insert into public.oricse_codigo_promocional_usos(codigo_id,contratacao_id,documento_normalizado)
    select p.id,novo.id,nullif(v_documento,'')
    from public.oricse_codigos_promocionais p
    where p.codigo=upper(regexp_replace(trim(p_dados->>'promo_codigo'),'\s+','-','g'));
  end if;

  if v_oferta then
    insert into private.oricse_promocao_2026_aceites
      (contratacao_id,plano_codigo,aceito_em,perfis_inclusos_base,perfis_extras_cobrados,quantidade_usuarios,valor_total)
    values(novo.id,plano.codigo,v_agora,v_inclusos,v_extras,v_usuarios,v_total);
  end if;
  return jsonb_build_object('id',novo.id,'status',novo.status,'valor_exibido',novo.valor_exibido,'created_at',novo.created_at,
    'valor_total',novo.valor_total,'promocao_2026',v_oferta,'perfis_inclusos',v_inclusos_efetivos,'perfis_extras',v_extras);
end;
$function$;

CREATE OR REPLACE FUNCTION public.oricse_admin_preparar_clinica(p_contratacao uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pedido public.oricse_contratacoes; novo uuid; slug_base text;
  a private.oricse_promocao_2026_aceites;
  v_limite_base integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.app_users where user_id=auth.uid() and role='admin'
  ) then raise exception 'Somente administradores podem preparar clínicas' using errcode='42501'; end if;
  select * into pedido from public.oricse_contratacoes where id=p_contratacao for update;
  if not found then raise exception 'Solicitação não encontrada'; end if;
  if pedido.clinica_criada_id is not null then return pedido.clinica_criada_id; end if;
  if pedido.status not in ('pagamento_aprovado','em_analise','isento_aguardando_aprovacao') then
    raise exception 'Pagamento não confirmado ou solicitação não elegível';
  end if;
  if not ((pedido.valor_total = 0 and pedido.promo_codigo is not null
    and pedido.promo_valor_original > 0
    and pedido.promo_desconto >= pedido.promo_valor_original
    and pedido.promo_valor_final = 0) or (pedido.pagamento_aprovado_em is not null and pedido.pagamento_id is not null)) then
    raise exception 'Confirmação financeira ou isenção integral validada ausente';
  end if;
  v_limite_base := greatest(1,coalesce(pedido.quantidade_usuarios,1));
  select o.* into a from private.oricse_promocao_2026_aceites o where o.contratacao_id=pedido.id;
  if found then
    if not private.oricse_promocao_2026_confere(pedido,a) or not private.oricse_promocao_2026_financeiro(pedido) then
      raise exception 'O pedido promocional diverge do aceite original confirmado.' using errcode='22023';
    end if;
    v_limite_base := a.perfis_inclusos_base + a.perfis_extras_cobrados;
  end if;
  slug_base := lower(regexp_replace(coalesce(nullif(pedido.slug_desejado,''), 'clinica-'||left(pedido.id::text,8)), '[^a-zA-Z0-9_-]', '', 'g'));
  if slug_base='' then slug_base:='clinica-'||left(pedido.id::text,8); end if;
  if exists(select 1 from public.clinicas where slug=slug_base) then
    raise exception 'Identificador público já utilizado. Ajuste o @ antes de preparar o espaço.';
  end if;
  insert into public.clinicas(nome,slug,tipo_publico,status,plano,limite_usuarios,status_financeiro,ultimo_pagamento_em,observacoes)
  values(coalesce(nullif(pedido.dados->>'nome_publico',''),pedido.clinica_nome),slug_base,
  case when pedido.tipo_operacao='petshop' then 'pet' else 'vet' end,
  'bloqueada',CASE WHEN pedido.plano_codigo LIKE '%-2026' THEN pedido.plano_codigo ELSE pedido.plano_nome END,v_limite_base,
  'em_dia',coalesce(pedido.pagamento_aprovado_em,now()),'Criada a partir da contratação '||pedido.id::text||'. '||case when pedido.valor_total=0 then 'Isenção promocional integral aprovada. ' else '' end||'Aguardando configuração e ativação.')
  returning id into novo;
  update public.oricse_contratacoes set clinica_criada_id=novo,status='em_configuracao',updated_at=now() where id=p_contratacao;
  return novo;
end $function$;

CREATE OR REPLACE FUNCTION public.oricse_clinica_tem_funcionalidade(p_clinica_id uuid, p_codigo text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.clinicas c where c.id=p_clinica_id and c.status='ativa')
    and coalesce(
      (
        select e.permitido
        from public.oricse_clinica_funcionalidade_excecoes e
        join public.oricse_funcionalidades f on f.codigo=e.funcionalidade_codigo and f.ativo=true
        where e.clinica_id=p_clinica_id
          and e.funcionalidade_codigo=p_codigo
          and (e.expira_em is null or e.expira_em>now())
        limit 1
      ),
      case when p_codigo in ('portal_tutor.acesso','administracao.site','acao.portal_tutor.gerenciar','acao.administracao.site')
        and private.oricse_promocao_2026_plano_clinica(p_clinica_id) is not null
        and exists(select 1 from public.oricse_funcionalidades f where f.codigo=p_codigo and f.ativo)
      then true end,
      (
        select pf.permitido
        from public.clinicas c
        join public.oricse_planos p on (p.codigo=c.plano or p.nome=c.plano)
        join public.oricse_plano_funcionalidades pf on pf.plano_id=p.id and pf.funcionalidade_codigo=p_codigo
        join public.oricse_funcionalidades f on f.codigo=pf.funcionalidade_codigo and f.ativo=true
        where c.id=p_clinica_id and p.ativo=true
        limit 1
      ),
      false
    );
$function$;

CREATE OR REPLACE FUNCTION public.oricse_ajustar_limite_ao_trocar_plano()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  limite_antigo integer;
  limite_novo integer;
  usuarios_ativos integer;
  v_cota record;
  v_limite_efetivo integer;
begin
  if tg_op='INSERT' then
    if new.limite_usuarios is null then
      select p.usuarios_inclusos into limite_novo
      from public.oricse_planos p
      where p.codigo=new.plano or p.nome=new.plano
      limit 1;
      new.limite_usuarios := coalesce(limite_novo,1);
    end if;
    return new;
  end if;

  if new.plano is distinct from old.plano then
    select p.usuarios_inclusos into limite_antigo
    from public.oricse_planos p
    where p.codigo=old.plano or p.nome=old.plano
    limit 1;
    select p.usuarios_inclusos into limite_novo
    from public.oricse_planos p
    where p.codigo=new.plano or p.nome=new.plano
    limit 1;
    if old.limite_usuarios is null or old.limite_usuarios=limite_antigo then
      new.limite_usuarios := coalesce(limite_novo,new.limite_usuarios,1);
    end if;
  end if;

  if new.limite_usuarios is not null then
    v_limite_efetivo := new.limite_usuarios;
    if new.plano is not distinct from old.plano then
      select * into v_cota from private.oricse_promocao_2026_cota_perfis(old.id);
      if v_cota.ilimitado then return new; end if;
      v_limite_efetivo := v_limite_efetivo+coalesce(v_cota.bonus_perfis,0);
    end if;
    select count(*)::integer into usuarios_ativos
    from public.clinica_usuarios cu
    where cu.clinica_id=old.id and cu.ativo=true;
    if v_limite_efetivo < usuarios_ativos then
      raise exception 'O limite de usuários (%) não pode ser menor que a quantidade ativa atual (%).', v_limite_efetivo, usuarios_ativos using errcode='23514';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.oricse_configurar_site_clinica(p_slug text, p_dominio text DEFAULT NULL::text)
 RETURNS TABLE(clinica_slug text, clinica_dominio text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  minha_clinica uuid;
  slug_normalizado text := lower(trim(both '/' from coalesce(p_slug, '')));
  dominio_normalizado text := nullif(lower(trim(coalesce(p_dominio, ''))), '');
begin
  select cu.clinica_id into minha_clinica
  from public.clinica_usuarios cu
  where cu.user_id=(select auth.uid()) and cu.ativo=true
  order by cu.created_at,cu.clinica_id limit 1;

  if minha_clinica is null or not public.oricse_usuario_pode_permissao(minha_clinica,'administracao.site') then
    raise exception 'Sem permissão para configurar o site da clínica.' using errcode='42501';
  end if;

  if slug_normalizado !~ '^[a-z0-9]+([a-z0-9-]{0,61}[a-z0-9])?$' then
    raise exception 'O link público deve conter apenas letras, números e hífens.' using errcode='22023';
  end if;

  if dominio_normalizado is not null then
    dominio_normalizado := regexp_replace(dominio_normalizado, '^https?://', '');
    dominio_normalizado := split_part(dominio_normalizado, '/', 1);
    if dominio_normalizado !~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$' or dominio_normalizado ~ '\.\.' then
      raise exception 'Informe apenas o domínio, por exemplo clinica.com.br.' using errcode='22023';
    end if;
    -- Site gratuito inclui o endereço ORICSE, não concessão de domínio externo.
    -- Mantém planos/regra de domínio e domínios já utilizados fora do benefício.
    if private.oricse_promocao_2026_plano_clinica(minha_clinica) is not null
      and not exists(
        select 1 from public.clinicas c join public.oricse_planos p on p.codigo=c.plano
        where c.id=minha_clinica and (p.dominio_incluso or c.dominio=dominio_normalizado
          or coalesce(
            (select e.permitido from public.oricse_clinica_funcionalidade_excecoes e
              where e.clinica_id=c.id and e.funcionalidade_codigo='administracao.site'
                and (e.expira_em is null or e.expira_em>now())),
            (select pf.permitido from public.oricse_plano_funcionalidades pf
              where pf.plano_id=p.id and pf.funcionalidade_codigo='administracao.site'),false))
      ) then
      raise exception 'A promoção inclui o site no endereço Oricse. Domínio próprio segue as condições do plano.' using errcode='42501';
    end if;
    if exists (
      select 1 from public.clinicas c
      where c.id<>minha_clinica
        and lower(regexp_replace(coalesce(c.dominio,''),'^www\.',''))=lower(regexp_replace(dominio_normalizado,'^www\.',''))
    ) then
      raise exception 'Este domínio já está vinculado a outra clínica.' using errcode='23505';
    end if;
  end if;

  if exists (select 1 from public.clinicas c where c.id<>minha_clinica and lower(coalesce(c.slug,''))=slug_normalizado) then
    raise exception 'Este link público já está em uso.' using errcode='23505';
  end if;

  update public.clinicas
  set slug=slug_normalizado,dominio=dominio_normalizado,updated_at=now()
  where id=minha_clinica;
  return query select slug_normalizado,dominio_normalizado;
end;
$function$;
