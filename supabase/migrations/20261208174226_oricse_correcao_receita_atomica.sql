-- Troca o apontador do PDF e o resumo em uma única transação.
-- Somente o servidor, após autenticar e confirmar permissão de receituário, pode chamar.
CREATE OR REPLACE FUNCTION public.oricse_confirmar_correcao_receita(
    p_clinica uuid, p_receita uuid, p_emissor uuid, p_drive_antigo text,
    p_revisao text, p_revogada_em text, p_visivel boolean, p_drive_novo text,
    p_pasta_nova text, p_tamanho bigint, p_metadata jsonb, p_resumo text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    r public.oricse_portal_receitas%ROWTYPE;
    a public.drive_arquivos%ROWTYPE;
BEGIN
    IF p_clinica IS DISTINCT FROM '64a1566c-b4b6-4c2f-90f7-4b02a6cb38af'::uuid
       OR p_tamanho IS NULL OR p_tamanho < 5 OR p_tamanho > 20971520
       OR nullif(p_drive_novo, '') IS NULL OR p_drive_novo = p_drive_antigo
       OR jsonb_typeof(p_metadata) IS DISTINCT FROM 'object' THEN
        RETURN false;
    END IF;
    SELECT * INTO r FROM public.oricse_portal_receitas
    WHERE id = p_receita AND clinica_id = p_clinica FOR UPDATE;
    IF NOT FOUND OR r.tipo IS DISTINCT FROM 'normal' OR r.numero IS NOT NULL
       OR r.excluido_em IS NOT NULL OR r.drive_arquivo_id IS DISTINCT FROM r.id
       OR r.visivel_tutor IS DISTINCT FROM p_visivel OR r.tutor_id IS NULL
       OR r.created_at IS NULL OR r.created_at > clock_timestamp()
       OR r.created_at <= clock_timestamp() - interval '24 hours' THEN
        RETURN false;
    END IF;
    PERFORM 1 FROM public.oricse_animais
    WHERE id = r.animal_id AND clinica_id = p_clinica AND tutor_id = r.tutor_id FOR SHARE;
    IF NOT FOUND THEN RETURN false; END IF;

    SELECT * INTO a FROM public.drive_arquivos
    WHERE id = r.drive_arquivo_id AND clinica_id = p_clinica FOR UPDATE;
    IF NOT FOUND OR a.enviado_por IS DISTINCT FROM p_emissor
       OR a.entidade_id IS DISTINCT FROM r.animal_id::text
       OR a.entidade_tipo IS DISTINCT FROM 'animal' OR a.categoria IS DISTINCT FROM 'receitas'
       OR a.visibilidade IS DISTINCT FROM 'interno' OR a.mime_type IS DISTINCT FROM 'application/pdf'
       OR a.drive_file_id IS DISTINCT FROM p_drive_antigo
       OR (a.metadata->>'receita_edicao_revisao') IS DISTINCT FROM p_revisao
       OR (a.metadata->>'consulta_receita_revogada_em') IS DISTINCT FROM p_revogada_em THEN
        RETURN false;
    END IF;

    UPDATE public.drive_arquivos
    SET drive_file_id = p_drive_novo, drive_folder_id = p_pasta_nova,
        tamanho_bytes = p_tamanho, metadata = p_metadata
    WHERE id = a.id;
    UPDATE public.oricse_portal_receitas SET resumo = p_resumo, updated_at = now()
    WHERE id = r.id;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.oricse_confirmar_correcao_receita(uuid,uuid,uuid,text,text,text,boolean,text,text,bigint,jsonb,text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.oricse_confirmar_correcao_receita(uuid,uuid,uuid,text,text,text,boolean,text,text,bigint,jsonb,text)
TO service_role;
