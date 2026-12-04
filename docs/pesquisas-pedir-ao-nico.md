# Pedir ao Nico em Pesquisas

No Admin Geral, abra **Pesquisas → Pedir ao Nico** e descreva a pesquisa. A sugestão abre o editor como um rascunho novo, sem salvar nem publicar. Confirme as perguntas antes de salvar. Caso queira anexos, o controle de armazenamento privado do editor continua necessário.

Sem geração direta, use **Copiar pedido para o Nico**, cole no seu chat com o Nico e traga a resposta para o campo de importação. Esse caminho não precisa de uma chave no ORICSE.

## Geração automática opcional

Esta função não está conectada à conversa nem à memória do Nico. É uma integração independente com a API de respostas da OpenAI. Só cadastre a chave dedicada `ORICSE_PESQUISAS_OPENAI_API_KEY` como *secret* do Worker depois de autorizar o custo e o tratamento do texto do briefing pelo fornecedor. Nunca passe a chave pelo chat ou pelo navegador. Sem ela, a opção manual continua disponível. Não são enviados contatos, respostas, prontuários ou identificadores de usuário; somente a instrução do recurso e o texto escrito no campo. O serviço não solicita armazenamento da resposta pela API (`store: false`).

A geração verifica a sessão e o papel Admin Geral (não demo), e limita o uso a 25 tentativas por dia UTC na plataforma. A chamada não tem ferramentas, não grava o rascunho e não aciona nenhum envio. Tanto o retorno da API quanto a importação no navegador são validados contra os tipos de campo aceitos pelo editor.
