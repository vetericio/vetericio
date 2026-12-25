# Banco de medicamentos veterinários ORICSE, versão 5 em revisão

## Escopo e segurança

Este banco é um artefato documental para revisão pelo Muun e aprovação posterior de Fabrício, médico-veterinário responsável. **Nenhum registro está liberado para uso clínico, prescrição ou cálculo automático.** O piloto de navegação do Admin Geral não utiliza este arquivo. Não alteramos nenhuma tela, banco de produção ou regra clínica.

A versão inicial do Muun (commit `948884fe92d0a31c0572263921c16b9a0855b6c7`) permanece íntegra no histórico Git: 494 registros por espécie, 255 princípios ou associações, 391 campos de dose não vazios, dos quais 323 eram valores escalares em mg/kg. A única fonte dos registros legados era a listagem pública do NexoVet. Nenhum dado novo deste lote foi obtido de VetSmart, Petlove ou Vet Alfa.

A expansão concorrente de Muun até a versão 3 (commit `c697bab3a34c62f05302e235d04f24f3ad53b46e`) contém 653 registros e 356 princípios ou associações distintas. Foi preservada integralmente no histórico e incorporada como conjunto de candidatos, sem eliminar registros ou atribuir status de bula oficial a fontes secundárias. NexoVet, Equalis e allears.vet são referências públicas legadas, não fontes oficiais de validação clínica. Nos 32 registros preexistentes revisados, prevalecem os dados documentais específicos do fabricante; os campos legados anteriores permanecem no histórico.

## Resultado do lote 1 da issue 471 (23/12/2026)

- Total: **657 registros e 359 princípios ativos ou associações distintas**, sem duplicação de princípio e espécie.
- 32 registros preexistentes tiveram revisão documental ou correção parcial. Quatro foram adicionados: cefpodoxima (cão), associação de quatro ativos do Endogard (cão), e combinação do Otocalm (cão e gato).
- 22 registros vinculados a bulas públicas de fabricantes com número MAPA impresso. 14 têm revisão parcial (inclui correção de identidade, formulação sem registro confirmado ou espécie não documentada). 621 ainda aguardam fonte oficial individual.
- A base oficial SIPEAGRO Produto Veterinário não pôde ser baixada em 23/12 (HTTP 503 e reset de conexão). Número MAPA impresso na bula não comprova situação ativa ou última revisão da bula. As fontes oficiais deste lote foram disponibilizadas pelos fabricantes; o registro ativo permanece pendente de validação por produto e apresentação no SIPEAGRO.
- Corrigimos erros de alto impacto: Ceftrat não é cefalexina; Endogard não é associação tripla; Caninsulin usa UI; carprofeno não deve receber a mesma dose de 4,4 mg/kg em ambos os intervalos; Convenia não deve ter repetição felina inferida da posologia canina. A bula brasileira de Cerenia consultada restringe as apresentações examinadas a cães. A fonte de Meticorten 5 mg inclui gatos, portanto a restrição genérica anterior não deve ser interpretada como contraindicação da molécula. Todas as lacunas permanecem explícitas.

## Arquivos e campos

`medicamentos.csv` e `medicamentos.json` contêm os mesmos registros e campos, todos como texto. Execute `python3 docs/banco-medicamentos/validar.py` na raiz do repositório antes de propor uma alteração.

Campos originais: `principio_ativo`, `nomes_comerciais`, `classe_terapeutica`, `especie`, `dose_mg_kg`, `via`, `frequencia`, `apresentacoes`, `indicacoes`, `contraindicacoes`, `interacoes`, `controle_especial`, `fonte_url`.

Campos adicionais:

