-- A baixa e a comanda são confirmadas na mesma transação. O histórico anterior
-- fica intacto. Só linhas movimentadas por esta integração podem gerar devolução.
create schema if not exists private;

create table private.oricse_estoque_itens_comanda (
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  origem text not null check (origem in ('comanda','portal')),
  comanda_id text not null,
  linha_id text not null,
  produto_id uuid not null,
  quantidade numeric(12,3) not null check (quantidade > 0),
  primary key (clinica_id, origem, comanda_id, linha_id),
  foreign key (clinica_id, produto_id) references public.oricse_catalogo_itens(clinica_id,id)
);
alter table private.oricse_estoque_itens_comanda enable row level security;
revoke all on private.oricse_estoque_itens_comanda from public, anon, authenticated, service_role;

-- O consumo autorizado ocorre dentro da trigger de comanda. A movimentação
-- manual continua sujeita à permissão própria, assim como o estoque inicial.
create or replace function public.oricse_guardar_movimentacao_estoque()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (select auth.uid()) is null then return new; end if;
  if tg_op = 'INSERT' then
    if new.tipo = 'produto' and coalesce(new.estoque_atual,0) <> 0
      and not public.oricse_usuario_pode_permissao(new.clinica_id,'estoque.movimentar') then
      raise exception 'Sem permissão para definir estoque inicial.' using errcode = '42501';
    end if;
  elsif new.estoque_atual is distinct from old.estoque_atual
    and not public.oricse_usuario_pode_permissao(new.clinica_id,'estoque.movimentar')
    and not coalesce(
      new.tipo = 'produto' and (
        (current_setting('oricse.pdv_clinica',true) = new.clinica_id::text
          and new.estoque_atual < old.estoque_atual)
        or (pg_trigger_depth() > 1
          and current_setting('oricse.comanda_estoque_clinica',true) = new.clinica_id::text)
      ), false
    ) then
    raise exception 'Sem permissão para movimentar estoque.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.oricse_auditar_estoque()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  anterior numeric(15,3);
  posterior numeric(15,3);
  diferenca numeric(15,3);
  usuario uuid := (select auth.uid());
begin
  if new.tipo <> 'produto' then return new; end if;
  anterior := case when tg_op = 'INSERT' then 0 else coalesce(old.estoque_atual,0) end;
  posterior := coalesce(new.estoque_atual,0);
  diferenca := posterior-anterior;
  if diferenca = 0 then return new; end if;
  if usuario is null and pg_trigger_depth() > 1
    and current_setting('oricse.comanda_estoque_clinica',true) = new.clinica_id::text then
    usuario := nullif(current_setting('oricse.comanda_estoque_usuario',true),'')::uuid;
  end if;
  insert into public.oricse_historico_estoque
    (clinica_id,item_id,item_nome,tipo,quantidade,estoque_anterior,estoque_posterior,usuario_id)
  values
    (new.clinica_id,new.id,new.nome,case when diferenca > 0 then 'entrada' else 'saida' end,
     abs(diferenca),anterior,posterior,usuario);
  return new;
end;
$$;

create function private.oricse_linhas_estoque_comanda(p_comandas jsonb)
returns table (comanda_id text, linha_id text, catalogo_id text, tipo text, quantidade text)
language sql immutable set search_path = '' as $$
  select c->>'id', i->>'id', i->>'catalogoItemId', i->>'tipo', i->>'quantidade'
  from jsonb_array_elements(p_comandas) c
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(c->'itens') = 'array' then c->'itens' else '[]'::jsonb end
  ) i
  where i->>'tipo' = 'produto' or nullif(i->>'catalogoItemId','') is not null;
$$;

