begin;

-- Opt-in on a single existing invitation, never on the entire survey or clinic.
-- No invitation is activated by this migration.
alter table public.oricse_pesquisa_destinatarios
  add column exigir_para_acesso boolean not null default false;

create unique index oricse_pesquisa_um_bloqueio_pendente_idx
  on public.oricse_pesquisa_destinatarios(usuario_id,clinica_id)
  where exigir_para_acesso and respondida_em is null;

create function public.oricse_pesquisa_obrigatoria_atual()
returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  ator uuid := (select auth.uid());
  clinica uuid;
begin
  if ator is null or public.oricse_is_platform_admin() then return null; end if;
  clinica := public.oricse_clinica_ativa_obter();
  if clinica is null or not public.oricse_pesquisa_membro_interno(clinica,ator) then return null; end if;

  return (
    select jsonb_build_object(
      'id', p.id, 'clinica_id', d.clinica_id, 'titulo', p.titulo,
      'descricao', p.descricao, 'estado', p.estado, 'perguntas', p.perguntas,
      'anexos', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id',a.id,'pergunta_id',a.pergunta_id,'nome',a.nome,'mime',a.mime,'tamanho',a.tamanho
        ) order by a.criado_em,a.id),'[]'::jsonb)
        from public.oricse_pesquisa_anexos a
        where a.pesquisa_id=d.pesquisa_id and a.clinica_id=clinica and a.usuario_id=ator
      )
    )
    from public.oricse_pesquisa_destinatarios d
    join public.oricse_pesquisas p on p.id=d.pesquisa_id and p.estado='publicada'
    where d.usuario_id=ator and d.clinica_id=clinica
      and d.exigir_para_acesso and d.respondida_em is null
  );
end;
$$;
revoke all on function public.oricse_pesquisa_obrigatoria_atual() from public,anon,authenticated,service_role;
grant execute on function public.oricse_pesquisa_obrigatoria_atual() to authenticated;

commit;
