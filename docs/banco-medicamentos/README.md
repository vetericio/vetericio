# Banco de medicamentos veterinários ORICSE, versão 2

## Conteúdo

- `medicamentos.csv` e `medicamentos.json` com os mesmos registros.
- 629 registros, sendo 344 princípios ativos ou associações únicas, expandidos por espécie, cão e gato, quando a fonte separa ou iguala a posologia.
- 539 registros com dose coletada da fonte. 186 registros com interações curtas preenchidas.
- Campos: principio_ativo, nomes_comerciais, classe_terapeutica, especie, dose_mg_kg, via, frequencia, apresentacoes, indicacoes, contraindicacoes, interacoes, controle_especial e fonte_url.

## Fontes e método

- Versão 1: Bulário NexoVet, página pública de acesso livre com 255 princípios ativos para cães e gatos, consultada em 23/12/2026.
- Versão 2, em 23/12/2026: cruzamento com o Bulário Equalis, público, com 262 fichas técnicas. Entraram 135 registros novos de princípios que não estavam na base, 34 doses felinas pendentes foram preenchidas e interações curtas foram adicionadas onde a ficha trazia.
- Foram transcritos apenas dados factuais curtos: princípio ativo, classe, dose de referência, via, frequência, apresentações com concentração quando informada, interações e contraindicações resumidas. URL da ficha registrada em cada linha nova ou alterada no campo fonte_url.
- Nenhum dado veio da base proprietária da VetSmart ou da Petlove.
- Dose não foi inventada. Quando a fonte não traz dose, o campo fica vazio. Quando a ficha diz contraindicado ou não aprovado em gato, isso fica em contraindicacoes e a dose felina segue vazia.

## Limites e lacunas

- 90 registros seguem sem dose, sendo 72 de gato. Parte é produto tópico, suplemento ou dose por faixa de peso, parte é ficha ainda não coletada por limite de requisições da fonte na coleta de 23/12/2026.
- Fichas da Equalis ainda não coletadas nesta versão: parte dos antiparasitários, antifúngicos, antivirais e antídotos, e 8 dermatológicos e corticoides. Coleta posterior espaçada resolve.
- Interações e contraindicações são resumos curtos da ficha pública. Completar e conferir nas bulas oficiais do MAPA antes de uso clínico.
- Apresentações novas trazem concentração quando a ficha informa. As da versão 1 ainda trazem só a quantidade listada na fonte em parte dos registros.

## Aviso clínico

Este banco é material de referência e organização para a ORICSE. Dose, via, frequência e indicação precisam de revisão do médico-veterinário responsável antes de qualquer uso clínico ou prescrição. Em caso de divergência, prevalece a bula oficial vigente do fabricante registrada no MAPA e o julgamento clínico do profissional.
