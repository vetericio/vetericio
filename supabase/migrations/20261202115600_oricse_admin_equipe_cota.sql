-- Admin Geral: grava cadastro e vínculo juntos, sob a mesma trava da tela do RT.
-- Não estende o gatilho da promoção a outros fluxos legados.
create function public.oricse_admin_equipe_gravar(
  p_clinica uuid, p_ator uuid, p_usuario uuid,
  p_papel text, p_ativo boolean, p_cadastro jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_papel text;
  v_ativo boolean;
  v_ja_ativo boolean;
  v_tem_vinculo boolean;
  v_cota jsonb;
  v_limite integer;
begin
  if not exists(select 1 from public.app_users where user_id=p_ator and role='admin') then
    raise exception 'Apenas o Admin da plataforma pode gerenciar estes acessos.' using errcode='42501';
  end if;
  perform 1 from public.clinicas where id=p_clinica and excluido_em is null and status<>'cancelada' for update;
  if not found then raise exception 'Clínica não encontrada ou indisponível.' using errcode='23503'; end if;

  -- Um mesmo usuário existente não pode ser ativado simultaneamente em duas clínicas.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('oricse-admin-equipe:' || p_usuario::text,0));
  select papel, ativo into v_papel,v_ja_ativo from public.clinica_usuarios
  where clinica_id=p_clinica and user_id=p_usuario for update;
  v_tem_vinculo := found;
  if not v_tem_vinculo and p_cadastro is null then
    raise exception 'Vínculo não encontrado.' using errcode='23503';
  end if;
  if p_papel is not null and p_papel not in ('rt','veterinario','auxiliar_estagiario','recepcao') then
    raise exception 'Cargo inválido.' using errcode='22023';
  end if;
  v_papel := coalesce(p_papel,v_papel);
  v_ativo := coalesce(p_ativo,v_ja_ativo);
  if v_ativo is null or v_papel is null then
    raise exception 'Dados do vínculo inválidos.' using errcode='22023';
  end if;

  if v_ativo and v_ja_ativo is distinct from true then
    if exists(select 1 from public.clinica_usuarios where user_id=p_usuario and clinica_id<>p_clinica and ativo) then
      raise exception 'Esta conta já está vinculada a outra clínica.' using errcode='23505';
    end if;
    v_cota := public.oricse_cota_perfis_clinica(p_clinica);
    v_limite := (v_cota->>'limite')::integer;
    if (v_cota->>'ilimitado')::boolean is distinct from true and (v_limite is null or v_limite<1 or (
      select count(*) from public.clinica_usuarios where clinica_id=p_clinica and ativo
    ) >= v_limite) then
      raise exception 'O limite de perfis do plano foi atingido.' using errcode='23514';
    end if;
  end if;

  if p_cadastro is not null then
    insert into public.app_users(user_id, username, role, email)
    values(p_usuario,p_cadastro->>'username','user',p_cadastro->>'email')
    on conflict(user_id) do update set username=excluded.username,email=excluded.email;

    insert into public.oricse_pessoas(user_id,nome_completo,crmv,crmv_uf,cpf,mapa,telefone,endereco,updated_at)
    values(p_usuario,p_cadastro->>'nome_completo',p_cadastro->>'crmv',p_cadastro->>'crmv_uf',
      p_cadastro->>'cpf',p_cadastro->>'mapa',p_cadastro->>'telefone',p_cadastro->>'endereco',now())
    on conflict(user_id) do update set nome_completo=excluded.nome_completo,crmv=excluded.crmv,
      crmv_uf=excluded.crmv_uf,cpf=excluded.cpf,mapa=excluded.mapa,telefone=excluded.telefone,
      endereco=excluded.endereco,updated_at=excluded.updated_at;
  end if;

  if v_tem_vinculo then
    update public.clinica_usuarios set papel=v_papel,ativo=v_ativo
    where clinica_id=p_clinica and user_id=p_usuario;
  else
    insert into public.clinica_usuarios(clinica_id,user_id,papel,ativo) values(p_clinica,p_usuario,v_papel,v_ativo);
  end if;
end;
$$;
revoke all on function public.oricse_admin_equipe_gravar(uuid,uuid,uuid,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.oricse_admin_equipe_gravar(uuid,uuid,uuid,text,boolean,jsonb) to service_role;
