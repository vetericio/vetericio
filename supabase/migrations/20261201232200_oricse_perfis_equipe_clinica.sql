-- Relatório interno: contam vínculos ativos da clínica, inclusive o RT.
-- O papel global de administrador não ocupa vaga, mesmo se houver um vínculo residual.
create function public.oricse_perfis_equipe_vagas(p_clinica uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select public.oricse_cota_perfis_clinica(p_clinica) || jsonb_build_object('ativos',(
    select count(*) from public.clinica_usuarios cu
    where cu.clinica_id=p_clinica and cu.ativo and not exists(
      select 1 from public.app_users au where au.user_id=cu.user_id and au.role='admin'
    )
  ));
$$;
revoke all on function public.oricse_perfis_equipe_vagas(uuid) from public, anon, authenticated;
grant execute on function public.oricse_perfis_equipe_vagas(uuid) to service_role;

-- Exclusivamente para o servidor autenticado; nunca executável pelo navegador.
create function public.oricse_perfis_equipe_gravar(
  p_clinica uuid, p_ator uuid, p_usuario uuid, p_acao text,
  p_papel text, p_login text, p_email text, p_pessoa jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare v_global boolean; v_papel text; v_limite integer; v_ilimitado boolean; v_cota jsonb;
begin
  perform 1 from public.clinicas
  where id=p_clinica and status='ativa' and excluido_em is null for update;
  if not found then raise exception 'Clínica indisponível.' using errcode='42501'; end if;

  v_global := exists(select 1 from public.app_users where user_id=p_ator and role='admin');
  if not v_global then
    perform 1 from public.clinica_usuarios
    where user_id=p_ator and clinica_id=p_clinica and ativo and papel='rt' for update;
    if not found then raise exception 'Somente o RT desta clínica pode gerenciar os perfis.' using errcode='42501'; end if;
  end if;

  if p_acao not in ('criar','editar','excluir') or p_acao is null then
    raise exception 'Operação inválida.' using errcode='22023';
  end if;
  if p_acao <> 'excluir' and (p_papel is null or p_papel not in ('rt','veterinario','auxiliar_estagiario','recepcao')) then
    raise exception 'Cargo inválido.' using errcode='22023';
  end if;
  if p_acao='criar' then
    if not v_global and p_papel='rt' then raise exception 'Apenas o Admin da plataforma pode nomear outro RT.' using errcode='42501'; end if;
    v_cota := public.oricse_perfis_equipe_vagas(p_clinica);
    v_ilimitado := (v_cota->>'ilimitado')::boolean;
    v_limite := (v_cota->>'limite')::int;
    if v_ilimitado is distinct from true and (v_limite is null or v_limite < 1
      or coalesce((v_cota->>'ativos')::bigint,v_limite) >= v_limite) then raise exception 'O limite de perfis do plano foi atingido.' using errcode='23514'; end if;
    -- Nunca adota conta existente por @usuário. Auth cria uma conta inédita antes deste passo.
    insert into public.app_users(user_id,username,email,role) values(p_usuario,p_login,p_email,'user');
    insert into public.clinica_usuarios(clinica_id,user_id,papel,ativo) values(p_clinica,p_usuario,p_papel,true);
  else
    select papel into v_papel from public.clinica_usuarios
    where clinica_id=p_clinica and user_id=p_usuario and ativo for update;
    if not found then raise exception 'Perfil não encontrado nesta clínica.' using errcode='42501'; end if;
    if exists(select 1 from public.app_users where user_id=p_usuario and role='admin') then
      raise exception 'Conta administrativa da plataforma protegida.' using errcode='42501';
    end if;
    if p_acao='excluir' then
      if p_usuario=p_ator or (v_papel='rt' and (not v_global or not exists(
        select 1 from public.clinica_usuarios where clinica_id=p_clinica and user_id<>p_usuario and ativo and papel='rt'
      ))) then raise exception 'Este acesso de RT deve ser preservado.' using errcode='42501'; end if;
      update public.clinica_usuarios set ativo=false where clinica_id=p_clinica and user_id=p_usuario;
      return;
    end if;
    if not v_global and ((v_papel='rt' and p_usuario<>p_ator) or (v_papel is distinct from p_papel and (v_papel='rt' or p_papel='rt'))) then
      raise exception 'Mudanças de responsável técnico são feitas pelo Admin da plataforma.' using errcode='42501';
    end if;
    if v_papel='rt' and p_papel<>'rt' and not exists(
      select 1 from public.clinica_usuarios where clinica_id=p_clinica and user_id<>p_usuario and ativo and papel='rt'
    ) then raise exception 'Mantenha pelo menos um RT ativo.' using errcode='42501'; end if;
    if exists(select 1 from public.clinica_usuarios where user_id=p_usuario and clinica_id<>p_clinica) then
      raise exception 'Cadastro compartilhado. Solicite o ajuste ao Admin da plataforma.' using errcode='42501';
    end if;
    update public.app_users set email=p_email where user_id=p_usuario;
    update public.clinica_usuarios set papel=p_papel where clinica_id=p_clinica and user_id=p_usuario;
  end if;

  insert into public.oricse_pessoas(user_id,nome_completo,crmv,crmv_uf,cpf,mapa,telefone,endereco)
  values (p_usuario,p_pessoa->>'nome_completo',p_pessoa->>'crmv',p_pessoa->>'crmv_uf',p_pessoa->>'cpf',p_pessoa->>'mapa',p_pessoa->>'telefone',p_pessoa->>'endereco')
  on conflict(user_id) do update set nome_completo=excluded.nome_completo,crmv=excluded.crmv,crmv_uf=excluded.crmv_uf,
    cpf=excluded.cpf,mapa=excluded.mapa,telefone=excluded.telefone,endereco=excluded.endereco,updated_at=now();
end;
$$;
revoke all on function public.oricse_perfis_equipe_gravar(uuid,uuid,uuid,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.oricse_perfis_equipe_gravar(uuid,uuid,uuid,text,text,text,text,jsonb) to service_role;
