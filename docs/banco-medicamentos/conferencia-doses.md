# Conferência de doses do banco de medicamentos ORICSE

Registro histórico do lote de Muun sobre os 653 registros da versão 3. As marcações são preservadas em dose_conferida, relacionadas à dose legada não validada, sem aprovação clínica. A reconciliação inclui quatro registros adicionais sem marca, total 657. Os números abaixo descrevem apenas o lote original; não representam registro ativo MAPA nem autorização de uso. Consulte o README para as duas trilhas de revisão.

## Alerta no topo: doses perigosas ou ambíguas

- Noradrenalina cão e gato: base 0,01 mg/kg em CRI sem unidade de tempo, referência 0,05 a 1 µg/kg/min. Se lido como mg/kg/min, equivale a 10 µg/kg/min.
- Dobutamina cão e remifentanil cão e gato: CRI sem taxa por minuto ou por hora no campo de dose.
- Insulinas glargina cão, NPH cão e gato e suína lenta cão: número em coluna mg/kg sem UI/kg explícito. Insulina é UI/kg.
- Meloxicam gato VO 0,1 a 0,2 mg/kg SID contra 0,05 mg/kg SID na referência independente.
- Carprofeno cão 4,4 mg/kg a cada 12h dobra a dose diária.
- Ivermectina com indicações juntas: sarna 0,2 a 0,4 mg/kg contra profilaxia de dirofilariose 0,006 mg/kg.

## Totais

- Registros na base: 653
- Conferidos OK: 322
- Divergências marcadas: 119
- Não conferidos, campo vazio: 212

Método: comparação com referência independente da fonte original da linha, entre Equalis, NexoVet, bulas MAPA e fabricantes e referências clínicas. Bretas não foi consultado diretamente porque não foi localizada dose factual pública citável dele nesta rodada, por isso Bretas não aparece como fonte confirmadora. Divergência registra as duas doses lado a lado, sem escolher uma. A coluna dose_conferida foi gravada igual em medicamentos.csv e medicamentos.json.

## Divergências, duas doses lado a lado

