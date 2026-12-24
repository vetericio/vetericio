# Cards de medicamentos do Bulário ORICSE, 23/12/2026

Fabrício aprovou o padrão de card, disse que ficou muito bom e mandou implementar. Os cards entram no piloto Bulário do Admin Geral, rota `/admin?bulario=teste`, como visão padrão. As fichas detalhadas e a calculadora continuam no painel, atrás do botão Fichas detalhadas.

## Padrão aprovado

- Seletor grande no topo: CANINO, FELINO e TODOS, com contagem, busca por princípio ou marca junto.
- Nome grande, espécie em selo, classe abaixo.
- Títulos em selo colorido: INDICAÇÕES no topo, POSOLOGIA, APRESENTAÇÃO, CONTRAINDICAÇÕES e INTERAÇÕES, conteúdo em tópicos curtos, tudo no card sem precisar abrir nada.
- POSOLOGIA com Dose mínima e Dose máxima em tópicos, sem marcação de dose única.
- Via e frequência exatamente assim: VO - BID / SC - TID. Frequências SID, BID, TID, QID, intervalo em horas ou dose única. Não existe BID ou 24h, o correto é SID ou BID.
- APRESENTAÇÃO com marca e apresentação da marca juntas, forma e concentração reais, marca sem confirmação marcada como apresentação não confirmada.
- Termos técnicos sim, palavra difícil não: uso junto com no lugar de concomitante.
- Rodapé com fontes e selo de dose conferida ou aviso de divergência, com as duas doses lado a lado na divergência.

## Dados

Base sincronizada em `docs/banco-medicamentos`: 657 registros, 340 caninos e 317 felinos, unindo a reconciliação do PR #475 com as apresentações por marca e as colunas dose_minima e dose_maxima. Nenhuma dose foi alterada e nenhum dado foi inventado. Apresentações: 182 registros completos, 129 parciais e 346 pendentes. Conferência histórica: 322 OK, 119 divergências e 216 sem marca.

Uso clínico bloqueado em todos os registros, com aviso visível no topo dos cards. A dose mínima e máxima vêm do registro da fonte e não são liberação clínica. Sem integração com receituário, prontuário ou banco de produção.

Arquivos: dados em `src/lib/bulario-medicamentos.json`, carregados sob demanda, lógica em `src/lib/bulario-cards.ts`, interface em `src/components/admin/BularioCards.tsx`, página aprovada regenerada em `docs/banco-medicamentos/cards.html`.

Validação: `python3 docs/banco-medicamentos/validar.py`, `node --import tsx scripts/test-bulario-cards.mts` e `node --import tsx scripts/test-bulario-admin.mts`. Reversão: reverter o PR, sem alteração persistente de dados.
