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
