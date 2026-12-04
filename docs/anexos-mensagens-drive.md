# Anexos privados da Caixa de mensagens

O upload da Caixa de mensagens usa a raiz do Drive do serviço ORICSE e cria `Mensagens-Privadas/clinica-<id>/conversa-<id>`. Não usa a pasta personalizada de nenhuma clínica.

## Configuração para publicação

1. Confirme a identidade do proprietário da raiz ORICSE configurada em `ORICSE_DRIVE_ROOT_FOLDER_ID` ou `GOOGLE_DRIVE_ROOT_FOLDER_ID` (na ausência de ambos, a raiz padrão do código). Essa pessoa ou conta deve pertencer à operação ORICSE.
2. Se a raiz pertencer à conta de serviço configurada em `GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL`, esse e-mail já é usado como proprietário esperado. Caso contrário, cadastre `ORICSE_MENSAGENS_DRIVE_OWNER_EMAIL` como variável do Worker com o e-mail **exato** do proprietário ORICSE. Não registre credenciais no repositório.
3. A raiz e cada pasta de mensagens só podem ter acesso do proprietário esperado e, quando usada, da conta indicada em `GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL`. O upload confere essas permissões em cada pasta e bloqueia se houver terceiro, grupo, domínio ou link público.
4. Aplique `20261204141000_oricse_mensagens_drive_privado.sql` antes de publicar a versão do Worker. O aplicativo anterior continua compatível com a migração.
5. Em conta de teste, envie e baixe um anexo em uma conversa interna e em uma conversa com o suporte; confira que um usuário de outra conversa ou clínica não consegue baixar os arquivos.

Não exclua os buckets antigos neste release. A migração aceita anexos antigos do Storage para não quebrar mensagens existentes. O fluxo novo registra no banco o ID do arquivo Drive somente depois do upload. Um arquivo não confirmado pode permanecer temporariamente no Drive após falha de rede; o acesso às mensagens continua condicionado à reserva e à autorização da conversa.

Antes do primeiro anexo enviado ao Drive, o rollback é reverter o PR e republicar o Worker. Depois disso, o código anterior não saberá baixar os anexos novos: mantenha a versão compatível com Drive ou restaure um release que inclua o leitor privado. As colunas e funções adicionais podem permanecer no banco; retirar as colunas apagaria os vínculos de anexos já enviados.
