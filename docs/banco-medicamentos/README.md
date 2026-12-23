# Banco de medicamentos veterinários ORICSE, versão 3

## Conteúdo

- `medicamentos.csv` e `medicamentos.json` com os mesmos registros.
- 653 registros, sendo 356 princípios ativos ou associações únicas, expandidos por espécie, cão e gato, quando a fonte separa ou iguala a posologia.
- 579 registros com dose coletada da fonte. 217 registros com interações curtas preenchidas.
- Campos: principio_ativo, nomes_comerciais, classe_terapeutica, especie, dose_mg_kg, via, frequencia, apresentacoes, indicacoes, contraindicacoes, interacoes, controle_especial e fonte_url.

## Fontes e método

- Versão 1: Bulário NexoVet, página pública de acesso livre com 255 princípios ativos para cães e gatos, consultada em 23/12/2026.
- Versão 2, em 23/12/2026: cruzamento com o Bulário Equalis, público, com 262 fichas técnicas. Entraram 135 registros novos, 34 doses felinas pendentes foram preenchidas e interações curtas foram adicionadas onde a ficha trazia.
- Versão 3, em 23/12/2026: coleta espaçada das fichas Equalis que faltavam em antifúngicos e parte de antiparasitários, cruzamento com o allears.vet/bulario público, que lista 55 princípios ativos, e revisão dos 90 registros sem dose nas fichas do NexoVet e da Equalis. Entraram 24 registros novos, de 12 princípios: anfotericina B, caspofungina, clotrimazol tópico, enilconazol, griseofulvina, miconazol tópico, sulfeto de selênio shampoo, voriconazol, albendazol, amitraz, deltametrina coleira e milbemicina oxima isolada. Dos 90 sem dose, 29 ganharam dose, todas de gato.
- A coleta Equalis da versão 3 parou ao receber limite de requisições, HTTP 429, na ficha da imidacloprida. Nenhuma requisição foi repetida depois do limite.
- Foram transcritos apenas dados factuais curtos: princípio ativo, classe, dose de referência, via, frequência, apresentações com concentração quando informada, interações e contraindicações resumidas. URL da ficha registrada em cada linha nova ou alterada no campo fonte_url.
- Nenhum dado veio da base proprietária da VetSmart ou da Petlove.
- Dose não foi inventada. Quando a fonte não traz dose em mg/kg, o campo fica vazio e o motivo fica em contraindicacoes ou apresentacoes: contraindicado na espécie, uso tópico, dose fixa por animal, dose por faixa de peso ou suplemento com dose por rótulo.
- Divergências entre fontes não foram misturadas. Cetoconazol em gato ficou sem dose, porque NexoVet e Equalis contraindicam na espécie, embora o allears.vet traga dose com alerta de hepatotoxicidade. Furosemida injetável e alopurinol em gato mantiveram a dose da ficha específica do NexoVet, diferente da faixa mais ampla do allears.vet.

## Limites e lacunas

- 74 registros seguem sem dose em mg/kg, sendo 50 de gato e 24 de cão. A maior parte é uso tópico, oftálmico, inalado, suplemento, dose fixa por animal, dose por faixa de peso ou contraindicado na espécie, casos em que não existe dose mg/kg na fonte.
- Fichas da Equalis ainda não coletadas: antiparasitários novos imidacloprida, moxidectina isolada, nitazoxanida e permetrina tópica; antivirais aciclovir, famciclovir e interferon ômega felino; antídotos ácido folínico, etanol, fomepizol, glucagon, piridoxina, pralidoxima e protamina; corticoides metilprednisolona acetato e triamcinolona; dermatológicos acetato de alumínio, ácido bórico, ácido salicílico com lático shampoo, crisaborole, etilactato shampoo, imiquimode tópico e pentoxifilina. Uma próxima coleta espaçada, em outro momento, resolve sem forçar a fonte.
- Interações e contraindicações são resumos curtos da ficha pública. Completar e conferir nas bulas oficiais do MAPA antes de uso clínico.
- Apresentações novas trazem concentração quando a ficha informa. Parte dos registros da versão 1 ainda traz só a quantidade listada na fonte.
- Insulina fica registrada em UI/kg no campo dose_mg_kg, seguindo o padrão da base, com alerta de seringa quando a fonte traz.

## Aviso clínico

Este banco é material de referência e organização para a ORICSE. Dose, via, frequência e indicação precisam de revisão do médico-veterinário responsável antes de qualquer uso clínico ou prescrição. Em caso de divergência, prevalece a bula oficial vigente do fabricante registrada no MAPA e o julgamento clínico do profissional.