- `status_revisao`: pendente, parcial ou revisão documental com número MAPA impresso na fonte. Nenhum desses estados equivale à aprovação clínica.
- `uso_clinico`: sempre `bloqueado` nesta versão.
- `dose_legada_nao_validada`: valores originais separados. **Nunca usar em cálculos**. Os 579 valores não vazios da versão 3 foram preservados como legado não validado; os 391 da versão inicial permanecem no histórico. O histórico Git contém as demais informações originais.
- `dose_mg_kg`: mantido vazio nos registros pendentes ou parciais, em unidades não equivalentes a mg/kg, doses por gotas, faixas, associações com doses distintas e esquemas dependentes de indicação ou fase. Apenas sete campos escalares foram preenchidos com base na bula específica, sem autorização para cálculo automático.
- `posologia_bula`: resumo factual contextualizado da fonte oficial, mantendo doses alternativas, fases e unidades explícitas. Não é uma sugestão de conduta.
- `fonte_legada_url`: referência histórica original, não qualificada como evidência clínica.
- `fonte_url`: documentação consultada, fonte oficial primária para informações revisadas; fonte legada apenas quando o status indica pendência. `fonte_complementar_url` registra evidência complementar de revisão.
- `registro_mapa_bula`: registro impresso na bula quando localizado, não o resultado de consulta de vigência.
- `data_revisao`, `observacoes_revisao`: data e escopo, inclusive restrição de espécie, formulação e lacunas.

Campos em branco significam ausência de evidência adequada ou informação não segura para representar como valor único, nunca dose zero ou inexistência de risco. A classificação de controle especial precisa de conferência regulatória própria. As marcas e demais campos legados não revisados continuam visíveis apenas como candidatos, com status pendente e uso bloqueado. Não interpretar ausência de interação como ausência de risco.

## Próximos lotes

1. Confirmar registro e apresentação vigentes no SIPEAGRO e arquivar referência da bula por produto, versão, espécie e indicação.
2. Revisar os 621 registros pendentes, priorizando controlados, insulinas, opioides, anestésicos e anti-inflamatórios. Não transportar regras entre marcas, vias ou espécies.
3. Completar lacunas felinas, interações, contraindicações e apresentações, com fonte primária e unidades corretas.
4. Muun revisa cada alteração. Fabrício aprova antes de qualquer uso clínico. Nenhuma integração automática será feita a partir deste documento.

A tabela `REVISAO-2026-12-23.md` lista as fontes dos 36 registros trabalhados no lote. Em caso de divergência, prevalecem a bula oficial vigente do MAPA e o julgamento do médico-veterinário responsável.

## Reconciliação das duas revisões documentais (23/12/2026)

O Muun produziu a comparação independente de fontes no commit `1c5e3b7630aac6490d8072f945f7f49964898ff9`. A versão mesclada em `9c8c551823c89545aab8a283ac74ff3dd143e376` continha 653 registros, mas não preservou os campos de curadoria, bloqueio clínico e quatro registros adicionados no commit `768c6878900196da8659a7cf8ebec4300463b87a`. O validador existente falhava por ausência de `uso_clinico`.

A reconciliação por princípio ativo e espécie reúne as duas revisões sem perder registros: **657 registros**, 36 trabalhados no lote de bulas, 22 com registro MAPA impresso, 14 parciais e 621 pendentes de fonte oficial. Os 653 registros da comparação recebem a coluna original `dose_conferida` do Muun, sem alterar seus textos; os quatro registros adicionais ficam sem essa marca. Assim, 322 têm marca OK de concordância de fontes relatada pelo Muun, 119 têm divergência explicitada e 216 não têm marca. A conferência relatada pelo Muun não valida a identidade da fonte primária, vigência, espécie, indicação, concentração ou uso clínico. A coluna `dose_conferida` refere-se exclusivamente à dose legada e ao esquema da versão 3, não à posologia oficial revisada por produto.

Todos os 579 valores legados ficam em `dose_legada_nao_validada`, separados das sete entradas escalares documentais. Nenhuma divergência possui campo escalar preenchido. Para divergências, preservar lado a lado as comparações históricas e, quando existente, a posologia da bula específica com seu contexto, sem resolver automaticamente. A aprovação clínica depende de Fabrício. Não houve consulta nova nem dose nova nesta reconciliação. O relatório `conferencia-doses.md` mantém as comparações relatadas pelo Muun como registro histórico; fontes secundárias não substituem bula oficial. Nenhum registro está liberado para uso clínico.

## Cards implementados em 23/12/2026

