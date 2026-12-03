# Seleção de destinatários comerciais

Rascunhos começam com `publico = null`: isso não seleciona ninguém, nem permite agendar. Cada filtro vale apenas para contatos já presentes no CRM, com autorização vigente, não bloqueados e fora da lixeira.

## Formatos

- `{"modo":"individuais","emails":["um@example.com","dois@example.com"]}`: ao menos um e até 2.500 e-mails canônicos, sem nomes, espaços, letras maiúsculas ou duplicatas. Nenhum e-mail digitado insere um contato. Se faltar algum destinatário elegível, a campanha de e-mail não pode ser agendada com essa seleção. O Sender processa a campanha em lotes de até 500 destinatários.
- `{"modo":"segmento","cidade":"São Paulo","uf":"SP"}`: um ou mais filtros, combinados por **E**; omita os não usados. A cidade é comparada por valor completo, sem distinguir maiúsculas, acentos ou espaços repetidos.
- `{"modo":"todos"}`: seleção expressa de todos os contatos elegíveis para o canal.

Opções de segmento:

| Campo | Valores |
| --- | --- |
| `cidade` | Nome, até 120 caracteres |
| `uf` | Sigla brasileira oficial, em maiúsculas |
| `status` | `novo`, `em_contato`, `demonstracao`, `proposta`, `cliente`, `encerrado` |
| `status_email` | `nao_enviado`, `enviado`, `nao_respondido`, `respondido` |
| `assinatura` | `ja_assinou`, `ativa`, `cancelada`, `suspensa`, `nunca_assinou` |
| `resposta` | `sem_resposta`: e-mail enviado ou marcado sem resposta; nunca inclui quem não foi contatado nem presume resposta do WhatsApp |
| `status_whatsapp` | `nao_enviado`, `enviado` |

O filtro de assinatura cruza apenas o e-mail já registrado no CRM com o e-mail comercial ou do responsável de uma contratação associada a uma assinatura. Se existirem registros simultâneos, ativa prevalece sobre suspensa e cancelada; suspensa prevalece sobre cancelada. A consulta não adiciona destinatários nem retorna dados financeiros, contratuais ou clínicos.

## RPCs somente para Admin Geral autenticado

- `oricse_crm_campanha_prever_publico({ p_publico })`: uma linha `{total,amostra}` para e-mail. `amostra` lista até 50 contatos reais ordenados por e-mail; quando houver mais, indique que é uma amostra.
- `oricse_crm_campanha_revisar_publico({ p_rascunho })`: uma linha `{assinatura_revisao,total,amostra}`, somente para o autor. Salve a seleção explícita antes de chamar a revisão e apresente a contagem/amostra real. Somente após confirmação da prévia, passe sua **mesma** assinatura e contagem a `oricse_crm_campanha_agendar`. Se não houver hash, não há agendamento válido. O máximo de 5.000 destinatários por campanha continua.
- `oricse_crm_campanha_prever_whatsapp({ p_publico,p_pagina })`: uma linha `{total,amostra}` para WhatsApp, até 50 por página, `p_pagina` começa em 0. A amostra inclui `id`, `nome`, `email`, `cidade`, `uf`, `status`, `status_email`, `whatsapp`, `status_whatsapp` e `nao_contatar`. São contatos autorizados, sem bloqueio e com número válido. A consulta nunca agenda nem envia mensagens.

A assinatura de revisão amarra seleção, data/hora, assunto, mensagem, assinatura da mensagem, anexos e identidade dos destinatários elegíveis. O banco recusa a confirmação quando a composição muda, mesmo se a contagem for igual. O agendamento grava a seleção e a lista imutável da campanha; o worker revalida autorização e bloqueio antes de enviar. O RPC anterior de revisão continua compatível, porém não tem mais seleção global implícita.
