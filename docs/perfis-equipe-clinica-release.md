# Perfis da equipe

Caminho: **Configurações da clínica → Perfis da equipe**. O Admin da plataforma precisa selecionar a clínica; o RT precisa ter vínculo ativo com a clínica. A equipe é filtrada pelo vínculo e pelo cargo real do responsável técnico, nunca pela presença de permissões delegáveis. Nenhum novo acesso para Admin da clínica ou funções da recepção. Esta opção é separada do painel de permissões por funcionalidade.

As vagas são contadas por vínculos ativos, conforme a cota já usada pelo banco para o plano. Ao excluir, o vínculo fica inativo, o acesso é revogado e a vaga é liberada sem apagar prontuários ou a identidade Auth. O RT pode cadastrar as funções operacionais, editar os dados disponíveis e excluir outros acessos operacionais. Designação ou troca de RT e mudança do identificador de login são atribuições do Admin da plataforma. Contas compartilhadas e contas administrativas globais não são editáveis neste painel. O RT não tem ferramenta para redefinir senhas de outras pessoas. A aba de usuários do Admin Geral mantém seu fluxo. Cadastro e reativação passam a usar a mesma cota e a mesma trava de banco da tela do RT.

## Testes e publicação

- Arquivo SQL de teste usa banco vazio descartável: crie os papéis anon, authenticated e service_role; substitua o marcador de migração em `supabase/tests/oricse_perfis_equipe_clinica.sql.fixture` pelo conteúdo, em ordem, das duas migrações deste PR e execute o resultado. A fixture simula a cota de perfis.
- Validação local: TypeScript, build e ensaio Chromium no caminho real com respostas fictícias, incluindo operação no celular. Não criar contas reais em produção para testes.
- A implantação depende de `public.oricse_cota_perfis_clinica(uuid)`, já presente no projeto de produção, e das duas migrações desta alteração antes do código. Validar a dependência em homologação. O lançamento precisa de revisão independente e de checagem com RT, Admin da plataforma, Admin da clínica e perfis comuns, duas clínicas e a última vaga em paralelo.
- Reversão: reverter a publicação do app primeiro; se necessário revogar a permissão da função ou removê-la com `DROP FUNCTION public.oricse_perfis_equipe_gravar(uuid,uuid,uuid,text,text,text,text,jsonb);`. Se necessário e só depois de voltar o código anterior, revogar o RPC do Admin Geral ou remover `public.oricse_admin_equipe_gravar(uuid,uuid,uuid,text,boolean,jsonb)`. Não reativar ou excluir vínculos como parte do rollback.

- Ensaio de concorrência: em PostgreSQL local descartável e sem tabelas, rode `ORICSE_TEST_POSTGRES_PORT=PORTA node scripts/test-perfis-equipe-concorrencia.mjs`. O teste deve negar a segunda operação nas duas ordens (cadastro pelo RT e reativação pelo Admin Geral).