- Fabrício aprovou o padrão de card e mandou implementar. Os cards estão no piloto Bulário do Admin Geral, rota `/admin?bulario=teste`, com seletor grande CANINO, FELINO e TODOS no topo com contagem, busca por princípio ou marca e tudo no card, sem precisar abrir nada.
- Padrão do card: nome grande, espécie em selo, classe abaixo, títulos em selo colorido INDICAÇÕES, POSOLOGIA, APRESENTAÇÃO, CONTRAINDICAÇÕES e INTERAÇÕES, conteúdo em tópicos curtos, Dose mínima e Dose máxima, via e frequência no formato VO - BID / SC - TID com SID, BID, TID, QID, intervalo em horas ou dose única, apresentação com marca e apresentação juntas, termos técnicos sem palavra difícil, rodapé com fontes e selo de dose conferida ou aviso de divergência.
- Base sincronizada: 657 registros, 340 caninos e 317 felinos, unindo a reconciliação do PR #475 com as apresentações por marca e as colunas dose_minima e dose_maxima da base local. Nenhuma dose foi alterada. Apresentações: 182 registros completos, 129 parciais e 346 pendentes. Marca sem confirmação fica como apresentação não confirmada.
- Uso clínico bloqueado em todos os registros, visível na interface. A dose mínima e máxima vêm do registro da fonte e não são liberação clínica. Em divergência, as duas doses ficam lado a lado no aviso do card.
- Arquivos: `cards.html` é a página aprovada regenerada com a base sincronizada. No aplicativo, os dados ficam em `src/lib/bulario-medicamentos.json`, a lógica em `src/lib/bulario-cards.ts` e a interface em `src/components/admin/BularioCards.tsx`.

## Curadoria de apresentações oficiais, lote de 24/12/2026

O arquivo `apresentacoes-oficiais.json` registra cada produto pesquisado por marca, princípio, espécie documentada, forma, teor, fonte específica e licença impressa quando disponível. A vigência no MAPA não foi confirmada. As apresentações ficam visíveis no piloto do Admin Geral, separadas do registro anterior, sem alterar o banco de 657 registros, doses, receituário ou bloqueio clínico. A marca só substitui um item histórico com correspondência explícita e documentada. Conflitos de identidade e espécie são sinalizados, não utilizados para cálculo. Nenhuma informação de dose foi acrescentada. Todas as referências, inclusive as históricas, ficam registradas no rodapé do card e identificadas por finalidade. Fontes de opções coincidentes em dose, via e frequência não são repetidas no corpo.

## Contexto de cada dose, revisão visual inicial de 24/12/2026

`contextos-bretas.json` contém 16 fichas (40 regimes, protocolos ou limites), com página impressa e página do PDF do exemplar do Guia Terapêutico Veterinário, 5ª edição, fornecido pelo proprietário. O card usa a leitura visual por princípio ativo e espécie, não a lista anterior de números extraídos. Por exemplo, o limite acumulado de alfaxalona não é uma dose individual; na cetamina foram retirados números referentes aos fármacos associados ou a outras espécies. Os registros originais são preservados para auditoria. Valores históricos sem contexto conferido, limites e protocolos que não permitem uma multiplicação simples não podem ser selecionados na calculadora. Nenhuma indicação é inferida da classe ou de outra espécie. A simulação aritmética para uma finalidade conferida exige escolha explícita; permanece exclusiva do Admin Geral e sem uso clínico autorizado. A revisão do restante do livro deve ser realizada por páginas, verificando também unidade, espécie, associação, limites e contexto.

