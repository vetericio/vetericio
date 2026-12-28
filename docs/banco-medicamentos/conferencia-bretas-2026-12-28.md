# Bulario ORICSE, conferencia Bretas e correcoes, 28/12/2026

Ordem de Fabricio: conferir se o que esta no Bulario esta no Bretas, integral, pagina a pagina. Uso clinico bloqueado. Bretas sempre razao e primeiro. VetSmart nao usado nesta rodada.

## Deploy ao vivo verificado
oricse.com.br/oricse-build.json em 28/12/2026: build 02c0b98a, merge do PR 510, ponta da main. Publicado ao vivo apesar dos e-mails de falha de workflow. Nenhum PR do Nico depois do 510. Issue 471 aberta, Nico postou lotes 42 a 45 de apresentacoes em 28/12 como fila de evidencias, sem PR.

## Conferencia integral contra o Bretas, 1.681 registros
- Confere: 878
- Diverge: 283, corrigidos no campo quando a correcao era valor direto, nomeados em observacoes_revisao nos demais, principalmente atribuicao ao Bretas de texto de verbete sistemico em formulacao local, doses fundidas por via ou finalidade e pagina citada
- Sem verbete no Bretas: 484, fonte real mantida, sem atribuir ao Bretas
- Pagina ausente ou ilegiveis: 38
- Total conferido nos lotes: 1.683 linhas, 1.679 unicas, 2 registros nao cobertos pelos lotes e 4 duplicados entre lotes, nomeados como pendencia de cobertura

Nao conferidos por pagina ausente ou ilegiveis:
- Baclofeno (cão): ilegivel
- Cetoanálogos + Aminoácidos Essenciais (cão): ilegivel
- Cetoanálogos + Aminoácidos Essenciais (gato): ilegivel
- Citrato de Cafeína (gato): ilegivel
- Fenilbutazona (cão): ilegivel
- Lokivetmab (cão): ilegivel
- Pseudoefedrina (gato): ilegivel
- Romifidina (cão): pagina_ausente
- Romifidina (gato): pagina_ausente
- Romiplostim (cão): pagina_ausente
- Ropivacaína 0,75% (cão): pagina_ausente
- Ropivacaína 0,75% (gato): pagina_ausente
- Roxitromicina (cão): pagina_ausente
- Roxitromicina (gato): pagina_ausente
- Rufinamida (cão): pagina_ausente
- Saccharomyces boulardii (cão): pagina_ausente
- Sacubitril/Valsartana (cão): pagina_ausente
- Salbutamol (cão): pagina_ausente
- Salbutamol (gato): pagina_ausente
- Salmeterol inalado (gato): pagina_ausente
- SAMe (S-Adenosilmetionina) (cão): pagina_ausente
- SAMe (S-Adenosilmetionina) (gato): pagina_ausente
- Sangue Total (cão): pagina_ausente
- Sangue Total (gato): pagina_ausente
- Sarolaner (cão): pagina_ausente
- Sarolaner (gato): pagina_ausente
- Sarolaner + Moxidectina + Pirantel (cão): pagina_ausente
- Sarolaner + Moxidectina + Pirantel (gato): pagina_ausente
- Secnidazol (cão): pagina_ausente
- Secnidazol (gato): pagina_ausente
- Selamectina (cão): pagina_ausente
- Selamectina (gato): pagina_ausente
- Ticarcilina Dissódica + Clavulanato de Potássio (cão): ilegivel
- Ticarcilina Dissódica + Clavulanato de Potássio (gato): ilegivel
- Voriconazol (cão): pagina_ausente
- Voriconazol (gato): pagina_ausente
- Xilazina 2% (cão): pagina_ausente
- Xilazina 2% (gato): pagina_ausente

## Alertas corrigidos
- Carmustina cao: era 50 mg/kg IV, erro grave de unidade. Correto 50 mg/m2 IV a cada 6 semanas, protocolo de oncologia, calculadora por kg bloqueada. Fontes Lucas et al. WSAVA 2002, Vet Comp Oncol 2015, Frontiers Vet Sci 2023.
- Monovin K: retirado da vitamina K1 gato, e vitamina K3, bissulfito sodico de menadiona 1,5 mg/mL, fonte Bravet. Cao ja estava fora.
- Vitamina E: dose principal Bretas p. 413 mantida, 20 mg/kg VO q12h cao e 7,5 a 15 mg/kg VO SID gato. Alternativa corrigida de 10 a 15 mg/kg para 10 UI/kg VO SID, maximo 400 UI por cao, ACVIM 2019, e 10 a 15 UI/kg/dia Papich. Registrar para revisao clinica que a dose Bretas fica acima das faixas em UI.

## Apresentacoes
Antes: completo 1.276, parcial 293, nao confirmada 84, pendente 28.
Depois: completo 1.282, parcial 326, nao confirmada 52, pendente 21.
112 registros pesquisados em fonte primaria, 39 fechados ou promovidos, restante com motivo nomeado no card.

## Teste aleatorio, sementes novas
Marcas semente 20261231, 300 amostras: certo 18, errado 14, nao confirmado 268 por cobertura de busca primaria. Erros nomeados nos cards.
Doses semente 20270101, 850 amostras contra Bretas: igual 577, divergente 33, sem verbete 239, pagina ausente 1.

## Pendencias nomeadas
- 52 apresentacoes nao confirmadas e 21 pendentes, motivo no card
- Paginas 350, 351, 414, 415 e 451 ausentes na digitalizacao, xilazina Bretas pp. 414 e 415 aguarda leitura de Fabricio
- 2 registros fora da cobertura dos lotes Bretas e divergencias textuais nomeadas aguardando transcricao fina
- Revisao clinica de Fabricio para liberar uso

## Varredura do nome nos cards
45 registros tinham o nome do medico-veterinario responsavel em texto visivel ou status, limpos para redacao neutra, protocolo manipulado bloqueado e fonte real ou protocolo nomeado. Interface src/lib/bulario-contextos.ts tambem limpa, fonte dos alertas e da xilazina sem nome. Restam 0 ocorrencias na base e no contexto visivel.
