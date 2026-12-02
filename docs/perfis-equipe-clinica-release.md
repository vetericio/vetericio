# Perfis da equipe

Caminho: **Configurações da clínica → Perfis da equipe**. O Admin da plataforma precisa selecionar a clínica; o RT precisa ter vínculo ativo com a clínica. A equipe é filtrada pelo vínculo e pelo cargo real do responsável técnico, nunca pela presença de permissões delegáveis. Nenhum novo acesso para Admin da clínica ou funções da recepção. Esta opção é separada do painel de permissões por funcionalidade.

As vagas são contadas por vínculos ativos, conforme a cota já usada pelo banco para o plano. O RT ativo ocupa uma vaga. O Admin da plataforma é global, não aparece na equipe e nunca entra na contagem desta tela. Ao excluir, o vínculo fica inativo, o acesso é revogado e a vaga é liberada sem apagar prontuários ou a identidade Auth. O RT pode cadastrar as funções operacionais, editar os dados disponíveis e excluir outros acessos operacionais. Designação ou troca de RT e mudança do identificador de login são atribuições do Admin da plataforma. Contas compartilhadas e contas administrativas globais não são editáveis neste painel. O RT não tem ferramenta para redefinir senhas de outras pessoas. Nenhuma mudança na aba de usuários do Admin Geral.

## Testes e publicação

- Arquivo SQL de teste usa banco vazio descartável: crie os papéis anon, authenticated e service_role; substitua o marcador de migração em `supabase/tests/oricse_perfis_equipe_clinica.sql.fixture` pelo conteúdo da migração deste PR e execute o resultado. A fixture simula a cota de perfis.
- Validação local: TypeScript, build e ensaio Chromium no caminho real com respostas fictícias, incluindo operação no celular. Não criar contas reais em produção para testes.
- A implantação depende de `public.oricse_cota_perfis_clinica(uuid)`, já presente no projeto de produção, e da migração desta alteração antes do código. Validar a dependência em homologação. O lançamento precisa de revisão independente e de checagem com RT, Admin da plataforma, Admin da clínica e perfis comuns, duas clínicas e a última vaga em paralelo.
- Reversão: reverter a publicação do app primeiro; se necessário revogar a permissão da função ou removê-la com `DROP FUNCTION public.oricse_perfis_equipe_gravar(uuid,uuid,uuid,text,text,text,text,jsonb);`. Não reativar ou excluir vínculos como parte do rollback. Se necessário, remover o relatório interno `public.oricse_perfis_equipe_vagas(uuid)` depois de remover a função de escrita dependente.

- Para validar a disputa da última vaga e a revogação em sessão aberta, rode `ORICSE_TEST_POSTGRES_PORT=PORTA node scripts/test-perfis-equipe-concorrencia.mjs` em PostgreSQL local descartável e vazio.