O lote concorrente de 24/12 reintroduziu duas associações de marca que já haviam sido corrigidas. Restauradas somente as exclusões de Ceftrat nas duas fichas de cefalexina (bula específica de cefpodoxima: https://www.uniaoquimica.com.br/wp-content/uploads/2023/01/4028415-BU-CEFTRAT-COM.pdf) e de Endogard na associação tripla (bula inclui ivermectina: https://br.virbac.com/files/live/sites/virbac-br/files/predefined-files/products/Bula%20Endogar.pdf). As quatro fichas tiveram apenas os nomes e apresentações incompatíveis removidos; os registros corretos, demais apresentações, fontes e doses não foram sobrescritos. O validador documental volta a passar.

As referências completas ficam recolhidas no rodapé do card, com botão nativo de expansão. A reconciliação com o catálogo atualizado preserva as exclusões já realizadas na main e as alterações concorrentes, incluindo o parser de unidades. Não comparar finalidades distintas ou fontes sem finalidade conferida como se fossem divergências da mesma indicação.

## Curadoria de apresentações, lote documental de 24/12/2026

Nove vínculos de formulações por ficha e treze alertas de identidade, concentração, registro ou espécie foram acrescentados ao catálogo de evidências. O mesmo produto pode constar em uma ficha geral e na ficha injetável; isso não representa produto novo. As exclusões se aplicam apenas às espécies afetadas, sem sobrescrever o banco histórico. Fontes completas aparecem no rodapé recolhido do card. A evidência de bula ou catálogo não valida dose nem confirma a vigência do registro. Uso clínico permanece bloqueado.

- Marovet e Sanadog: documentação brasileira canina. Maropet permanece sem confirmação da grafia. Cerenia oral e injetável: bulas brasileiras localizadas somente caninas; não confundir com autorizações de outros países. Prevomax: fonte primária portuguesa, sem confirmação brasileira.
- Celesporin: distinguir massa declarada de cefalexina e monoidratada; apresentação de 600 mg conforme tabela canina. Rilexine palatável apresenta três teores e não é Rilexine intramamário.
- Otomax: associação otológica de três componentes, não clotrimazol isolado, indicação canina na documentação brasileira. Peroxydex: concentração 3,5%, não 2,5%. Cort-Trat: dexametasona ou acetato, não prednisolona. Diurix: hidroclorotiazida, não furosemida. Ovidrel: produto humano recombinante, forma em microgramas não intercambiável automaticamente com outros produtos de hCG em UI. Torbugesic: documento histórico da Zoetis somente equino.
- Amoxivet: licença histórica 10.079/2015, ato MAPA de 02/06/2015, Novartis, processo 21052.015058/2012-64, https://www.gov.br/agricultura/pt-br/assuntos/insumos-agropecuarios/insumos-pecuarios/produtos-veterinarios/listas/ato_01_2016_cpv.pdf#page=2 . Não confirma apresentação, espécie, empresa atual ou registro vigente. Cefalkan, Azitropet, Butorjet e Vetrim: busca por grafia e fonte primária brasileira não confirmou apresentação; não declarar inexistência ou cancelamento.
- Agemoxi sem CL: a bula brasileira da formulação simples localizada contempla bovinos e suínos, conforme catalogação anterior. Agemoxi CL permanece na associação correta. Revisar registro e apresentação atuais antes de qualquer conversão.

Não usar ausência de fonte como prova de registro inativo. Para o catálogo de apresentações, todos os dados anteriores são mantidos para auditoria e nenhuma dose, fonte de dose, receituário ou controle de acesso foi alterado.

A integração com os 1.213 registros da main (#490) mantém a base original para auditoria. A busca agora respeita também as exclusões de marca por princípio e espécie: Marovet aparece no canino e não recupera o card felino; a apresentação felina anterior fica bloqueada e a fonte do fabricante é identificada como revisão de identidade. Evidência: https://botupharmapet.com.br/marovet/ (produto canino). Diurix, Cort-Trat e Agemoxi também não recuperam fichas de princípios incompatíveis; fontes individuais estão no catálogo de exclusões. A contagem da busca distingue resultados encontrados de cards efetivamente mostrados. Não houve alterações nas doses ou ampliação do acesso.


## Reconciliação da revisão visual com a versão de 24/12/2026

Revisão pontual de 62 fichas, incluindo o lote 3 já preparado. Mantidos 1.213 registros históricos, sem liberação clínica. Foram corrigidos contextos, páginas, referências, frequências não sustentadas, limites, etapas de titulação, associações e apresentações que exigem tabela específica do produto. As referências de fabricantes e autoridades identificam o produto e o país, não confirmam a vigência no MAPA. Nos casos sem comprovação adequada, o cálculo fica bloqueado e a referência anterior permanece para auditoria. A seleção de objetivo único da interface foi preservada; informações de limites e protocolos não selecionados ficam visíveis sem ativar a calculadora. A suíte do Bulário é requisito anterior à compilação e publicação do Worker, com o mesmo código da versão a publicar. Não significa que as opções restantes foram validadas clinicamente.

A seleção de finalidade exclui opções pendentes da posologia ativa e do seletor. Quando não há contexto ativo, o card informa que a finalidade está em revisão, sem exibir números de dose ou entrada de peso. O texto de posologia histórica da bula continua no registro de origem para auditoria, não na posologia ativa. Os 1.213 registros e as referências permanecem preservados; esta alteração não valida doses nem libera uso clínico.

## Conciliação com o lote de 380 registros do PR #498

Os 1.593 registros históricos originais, CSV, JSON e referências permanecem intactos. As 62 revisões anteriores foram integradas por princípio ativo e espécie, sem colisão com as 380 novas fichas. O teste de fontes detectou 49 fichas novas com 63 opções marcadas como simuláveis sem URL primária individual; foram colocadas em revisão, sem cálculo e sem apresentar posologia histórica como validada. As fontes e os dados originais continuam no arquivo histórico. Foram removidos 39 selos estáticos de soro não conferidos documentalmente. Nenhuma dose foi criada, nenhuma indicação foi ampliada e o acesso permanece restrito ao Admin Geral, com uso clínico bloqueado.

Em 25/12/2026 foi realizada a auditoria individual das 49 fichas do lote #498. Consulte [o relatório documental](auditoria-fontes-lote-498.md) e [a matriz estruturada](auditoria-fontes-lote-498.json). Evidências de confirmação, divergência e segurança foram inseridas no rodapé de fontes. As 63 opções permanecem pendentes, sem alteração dos valores históricos ou liberação clínica.

## Prioridades de rotina, 25/12/2026

O catálogo de curadoria `prioridades-rotina-20261225.json` mantém 47 fichas por espécie apenas com finalidade e referências, sem dose, peso ou calculadora, abrangendo os demais princípios e as monoterapias de febantel e sulfadimetoxina. Drontal e Trissulfin têm seis fichas específicas de produto e espécie, além das duas fichas existentes de secnidazol. Não transferir posologia entre espécies, formulações, indicações ou associações.

Drontal: quatro apresentações, com informações do fabricante brasileiro e limitações explícitas quando falta a bula integral ou o teor do princípio ativo. Trissulfin SID: bula brasileira da Ourofino, com regimes distintos por indicação, espécie e apresentação. Secnidazol: estudos primários canino e felino, sem bula veterinária brasileira verificada. Nenhuma dose é apresentada como recomendação clínica, não há calculadora automática nestas fichas e os registros históricos e dados do lote concorrente #499 permanecem intactos. O acesso continua restrito ao Admin Geral.

Conferência complementar de 25/12/2026: [bula Drontal Puppy](https://assets-us-01.kc-usercontent.com/0cec44ed-3eaa-0009-2029-666567e7e4de/4926b4d7-0619-48f0-a6f9-d40bcf2a534d/Bula%20Drontal%20Puppy.pdf#page=1) registra a composição da suspensão, frascos de 10, 20 e 100 mL, licença declarada SP 000626-2.000014 e regimes separados para verminoses e giardíase. [Bula Drontal Gatos SpotOn](https://assets-us-01.kc-usercontent.com/0cec44ed-3eaa-0009-2029-666567e7e4de/6e7e5ad4-b244-45ce-9831-25103aa3fa96/bula-drontal-gatos-spoton.pdf#page=2) declara licença 9.230/2006 e peso mínimo de 0,5 kg, enquanto o [portfólio profissional da Elanco](https://vet.elanco.com/br/acoes-elanco/elanco-para-gatos) informa 1 kg. Divergência explícita no card, sem selecionar dose ou pipeta e sem liberar cálculo. Nenhuma afirmação de vigência MAPA ou disponibilidade comercial. A licença do produto Sabor Carne não é transferida à apresentação Plus + Sabor.