| Princípio | Espécie | Dose base | Divergência registrada | Fontes que confirmam |
|---|---|---|---|---|
| Dipirona (Metamizol) | gato | 10a15 VO, IV VO BID; IV TID | base 10 a 15 mg/kg VO BID ou IV TID; NexoVet 10 a 12,5 mg/kg a cada 12 a 24h; Equalis 10 a 15 mg/kg | ver texto da divergência |
| Meloxicam | gato | 0,1a0,2 SC, VO SC dose única; VO SID | base 0,1 a 0,2 mg/kg SC ou VO SID; NexoVet VO 0,05 mg/kg SID; Equalis 0,1 a 0,2 mg/kg | ver texto da divergência |
| Amoxicilina + Clavulanato | cão | 15 Oral a cada 12h | base 15 mg/kg componente não identificado; Equalis 12,5 a 25 mg/kg BID; NexoVet 15 mg/kg | ver texto da divergência |
| Amoxicilina + Clavulanato | gato | 15 Oral a cada 12h | base 15 mg/kg componente não identificado; Equalis 12,5 a 20 mg/kg BID; NexoVet 15 mg/kg | ver texto da divergência |
| Tramadol | gato | 2a4 VO, SC VO BID; SC TID por 1 a 2 dias | base 2 a 4 mg/kg; NexoVet 1 a 2 mg/kg VO a cada 12h; Equalis 2 a 4 mg/kg | ver texto da divergência |
| Gabapentina | gato | 10a20 VO Dose única 1 a 2 h antes da consulta; BID dor crônica; TID epilepsia | base 10 a 20 mg/kg; NexoVet 5 a 10 mg/kg ou 50 a 100 mg por gato; Equalis 10 a 20 mg/kg | ver texto da divergência |
| Metadona | gato | 0,2a0,4 IM, IV IM dose única; IV a cada 4 h até 24 a 48 h | base 0,2 a 0,4 mg/kg; NexoVet 0,1 a 0,3 mg/kg; Equalis 0,2 a 0,4 mg/kg | ver texto da divergência |
| Fentanil | cão | 0,003 IV lento / CRI dose única ou CRI | base 0,003 mg/kg bolus ou CRI; Equalis bolus 2 a 5 µg/kg e CRI 6 a 30 µg/kg/h; NexoVet 0,003 mg/kg | ver texto da divergência |
| Fentanil | gato | 0,003 IV lento / CRI dose única ou CRI | base 0,003 mg/kg bolus ou CRI; Equalis CRI 6 a 30 µg/kg/h; NexoVet 0,003 mg/kg | ver texto da divergência |
| Cetamina | cão | 2 IV / IM dose única | base 2 mg/kg IV ou IM; Equalis indução combinada 5 a 10 mg/kg IV; NexoVet 2 mg/kg | ver texto da divergência |
| Cetamina | gato | 5a10 IV, IM Dose única indução ou contenção; infusão contínua na CRI | base 5 a 10 mg/kg IV ou IM e CRI sem taxa; NexoVet IV 2 a 5 mg/kg e IM 5 a 10 mg/kg; Equalis 5 a 10 mg/kg | ver texto da divergência |
| Dexmedetomidina | gato | 0,005 IV / IM dose única | base 0,005 mg/kg IV ou IM; Equalis sedação IM 0,02 a 0,04 mg/kg; NexoVet 0,005 mg/kg | ver texto da divergência |
| Propofol | gato | 4a8 IV Dose única indução; infusão contínua na CRI | base 4 a 8 mg/kg IV e CRI sem taxa; NexoVet 4 a 6 mg/kg sem MPA e 2 a 4 mg/kg com MPA; Equalis 4 a 8 mg/kg | ver texto da divergência |
| Ceftriaxona | gato | 30 IV / IM a cada 12h ou 24h | base 30 mg/kg a cada 12h ou 24h; referência 25 a 50 mg/kg a cada 12h; NexoVet | ver texto da divergência |
| Lidocaína 2% | gato | 3 Bloqueio local Dose única | base 3 mg/kg bloqueio local; referência teto local 2 a 4 mg/kg e IV 0,25 a 0,5 mg/kg; Equalis máximo 3 mg/kg | ver texto da divergência |
| Gentamicina | gato | 4a6 IV, IM SID por 5 a 7 dias | base 4 a 6 mg/kg SID; NexoVet 5 a 8 mg/kg a cada 24h; Equalis 4 a 6 mg/kg | ver texto da divergência |
| Espiramicina + Metronidazol | cão | 12,5 Oral a cada 24h | base 12,5 mg/kg componente não identificado; bula espiramicina 23,4 e metronidazol 12,5 mg/kg; NexoVet 12,5 mg/kg | ver texto da divergência |
| Espiramicina + Metronidazol | gato | 12,5 Oral a cada 24h | base 12,5 mg/kg componente não identificado; bula espiramicina 23,4 e metronidazol 12,5 mg/kg; NexoVet 12,5 mg/kg | ver texto da divergência |
| Itraconazol | gato | 5 Oral a cada 24h | base 5 mg/kg SID; Equalis 10 mg/kg SID esporotricose e criptococose; NexoVet 5 mg/kg | ver texto da divergência |
| Cetoconazol | gato |  Oral a cada 24h | base ausente; referência sem recomendação felina rotineira; NexoVet | ver texto da divergência |
| Nistatina | cão | 10 Oral a cada 8h | base 10 mg/kg VO a cada 8h; bula dose em UI por administração e ação local; NexoVet 10 mg/kg | ver texto da divergência |
| Nistatina | gato | 10 Oral a cada 8h | base 10 mg/kg VO a cada 8h; bula dose em UI por administração e ação local; NexoVet 10 mg/kg | ver texto da divergência |
| Sarolaner | cão | 2 Oral a cada 35 dias | base 2 mg/kg a cada 35 dias; bula mínimo 2 mg/kg mensal; NexoVet, MAPA | ver texto da divergência |
| Pamoato de Pirantel | gato | 20 Oral dose única, repetir em 15 dias | base 20 mg/kg; Equalis 5 a 10 mg/kg; bula 57,5 mg/kg pamoato equivalente a 20 mg/kg base | ver texto da divergência |
| Ivermectina | cão | 0,2 Oral / SC conforme protocolo | base 0,2 mg/kg indicações juntas; Equalis sarna 0,2 a 0,4 mg/kg semanal e dirofilariose 0,006 mg/kg mensal; NexoVet 0,2 mg/kg | ver texto da divergência |
| Ivermectina | gato | 0,2 Oral / SC conforme protocolo | base 0,2 mg/kg; Equalis não confirma esquema felino e alerta margem estreita; NexoVet 0,2 mg/kg | ver texto da divergência |
| Carprofeno | cão | 4,4 Oral a cada 24h ou 12h | base 4,4 mg/kg VO a cada 24h ou 12h; Equalis 2 mg/kg VO BID ou 4 mg/kg SC única; NexoVet 4,4 mg/kg | ver texto da divergência |
| Metilprednisolona | cão | 0,5 Oral / IM a cada 24h | base 0,5 mg/kg oral ou IM a cada 24h sem sal; Equalis acetato depot 1 a 2 mg/kg SC mensal; NexoVet 0,5 mg/kg | ver texto da divergência |
| Metilprednisolona | gato | 0,5 Oral / IM a cada 24h | base 0,5 mg/kg oral ou IM a cada 24h sem sal; Equalis acetato 10 a 20 mg por gato SC a cada 6 a 8 semanas; NexoVet 0,5 mg/kg | ver texto da divergência |
| Hidrocortisona | cão | 2 Intravenosa (IV) a cada 6h ou 8h | base 2 mg/kg IV a cada 6 a 8h; Equalis 0,5 a 1 mg/kg IV a cada 6h; NexoVet 2 mg/kg | ver texto da divergência |
| Hidrocortisona | gato | 2 Intravenosa (IV) a cada 6h ou 8h | base 2 mg/kg IV a cada 6 a 8h; Equalis 0,5 a 1 mg/kg IV a cada 6h; NexoVet 2 mg/kg | ver texto da divergência |
| Sucralfato | cão | 25 Oral a cada 8h | base 25 mg/kg VO a cada 8h; Equalis 0,5 a 1 g por animal TID; NexoVet 25 mg/kg | ver texto da divergência |
| Sucralfato | gato | 25 Oral a cada 8h | base 25 mg/kg VO a cada 8h; Equalis 0,25 a 0,5 g por animal TID; NexoVet 25 mg/kg | ver texto da divergência |
| Lactulose | cão | 0,5 Oral a cada 8h ou 12h | base 0,5 mg/kg; Equalis dose em mL por animal; NexoVet 0,5 mg/kg | ver texto da divergência |
| Lactulose | gato | 0,5 Oral a cada 8h ou 12h | base 0,5 mg/kg; Equalis 0,5 a 1 mL por animal BID; NexoVet 0,5 mg/kg | ver texto da divergência |
| Pimobendana | gato | 0,25 Oral a cada 12h | base 0,25 mg/kg com indicação de doença mitral canina; Equalis uso restrito e contraindicado em MCH obstrutiva; NexoVet 0,25 mg/kg | ver texto da divergência |
| Diltiazem | gato | 1,5a2,5 VO, IV VO TID forma imediata; CD SID; IV dose única em bolus lento | base 1,5 a 2,5 mg/kg VO TID; referência 7,5 mg por gato q8h ou CD 10 mg/kg SID; Equalis, NexoVet | ver texto da divergência |
| Trazodona | gato | 50 a 100 mg por animal sedação clínica VO SID conforme necessidade | base 50 a 100 mg por animal; NexoVet 25 a 50 mg por gato; Equalis 50 a 100 mg | ver texto da divergência |
| Oclacitinib | gato |  Oral a cada 12h por 14 dias, depois 24h | base ausente; Equalis somente cão 0,4 a 0,6 mg/kg; NexoVet | ver texto da divergência |
| Lokivetmab | gato |  Subcutânea (SC) a cada 4 a 8 semanas | base ausente; Equalis somente cão 1 a 2 mg/kg SC mensal; NexoVet | ver texto da divergência |
| Trilostano | gato | 1a2 VO SID | base 1 a 2 mg/kg SID; NexoVet evitar em gatos; Equalis 1 a 2 mg/kg | ver texto da divergência |
| Levotiroxina Sódica | gato |  Oral a cada 12h | base em branco; Equalis só cão e NexoVet contraindicado em gatos | ver texto da divergência |
| Metimazol | gato | 0,5 Oral / Transdérmica a cada 12h | base 0,5 mg/kg a cada 12h; Equalis 2,5 mg por animal BID; NexoVet 0,5 mg/kg | ver texto da divergência |
| N-Acetilcisteína | cão | 70 IV / Oral / Nebulização a cada 6h ou 12h | base 70 mg/kg sem ataque; referência ataque 140 mg/kg depois 70 mg/kg q6h; Equalis, NexoVet | ver texto da divergência |
| N-Acetilcisteína | gato | 70 IV / Oral / Nebulização a cada 6h ou 12h | base 70 mg/kg sem ataque; referência ataque 140 mg/kg depois 70 mg/kg q6h; Equalis, NexoVet | ver texto da divergência |
| Salbutamol | cão | 0,1 Inalatória conforme crise | base 0,1 mg/kg inalatório; Equalis 1 a 2 jatos de 100 µg; NexoVet 0,1 mg/kg | ver texto da divergência |
| Salbutamol | gato | 0,1 Inalatória conforme crise | base 0,1 mg/kg inalatório; Equalis 1 a 2 jatos de 100 µg; NexoVet 0,1 mg/kg | ver texto da divergência |
| Noradrenalina | cão | 0,01 Intravenosa Contínua (CRI) infusão contínua | base 0,01 mg/kg CRI sem tempo; Equalis 0,05 a 1 µg/kg/min; NexoVet 0,01 mg/kg | ver texto da divergência |
| Noradrenalina | gato | 0,01 Intravenosa Contínua (CRI) infusão contínua | base 0,01 mg/kg CRI sem tempo; Equalis 0,05 a 1 µg/kg/min; NexoVet 0,01 mg/kg | ver texto da divergência |
| Dobutamina | cão | 0,01 Intravenosa Contínua (CRI) infusão contínua | base 0,01 mg/kg CRI sem tempo; Equalis 2 a 10 µg/kg/min; NexoVet 0,01 mg/kg | ver texto da divergência |
| Vitamina K1 (Fitomenadiona) | cão | 2,5 Oral / SC a cada 12h ou 24h | base 2,5 mg/kg q12h ou q24h; referência 2,5 mg/kg VO q12h; NexoVet | ver texto da divergência |
| Vitamina K1 (Fitomenadiona) | gato | 2,5 Oral / SC a cada 12h ou 24h | base 2,5 mg/kg q12h ou q24h; referência 2,5 mg/kg VO q12h; NexoVet | ver texto da divergência |
| Atipamezol | cão | 0,05 Intramuscular (IM) dose única | base fixa 0,05 mg/kg IM; bula dose proporcional ao alfa2 administrado; MAPA | ver texto da divergência |
| Atipamezol | gato | 0,05 Intramuscular (IM) dose única | base fixa 0,05 mg/kg IM; bula dose proporcional ao alfa2 administrado; MAPA | ver texto da divergência |
| Remifentanil | cão | 0,006 Intravenosa (IV em CRI) infusão contínua | base 0,006 mg/kg CRI sem tempo; referência 0,1 a 0,3 µg/kg/min; NexoVet 0,006 mg/kg | ver texto da divergência |
| Remifentanil | gato | 0,006 Intravenosa (IV em CRI) infusão contínua | base 0,006 mg/kg CRI sem tempo; referência 0,2 a 0,3 µg/kg/min; NexoVet 0,006 mg/kg | ver texto da divergência |
| Bupivacaína 0,5% | cão | 2 Infiltrativa / Perineural / Epidural dose única | base 2 mg/kg; Equalis máximo total 2 mg/kg, não dose alvo; NexoVet 2 mg/kg | ver texto da divergência |
| Bupivacaína 0,5% | gato | 1a1,5 Infiltrativa, perineural ou epidural dose única, duração de 4 a 8h | base 1 a 1,5 mg/kg; Equalis máximo total 1,5 mg/kg; NexoVet 1 a 1,5 mg/kg | ver texto da divergência |
| Piperacilina + Tazobactam | cão | 40 Intravenosa (IV) a cada 6h ou 8h | base 40 mg/kg a cada 6h ou 8h componente não identificado; referência 40 a 50 mg/kg IV a cada 6h; NexoVet | ver texto da divergência |
| Piperacilina + Tazobactam | gato | 40 Intravenosa (IV) a cada 6h ou 8h | base 40 mg/kg a cada 6h ou 8h componente não identificado; referência 40 a 50 mg/kg IV a cada 6h; NexoVet | ver texto da divergência |
| Clorambucil | gato | 0,1 Oral a cada 48h | base 0,1 mg/kg q48h; referência 2 mg por gato q48h a q72h ou 20 mg/m2; NexoVet | ver texto da divergência |
| Ciclofosfamida | cão | 1,5 Oral conforme protocolo oncológico | base 1,5 mg/kg sem m2; referência 200 a 250 mg/m2 q3 semanas; NexoVet | ver texto da divergência |
| Ciclofosfamida | gato | 1,5 Oral conforme protocolo oncológico | base 1,5 mg/kg sem m2; referência 200 a 250 mg/m2 q3 semanas; NexoVet | ver texto da divergência |
| Lomustina (CCNU) | cão | 2 Oral a cada 21 dias | base 2 mg/kg q21 dias; referência 60 a 90 mg/m2 q3 semanas; NexoVet | ver texto da divergência |
| Lomustina (CCNU) | gato | 2 Oral a cada 21 dias | base 2 mg/kg q21 dias; referência 50 a 60 mg/m2 q3 a 6 semanas; NexoVet | ver texto da divergência |
| Piroxicam | gato |  Oral a cada 24h | base vazia contraindicado; referência oncológica cautelosa 0,3 mg/kg q48h a q72h; NexoVet | ver texto da divergência |
| Insulina Glargina | cão | 0,25 Subcutânea (SC) a cada 12h | base 0,25 na coluna mg/kg sem UI; Equalis insulina em UI/kg e preferência NPH em cão; NexoVet 0,25 | ver texto da divergência |
| Insulina NPH | cão | 0,25 Subcutânea (SC) a cada 12h | base 0,25 na coluna mg/kg sem UI; Equalis 0,25 a 0,5 UI/kg SC BID; NexoVet 0,25 | ver texto da divergência |
| Insulina NPH | gato | 0,25 Subcutânea (SC) a cada 12h | base 0,25 na coluna mg/kg sem UI; Equalis prefere glargina ou PZI em gato; NexoVet 0,25 | ver texto da divergência |
| Desmopressina (DDAVP) | cão | 0,001 Conjuntival / Intranasal / SC a cada 12h ou 24h | base 0,001 mg/kg; Equalis gotas conjuntivais ou mg por animal VO; NexoVet 0,001 mg/kg | ver texto da divergência |
| Desmopressina (DDAVP) | gato | 0,001 Conjuntival / Intranasal / SC a cada 12h ou 24h | base 0,001 mg/kg; Equalis gotas conjuntivais ou mg por animal VO; NexoVet 0,001 mg/kg | ver texto da divergência |
| Torsemida | gato | 0,2 Oral a cada 12h ou 24h | base 0,2 mg/kg VO a cada 12h ou 24h; ficha técnica 0,1 a 0,2 mg/kg a cada 24h; NexoVet 0,2 mg/kg | ver texto da divergência |
| Spinosad | gato | 50a75 Oral com alimento a cada 30 dias | base 50 a 75 mg/kg; bula faixa por peso até cerca de 100 mg/kg; NexoVet, MAPA | ver texto da divergência |
| Fipronil | cão | 7,5 Tópica (Spot-on / Spray) a cada 30 dias | base 7,5 mg/kg spray e spot-on juntos; referência separa apresentações; NexoVet | ver texto da divergência |
| Fipronil | gato | 7,5 Tópica (Spot-on / Spray) a cada 30 dias | base 7,5 mg/kg spray e spot-on juntos; referência separa apresentações; NexoVet | ver texto da divergência |
| Ilunocitinibe | gato |  Oral a cada 24h | base ausente; bula somente cães 0,6 a 0,8 mg/kg SID; NexoVet | ver texto da divergência |
| Clorexidina 2% + Miconazol 2% | cão | 1 Tópica (Banho / Spray) 2 vezes por semana | base 1 mg/kg tópica; bula banho sem mg/kg; NexoVet, MAPA | ver texto da divergência |
| Clorexidina 2% + Miconazol 2% | gato | 1 Tópica (Banho / Spray) 2 vezes por semana | base 1 mg/kg tópica; bula banho sem mg/kg; NexoVet, MAPA | ver texto da divergência |
| Clorexidina Dermatológica | cão | 1 Tópica (Banho / Mousse) 2 a 3 vezes por semana | base 1 mg/kg tópica; referência banho sem mg/kg; NexoVet | ver texto da divergência |
| Clorexidina Dermatológica | gato | 1 Tópica (Banho / Mousse) 2 a 3 vezes por semana | base 1 mg/kg tópica; referência banho sem mg/kg; NexoVet | ver texto da divergência |
| Insulina Suína Lenta | cão | 0,25 SC a cada 12h | base 0,25 na coluna mg/kg sem UI; bula MSD 0,5 UI/kg ao dia; NexoVet 0,25 | ver texto da divergência |
| Budesonida | cão | 0,1 Inalatória / Oral a cada 12h ou 24h | base 0,1 mg/kg inalatória ou oral; referência oral 1 a 5 mg por dia por faixa de peso; NexoVet 0,1 mg/kg | ver texto da divergência |
| Budesonida | gato | 0,1 Inalatória / Oral a cada 12h ou 24h | base 0,1 mg/kg inalatória ou oral; referência oral 0,5 a 0,75 mg por gato ao dia e inalatória 200 µg; NexoVet 0,1 mg/kg | ver texto da divergência |
| Fluticasona Inalatória | gato | 0,05 Inalatória com espaçador a cada 12h | base 0,05 mg/kg inalatória; referência 110 a 220 µg por jato a cada 12h; NexoVet 0,05 mg/kg | ver texto da divergência |
| Probiótico + Prebiótico Veterinário | cão | 1 Oral a cada 12h ou 24h | base 1 mg/kg; fabricante 1 sachê por dia; NexoVet, MAPA | ver texto da divergência |
| Probiótico + Prebiótico Veterinário | gato | 1 Oral a cada 12h ou 24h | base 1 mg/kg; fabricante 1 sachê por dia; NexoVet, MAPA | ver texto da divergência |
| Feromônio Sintético | cão | 1 Ambiental (Difusor / Spray) uso contínuo | base 1 mg/kg ambiental; fabricante difusor ou spray sem mg/kg; NexoVet, MAPA | ver texto da divergência |
| Feromônio Sintético | gato | 1 Ambiental (Difusor / Spray) uso contínuo | base 1 mg/kg ambiental; fabricante difusor ou spray sem mg/kg; NexoVet, MAPA | ver texto da divergência |
| Cloreto de Sódio 0,9% | cão | 1 Inalatória (Nebulização) / Tópica a cada 8h ou 12h | base 1 mg/kg nebulização; referência volume em mL por sessão; NexoVet | ver texto da divergência |
| Cloreto de Sódio 0,9% | gato | 1 Inalatória (Nebulização) / Tópica a cada 8h ou 12h | base 1 mg/kg nebulização; referência volume em mL por sessão; NexoVet | ver texto da divergência |
| Polivitamínico / Suporte Hematopoiético | cão | 0,1 Oral a cada 12h ou 24h | base 0,1 mg/kg; fabricante 0,1 mL/kg BID; NexoVet, MAPA | ver texto da divergência |
| Polivitamínico / Suporte Hematopoiético | gato | 0,1 Oral a cada 12h ou 24h | base 0,1 mg/kg; fabricante 0,1 mL/kg BID; NexoVet, MAPA | ver texto da divergência |
| Milbemicina Oxima + Praziquantel Palatável | gato | 0,5 Oral dose única | base 0,5 mg/kg; bula mínimo 2 mg/kg milbemicina e 5 mg/kg praziquantel; NexoVet 0,5 mg/kg | ver texto da divergência |
| Imidacloprida + Flumetrina Coleira | cão | 1 Tópico (Coleira) trocar a cada 8 meses | base 1 mg/kg; bula 1 coleira por animal sem mg/kg; NexoVet, MAPA | ver texto da divergência |
| Imidacloprida + Flumetrina Coleira | gato | 1 Tópico (Coleira) trocar a cada 8 meses | base 1 mg/kg; bula 1 coleira por gato sem mg/kg; NexoVet, MAPA | ver texto da divergência |
| Metronidazol Benzoato | gato | 10a25   | base 10 a 25 mg/kg sem via e frequência; NexoVet metronidazol gato 10 a 15 mg/kg a cada 12h; Equalis 10 a 25 mg/kg | ver texto da divergência |
| Acebutolol | cão | 3a10 VO BID a TID | base 3 a 10 mg/kg BID a TID; referência sem dose clínica estabelecida; Equalis | ver texto da divergência |
| Digoxina | cão | 0,003a0,005 VO BID | base 0,003 a 0,005 mg/kg BID sem teto; MSD 0,0025 a 0,005 mg/kg a cada 12h máximo 0,25 mg por cão; Equalis 0,003 a 0,005 mg/kg | ver texto da divergência |
| Losartana | cão | 0,125a0,5 VO SID | base 0,125 a 0,5 mg/kg SID; referência 0,5 a 1,5 mg/kg q24h; Equalis | ver texto da divergência |
| Sacubitril/Valsartana | cão | 1a3 VO BID | base 1 a 3 mg/kg BID; estudos 15 a 30 mg/kg q12h soma; Equalis | ver texto da divergência |
| Doxapram | cão | 0,5a1 Outra via, sublingual dose única | base 0,5 a 1 mg/kg sublingual; referência adulto IV e neonato mg por animal; Equalis | ver texto da divergência |
| Doxapram | gato | 0,5a1 Outra via, sublingual dose única | base 0,5 a 1 mg/kg sublingual; referência adulto IV e neonato mg por animal; Equalis | ver texto da divergência |
| Insulina PZI | cão | 0,5 a 1 UI/kg SC SID | base 0,5 a 1 UI/kg SID; referência 0,5 UI/kg a cada 24h podendo ser 12h; Equalis 0,5 a 1 UI/kg | ver texto da divergência |
| Enoxaparina | cão | 0,8a1 SC BID a TID | base 0,8 a 1 mg/kg BID a TID; MSD 0,8 mg/kg q6h; Equalis | ver texto da divergência |
| Enoxaparina | gato | 1a1,5 SC BID (2x/dia) | base 1 a 1,5 mg/kg BID; MSD 0,75 a 1 mg/kg q6h; Equalis | ver texto da divergência |
| Eritropoetina | cão | 0,5 a 1 µg/kg SC 1x/semana | base 0,5 a 1 µg/kg semanal; referência essa faixa é darbepoetina, epoetina 100 a 150 UI/kg 3x semana; Equalis | ver texto da divergência |
| Eritropoetina | gato | 0,5 a 1 µg/kg SC 1x/semana | base 0,5 a 1 µg/kg semanal; referência essa faixa é darbepoetina, epoetina 100 a 150 UI/kg 3x semana; Equalis | ver texto da divergência |
| Filgrastim | cão | 5 a 10 µg/kg SC SID (1x/dia), até neutrófilos maior que 2.000 | base 5 a 10 µg/kg SID sem teto; referência 1 a 5 µg/kg SID máximo 5 dias; Equalis | ver texto da divergência |
| Filgrastim | gato | 5 a 10 µg/kg SC SID (1x/dia), até neutrófilos maior que 2.000 | base 5 a 10 µg/kg SID sem teto; referência 1 a 5 µg/kg SID máximo 5 dias; Equalis | ver texto da divergência |
| Leflunomida | gato | 10 mg por animal VO SID (1x/dia), crônico | base 10 mg por animal SID crônico; referência manutenção cerca de 2 mg/kg q48h; Equalis | ver texto da divergência |
| Vitamina D3 | cão |  VO SID (1x/dia), conforme dosagem | base em branco SID; referência sem dose padrão segura sem dosagem; Equalis | ver texto da divergência |
| Vitamina D3 | gato |  VO SID (1x/dia), conforme dosagem | base em branco SID; referência sem dose padrão segura sem dosagem; Equalis | ver texto da divergência |
| Vitamina E | cão | 10a15 VO SID (1x/dia), crônico | base 10 a 15 mg/kg SID; referência cerca de 5 a 10 UI/kg ao dia; Equalis | ver texto da divergência |
| Vitamina E | gato | 10a15 VO SID (1x/dia), crônico | base 10 a 15 mg/kg SID; referência cerca de 5 a 10 UI/kg ao dia; Equalis | ver texto da divergência |
| Griseofulvina | cão | 25a50 VO SID, até 2 culturas negativas | base 25 a 50 mg/kg SID; MSD 25 a 60 mg/kg a cada 12h; Equalis | ver texto da divergência |
| Griseofulvina | gato | 25a50 VO SID, até 2 culturas negativas | base 25 a 50 mg/kg SID; MSD 25 a 60 mg/kg a cada 12h; Equalis | ver texto da divergência |
| Sulfeto de Selênio shampoo | gato |  Tópica  | base tópica em gato; referência evitar em gato; Equalis | ver texto da divergência |
| Voriconazol | cão | 5a8 VO; 4a6 IV VO; IV BID; VO por 3 a 6 meses | base 5 a 8 mg/kg VO BID; MSD 4 a 5 mg/kg VO a cada 12h; Equalis | ver texto da divergência |
| Deltametrina (coleira) | gato |  Tópica, coleira  | base vazia em gato; bula somente cães, não usar em gatos; Equalis, MAPA | ver texto da divergência |

