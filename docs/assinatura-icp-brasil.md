# Assinatura ICP-Brasil no ORICSE

## Etapa 1: Em breve

Em Mais opções, abra Assinaturas. Há dois atalhos separados: Assinatura ICP-Brasil (/assinar#icp-brasil-titulo) e Assinatura e carimbo (imagem) (/assinar). Ambos preservam a permissão de receituário e a proteção existente. A tela ICP é exclusivamente informativa; o botão de cadastro está desabilitado, sem input de arquivo, sem API, sem armazenamento e sem alteração dos documentos existentes. A opção de imagem abre o editor existente e não é uma assinatura digital.

## Etapa 2: piloto individual com certificado A1

- Preferir abrir o PKCS#12 (.pfx/.p12) exclusivamente no navegador ou componente de assinatura local. Não enviar arquivo, senha ou chave privada ao servidor, ao chat, ao armazenamento de objetos, a logs, a métricas ou a backups.
- Validar cadeia ICP-Brasil, validade, revogação e correspondência da identidade do titular com a identidade profissional verificada. Não interpretar certificado de pessoa jurídica como assinatura pessoal do veterinário.
- Exigir sessão válida, autorização de acesso ao documento e confirmação explícita de cada assinatura; revalidar vínculo profissional e clínica no servidor. A chave privada deve permanecer sob controle exclusivo do titular. Não permitir que administrador ou outro profissional assine em seu nome.
- Criar PDF PAdES conforme os documentos normativos vigentes do ITI; preservar o PDF original, identidade, versão e conteúdo. Após a assinatura, verificar integridade, cadeia e restrições de modificações. Só armazenar o PDF assinado e metadados mínimos e auditáveis, sem senha ou material de chave.
- Rejeitar tentativas de assinaturas duplicadas, certificação inválida, chave expirada ou revogada, documento alterado, associação de titular incorreta e acesso cruzado entre clínicas. Log sem dados de chave. Não chamar uma imagem de assinatura de assinatura qualificada.
- Antes do piloto, confirmar normas específicas do CFMV e MAPA para documentos clínicos, receituário comum e especial e requisitos de identidade profissional. A assinatura ICP-Brasil por si só não elimina requisitos específicos de cada documento.
- Identidade e arquivo de teste fictícios: testes de duas clínicas e dois profissionais, expiração, senha inválida, certificado incorreto, revogação, cópia alterada, falha de rede e ausência de envio do segredo. Provar interoperabilidade com o VALIDAR usando documento de teste sem dados de pacientes. A etapa real exige aprovação de segurança independente.

Fontes primárias:

- https://www.gov.br/iti/pt-br/assuntos/certificado-digital/certificado-digital
- https://www.gov.br/iti/pt-br/assuntos/icp-brasil/icp-brasil
- https://validar.iti.gov.br/
- https://validar.iti.gov.br/duvidas.html

Rollback da etapa 1: reverter apenas o commit visual; não há migração ou dados criados. A etapa 2 permanece futura, não ativada.

## Candidato de homologacao individual em 29/12/2026

O candidato desta branch NAO esta liberado para producao. O menu atual continua separado em ICP e imagem. Nenhum certificado real foi recebido.

- Certificado e senha sao abertos somente no Web Worker do navegador. Confere CPF do SAN, validade, chave privada, politica A1, cadeia ICP e LCR. Antes de enviar, cifra o PKCS#12 com AES-GCM, PBKDF2 de 600 mil iteracoes e validade vinculada ao titular. Servidor aplica segunda cifra AES-GCM de 256 bits, com segredo independente, e Drive appDataFolder privado. Sem senhas armazenadas. Nao registrar corpo da requisicao.
- OAuth exclusivo (ORICSE_A1_DRIVE_CLIENT_ID, ORICSE_A1_DRIVE_CLIENT_SECRET, ORICSE_A1_DRIVE_REFRESH_TOKEN), somente drive.appdata. Rejeita falta de credencial, escopo nao confirmado e excessivo, sem fallback para conta de servico ou Drive clinico.
- ORICSE_A1_VAULT_KEY: 32 bytes de entropia independente. Nunca inserir em repositorio ou chat, nunca substituir segredo existente sem plano de rotacao. ORICSE_A1_PILOT_USER_ID: titular unico verificado. ORICSE_A1_VAULT_ENABLED e ORICSE_A1_SIGNING_ENABLED: manter desligados ate revisao de seguranca e homologacao.
- Emissao sem nova assinatura preserva original e nao dispensa assinatura legal obrigatoria. Assinatura A1 exige confirmacao explicita e senha por PDF, verifica bytes originais, cadeia, revogacao e cobertura apos assinatura. Impede assinatura adicional, PDF com conteudo ativo ou marcador de assinatura, e regravacao de PDF assinado pelo editor de imagem. Nao emitir receita especial nem somente pelo assinador generico. Nao arquivar automaticamente no prontuario nem enviar ao tutor.
- Antes de ativar: revisar de forma independente a dependencia criptografica e fluxos de autenticacao/isolamento; confirmar politica da AC concreta; configurar OAuth dedicado com consentimento do titular, testar com arquivos ficticios criar/ler/excluir em sessoes distintas, negar outros profissionais, provar ausencia de fallback. Validar LCR reais e PAdES por documento inofensivo no ITI pelo titular. Retencao: recusa leitura e assinatura vencida; a copia cifrada e autenticada e removida apos vencimento pela fila serial do Worker, no cron diario do piloto. A exclusao nao afeta o certificado original do titular. Ainda verificar cron em homologacao isolada antes de receber certificado real. Qualquer log somente metadados minimos sem segredo.
- Fontes oficiais: https://developers.google.com/workspace/drive/api/guides/appdata ; https://developers.google.com/identity/protocols/oauth2/web-server ; https://validar.iti.gov.br/guia.html ; https://manual.cfmv.gov.br/arquivos/resolucao/1321.pdf ; https://manual.cfmv.gov.br/arquivos/resolucao/1465.pdf .

### Verificacao em 29/12/2026

- Cofre Google Drive Personal separado: OAuth restrito a drive.appdata, exclusivo da conta criadora. Codigo ORICSE testado em ambiente local com fixture sintetica e credencial dedicada: cadastro, leitura, substituicao, exclusao e isolamento. Nenhum A1 real utilizado.
- Cadeias publicas SyngularID v5 e v12 e LCRs oficiais verificadas; fonte ITI: https://www.gov.br/iti/pt-br/assuntos/repositorio/repositorio-ac-raiz ; fonte SyngularID: https://syngularid.com.br/repositorio/ac-syngularid-multipla-v12/ . O parser limita tamanho, profundidade e nos; a verificacao de serial por bytes protege contra incompatibilidade de classes ASN.1.
- A validacao real do titular, interoperabilidade no ITI e revisao independente continuam requisitos para ativacao. Nenhuma flag de producao habilitada.


## Prazo de acesso à cópia de verificação, 29/12/2026

- Novas assinaturas no piloto: acesso à cópia cifrada mediante código por 180 dias, a partir do registro. O consentimento, selo e metadados registram o mesmo prazo. Clientes anteriores que não enviam o novo prazo e cópias previamente registradas permanecem com 30 dias; nenhuma renovação retroativa, nenhuma alteração no PDF assinado. O código não é senha A1.
- A orientação QR do ITI não fixa duração do acesso ao arquivo. O prazo de acesso não equivale ao prazo de validade da receita, ao da assinatura/certificado nem ao de guarda documental. O PDF original assinado deve permanecer arquivado na forma aplicável; para documentos clínicos, o CFMV exige a guarda do prontuário por pelo menos cinco anos após o último atendimento (Res. 1321/2020, art. 9º, §3º; art. 3º, redação Res. 1653/2025). O pedido de cópia deve respeitar identidade e sigilo.
- A cópia protegida no assinador genérico não é o prontuário. Não eliminar um documento original por expiração do código. A assinatura do PDF original pode ser submetida diretamente ao VALIDAR; a decisão de validação depende das evidências criptográficas e temporais. Não prometer validação futura indefinida sem carimbo de tempo/evidência de longo prazo.
- Fontes consultadas: https://validar.iti.gov.br/orientacoes-qr-code.html ; https://manual.cfmv.gov.br/arquivos/resolucao/1321.pdf ; https://www.cfmv.gov.br/retirada-de-pets-sem-alta-medica-exige-termo-de-responsabilidade-reafirma-cfmv/comunicacao/noticias/2025/07/03/ ; https://validar.iti.gov.br/duvidas.html .

### Código compacto (piloto V2, desativado por padrão)

As novas emissões poderão usar 12 caracteres aleatórios: seis letras maiúsculas
(A-Z, exceto O) e seis números (1-9), em posições embaralhadas por amostragem
criptográfica sem viés. A ID permanece aleatória e o QR e a interface ITI
continuam independentes do código. Os PDFs já assinados continuam válidos com
o formato anterior e seu prazo original de 30 ou 180 dias.

O código de 12 caracteres não é usado como chave de criptografia. Para cada
cópia V2, o navegador gera material AES-256 independente e cifra o PDF. O
material da cópia (não o certificado A1 nem a senha do certificado) é enviado
por TLS apenas à função autenticada de registro, que protege a chave com
AES-GCM e uma chave derivada por HMAC de um segredo dedicado ao V2. A base
armazena somente a chave encapsulada e o HMAC do resumo do código, nunca o
código, seu resumo simples ou a chave aberta. O segredo não deve ser
compartilhado com o cofre de certificados. O acesso a cada cópia está limitado
a 12 tentativas em 10 minutos e 100 por dia; falhas na infraestrutura desse
limite não autorizam a consulta. A consulta V1 não depende do V2.

Para ativar, é necessário provisionar com segurança
`ORICSE_A1_VERIFICATION_KEY_V2` (32 bytes aleatórios, codificados em base64,
fora do código, logs e histórico) e definir
`ORICSE_A1_VERIFICATION_SHORT_ENABLED=true`, somente após confirmar a função
RPC dedicada oricse_icp_rate_limit_allow disponível e testar a emissão e o acesso de uma fixture em
homologação. Não alterar a chave enquanto existir qualquer cópia V2 que
precise ser aberta. O segredo fica no ambiente production do GitHub Secrets, como fonte de recuperação, e no Worker Cloudflare; jamais imprimir, enviar em mensagens ou substituir durante a existência de cópias V2. A variável não secreta ORICSE_A1_VERIFICATION_SHORT_ENABLED do ambiente production controla novas emissões. Desabilitar a flag
interrompe apenas novas emissões V2; manter a chave e os leitores V2 para
preservar os documentos existentes. Não voltar para uma versão anterior sem
suporte ao leitor V2 enquanto houver cópias vigentes. Não alterar o piloto,
a senha A1, os dados de clínicas, o prazo e os documentos existentes.