create function private.oricse_aplicar_estoque_comanda(
  p_clinica uuid, p_origem text, p_usuario uuid, p_antes jsonb, p_depois jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  mudanca record;
  movimento record;
  produto public.oricse_catalogo_itens%rowtype;
  novas jsonb := '[]'::jsonb;
  removidas jsonb := '[]'::jsonb;
  quantidade_nova numeric;
  clinica_anterior text := current_setting('oricse.comanda_estoque_clinica',true);
  usuario_anterior text := current_setting('oricse.comanda_estoque_usuario',true);
begin
  if p_antes is not distinct from p_depois then return; end if;

  for mudanca in
    select coalesce(a.comanda_id,n.comanda_id) as comanda_id,
      coalesce(a.linha_id,n.linha_id) as linha_id, n.catalogo_id, n.tipo, n.quantidade,
      r.produto_id as produto_anterior, r.quantidade as quantidade_anterior
    from private.oricse_linhas_estoque_comanda(p_antes) a
    full join private.oricse_linhas_estoque_comanda(p_depois) n
      on a.comanda_id = n.comanda_id and a.linha_id = n.linha_id
    left join private.oricse_estoque_itens_comanda r
      on r.clinica_id = p_clinica and r.origem = p_origem
      and r.comanda_id = coalesce(a.comanda_id,n.comanda_id)
      and r.linha_id = coalesce(a.linha_id,n.linha_id)
    where row(a.catalogo_id,a.tipo,a.quantidade) is distinct from row(n.catalogo_id,n.tipo,n.quantidade)
  loop
    if mudanca.produto_anterior is not null then
      removidas := removidas || jsonb_build_array(jsonb_build_object(
        'comanda_id',mudanca.comanda_id,'linha_id',mudanca.linha_id,
        'produto_id',mudanca.produto_anterior,'quantidade',mudanca.quantidade_anterior
      ));
    end if;

    -- O tipo oficial vem do catálogo. Serviços do cadastro legado podem ter
    -- referências externas ao Estoque e não geram movimentação.
    if coalesce(mudanca.catalogo_id,'') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      if mudanca.tipo = 'produto' then
        raise exception 'Selecione um produto cadastrado no Estoque.';
      end if;
      continue;
    end if;
    select * into produto from public.oricse_catalogo_itens
      where clinica_id = p_clinica and id = mudanca.catalogo_id::uuid and tipo = 'produto';
    if not found then
      if mudanca.tipo = 'produto' then
        raise exception 'Produto indisponível nesta clínica.';
      end if;
      continue;
    end if;
    if nullif(mudanca.comanda_id,'') is null or nullif(mudanca.linha_id,'') is null
      or coalesce(mudanca.quantidade,'') !~ '^[0-9]{1,5}(\.[0-9]{1,3})?$' then
      raise exception 'Revise o item e a quantidade da comanda.';
    end if;
    quantidade_nova := mudanca.quantidade::numeric;
    if quantidade_nova not between 0.001 and 10000 then
      raise exception 'Quantidade inválida para %.', produto.nome;
    end if;
    novas := novas || jsonb_build_array(jsonb_build_object(
      'comanda_id',mudanca.comanda_id,'linha_id',mudanca.linha_id,
      'produto_id',produto.id,'quantidade',quantidade_nova
    ));
  end loop;

  if novas = '[]'::jsonb and removidas = '[]'::jsonb then return; end if;
  if p_usuario is null then
    raise exception 'A movimentação da comanda precisa de um responsável.' using errcode = '42501';
  end if;
  if (select auth.uid()) is not null and not (
    coalesce(public.oricse_usuario_pode_permissao(p_clinica,'caixa.comandas'),false)
    or (p_origem = 'portal' and
      coalesce(public.oricse_usuario_pode_permissao(p_clinica,'consultorio.atendimentos'),false))
  ) then
    raise exception 'Sem permissão para movimentar os itens desta comanda.' using errcode = '42501';
  end if;

  perform set_config('oricse.comanda_estoque_clinica',p_clinica::text,true);
  perform set_config('oricse.comanda_estoque_usuario',p_usuario::text,true);
  -- Ordem fixa de bloqueio, igual à Venda Expressa. Devolução e nova baixa
  -- do mesmo produto são tratadas pelo saldo líquido dentro da transação.
  for movimento in
    select d.produto_id, sum(d.delta) as delta, bool_or(d.nova) as baixa
    from (
      select n.produto_id, -n.quantidade as delta, true as nova
      from jsonb_to_recordset(novas) n(produto_id uuid, quantidade numeric)
      union all
      select a.produto_id, a.quantidade, false
      from jsonb_to_recordset(removidas) a(produto_id uuid, quantidade numeric)
    ) d
    group by d.produto_id order by d.produto_id
  loop
    select * into produto from public.oricse_catalogo_itens
      where clinica_id = p_clinica and id = movimento.produto_id and tipo = 'produto' for update;
    if not found or (movimento.baixa and not produto.ativo) then
      raise exception 'Produto indisponível nesta clínica.';
    end if;
    if movimento.baixa and produto.estoque_atual is null then
      raise exception 'Configure o estoque de % antes de incluí-lo.', produto.nome;
    end if;
    if coalesce(produto.estoque_atual,0) + movimento.delta < 0 then
      raise exception 'Estoque insuficiente para %. Disponível: %.', produto.nome, produto.estoque_atual;
    end if;
    if movimento.delta <> 0 then
      update public.oricse_catalogo_itens
        set estoque_atual = coalesce(estoque_atual,0) + movimento.delta, updated_at = now()
        where id = produto.id and clinica_id = p_clinica;
    end if;
  end loop;
  perform set_config('oricse.comanda_estoque_clinica',coalesce(clinica_anterior,''),true);
  perform set_config('oricse.comanda_estoque_usuario',coalesce(usuario_anterior,''),true);

  delete from private.oricse_estoque_itens_comanda r
  using jsonb_to_recordset(removidas) a(comanda_id text,linha_id text)
  where r.clinica_id = p_clinica and r.origem = p_origem
    and r.comanda_id = a.comanda_id and r.linha_id = a.linha_id;
  insert into private.oricse_estoque_itens_comanda
    (clinica_id,origem,comanda_id,linha_id,produto_id,quantidade)
  select p_clinica,p_origem,n.comanda_id,n.linha_id,n.produto_id,n.quantidade
  from jsonb_to_recordset(novas) n(comanda_id text,linha_id text,produto_id uuid,quantidade numeric);
end;
$$;

create function private.oricse_estoque_estado_comandas()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  antes text;
  depois text := new.dados->>'oricse-comandas-v1';
begin
  if new.chave <> 'estado_sistema' then return new; end if;
  if tg_op = 'UPDATE' then antes := old.dados->>'oricse-comandas-v1'; end if;
  if antes is distinct from depois then
    perform private.oricse_aplicar_estoque_comanda(
      new.clinica_id,'comanda',coalesce((select auth.uid()),new.atualizado_por),
      coalesce(antes::jsonb,'[]'::jsonb),coalesce(depois::jsonb,'[]'::jsonb)
    );
  end if;
  return new;
end;
$$;

create function private.oricse_estoque_comanda_portal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := '[]'::jsonb;
begin
  -- Espelhos das comandas da recepção são movimentados pelo estado da clínica.
  if new.atendimento_registro_id is null and new.orcamento_portal_id is null then return new; end if;
  if tg_op = 'UPDATE' then
    antes := jsonb_build_array(jsonb_build_object('id',old.id,'itens',old.itens));
  end if;
  perform private.oricse_aplicar_estoque_comanda(
    new.clinica_id,'portal',(select auth.uid()),antes,
    jsonb_build_array(jsonb_build_object('id',new.id,'itens',new.itens))
  );
  return new;
end;
$$;

revoke all on function private.oricse_linhas_estoque_comanda(jsonb) from public,anon,authenticated,service_role;
revoke all on function private.oricse_aplicar_estoque_comanda(uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
revoke all on function private.oricse_estoque_estado_comandas() from public,anon,authenticated,service_role;
revoke all on function private.oricse_estoque_comanda_portal() from public,anon,authenticated,service_role;

create trigger oricse_estoque_estado_comandas
after insert or update of dados on public.oricse_dados_modulos
for each row execute function private.oricse_estoque_estado_comandas();

create trigger oricse_estoque_comanda_portal
after insert or update of itens on public.oricse_portal_comandas
for each row execute function private.oricse_estoque_comanda_portal();

-- Mantém as verificações estritas dos chamadores do plantão e permite repetir
-- a gravação já aplicada após uma resposta perdida, sem repetir a baixa.
create or replace function public.oricse_alterar_estado_atomicamente(
  p_clinica uuid, p_autor uuid, p_alteracoes jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  anterior jsonb;
  proximo jsonb;
  item jsonb;
  chave_item text;
begin
  insert into public.oricse_dados_modulos(clinica_id,chave,dados,atualizado_por,atualizado_em)
    values (p_clinica,'estado_sistema','{}'::jsonb,p_autor,now())
    on conflict (clinica_id,chave) do nothing;
  select dados into strict anterior from public.oricse_dados_modulos
    where clinica_id = p_clinica and chave = 'estado_sistema' for update;
  proximo := anterior;
  for item in select value from jsonb_array_elements(p_alteracoes) loop
    chave_item := item->>'chave';
    if (anterior->>chave_item) is distinct from (item->>'esperado')
      and (not (item ? 'valor') or (anterior->>chave_item) is distinct from (item->>'valor')) then
      raise exception 'Outros usuários alteraram dados. Atualize a tela e revise antes de salvar.'
        using errcode = '40001';
    end if;
    if not (item ? 'valor') then continue; end if;
    if item->>'valor' is null then
      proximo := proximo - chave_item;
    else
      proximo := jsonb_set(proximo,array[chave_item],item->'valor',true);
    end if;
  end loop;
  if anterior is distinct from proximo then
    update public.oricse_dados_modulos
      set dados = proximo, atualizado_por = p_autor, atualizado_em = now()
      where clinica_id = p_clinica and chave = 'estado_sistema';
  end if;
  return true;
end;
$$;

-- Quantidades fracionadas no atendimento seguem as regras do produto do Estoque.
create or replace function public.oricse_finalizar_atendimento(
  p_clinica uuid,p_animal uuid,p_agendamento uuid,p_registro uuid,p_data date,p_detalhe text,p_dados jsonb,
  p_peso numeric,p_itens jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a public.oricse_agendamentos_online; pet public.oricse_animais; c public.oricse_portal_comandas;
  p public.oricse_pagamentos; valor numeric; pago numeric:=0; pagamentos_anteriores jsonb:='[]';
  descricao text; numero_comanda bigint; id_comanda uuid; nome_autor text; crmv_autor text;
begin
  if (select auth.uid()) is null or not coalesce(public.oricse_usuario_pode_permissao(p_clinica,'consultorio.atendimentos'),false)
    or not exists(select 1 from public.clinicas where id=p_clinica and status='ativa' and excluido_em is null) then
    raise exception 'Sem acesso para concluir o atendimento.' using errcode='42501';
  end if;
  select * into pet from public.oricse_animais where clinica_id=p_clinica and id=p_animal;
  if not found then raise exception 'Animal não encontrado nesta clínica.'; end if;
  if p_agendamento is not null then
    select * into a from public.oricse_agendamentos_online where id=p_agendamento and clinica_id=p_clinica
      and animal_id=pet.id and tutor_id=pet.tutor_id and estado='confirmado' for update;
    if not found then raise exception 'O agendamento foi cancelado ou pertence a outra ficha.'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('oricse-atendimento:'||p_clinica::text,0));
  select * into c from public.oricse_portal_comandas where clinica_id=p_clinica and animal_id=p_animal
    and (atendimento_registro_id=p_registro or agendamento_id=p_agendamento);
  if found then return jsonb_build_object('comandaId',c.id,'numero',c.numero,'saldo',c.saldo); end if;
  if p_registro is null or p_data is null or length(btrim(coalesce(p_detalhe,'')))=0 or length(p_detalhe)>200000
    or jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 100
    or coalesce(p_peso,0)<0 or coalesce(p_peso,0)>10000 then raise exception 'Revise os dados do atendimento.'; end if;
  if exists(select 1 from jsonb_array_elements(p_itens) i where
    coalesce(i->>'descricao','')='' or coalesce((i->>'quantidade')::numeric,0) not between 0.001 and 10000
    or (i->>'quantidade')::numeric <> round((i->>'quantidade')::numeric,3)
    or (i->>'tipo' is distinct from 'produto' and (i->>'quantidade')::numeric <> trunc((i->>'quantidade')::numeric))
    or coalesce((i->>'valorUnitario')::numeric,-1) not between 0 and 1000000) then raise exception 'Revise os itens da comanda.'; end if;
  select sum(round((i->>'quantidade')::numeric*(i->>'valorUnitario')::numeric,2))
    into valor from jsonb_array_elements(p_itens) i;
  if a.pagamento_id is not null and a.pagamento_confirmado_em is not null then
    select * into p from public.oricse_pagamentos where id=a.pagamento_id and clinica_id=p_clinica and status='aprovado';
    if found then
      select greatest(0,p.bruto_centavos-coalesce(sum(e.valor_centavos) filter(where e.status='confirmado'),0))::numeric/100,
        coalesce(max(l.forma_pagamento),'Online') into pago,descricao
      from public.oricse_caixa_lancamentos l left join public.oricse_caixa_estornos e on e.lancamento_id=l.id
      where l.clinica_id=p_clinica and l.origem_tipo='pagamento_portal' and l.origem_id=p.id;
      if pago>0 then
        pagamentos_anteriores:=jsonb_build_array(jsonb_build_object('id',p.id,'valor',pago,'formaPagamento',descricao,
          'data',a.pagamento_confirmado_em,'registradoPor','Portal do Tutor'));
      end if;
    end if;
  end if;
  select coalesce(max(numero),0)+1 into numero_comanda from public.oricse_portal_comandas where clinica_id=p_clinica;
  select nullif(btrim(nome_completo),''),
    case when nullif(btrim(crmv),'') is not null and nullif(btrim(crmv_uf),'') is not null
      then 'CRMV-'||upper(btrim(crmv_uf))||' '||btrim(crmv) end
  into nome_autor,crmv_autor from public.oricse_pessoas where user_id=(select auth.uid());
  if nome_autor is null then
    select coalesce(nullif(username,''),email) into nome_autor from public.app_users where user_id=(select auth.uid());
  end if;
  insert into public.oricse_animal_registros_extra(id,clinica_id,animal_id,tipo,titulo,detalhe,data,dados_atendimento)
  values(p_registro,p_clinica,p_animal,'Registros clínicos','Consulta',p_detalhe,p_data,
    jsonb_build_object('consulta',p_dados,'autorId',(select auth.uid()),'autorNome',nome_autor,'autorCrmv',crmv_autor,'agendamentoId',p_agendamento));
  if p_peso is not null and p_peso is distinct from pet.peso_kg then
    insert into public.oricse_animal_pesos(clinica_id,animal_id,peso,data) values(p_clinica,p_animal,p_peso,p_data);
    update public.oricse_animais set peso_kg=p_peso where id=p_animal and clinica_id=p_clinica;
  end if;
  id_comanda:=gen_random_uuid();
  insert into public.oricse_portal_comandas(id,clinica_id,animal_id,tutor_id,numero,status,origem,
    aberta_em,finalizada_em,itens,pagamentos,total,total_pago,saldo,visivel_tutor,agendamento_id,atendimento_registro_id)
  values(id_comanda,p_clinica,pet.id,pet.tutor_id,numero_comanda,case when pago>=valor then 'Finalizada' else 'Aberta' end,
    'Consultório',now(),case when pago>=valor then now() end,p_itens,pagamentos_anteriores,valor,pago,greatest(0,valor-pago),true,p_agendamento,p_registro);
  if a.id is not null then
    update public.oricse_agendamentos_online set dados=coalesce(dados,'{}')||jsonb_build_object(
      'status_clinico','Finalizado','comanda_id',id_comanda,'registro_id',p_registro),updated_at=now() where id=a.id;
  end if;
  return jsonb_build_object('comandaId',id_comanda,'numero',numero_comanda,'saldo',greatest(0,valor-pago));
end;
$$;