## Conferidos OK

| Princípio | Espécie | Dose base | Via/freq | Fontes que confirmam |
|---|---|---|---|---|
| Dipirona (Metamizol) | cão | 25 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Meloxicam | cão | 0,1 | Oral a cada 24h | Equalis, MAPA, NexoVet |
| Cefalexina | cão | 25 | Oral a cada 12h | Equalis, NexoVet |
| Cefalexina | gato | 25 | Oral a cada 12h | Equalis, NexoVet |
| Doxiciclina | cão | 10 | Oral a cada 24h | Equalis, NexoVet |
| Doxiciclina | gato | 10 | Oral a cada 24h | Equalis, NexoVet |
| Ondansetrona | cão | 0,5 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Ondansetrona | gato | 0,5 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Maropitant | cão | 2 | Oral a cada 24h | Equalis, NexoVet |
| Maropitant | gato | 1 | VO, SC SID, até 5 dias | Equalis, NexoVet |
| Omeprazol | cão | 1 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Omeprazol | gato | 1 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Tramadol | cão | 4 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Gabapentina | cão | 10 | Oral a cada 12h | Equalis, NexoVet |
| Fenobarbital | cão | 2,5 | Oral a cada 12h | Equalis, NexoVet |
| Fenobarbital | gato | 2,5 | Oral a cada 12h | Equalis, NexoVet |
| Enrofloxacina | gato | 5 | VO SID por 7 a 14 dias | Equalis, NexoVet |
| Morfina | cão | 0,3 | IM / SC / IV lento a cada 4h | Equalis, NexoVet |
| Dexmedetomidina | cão | 0,005 | IV / IM dose única | Equalis, NexoVet |
| Propofol | cão | 4 | IV lento dose única | Equalis, NexoVet |
| Ceftriaxona | cão | 30 | IV / IM a cada 12h ou 24h | Equalis, NexoVet, MAPA |
| Ampicilina + Sulbactam | cão | 30 | IV lento a cada 8h | Equalis, NexoVet, MAPA |
| Ampicilina + Sulbactam | gato | 30 | IV lento a cada 8h | Equalis, NexoVet, MAPA |
| Maropitant Injetável | cão | 1 | SC / IV lento a cada 24h | Equalis, NexoVet |
| Maropitant Injetável | gato | 1 | SC / IV lento a cada 24h | Equalis, NexoVet |
| Dexametasona Injetável | cão | 0,15 | IV / IM / SC a cada 24h | Equalis, NexoVet |
| Dexametasona Injetável | gato | 0,15 | IV / IM / SC a cada 24h | Equalis, NexoVet |
| Marbofloxacino | cão | 2,75 | Oral a cada 24h | Equalis, NexoVet |
| Marbofloxacino | gato | 2,75 | Oral a cada 24h | Equalis, NexoVet |
| Clindamicina | cão | 11 | Oral a cada 12h | Equalis, NexoVet |
| Clindamicina | gato | 11 | Oral a cada 12h | Equalis, NexoVet |
| Azitromicina | cão | 10 | Oral a cada 24h | Equalis, NexoVet |
| Azitromicina | gato | 10 | Oral a cada 24h | Equalis, NexoVet |
| Cefovecina | cão | 8 | Subcutânea (SC) dose única, repetir em 14 dias se necessário | Equalis, NexoVet |
| Cefovecina | gato | 8 | Subcutânea (SC) dose única, repetir em 14 dias se necessário | Equalis, NexoVet |
| Cefazolina | cão | 22 | Intravenosa (IV) a cada 8h | Equalis, NexoVet, MAPA |
| Cefazolina | gato | 22 | Intravenosa (IV) a cada 8h | Equalis, NexoVet, MAPA |
| Gentamicina | cão | 6 | Intravenosa (IV) / IM a cada 24h | Equalis, NexoVet |
| Amicacina | gato | 10a14 | IV, SC SID por 5 a 7 dias | Equalis, NexoVet |
| Rifampicina | cão | 5 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Rifampicina | gato | 5 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Itraconazol | cão | 5 | Oral a cada 24h | Equalis, NexoVet |
| Cetoconazol | cão | 5 | Oral a cada 24h | Equalis, NexoVet |
| Fluconazol | cão | 5 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Fluconazol | gato | 5 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Terbinafina | cão | 30 | Oral a cada 24h | Equalis, NexoVet |
| Terbinafina | gato | 30 | Oral a cada 24h | Equalis, NexoVet |
| Afoxolaner | cão | 2,5 | Oral a cada 30 dias | Equalis, NexoVet, MAPA |
| Fluralaner | cão | 25 | Oral a cada 12 semanas | Equalis, NexoVet, MAPA |
| Fluralaner | gato | 40 | Tópica (spot-on) a cada 12 semanas | Equalis, NexoVet, MAPA |
| Milbemicina Oxima + Praziquantel | cão | 0,5 | Oral dose única | Equalis, NexoVet, MAPA |
| Milbemicina Oxima + Praziquantel | gato | 2 | Oral dose única, repetir em 15 dias se necessário | Equalis, NexoVet, MAPA |
| Febendazol | cão | 50 | Oral a cada 24h por 3 a 5 dias | Equalis, NexoVet |
| Febendazol | gato | 50 | Oral a cada 24h por 3 a 5 dias | Equalis, NexoVet |
| Pamoato de Pirantel | cão | 5 | Oral dose única | Equalis, NexoVet |
| Toltrazuril | cão | 20 | Oral dose única ou a cada 24h por 2 dias | Equalis, NexoVet |
| Toltrazuril | gato | 20 | Oral dose única ou a cada 24h por 2 dias | Equalis, NexoVet |
| Selamectina | cão | 6 | Tópica (Spot-on) a cada 30 dias | Equalis, NexoVet, MAPA |
| Selamectina | gato | 6 | Tópica (Spot-on) a cada 30 dias | Equalis, NexoVet, MAPA |
| Moxidectina + Imidacloprida | cão | 2,5 | Tópica (Spot-on) a cada 30 dias | Equalis, NexoVet, MAPA |
| Moxidectina + Imidacloprida | gato | 1 | Tópica (spot-on na nuca) a cada 30 dias | Equalis, NexoVet, MAPA |
| Firocoxibe | cão | 5 | Oral a cada 24h | Equalis, MAPA, NexoVet |
| Pregabalina | cão | 2 | Oral a cada 12h | Equalis, NexoVet |
| Metoclopramida | cão | 0,3 | Oral / SC / IV a cada 8h | Equalis, NexoVet |
| Metoclopramida | gato | 0,3 | Oral / SC / IV a cada 8h | Equalis, NexoVet |
| Pantoprazol | cão | 1 | Intravenosa (IV) / Oral a cada 12h ou 24h | Equalis, NexoVet |
| Pantoprazol | gato | 1 | Intravenosa (IV) / Oral a cada 12h ou 24h | Equalis, NexoVet |
| Famotidina | cão | 0,5 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Famotidina | gato | 0,5 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Pimobendana | cão | 0,25 | Oral a cada 12h | Equalis, NexoVet |
| Enalapril | cão | 0,5 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Benazepril | cão | 0,5 | Oral a cada 24h | Equalis, NexoVet |
| Benazepril | gato | 0,5 | Oral a cada 24h | Equalis, NexoVet |
| Furosemida Oral | cão | 2 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Espironolactona | cão | 2 | Oral a cada 24h | Equalis, NexoVet |
| Espironolactona | gato | 2 | Oral a cada 24h | Equalis, NexoVet |
| Anlodipino | cão | 0,2 | Oral a cada 24h | Equalis, NexoVet |
| Anlodipino | gato | 0,625 a 1,25 mg por animal hipertensão sistêmica | VO SID | Equalis, NexoVet |
| Sildenafil | cão | 1 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Sildenafil | gato | 1 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Atenolol | cão | 0,5 | Oral a cada 12h | Equalis, NexoVet |
| Atenolol | gato | 0,5a2 | VO BID | Equalis, NexoVet |
| Diltiazem | cão | 1 | Oral a cada 8h | Equalis, NexoVet |
| Clopidogrel | cão | 2 | Oral a cada 24h | Equalis, NexoVet |
| Clopidogrel | gato | 18,75 mg por animal profilaxia de tromboembolismo arterial em MCH | VO SID | Equalis, NexoVet |
| Brometo de Potássio | cão | 30 | Oral a cada 24h | Equalis, NexoVet |
| Trazodona | cão | 5 | Oral a cada 8h ou 12h | Equalis, NexoVet, MAPA |
| Fluoxetina | cão | 1 | Oral a cada 24h | MAPA, NexoVet |
| Fluoxetina | gato | 0,5a1 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Oclacitinib | cão | 0,5 | Oral a cada 12h por 14 dias, depois 24h | Equalis, NexoVet |
| Lokivetmab | cão | 2 | Subcutânea (SC) a cada 4 a 8 semanas | Equalis, NexoVet |
| Ciclosporina | cão | 5 | Oral a cada 24h | Equalis, NexoVet |
| Ciclosporina | gato | 7 | VO SID por 4 a 6 semanas | Equalis, NexoVet |
| Hidroxizina | cão | 2 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Hidroxizina | gato | 1a2 | VO BID | Equalis, NexoVet |
| Cetirizina | cão | 1 | Oral a cada 24h | Equalis, NexoVet |
| Cetirizina | gato | 1 | VO SID a BID | Equalis, NexoVet |
| Trilostano | cão | 1 | Oral a cada 12h | Equalis, NexoVet, MAPA |
| Levotiroxina Sódica | cão | 0,02 | Oral a cada 12h | Equalis, NexoVet |
| Aglepristona | cão | 10 | Subcutânea (SC) dias 1 e 2 | Equalis, NexoVet, MAPA |
| Aglepristona | gato | 10a15 | SC a cada 24h, 2 aplicações | Equalis, NexoVet, MAPA |
| Aminofilina | cão | 10 | Oral / IV lento a cada 8h ou 12h | Equalis, NexoVet |
| Aminofilina | gato | 5a6,6 | Oral a cada 12h | Equalis, NexoVet |
| Bromexina | gato | 1 | Oral a cada 12h | Equalis, NexoVet |
| Adrenalina / Epinefrina | cão | 0,01 | Intravenosa (IV) / IM a cada 3 a 5 min na PCR | Equalis, NexoVet |
| Adrenalina / Epinefrina | gato | 0,01 | Intravenosa (IV) / IM a cada 3 a 5 min na PCR | Equalis, NexoVet |
| Atropina | cão | 0,04 | Intravenosa (IV) / IM dose única | Equalis, NexoVet |
| Atropina | gato | 0,04 | Intravenosa (IV) / IM dose única | Equalis, NexoVet |
| Dobutamina | gato | 1 a 5 µg/kg/min suporte inotrópico | IV Infusão contínua | Equalis, NexoVet |
| Manitol 20% | cão | 500 | Intravenosa (IV lento) dose única | Equalis, NexoVet |
| Manitol 20% | gato | 500 | Intravenosa (IV lento) dose única | Equalis, NexoVet |
| Gluconato de Cálcio 10% | cão | 100 | Intravenosa (IV lento) dose única | Equalis, NexoVet |
| Gluconato de Cálcio 10% | gato | 100 | Intravenosa (IV lento) dose única | Equalis, NexoVet |
| Carvão Ativado | cão | 1000 | Oral dose única | Equalis, NexoVet |
| Carvão Ativado | gato | 1000 | Oral dose única | Equalis, NexoVet |
| Naloxona | cão | 0,02 | Intravenosa (IV) / IM dose única | Equalis, NexoVet |
| Naloxona | gato | 0,02 | Intravenosa (IV) / IM dose única | Equalis, NexoVet |
| Flumazenil | cão | 0,01 | Intravenosa (IV) dose única | Equalis, NexoVet |
| Flumazenil | gato | 0,01 | Intravenosa (IV) dose única | Equalis, NexoVet |
| Silimarina | cão | 20 | Oral a cada 12h ou 24h | Equalis, NexoVet, MAPA |
| SAMe (S-Adenosilmetionina) | cão | 20 | Oral a cada 24h em jejum | Equalis, NexoVet |
| SAMe (S-Adenosilmetionina) | gato | 20 | Oral a cada 24h, em jejum | Equalis, NexoVet |
| Ácido Ursodesoxicólico | cão | 15 | Oral a cada 24h | Equalis, NexoVet |
| Ácido Ursodesoxicólico | gato | 10 | Oral a cada 24h, com alimento | Equalis, NexoVet |
| Telmisartana | cão | 1 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Telmisartana | gato | 1 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Ciprofloxacino Colírio 0,3% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica 1 gota a cada 4h ou 6h | Equalis, NexoVet |
| Ciprofloxacino Colírio 0,3% | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica 1 gota a cada 4h ou 6h | Equalis, NexoVet |
| Ciclosporina Oftálmica 0,2% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 12h | Equalis, NexoVet |
| Dorzolamida Colírio 2% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 8h | Equalis, NexoVet |
| Dorzolamida Colírio 2% | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 8h | Equalis, NexoVet |
| Dorzolamida 2% + Timolol 0,5% Colírio | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 12h | Equalis, NexoVet |
| Dorzolamida 2% + Timolol 0,5% Colírio | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 12h | Equalis, NexoVet |
| Latanoprosta Colírio 0,005% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 12h ou 24h | Equalis, NexoVet |
| Tacrolimus Oftálmico 0,03% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 12h | Equalis, NexoVet |
| Diclofenaco Sódico Colírio 0,1% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 8h ou 12h | Equalis, NexoVet |
| Diclofenaco Sódico Colírio 0,1% | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 8h ou 12h | Equalis, NexoVet |
| Hialuronato de Sódio Colírio | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 6h | Equalis, NexoVet |
| Hialuronato de Sódio Colírio | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 6h | Equalis, NexoVet |
| Atropina Colírio 1% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 24h | Equalis, NexoVet |
| Atropina Colírio 1% | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 24h | Equalis, NexoVet |
| Bedinvetmab | cão | 0,5 | Subcutânea (SC) a cada 28 dias | MAPA, NexoVet |
| Alfaxalona | cão | 2 | Intravenosa (IV) dose única | Equalis, NexoVet |
| Pradofloxacino | cão | 3 | Oral a cada 24h | Equalis, NexoVet |
| Pradofloxacino | gato | 5a7,5 | Oral a cada 24h | Equalis, NexoVet |
| Orbifloxacino | cão | 5 | Oral a cada 24h | MAPA, NexoVet |
| Orbifloxacino | gato | 5 | Oral a cada 24h | MAPA, NexoVet |
| Meropenem | cão | 10 | Intravenosa (IV) / SC a cada 8h ou 12h | Equalis, NexoVet, MAPA |
| Meropenem | gato | 10 | IV, SC a cada 12h | Equalis, NexoVet, MAPA |
| Ampicilina Sódica | cão | 22 | Intravenosa (IV) a cada 8h | Equalis, NexoVet, MAPA |
| Ampicilina Sódica | gato | 22 | Intravenosa (IV) a cada 8h | Equalis, NexoVet, MAPA |
| Cefalotina | cão | 25 | Intravenosa (IV) a cada 8h | Equalis, NexoVet, MAPA |
| Minociclina | cão | 5 | Oral a cada 12h | Equalis, NexoVet |
| Minociclina | gato | 5 | VO BID por 28 dias na erliquiose | Equalis, NexoVet |
| Cloranfenicol | cão | 45 | Oral a cada 8h | Equalis, NexoVet |
| Cloranfenicol | gato | 12,5a20 | VO BID por 21 dias | Equalis, NexoVet |
| Posaconazol | cão | 5 | Oral a cada 24h | Equalis, NexoVet |
| Posaconazol | gato | 5 | Oral a cada 24h | Equalis, NexoVet |
| Clorambucil | cão | 0,1 | Oral a cada 48h | Equalis, NexoVet |
| Azatioprina | cão | 2 | Oral a cada 24h, depois 48h | Equalis, NexoVet |
| Azatioprina | gato |  | Oral a cada 24h, depois 48h | Equalis, NexoVet |
| Micofenolato de Mofetila | cão | 10 | Oral a cada 12h | Equalis, NexoVet |
| Micofenolato de Mofetila | gato | 10 | Oral a cada 12h | Equalis, NexoVet |
| Piroxicam | cão | 0,3 | Oral a cada 24h | Equalis, NexoVet |
| Toceranibe | cão | 2,75 | Oral 3 vezes por semana | Equalis, NexoVet |
| Toceranibe | gato | 2,75 | Oral 3 vezes por semana | Equalis, NexoVet |
| Capromorelina | cão | 3 | Oral a cada 24h | Equalis, NexoVet |
| Capromorelina | gato | 2 | Oral a cada 24h | Equalis, NexoVet |
| Cisaprida | cão | 0,25 | Oral a cada 8h ou 12h | Equalis, NexoVet, MAPA |
| Hidróxido de Alumínio | cão | 30 | Oral a cada 12h com refeições | Equalis, NexoVet |
| Hidróxido de Alumínio | gato | 30 | Oral a cada 12h com refeições | Equalis, NexoVet |
| Rivaroxabana | cão | 1 | Oral a cada 24h | Equalis, NexoVet |
| Rivaroxabana | gato | 0,5a1 | Oral a cada 24h | Equalis, NexoVet |
| Torsemida | cão | 0,2 | Oral a cada 12h ou 24h | Equalis, NexoVet |
| Clomipramina | cão | 1 | Oral a cada 12h | Equalis, NexoVet |
| Clomipramina | gato | 0,25a0,5 | Oral a cada 24h | Equalis, NexoVet |
| Alprazolam | cão | 0,02 | Oral conforme necessidade | Equalis, NexoVet |
| Alprazolam | gato | 0,0125a0,025 | Oral a cada 12h, conforme necessidade | Equalis, NexoVet |
| Lotilaner | cão | 20 | Oral com alimento a cada 30 dias | Equalis, NexoVet, MAPA |
| Lotilaner | gato | 6 | Oral com alimento a cada 30 dias | Equalis, NexoVet, MAPA |
| Praziquantel | cão | 5 | Oral / SC dose única | Equalis, NexoVet |
| Praziquantel | gato | 5 | Oral / SC dose única | Equalis, NexoVet |
| Alopurinol | cão | 10 | Oral a cada 12h | Equalis, NexoVet |
| Alopurinol | gato | 9a10 | Oral a cada 24h | Equalis, NexoVet |
| Domperidona | cão | 0,5 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Spinosad | cão | 30 | Oral com alimento a cada 30 dias | Equalis, NexoVet, MAPA |
| Nitenpiram | cão | 1 | Oral dose única | Equalis, NexoVet, MAPA |
| Nitenpiram | gato | 1 | Oral dose única | Equalis, NexoVet, MAPA |
| Fluralaner + Moxidectina | gato | 40 | Tópica (Spot-on) a cada 12 semanas | Equalis, NexoVet, MAPA |
| Emodepsida + Praziquantel | gato | 3 | Tópica (Spot-on) dose única | Equalis, NexoVet, MAPA |
| Esafoxolaner + Eprinomectina + Praziquantel | gato | 1,44 | Tópica (Spot-on) a cada 30 dias | Equalis, NexoVet, MAPA |
| Lufenuron | cão | 10 | Oral com alimento a cada 30 dias | Equalis, NexoVet, MAPA |
| Lufenuron | gato | 30 | Oral com alimento a cada 30 dias | Equalis, NexoVet, MAPA |
| Amoxicilina | cão | 15 | Oral a cada 12h | Equalis, NexoVet |
| Amoxicilina | gato | 15 | Oral a cada 12h | Equalis, NexoVet |
| Cefadroxila | cão | 22 | Oral a cada 12h | Equalis, NexoVet, MAPA |
| Cefadroxila | gato | 22 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Sulfadiazina + Trimetoprim | cão | 15 | Oral a cada 12h | Equalis, NexoVet, MAPA |
| Sulfadiazina + Trimetoprim | gato | 15 | Oral a cada 12h | Equalis, NexoVet, MAPA |
| Eritromicina | cão | 10 | Oral a cada 8h ou 12h | Equalis, NexoVet, MAPA |
| Eritromicina | gato | 10 | Oral a cada 8h ou 12h | Equalis, NexoVet, MAPA |
| Lincomicina | cão | 15 | Oral / IM a cada 12h | Equalis, NexoVet, MAPA |
| Lincomicina | gato | 15 | Oral / IM a cada 12h | Equalis, NexoVet, MAPA |
| Ilunocitinibe | cão | 0,6 | Oral a cada 24h | Equalis, NexoVet |
| Ceruminolítico / Solução de Limpeza Auricular | cão | Uso tópico, sem dose mg/kg na fonte | Otológica 1 a 2 vezes por semana | Equalis, NexoVet |
| Ceruminolítico / Solução de Limpeza Auricular | gato | Uso tópico, sem dose mg/kg na fonte | Otológica 1 a 2 vezes por semana | Equalis, NexoVet |
| Neomicina + Polimixina B + Dexametasona Colírio | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 6h ou 8h | Equalis, NexoVet |
| Neomicina + Polimixina B + Dexametasona Colírio | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 6h ou 8h | Equalis, NexoVet |
| Carboximetilcelulose / Lubrificante Ocular | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 6h ou 8h | Equalis, NexoVet |
| Carboximetilcelulose / Lubrificante Ocular | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 6h ou 8h | Equalis, NexoVet |
| Cetorolaco de Trometamol Colírio 0,5% | cão | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 8h ou 12h | Equalis, NexoVet |
| Cetorolaco de Trometamol Colírio 0,5% | gato | Uso tópico, sem dose mg/kg na fonte | Oftálmica a cada 8h ou 12h | Equalis, NexoVet |
| Marbofloxacino + Clotrimazol + Dexametasona | cão | Uso tópico, sem dose mg/kg na fonte | Otológica a cada 24h | Equalis, NexoVet |
| Enrofloxacino + Sulfadiazina de Prata | cão | Uso tópico, sem dose mg/kg na fonte | Otológica a cada 12h | Equalis, NexoVet |
| Tiabendazol + Neomicina + Dexametasona | cão | Uso tópico, sem dose mg/kg na fonte | Otológica a cada 12h | Equalis, NexoVet |
| Tiabendazol + Neomicina + Dexametasona | gato | Uso tópico, sem dose mg/kg na fonte | Otológica a cada 12h | Equalis, NexoVet |
| TrizEDTA + Clorexidina Otológica | cão | Uso tópico, sem dose mg/kg na fonte | Otológica a cada 12h | Equalis, NexoVet |
| TrizEDTA + Clorexidina Otológica | gato | Uso tópico, sem dose mg/kg na fonte | Otológica a cada 12h | Equalis, NexoVet |
| Mavacoxibe | cão | 2 | Oral com alimento dia 0, dia 14 e depois a cada 30 dias | MAPA, NexoVet |
| Esomeprazol | cão | 1 | IV / Oral a cada 12h | Equalis, NexoVet, MAPA |
| Esomeprazol | gato | 1 | IV / Oral a cada 12h | Equalis, NexoVet, MAPA |
| Butilbrometo de Escopolamina | cão | 0,3 | IV / IM / Oral a cada 8h ou 12h | Equalis, NexoVet |
| Butilbrometo de Escopolamina | gato | 0,3 | IV / IM / Oral a cada 8h ou 12h | Equalis, NexoVet |
| Prazosina | cão | 0,07 | Oral a cada 12h | Equalis, NexoVet, MAPA |
| Fenilpropanolamina | cão | 1,5 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Fenilpropanolamina | gato | 1,5 | Oral a cada 8h ou 12h | Equalis, NexoVet |
| Carbonato de Cálcio + Quitosana | cão | 200 | Oral com alimento a cada 12h | Equalis, NexoVet |
| Carbonato de Cálcio + Quitosana | gato | 200 | Oral com alimento a cada 12h | Equalis, NexoVet |
| Ômega 3 EPA/DHA Felino | gato | 50 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Selamectina + Sarolaner | gato | 6 | Tópico (Spot-on) a cada 30 dias | Equalis, NexoVet, MAPA |
| Fluralaner Spot-on | cão | 25 | Tópico (Spot-on) a cada 12 semanas | Equalis, NexoVet, MAPA |
| Fluralaner Spot-on | gato | 40 | Tópica (spot-on na nuca) a cada 12 semanas | Equalis, NexoVet, MAPA |
| Velagliflozina | gato | 1 | Oral a cada 24h | Equalis, NexoVet, MAPA |
| Promun Dog Pó | cão |  | Oral consultar rótulo vigente | Equalis, NexoVet, MAPA |
| Promun Cat Pó | gato |  | Oral consultar rótulo vigente | Equalis, NexoVet, MAPA |
| Bromfenaco oftálmico | cão |  | Oftálmica SID a BID, 2 a 4 semanas | Equalis, NexoVet |
| Bromfenaco oftálmico | gato |  | Oftálmica SID a BID, 2 a 4 semanas | Equalis, NexoVet |
| Ácido Fusídico tópico | cão | Cães e gatos, piodermite localizada: dose não informada na ficha, tópica, BID, 7 a 14 dias |   | Equalis, NexoVet |
| Cefazolina oftálmica fortificada | cão | Cães e gatos, úlcera corneana profunda Gram+: dose não informada na ficha, oftálmica, a cada 1 a 2 h nas 48h iniciais, depois a cada 4h |   | Equalis, NexoVet |
| Cloranfenicol oftálmico | cão | Cães e gatos, conjuntivite/úlcera superficial: dose não informada na ficha, oftálmica, QID, 7 dias |   | Equalis, NexoVet, MAPA |
| Cloranfenicol oftálmico | gato | Cães e gatos, conjuntivite/úlcera superficial: dose não informada na ficha, oftálmica, QID, 7 dias |   | Equalis, NexoVet, MAPA |
| Gentamicina oftálmica | cão | Cães e gatos, conjuntivite/úlcera: dose não informada na ficha, oftálmica, QID, 5 a 7 dias |   | Equalis, NexoVet |
| Gentamicina oftálmica | gato | Cães e gatos, conjuntivite/úlcera: dose não informada na ficha, oftálmica, QID, 5 a 7 dias |   | Equalis, NexoVet |
| Mupirocina tópica | cão | Cães e gatos, piodermite localizada: dose não informada na ficha, tópica, BID a TID, 7 a 14 dias |   | Equalis, NexoVet, MAPA |
| Mupirocina tópica | gato | Cães e gatos, piodermite localizada: dose não informada na ficha, tópica, BID a TID, 7 a 14 dias |   | Equalis, NexoVet, MAPA |
| Atorvastatina | cão | 0,5a1 | VO SID | Equalis, NexoVet |
| Carvedilol | cão | 0,05a0,4 | VO BID | Equalis, NexoVet |
| Dopamina | cão | 2 a 15 µg/kg/min | IV infusão contínua | Equalis, NexoVet |
| Dopamina | gato | 2 a 15 µg/kg/min | IV infusão contínua | Equalis, NexoVet |
| Hidralazina | cão | 0,5a2 | VO BID a TID | Equalis, NexoVet |
| Hidroclorotiazida | cão | 2a4 | VO BID | Equalis, NexoVet |
| Ivabradina | cão | 0,3a0,5 | VO BID | Equalis, NexoVet |
| Mexiletina | cão | 5a8 | VO TID | Equalis, NexoVet |
| Nitroprussiato de Sódio | cão | 1 a 10 µg/kg/min | IV infusão contínua | Equalis, NexoVet |
| Nitroprussiato de Sódio | gato | 1 a 10 µg/kg/min | IV infusão contínua | Equalis, NexoVet |
| Ramipril | cão | 0,125a0,25 | VO SID | Equalis, NexoVet |
| Protocolo Niacinamida + Tetraciclina | cão | niacinamida + tetraciclina cada uma 250 a 500 mg conforme peso | VO TID | Equalis, NexoVet |
| Tacrolimus tópico | cão |  | Tópica BID, 2 a 4 semanas | Equalis, NexoVet |
| Tacrolimus tópico | gato |  | Tópica BID, 2 a 4 semanas | Equalis, NexoVet |
| Acetazolamida | cão | 4a8 | VO TID | Equalis, NexoVet, MAPA |
| Bicarbonato de Sódio | cão | déficit = peso x 0,3 x (HCO3 desejado menos atual), repor 25 a 50% em 2 a 4h | IV dose única | Equalis, NexoVet |
| Bicarbonato de Sódio | gato | déficit = peso x 0,3 x (HCO3 desejado menos atual), repor 25 a 50% em 2 a 4h | IV dose única | Equalis, NexoVet |
| Cloreto de Potássio | cão | máx 0,5 mEq/kg/h, escala de Greene | IV infusão contínua | Equalis, NexoVet |
| Cloreto de Potássio | gato | máx 0,5 mEq/kg/h, escala de Greene | IV infusão contínua | Equalis, NexoVet |
| Sulfato de Magnésio | cão | 0,75 a 1 mEq/kg/dia | IV infusão contínua | Equalis, NexoVet |
| Sulfato de Magnésio | gato | 0,75 a 1 mEq/kg/dia | IV infusão contínua | Equalis, NexoVet |
| Apomorfina | cão | 0,03a0,04 | SC dose única | Equalis, NexoVet |
| Calcitriol | cão | 2,5 a 3,5 ng/kg | VO SID | Equalis, NexoVet |
| Calcitriol | gato | 2,5 a 3,5 ng/kg | VO SID | Equalis, NexoVet |
| Carbimazol | gato | 5 mg por animal | VO BID | Equalis, NexoVet, MAPA |
| Deslorelina | cão |  | SC a cada 6 a 12 meses | Equalis, NexoVet, MAPA |
| Fludrocortisona | cão | 0,01a0,02 | VO SID | Equalis, NexoVet, MAPA |
| Selegilina | cão | 0,5a1 | VO SID | Equalis, NexoVet, MAPA |
| Ranitidina | cão | 1a2 | VO BID (2x/dia), 2 a 4 sem | Equalis, NexoVet |
| Ranitidina | gato | 2,5a3,5 | VO BID (2x/dia) | Equalis, NexoVet |
| Heparina | cão | 100 a 300 UI/kg | SC TID (3x/dia) | Equalis, NexoVet |
| Heparina | gato | 200 a 300 UI/kg | SC QID (4x/dia) | Equalis, NexoVet |
| Sulfato Ferroso | gato | 50 a 100 mg por animal | VO SID (1x/dia) | Equalis, NexoVet |
| Vitamina B12 | gato | 250 µg por animal | SC 1x/semana por 6 semanas, depois mensal | Equalis, NexoVet |
| Vitamina B12 | cão | 750 a 1.500 µg por animal | SC 1x/semana, conforme porte | Equalis, NexoVet |
| Leflunomida | cão | 2a4 | VO SID (1x/dia), crônico | Equalis, NexoVet |
| Coenzima Q10 | cão | 1a3 | VO SID (1x/dia), crônico | Equalis, NexoVet |
| Coenzima Q10 | gato | 1a3 | VO SID (1x/dia), crônico | Equalis, NexoVet |
| L-Carnitina | cão | 50a100 | VO BID a TID, crônico | Equalis, NexoVet, MAPA |
| Brimonidina | cão |  | Oftálmica TID (3x/dia), crônico | Equalis, NexoVet |
| Hipromelose | cão |  | Oftálmica QID (4x/dia), conforme necessidade | Equalis, NexoVet |
| Hipromelose | gato |  | Oftálmica QID (4x/dia), conforme necessidade | Equalis, NexoVet |
| Tropicamida | cão |  | Oftálmica dose única, 15 a 30 min antes do exame | Equalis, NexoVet |
| Tropicamida | gato |  | Oftálmica dose única, 15 a 30 min antes do exame | Equalis, NexoVet |
| Carboplatina | cão | 300 mg/m² | IV a cada 3 semanas, IV 15 a 30 min | Equalis, NexoVet |
| Carboplatina | gato | 200 a 240 mg/m² | IV a cada 3 semanas | Equalis, NexoVet |
| Cisplatina | cão | 60 a 70 mg/m² | IV a cada 3 semanas, 4 a 6 ciclos | Equalis, NexoVet |
| Citarabina | cão | 50 mg/m² | SC BID (2x/dia), 2 dias seguidos, repetir conforme protocolo | Equalis, NexoVet |
| Doxorrubicina | cão | 30 mg/m², dose máxima cumulativa 180 mg/m² | IV a cada 3 semanas | Equalis, NexoVet |
| Doxorrubicina | gato | 1 | IV a cada 3 semanas | Equalis, NexoVet |
| L-Asparaginase | cão | 400 UI/kg | IM ou SC 1x/semana | Equalis, NexoVet |
| L-Asparaginase | gato | 400 UI/kg | IM ou SC 1x/semana | Equalis, NexoVet |
| Masitinibe | cão | 12,5 | VO SID (1x/dia), crônico | Equalis, NexoVet |
| Mitoxantrona | cão | 5 a 5,5 mg/m² | IV a cada 3 semanas | Equalis, NexoVet |
| Mitoxantrona | gato | 6 a 6,5 mg/m² | IV a cada 3 semanas | Equalis, NexoVet |
| Procarbazina | cão | 50 mg/m² | VO SID (1x/dia), dias 1 a 14 de cada ciclo de 28 dias | Equalis, NexoVet |
| Vimblastina | cão | 2 a 2,5 mg/m² | IV a cada 1 a 2 semanas | Equalis, NexoVet |
| Vincristina | cão | 0,5 a 0,7 mg/m² | IV 1x/semana | Equalis, NexoVet |
| Vincristina | gato | 0,5 a 0,7 mg/m² | IV 1x/semana | Equalis, NexoVet |
| Cloprostenol | cão | 1 µg/kg, mais cabergolina 5 µg/kg VO SID por 7 dias | SC a cada 48h, dias 1 e 3 | Equalis, NexoVet, MAPA |
| hCG | cão | 250 UI por animal | IM dose única, 1 a 2 dias após cio | Equalis, NexoVet, MAPA |
| Ocitocina | cão | 0,5 a 2 UI por animal | SC a cada 30 min, máx. 3 doses | Equalis, NexoVet, MAPA |
| Salmeterol inalado | gato |  | Outra via, inalado BID (2x/dia), crônico | Equalis, NexoVet |
| Teofilina | gato | 15a20 | VO SID (1x/dia), crônico | Equalis, NexoVet |
| Terbutalina | gato | 0,01a0,02 | SC dose única, repetir em 30 min se necessário | Equalis, NexoVet |
| Anfotericina B | cão | 0,25a0,5 IV convencional; 2a3 IV lipossomal | IV 3 vezes por semana, infusão lenta de 4h diluída | Equalis, NexoVet |
| Anfotericina B | gato | 0,5a0,8 | SC 2 vezes por semana, em solução salina | Equalis, NexoVet |
| Caspofungina | cão | 0,5a1 | IV SID | Equalis, NexoVet |
| Caspofungina | gato | 0,5a1 | IV SID | Equalis, NexoVet |
| Enilconazol | cão |  | Tópica, banho ou lavagem 2 vezes por semana por 2 a 4 semanas | Equalis, NexoVet |
| Enilconazol | gato |  | Tópica, banho ou lavagem 2 vezes por semana por 2 a 4 semanas | Equalis, NexoVet |
| Miconazol tópico | cão |  | Tópica Banho 2 vezes por semana por 3 a 4 semanas; dermatofitose localizada BID por 3 a 4 semanas | Equalis, NexoVet |
| Miconazol tópico | gato |  | Tópica Banho 2 vezes por semana por 3 a 4 semanas; dermatofitose localizada BID por 3 a 4 semanas | Equalis, NexoVet |
| Albendazol | cão | 25 | VO BID por 3 a 5 dias | Equalis, NexoVet, MAPA |
| Albendazol | gato | 25 | VO BID por 3 a 5 dias, máximo, com cautela | Equalis, NexoVet, MAPA |
| Milbemicina Oxima | cão | 0,5 | VO 1x ao mês | Equalis, allears |
| Milbemicina Oxima | gato | 2 | VO 1x ao mês | Equalis, allears |

## Não conferidos

Campo dose_conferida vazio na base. São linhas sem referência independente suficiente nesta rodada, suplementos sem esquema confirmado, tópicos sem posologia comparável ou registros ainda não priorizados. Não significa dose certa nem errada.
