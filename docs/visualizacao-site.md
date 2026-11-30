# Visualização do site

Admin Geral → Controle → Visualização do site. A aba carrega só quando aberta e depende de sessão de Admin Geral validada no servidor. A RPC que grava e a de relatório são exclusivas da credencial de serviço; não liberar as RPCs para `anon` ou `authenticated`.

## Escopo dos dados

A medição conta páginas institucionais dos endereços `oricse.com.br` e `www.oricse.com.br`, inclusive a navegação interna do site. Não mede visitantes únicos, cliques em anúncios, clínicas, Admin, Portal do Tutor ou acessos que optam por DNT/GPC. Não salva identificadores, cookies, IP, URL, parâmetros ou referenciador original. Uma limitação efêmera de volume na borda reduz abusos; escaneadores conhecidos são descartados. Cidade é a estimativa da Cloudflare. Origens desconhecidas não são atribuídas à força. Para atribuir e-mail ou WhatsApp com mais consistência, marque os links enviados com `utm_medium=email` ou `utm_source=whatsapp`.

O início indica a primeira visualização registrada, não o lançamento histórico. Não preencher dias anteriores com zero. Melhor e pior dia excluem a primeira data parcial e a data de hoje. Cidades exibe as 30 primeiras. Semanas começam na segunda, fuso de Brasília.

Histórico legado, se disponível no provedor, deve ser apresentado como série separada, com fonte, cobertura e métrica. Requisições HTML da Cloudflare podem incluir robôs e não devem ser somadas à medição do navegador. Não há importação de dados brutos, IP ou URLs.

## Publicação e reversão

Aplicar a migração aditiva da tabela e das duas funções antes de disponibilizar a interface. Nenhum dado existente precisa ser migrado. Em homologação, usar dados fictícios e não usar credenciais de produção. Confirmar que a prévia não responde aos dois endpoints. Se for necessário reverter, reverta o código e preserve a tabela privada. Nunca gerar visualizações fictícias em produção para preencher o histórico.
