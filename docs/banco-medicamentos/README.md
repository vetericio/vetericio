# Banco de medicamentos veterinários ORICSE, versão 1

## Conteúdo

- `medicamentos.csv` e `medicamentos.json` com os mesmos registros.
- 494 registros, sendo 255 princípios ativos ou associações únicas, expandidos por espécie, cão e gato, quando a fonte separa ou iguala a posologia.
- 323 registros com dose numérica em mg/kg coletada da fonte.
- Campos: principio_ativo, nomes_comerciais, classe_terapeutica, especie, dose_mg_kg, via, frequencia, apresentacoes, indicacoes, contraindicacoes, interacoes, controle_especial e fonte_url.

## Fontes e método

- Fonte principal desta versão: Bulário NexoVet, página pública de acesso livre com 255 princípios ativos para cães e gatos, consultada em 23/12/2026. URL registrada em cada linha no campo fonte_url.
- Foram transcritos apenas dados factuais curtos: princípio ativo, marcas, classe, dose de referência, via, frequência, número de apresentações listadas e controle especial quando sinalizado. Indicações foram resumidas em poucas palavras, sem copiar textos longos.
- Nenhum dado veio da base proprietária da VetSmart ou da Petlove.
- Bulário Equalis foi consultado como referência de método: ele declara 213 medicamentos, doses por espécie e bula oficial do MAPA via SIPEAGRO. A próxima etapa recomendada é cruzar cada registro com a bula oficial vigente do fabricante registrada no MAPA.
- Quando a fonte diz posologia diferente em gatos sem mostrar a dose felina na listagem, o registro do gato ficou com dose vazia e a observação em contraindicacoes. Dose não foi inventada.
- Produtos tópicos oftálmicos e otológicos ficaram com dose_mg_kg descritiva de uso tópico, porque a fonte não traz mg/kg para eles.

## Limites e lacunas

- Interações medicamentosas: campo vazio nesta versão, a listagem pública consultada não traz interações por item. Completar a partir das bulas oficiais.
- Contraindicações completas: só entraram alertas curtos da listagem, como contraindicado em gatos. Completar a partir das bulas oficiais.
- Apresentações: consta só a quantidade listada na fonte, sem concentração e sem forma farmacêutica detalhada.
- Doses felinas de itens com posologia diferente em gatos: pendentes de coleta nas fichas individuais ou nas bulas.
- Itens em ficha de revisão na fonte, principalmente otológicos, ficaram sem frequência quando a fonte não informou.
- Suplementos sem dose mg/kg na fonte ficaram com dose vazia e frequência de consultar o rótulo vigente.

## Aviso clínico

Este banco é material de referência e organização para a ORICSE. Dose, via, frequência e indicação precisam de revisão do médico-veterinário responsável antes de qualquer uso clínico ou prescrição. Em caso de divergência, prevalece a bula oficial vigente do fabricante registrada no MAPA e o julgamento clínico do profissional.
